import { PrismaService } from '../src/common/prisma.service'
import { TeacherFeesService } from '../src/modules/settlement/teacher-fees.service'
import { bindNewStudent, lockFirstPaidCourse } from '../src/modules/settlement/teacher-referral.service'
import { PresenceLedgerService } from '../src/modules/finance/presence-ledger.service'
import { PresenceReportService } from '../src/modules/finance/presence-report.service'
import { Test } from '@nestjs/testing'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import { AdminJwtStrategy } from '../src/modules/auth/admin-jwt.strategy'
import { TrainerJwtStrategy } from '../src/modules/trainer-portal/trainer-jwt.strategy'
import { TeacherFeesController, TeacherOwnFeesController } from '../src/modules/settlement/teacher-fees.controller'
import { cstMonth } from '../src/modules/settlement/teacher-fees.rules'
import request from 'supertest'

// 真实 MySQL；仅本套带前缀的合成数据，无支付/CRM/微信调用。
// 运行前提：fullyu_test 已执行 additive-course-settlement.sql（需单独授权）。
describe('课程结算真实MySQL：按小时/分成、锁定、出账与财务口径', () => {
  const db = new PrismaService()
  const service = new TeacherFeesService(db)
  const prefix = `fee-test-${Date.now()}`
  const ids: string[] = []
  const adminIds: string[] = []
  const roleIds: string[] = []
  let trainer: any, course: any, otherCourse: any, student: any
  let correctionMonth = '2027-01'
  const operator = { id: 'synthetic', name: '合成测试' }
  beforeAll(async () => {
    await db.$connect()
    const name = await db.$queryRawUnsafe<Array<{ db: string }>>('SELECT DATABASE() AS db')
    if (name[0].db !== 'fullyu_test') throw new Error('拒绝非fullyu_test')
    const user = await db.user.create({ data: { phone: `${prefix}-teacher`, nickname: prefix, isTrainer: true } })
    ids.push(user.id)
    trainer = await db.trainerProfile.create({ data: { userId: user.id, displayName: prefix, specialties: [] } })
    const venue = await db.venue.create({ data: { id: prefix, name: prefix, address: '合成测试场地', images: [], businessHours: '{}' } })
    course = await db.course.create({
      data: {
        title: prefix,
        coverImage: '',
        type: 'SINGLE',
        categories: [],
        description: prefix,
        targetAudience: [],
        startDate: new Date('2026-12-01'),
        endDate: new Date('2026-12-01'),
        startTime: '10:00',
        endTime: '11:00',
        totalSessions: 2,
        trainerId: trainer.id,
        minCapacity: 1,
        maxCapacity: 10,
        originalPrice: 100000,
        venueId: venue.id,
        status: 'COMPLETED',
        gallery: [],
        weekdays: [],
      },
    })
    student = await db.user.create({ data: { phone: `${prefix}-student`, nickname: prefix } })
    ids.push(student.id)
    await db.order.create({
      data: {
        id: `${prefix}-first`,
        userId: student.id,
        courseId: course.id,
        orderType: 'COURSE',
        originalPrice: 100000,
        actualPaid: 100000,
        status: 'PAID',
        paymentTime: new Date('2026-12-02T10:00:00+08:00'),
      },
    })
  })
  afterAll(async () => {
    await db.adminUserRole.deleteMany({ where: { userId: { in: adminIds } } })
    await db.adminUser.deleteMany({ where: { id: { in: adminIds } } })
    await db.rolePermission.deleteMany({ where: { roleId: { in: roleIds } } })
    await db.role.deleteMany({ where: { id: { in: roleIds } } })
    if (!trainer || !course) { await db.$disconnect(); return }
    const courseIds = [course.id, otherCourse?.id].filter(Boolean)
    const referrals = await db.teacherReferral.findMany({ where: { trainerId: trainer.id } })
    const items = await db.teacherFeeItem.findMany({ where: { trainerId: trainer.id } })
    await db.presenceFinanceEntry.deleteMany({ where: { courseId: { in: courseIds } } })
    await db.teacherFeeEntry.deleteMany({ where: { trainerId: trainer.id } })
    await db.teacherFeeItem.deleteMany({ where: { id: { in: items.map(x => x.id) } } })
    await db.teacherSettlementBatch.deleteMany({ where: { trainerId: trainer.id } })
    await db.courseSettlementCost.deleteMany({ where: { courseId: { in: courseIds } } })
    await db.courseSettlementChange.deleteMany({ where: { courseId: { in: courseIds } } })
    await db.teacherReferral.deleteMany({ where: { studentUserId: { in: referrals.map(x => x.studentUserId) } } })
    await db.teacherInvite.deleteMany({ where: { trainerId: trainer.id } })
    await db.teacherFeeRule.deleteMany({ where: { scopeKey: { in: [`trainer:${trainer.id}`, ...courseIds.map((id: string) => `course:${id}`)] } } })
    await db.teacherSession.deleteMany({ where: { courseId: { in: courseIds } } })
    await db.orderRefund.deleteMany({ where: { order: { courseId: { in: courseIds } } } })
    await db.order.deleteMany({ where: { courseId: { in: courseIds } } })
    await db.course.deleteMany({ where: { id: { in: courseIds } } })
    await db.venue.delete({ where: { id: prefix } })
    await db.trainerProfile.delete({ where: { id: trainer.id } })
    await db.user.deleteMany({ where: { id: { in: ids } } })
    await db.$disconnect()
  })
  it('新注册绑定邀请，重复绑定不覆盖；本人邀请拒绝', async () => {
    const invite = await service.invite(trainer.id)
    await db.$transaction(tx => bindNewStudent(tx, student.id, invite.code))
    await expect(db.$transaction(tx => bindNewStudent(tx, trainer.userId, invite.code))).rejects.toThrow()
    expect((await db.teacherReferral.findUnique({ where: { studentUserId: student.id } }))?.trainerId).toBe(trainer.id)
  })
  it('按小时：课程时薪 × 单次时长（总节数不参与计费）；重复核算不重复记费，变更留痕', async () => {
    await service.saveCourseSettlement(course.id, { mode: 'HOURLY', hourlyRateFen: 20000 }, operator)
    const saved = await service.courseSettlement(course.id)
    expect(saved.course.settlementMode).toBe('HOURLY')
    expect(saved.changes).toHaveLength(1)
    expect(saved.changes[0].operatorName).toBe('合成测试')
    await Promise.all([service.reconcileCourse(course.id), service.reconcileCourse(course.id)])
    const item = await db.teacherFeeItem.findUniqueOrThrow({ where: { businessKey: `course-month:${course.id}:2026-12` } })
    // 1 小时 × ¥200 = ¥200（totalSessions=2 不再放大课时）
    expect(item.kind).toBe('HOURLY')
    expect(item.amountFen).toBe(20000)
    expect(await db.teacherFeeEntry.count({ where: { itemId: item.id } })).toBe(1)
  })
  it('分成：切换时冲回旧口径，成本未登记按 0 计提并标记；确认后按（实收−成本）×比例重算', async () => {
    await service.saveCourseSettlement(course.id, { mode: 'SHARE', shareBps: 6000 }, operator)
    let item = await db.teacherFeeItem.findUniqueOrThrow({ where: { businessKey: `course-month:${course.id}:2026-12` } })
    expect(item.kind).toBe('SHARE')
    expect(item.heldReason).toBeNull()
    const defaulted = item.snapshot as any
    expect(defaulted.costDefaulted).toBe(true)
    expect(defaulted.costConfirmed).toBe(false)
    // 未登记成本按 0：(1000 − 0) × 60% = ¥600
    expect(item.amountFen).toBe(60000)
    await service.saveCourseCost({ courseId: course.id, month: '2026-12', items: [{ name: '材料', amountFen: 20000, note: '合成凭据' }], confirmed: true }, operator)
    item = await db.teacherFeeItem.findUniqueOrThrow({ where: { id: item.id } })
    // (1000 − 200) × 60% = ¥480
    expect(item.heldReason).toBeNull()
    expect(item.amountFen).toBe(48000)
    const entries = await db.teacherFeeEntry.findMany({ where: { itemId: item.id }, orderBy: { createdAt: 'asc' } })
    expect(entries.map(e => e.amountFen)).toEqual([20000, -20000, 60000, -12000])
  })
  it('推荐首单：锁定归因，渠道费按首单实收计提，后续报课不重新计佣', async () => {
    await db.$transaction(tx => lockFirstPaidCourse(tx, `${prefix}-first`))
    await service.reconcileReferral(student.id)
    expect((await db.teacherReferral.findUnique({ where: { studentUserId: student.id } }))?.firstOrderId).toBe(`${prefix}-first`)
    const channel = await db.teacherFeeItem.findUniqueOrThrow({ where: { businessKey: `referral:${student.id}` } })
    expect(channel.kind).toBe('CHANNEL')
    expect(channel.amountFen).toBe(20000)
    otherCourse = await db.course.create({
      data: {
        title: `${prefix}-other`,
        coverImage: '',
        type: 'SINGLE',
        categories: [],
        description: prefix,
        targetAudience: [],
        startDate: new Date('2026-12-05'),
        endDate: new Date('2026-12-05'),
        startTime: '10:00',
        endTime: '11:00',
        totalSessions: 1,
        trainerId: trainer.id,
        minCapacity: 1,
        maxCapacity: 10,
        originalPrice: 50000,
        venueId: prefix,
        status: 'COMPLETED',
        gallery: [],
        weekdays: [],
      },
    })
    await db.order.create({ data: { userId: student.id, courseId: otherCourse.id, orderType: 'COURSE', originalPrice: 50000, actualPaid: 50000, status: 'PAID', paymentTime: new Date() } })
    await service.reconcileReferral(student.id)
    expect((await db.teacherFeeItem.findUniqueOrThrow({ where: { id: channel.id } })).amountFen).toBe(20000)
    await expect(db.teacherReferral.update({ where: { studentUserId: student.id }, data: { firstOrderId: null } })).rejects.toThrow()
  })
  it('手动出账按老师生成月度账单，确认后金额与流水一致', async () => {
    const billed = await service.billMonth('2026-12', trainer.id, new Date('2027-01-03T01:00:00+08:00'))
    expect(billed.errors).toEqual([])
    expect(billed.batches).toHaveLength(1)
    const batch = billed.batches[0]
    // 课程 480 + 渠道费 200 = ¥680
    expect(batch.amountFen).toBe(68000)
    const confirmed = await service.confirmBatch(batch.id, '合成财务')
    expect(confirmed.status).toBe('CONFIRMED')
    expect(confirmed.confirmedBy).toBe('合成财务')
  })
  it('确认后人工调整课程结算：锁定最终金额，差额顺延下月，已确认账单不变', async () => {
    const item = await db.teacherFeeItem.findUniqueOrThrow({ where: { businessKey: `course-month:${course.id}:2026-12` } })
    const batchBefore = await db.teacherSettlementBatch.findUniqueOrThrow({ where: { trainerId_month: { trainerId: trainer.id, month: '2026-12' } } })
    const requestId = `${prefix}-adj`
    const adjusted = await service.adjustment({ itemId: item.id, amountFen: 50000, reason: '合成调整', requestId }, operator.name)
    expect(adjusted.locked).toBe(true)
    expect(adjusted.amountFen).toBe(50000)
    const again = await service.adjustment({ itemId: item.id, amountFen: 50000, reason: '合成调整', requestId }, operator.name)
    expect(again.amountFen).toBe(50000)
    // 差额入账月取决于实际时间：账单已确认，故顺延到当前可用的开放月份
    correctionMonth = cstMonth(new Date()) > '2026-12' ? cstMonth(new Date()) : '2027-01'
    const correction = await db.teacherFeeEntry.findFirstOrThrow({ where: { itemId: item.id, month: correctionMonth } })
    expect(correction.amountFen).toBe(2000)
    expect(correction.batchId).toBeNull()
    expect((await db.teacherSettlementBatch.findUniqueOrThrow({ where: { id: batchBefore.id } })).amountFen).toBe(68000)
    // 锁定后改设置不再重算
    await service.saveCourseSettlement(course.id, { mode: 'HOURLY', hourlyRateFen: 99900 }, operator)
    expect((await db.teacherFeeItem.findUniqueOrThrow({ where: { id: item.id } })).amountFen).toBe(50000)
  })
  it('真实财务流水：按费用类型拆分课时/分成/渠道，净收入不重复扣成本；组织隔离', async () => {
    const ledger = new PresenceLedgerService(db, service)
    const drafts = (await (ledger as any).buildMonthEntries('2026-12')).filter((e: any) => e.courseId === course.id)
    await db.presenceFinanceEntry.createMany({ data: drafts.map((e: any) => ({ ...e, orgId: prefix })) })
    const report = new PresenceReportService(db, { ensureThrough: async () => {} } as any)
    const own = { dataScope: 'OWN', orgId: prefix, adminId: 'synthetic' }
    const result = await report.dashboard(own, { month: '2026-12' })
    expect(result.revenue.totalFen).toBe(100000)
    expect(result.feeBreakdown).toEqual({ hourlyFen: 0, fixedFen: 0, shareFen: 48000, channelFen: 20000, legacyFen: 0 })
    expect(result.netIncomeFen).toBe(32000)
    expect((await report.dashboard({ ...own, orgId: `${prefix}-other` }, { month: '2026-12' })).netIncomeFen).toBe(0)
    const outside = await report.dashboard(own, { month: '2026-12', orgId: `${prefix}-other` })
    expect(outside.revenue.totalFen).toBe(0)
    expect(outside.netIncomeFen).toBe(0)
    expect(outside.trainer.settlementCount).toBe(0)
  })
  it('真实HTTP鉴权：无token401、缺权限及非全组织403，老师只读本人且裁剪学员信息', async () => {
    const secret = `synthetic-only-${prefix}`
    const config = new ConfigService()
    jest.spyOn(config, 'get').mockReturnValue(secret)
    const module = await Test.createTestingModule({
      imports: [PassportModule], controllers: [TeacherFeesController, TeacherOwnFeesController],
      providers: [AdminJwtStrategy, TrainerJwtStrategy, { provide: PrismaService, useValue: db }, { provide: TeacherFeesService, useValue: service }, { provide: ConfigService, useValue: config }],
    }).compile()
    const app = module.createNestApplication()
    await app.init()
    const jwt = new JwtService({ secret })
    // 后台鉴权每次按数据库当前角色解析，签发的 token 需对应真实账号与角色
    const viewPerm = await db.permission.upsert({
      where: { code: 'settlement:view' },
      update: {},
      create: { code: 'settlement:view', name: '结算查看', module: 'sales', groupName: '结算' },
    })
    const [roleNone, roleViewOwn, roleViewAll] = await Promise.all([
      db.role.create({ data: { name: `${prefix}-none`, dataScope: 'ALL' } }),
      db.role.create({
        data: {
          name: `${prefix}-view-own`,
          dataScope: 'OWN',
          permissions: { create: [{ permissionId: viewPerm.id }] },
        },
      }),
      db.role.create({
        data: {
          name: `${prefix}-view-all`,
          dataScope: 'ALL',
          permissions: { create: [{ permissionId: viewPerm.id }] },
        },
      }),
    ])
    roleIds.push(roleNone.id, roleViewOwn.id, roleViewAll.id)
    const makeAdmin = (suffix: string, roleId: string) =>
      db.adminUser.create({
        data: {
          id: `${prefix}-${suffix}`,
          username: `${prefix}-${suffix}`,
          password: 'synthetic-only',
          name: suffix,
          roles: { create: [{ roleId }] },
        },
      })
    const [noneAdmin, ownAdmin, viewAdmin] = await Promise.all([
      makeAdmin('none', roleNone.id),
      makeAdmin('view-own', roleViewOwn.id),
      makeAdmin('view-all', roleViewAll.id),
    ])
    adminIds.push(noneAdmin.id, ownAdmin.id, viewAdmin.id)
    const admin = (account: { id: string }) =>
      jwt.sign({ sub: account.id, type: 'admin', permissions: [], dataScope: 'ALL' }, { expiresIn: '1m' })
    try {
      await request(app.getHttpServer()).get('/teacher-fees').expect(401)
      await request(app.getHttpServer()).get('/teacher-fees').set('Authorization', `Bearer ${admin(noneAdmin)}`).expect(403)
      await request(app.getHttpServer()).get('/teacher-fees').set('Authorization', `Bearer ${admin(ownAdmin)}`).expect(403)
      await request(app.getHttpServer()).post('/teacher-fees/batches').set('Authorization', `Bearer ${admin(viewAdmin)}`).send({ month: '2026-12' }).expect(403)
      await request(app.getHttpServer()).get(`/teacher-fees?month=2026-12&trainerId=${trainer.id}`).set('Authorization', `Bearer ${admin(viewAdmin)}`).expect(200)
      const trainerToken = jwt.sign({ sub: trainer.userId, type: 'trainer', trainerId: 'forged-other-id' }, { expiresIn: '1m' })
      const result = await request(app.getHttpServer()).get('/trainer-portal/fees?month=2026-12&trainerId=other').set('Authorization', `Bearer ${trainerToken}`).expect(200)
      expect(result.body.amountFen).toBe(68000)
      expect(result.body.referralCount).toBe(1)
      expect(JSON.stringify(result.body)).not.toContain(student.id)
      expect(result.body.entries.every((e: any) => !('snapshot' in e) && !('orderId' in e))).toBe(true)
      await request(app.getHttpServer()).get('/teacher-fees').set('Authorization', `Bearer ${trainerToken}`).expect(401)
    } finally { await app.close() }
  })
  it('未确认账单可继续吸收补录差额；确认动作并发幂等', async () => {
    // 人工调整差额所在月份；生成待核对账单后再确认
    const billed = await service.billMonth(correctionMonth, trainer.id)
    expect(billed.errors).toEqual([])
    const batch = billed.batches.find((b: any) => b.month === correctionMonth)
    expect(batch.amountFen).toBe(2000)
    let arrivals = 0
    let release!: () => void
    const barrier = new Promise<void>(resolve => { release = resolve })
    // 只控制核算结束的时序；落库、锁与确认逻辑仍使用真实MySQL。
    const reconcile = jest.spyOn(service, 'reconcileMonth').mockImplementation(async () => {
      if (++arrivals === 2) release()
      await barrier
      return { month: correctionMonth, items: [], skipped: [], errors: [] }
    })
    try {
      const [a, b] = await Promise.all([service.confirmBatch(batch.id, '合成甲'), service.confirmBatch(batch.id, '合成乙')])
      expect(a.status).toBe('CONFIRMED')
      expect(a.confirmedBy).toBe(b.confirmedBy)
      expect(a.confirmedAt?.toISOString()).toBe(b.confirmedAt?.toISOString())
    } finally { reconcile.mockRestore() }
  })
})