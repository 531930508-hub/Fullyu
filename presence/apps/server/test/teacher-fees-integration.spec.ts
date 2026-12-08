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
import request from 'supertest'

// 真实 MySQL；仅本套带前缀的合成数据，无支付/CRM/微信调用。
describe('老师费用真实MySQL：推荐、冲回、幂等、月结', () => {
  const db = new PrismaService()
  const service = new TeacherFeesService(db)
  const prefix = `fee-test-${Date.now()}`
  const ids: string[] = []
  let trainer: any, course: any, student: any
  const config = { feeMode: 'SHARE', fixedFen: 25000, shareBps: 5000, channelBps: 2000, settlementDay: 15 }
  beforeAll(async () => {
    await db.$connect()
    const name = await db.$queryRawUnsafe<Array<{ db: string }>>('SELECT DATABASE() AS db')
    if (name[0].db !== 'fullyu_test') throw new Error('拒绝非fullyu_test')
    const user = await db.user.create({ data: { phone: `${prefix}-teacher`, nickname: prefix, isTrainer: true } })
    ids.push(user.id)
    trainer = await db.trainerProfile.create({ data: { userId: user.id, displayName: prefix, specialties: [] } })
    const venue = await db.venue.create({ data: { id: prefix, name: prefix, address: '合成测试场地', images: [], businessHours: '{}' } })
    course = await db.course.create({ data: { title: prefix, coverImage: '', type: 'SINGLE', categories: [], description: prefix, targetAudience: [], startDate: new Date('2026-12-01'), endDate: new Date('2026-12-01'), startTime: '10:00', endTime: '11:00', trainerId: trainer.id, minCapacity: 1, maxCapacity: 10, originalPrice: 100000, venueId: venue.id, status: 'COMPLETED', gallery: [], weekdays: [] } })
    student = await db.user.create({ data: { phone: `${prefix}-student`, nickname: prefix } })
    ids.push(student.id)
  })
  afterAll(async () => {
    if (!trainer || !course) { await db.$disconnect(); return }
    const referrals = await db.teacherReferral.findMany({ where: { trainerId: trainer.id } })
    const items = await db.teacherFeeItem.findMany({ where: { trainerId: trainer.id } })
    await db.presenceFinanceEntry.deleteMany({ where: { courseId: course.id } })
    await db.teacherFeeEntry.deleteMany({ where: { trainerId: trainer.id } })
    await db.teacherFeeItem.deleteMany({ where: { id: { in: items.map(x => x.id) } } })
    await db.teacherSettlementBatch.deleteMany({ where: { trainerId: trainer.id } })
    await db.teacherOrderAllocation.deleteMany({ where: { sessionId: { in: (await db.teacherSession.findMany({ where: { courseId: course.id } })).map(x => x.id) } } })
    await db.teacherSession.deleteMany({ where: { courseId: course.id } })
    await db.teacherReferral.deleteMany({ where: { studentUserId: { in: referrals.map(x => x.studentUserId) } } })
    await db.teacherInvite.deleteMany({ where: { trainerId: trainer.id } })
    await db.teacherFeeRule.deleteMany({ where: { scopeKey: { in: [`trainer:${trainer.id}`, `course:${course.id}`] } } })
    await db.orderRefund.deleteMany({ where: { order: { courseId: course.id } } })
    await db.order.deleteMany({ where: { courseId: course.id } })
    await db.course.delete({ where: { id: course.id } })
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
  it('课程规则优先并锁快照，零成本必须明确确认，重复重算不重复记费', async () => {
    await service.saveRule(`trainer:${trainer.id}`, { ...config, feeMode: 'FIXED' }, 'test')
    await service.saveRule(`course:${course.id}`, config, 'test')
    const sessions = await service.createSessions(course.id, [{ startAt: '2026-12-01T10:00:00+08:00', endAt: '2026-12-01T11:00:00+08:00' }], 'test')
    await db.order.create({ data: { id: `${prefix}-first`, userId: student.id, courseId: course.id, orderType: 'COURSE', originalPrice: 100000, actualPaid: 100000, status: 'PAID', paymentTime: new Date('2026-12-02T10:00:00+08:00') } })
    await service.reconcileCourse(course.id)
    expect((await db.teacherFeeItem.findFirst({ where: { sessionId: sessions[0].id } }))?.heldReason).toBe('SESSION_UNCONFIRMED')
    await service.updateSession(sessions[0].id, { status: 'COMPLETED' }, 'test')
    await service.reconcileCourse(course.id)
    const held = await db.teacherFeeItem.findFirst({ where: { sessionId: sessions[0].id } })
    expect(held?.heldReason).toBe('COST_UNCONFIRMED')
    await service.updateSession(sessions[0].id, { costs: [{ name: '材料', amountFen: 20000, note: '合成凭据' }], costsConfirmed: true }, 'test')
    await Promise.all([service.reconcileCourse(course.id), service.reconcileCourse(course.id)])
    const entries = await db.teacherFeeEntry.findMany({ where: { trainerId: trainer.id, kind: 'SHARE' } })
    expect(entries.reduce((s, e) => s + e.amountFen, 0)).toBe(40000)
    expect(entries).toHaveLength(1)
    await service.saveRule(`course:${course.id}`, { ...config, shareBps: 9000 }, 'test')
    await service.reconcileCourse(course.id)
    expect((await db.teacherFeeItem.findUnique({ where: { businessKey: `session:${sessions[0].id}` } }))?.amountFen).toBe(40000)
  })
  it('首单永久锁定；成功全退负向冲回，后续报课不得重新计佣', async () => {
    await db.$transaction(tx => lockFirstPaidCourse(tx, `${prefix}-first`))
    await service.reconcileReferral(student.id)
    expect((await db.teacherReferral.findUnique({ where: { studentUserId: student.id } }))?.firstOrderId).toBe(`${prefix}-first`)
    expect((await db.teacherFeeItem.findUnique({ where: { businessKey: `referral:${student.id}` } }))?.amountFen).toBe(20000)
    await db.orderRefund.create({ data: { orderId: `${prefix}-first`, outRefundNo: `${prefix}-refund`, amountFen: 100000, status: 'PROCESSING', settledAt: null } })
    await service.reconcileReferral(student.id)
    expect((await db.teacherFeeItem.findUnique({ where: { businessKey: `referral:${student.id}` } }))?.heldReason).toBe('REFUND_PENDING')
    expect(await service.generateBatches('2026-12', new Date('2027-01-15T00:00:00+08:00'), trainer.id)).toEqual([])
    await db.orderRefund.update({ where: { outRefundNo: `${prefix}-refund` }, data: { status: 'SUCCESS', settledAt: new Date() } })
    await db.order.update({ where: { id: `${prefix}-first` }, data: { status: 'REFUNDED', refundAmount: 100000, refundTime: new Date() } })
    await service.reconcileReferral(student.id)
    await db.order.create({ data: { userId: student.id, courseId: course.id, orderType: 'COURSE', originalPrice: 50000, actualPaid: 50000, status: 'PAID', paymentTime: new Date() } })
    await Promise.all([service.reconcileReferral(student.id), service.reconcileReferral(student.id)])
    const rows = await db.teacherFeeEntry.findMany({ where: { trainerId: trainer.id, kind: 'CHANNEL' }, orderBy: { createdAt: 'asc' } })
    expect(rows.map(r => r.amountFen)).toEqual([20000, -20000])
    expect((await db.teacherReferral.findUnique({ where: { studentUserId: student.id } }))?.firstOrderId).toBe(`${prefix}-first`)
  })
  it('首单归因由数据库禁止释放或转移', async () => {
    await expect(db.teacherReferral.update({ where: { studentUserId: student.id }, data: { firstOrderId: null } })).rejects.toThrow()
    expect((await db.teacherReferral.findUnique({ where: { studentUserId: student.id } }))?.firstOrderId).toBe(`${prefix}-first`)
  })
  it('同月老师账单唯一，重复出账金额和条目不变', async () => {
    await service.reconcileCourse(course.id)
    const before = await service.generateBatches('2026-12', new Date('2027-01-15T00:00:00+08:00'), trainer.id)
    const again = await service.generateBatches('2026-12', new Date('2027-01-15T00:00:00+08:00'), trainer.id)
    expect(before.length).toBe(1)
    expect(again[0].id).toBe(before[0].id)
    expect(again[0].amountFen).toBe(before[0].amountFen)
  })
  it('真实财务流水：收入500元减分成150元等于净收入350元，不再次扣200元成本；组织隔离', async () => {
    // 只读生成器，不调用全库重建/关账；仅写本套课程的快照，清理也按课程ID。
    const ledger = new PresenceLedgerService(db, service)
    const drafts = (await (ledger as any).buildMonthEntries('2026-12')).filter((e: any) => e.courseId === course.id)
    await db.presenceFinanceEntry.createMany({ data: drafts.map((e: any) => ({ ...e, orgId: prefix })) })
    const report = new PresenceReportService(db, { ensureThrough: async () => {} } as any)
    const own = { dataScope: 'OWN', orgId: prefix, adminId: 'synthetic' }
    const result = await report.dashboard(own, '2026-12')
    expect(result.revenue.totalFen).toBe(50000)
    expect(result.feeBreakdown).toEqual({ fixedFen: 0, shareFen: 15000, channelFen: 0, legacyFen: 0 })
    expect(result.netIncomeFen).toBe(35000)
    expect((await report.dashboard({ ...own, orgId: `${prefix}-other` }, '2026-12')).netIncomeFen).toBe(0)
    // 存量财务接口对越权筛选返回空集，不返回403；不得泄露其他组织金额。
    const outside = await report.dashboard(own, '2026-12', `${prefix}-other`)
    expect(outside.revenue.totalFen).toBe(0)
    expect(outside.netIncomeFen).toBe(0)
    expect(outside.trainer.settlementCount).toBe(0)
  })
  it('真实HTTP鉴权：无token401、缺权限及非全组织403，老师只读本人且裁剪学员信息', async () => {
    const secret = `synthetic-only-${prefix}`
    const module = await Test.createTestingModule({
      imports: [PassportModule], controllers: [TeacherFeesController, TeacherOwnFeesController],
      providers: [AdminJwtStrategy, TrainerJwtStrategy, { provide: PrismaService, useValue: db }, { provide: TeacherFeesService, useValue: service }, { provide: ConfigService, useValue: new ConfigService({ ADMIN_JWT_SECRET: secret, TRAINER_JWT_SECRET: secret }) }],
    }).compile()
    const app = module.createNestApplication()
    await app.init()
    const jwt = new JwtService({ secret })
    const admin = (permissions: string[], dataScope = 'ALL') => jwt.sign({ sub: 'synthetic', type: 'admin', permissions, dataScope }, { expiresIn: '1m' })
    try {
      await request(app.getHttpServer()).get('/teacher-fees').expect(401)
      await request(app.getHttpServer()).get('/teacher-fees').set('Authorization', `Bearer ${admin([])}`).expect(403)
      await request(app.getHttpServer()).get('/teacher-fees').set('Authorization', `Bearer ${admin(['settlement:view'], 'OWN')}`).expect(403)
      await request(app.getHttpServer()).post('/teacher-fees/rules').set('Authorization', `Bearer ${admin(['settlement:view'])}`).send({}).expect(403)
      await request(app.getHttpServer()).get(`/teacher-fees?month=2026-12&trainerId=${trainer.id}`).set('Authorization', `Bearer ${admin(['settlement:view'])}`).expect(200)
      const trainerToken = jwt.sign({ sub: trainer.userId, type: 'trainer', trainerId: 'forged-other-id' }, { expiresIn: '1m' })
      const result = await request(app.getHttpServer()).get('/trainer-portal/fees?month=2026-12&trainerId=other').set('Authorization', `Bearer ${trainerToken}`).expect(200)
      expect(result.body.amountFen).toBe(15000)
      expect(result.body.referralCount).toBe(1)
      expect(JSON.stringify(result.body)).not.toContain(student.id)
      expect(result.body.entries.every((e: any) => !('snapshot' in e) && !('orderId' in e))).toBe(true)
      await request(app.getHttpServer()).get('/teacher-fees').set('Authorization', `Bearer ${trainerToken}`).expect(401)
    } finally { await app.close() }
  })
  it('并发确认同一账单只保留一次确认人和时间', async () => {
    const batch = await db.teacherSettlementBatch.findUniqueOrThrow({ where: { trainerId_month: { trainerId: trainer.id, month: '2026-12' } } })
    let arrivals = 0
    let release!: () => void
    const barrier = new Promise<void>(resolve => { release = resolve })
    // 只控制核算结束的时序；落库、锁与确认逻辑仍使用真实MySQL。
    const reconcile = jest.spyOn(service, 'reconcileAll').mockImplementation(async () => {
      if (++arrivals === 2) release()
      await barrier
      return { courses: 1, referrals: 1, errors: [] }
    })
    try {
      const [a, b] = await Promise.all([service.confirmBatch(batch.id, 'synthetic-a'), service.confirmBatch(batch.id, 'synthetic-b')])
      expect(a.status).toBe('CONFIRMED')
      expect(a.confirmedBy).toBe(b.confirmedBy)
      expect(a.confirmedAt?.toISOString()).toBe(b.confirmedAt?.toISOString())
    } finally { reconcile.mockRestore() }
  })
  it('已出账课次取消仅追加下月冲减，历史账单不回写', async () => {
    const batch = await db.teacherSettlementBatch.findUniqueOrThrow({ where: { trainerId_month: { trainerId: trainer.id, month: '2026-12' } } })
    const session = await db.teacherSession.findFirstOrThrow({ where: { courseId: course.id } })
    const prior = await db.teacherFeeItem.findUniqueOrThrow({ where: { businessKey: `session:${session.id}` } })
    expect(prior.amountFen).toBeGreaterThan(0)
    await service.updateSession(session.id, { status: 'CANCELLED' }, 'test')
    await service.reconcileCourse(course.id, new Date('2027-01-20T00:00:00+08:00'))
    const correction = await db.teacherFeeEntry.findFirstOrThrow({ where: { itemId: prior.id, month: '2027-01' } })
    expect(correction.amountFen).toBe(-prior.amountFen)
    expect((await db.teacherSettlementBatch.findUniqueOrThrow({ where: { id: batch.id } })).amountFen).toBe(batch.amountFen)
    await service.reconcileCourse(course.id, new Date('2027-01-20T00:00:00+08:00'))
    expect(await db.teacherFeeEntry.count({ where: { itemId: prior.id, month: '2027-01' } })).toBe(1)
  })
})
