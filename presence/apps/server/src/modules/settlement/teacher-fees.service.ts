import { Injectable, Logger } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { randomBytes } from 'crypto'
import { PrismaService } from '../../common/prisma.service'
import { BusinessException } from '../../common/exceptions/business.exception'
import { allocateFen, assertMonth, calculateTeachingFee, commissionFen, cstMonth, dueDate, integer, nextMonth, policy } from './teacher-fees.rules'

type Tx = Prisma.TransactionClient
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
const paidStates = ['PAID', 'COMPLETED', 'REFUNDING', 'REFUNDED'] as const
function fail(message: string): never { throw new BusinessException(message, 4002) }
const validDate = (raw: unknown) => {
  const date = new Date(String(raw))
  if (!Number.isFinite(date.getTime())) fail('课次日期无效')
  return date
}

@Injectable()
export class TeacherFeesService {
  private readonly logger = new Logger(TeacherFeesService.name)
  constructor(private readonly db: PrismaService) {}

  async settings() {
    const row = await this.db.systemConfig.findUnique({ where: { key: 'teacher_fee_defaults' } })
    if (!row) fail('老师结算初始配置尚未迁移')
    return row.value as unknown as { shareBps: number; channelBps: number; settlementDay: number; minFixedFen: number; maxFixedFen: number }
  }

  async saveRule(scopeKey: string, input: unknown, operator: string) {
    if (!/^(trainer|course):[^:]+$/.test(scopeKey)) fail('规则归属无效')
    const p = policy(input)
    const [type, id] = scopeKey.split(':')
    const exists = type === 'trainer' ? await this.db.trainerProfile.findUnique({ where: { id } }) : await this.db.course.findUnique({ where: { id } })
    if (!exists) fail('导师或课程不存在')
    const limits = await this.settings()
    if (p.feeMode === 'FIXED' && (p.fixedFen < limits.minFixedFen || p.fixedFen > limits.maxFixedFen)) fail(`按课单价需在${limits.minFixedFen / 100}至${limits.maxFixedFen / 100}元范围内`)
    return this.db.teacherFeeRule.create({ data: { scopeKey, effectiveAt: new Date(), policy: json(p), createdBy: operator } })
  }

  async resolveRule(trainerId: string, courseId?: string, at = new Date(), tx: Tx = this.db) {
    for (const key of [...(courseId ? [`course:${courseId}`] : []), `trainer:${trainerId}`]) {
      const row = await tx.teacherFeeRule.findFirst({ where: { scopeKey: key, effectiveAt: { lte: at } }, orderBy: [{ effectiveAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] })
      if (row) return { ruleId: row.id, scopeKey: key, policy: policy(row.policy) }
    }
    return null
  }

  async invite(trainerId: string) {
    const trainer = await this.db.trainerProfile.findUnique({ where: { id: trainerId } })
    if (!trainer || trainer.status !== 'ACTIVE') fail('导师不存在或已停止合作')
    return this.db.teacherInvite.upsert({ where: { trainerId }, create: { trainerId, code: randomBytes(7).toString('hex').toUpperCase() }, update: {} })
  }

  async createSessions(courseId: string, dates: Array<{ startAt: string; endAt: string }>, operator: string) {
    if (!Array.isArray(dates) || !dates.length || dates.length > 100) fail('请提供1至100个实际课次')
    const parsed = dates.map(d => ({ startAt: validDate(d.startAt), endAt: validDate(d.endAt) })).sort((a, b) => +a.startAt - +b.startAt)
    if (parsed.some((d, i) => d.endAt <= d.startAt || (i > 0 && d.startAt < parsed[i - 1].endAt))) fail('课次时间无效或相互重叠')
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`key\` FROM system_configs WHERE \`key\` = 'teacher_fee_defaults' FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId} FOR UPDATE`
      const course = await tx.course.findUnique({ where: { id: courseId } })
      if (!course || ['CANCELLED', 'EXPIRED'].includes(course.status)) fail('课程不存在或已取消')
      if (await tx.settlement.count({ where: { courseId } })) fail('该课程已有历史结算，不能重复切入新计费')
      if (await tx.teacherSession.count({ where: { courseId } })) fail('课次已锁定，请勿重复生成；改期需先处理已有课次')
      if (course.totalSessions && course.totalSessions !== parsed.length) fail('实际课次数必须与课程总节数一致')
      const rule = await this.resolveRule(course.trainerId, courseId, new Date(), tx)
      if (!rule) fail('请先配置课程或老师的计费规则')
      const rows = []
      for (const [i, date] of parsed.entries()) rows.push(await tx.teacherSession.create({ data: { courseId, trainerId: course.trainerId, ordinal: i + 1, ...date, policySnapshot: json(rule), updatedBy: operator } }))
      return rows
    })
  }

  async updateSession(id: string, input: any, operator: string) {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`key\` FROM system_configs WHERE \`key\` = 'teacher_fee_defaults' FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM teacher_sessions WHERE id = ${id} FOR UPDATE`
      const session = await tx.teacherSession.findUnique({ where: { id } })
      if (!session) fail('课次不存在')
      const data: Prisma.TeacherSessionUpdateInput = { updatedBy: operator }
      if (input.status !== undefined) {
        if (!['COMPLETED', 'CANCELLED'].includes(input.status)) fail('只支持确认完课或取消课次')
        if (session.status === 'CANCELLED' && input.status !== 'CANCELLED') fail('已取消课次不可恢复')
        if (input.status === 'COMPLETED' && session.endAt > new Date()) fail('未结束课次不能确认完课')
        data.status = input.status
        data.completedAt = input.status === 'COMPLETED' ? new Date() : null
      }
      if (input.costs !== undefined) {
        if (!Array.isArray(input.costs) || input.costs.length > 100) fail('直接成本格式无效')
        const costs = input.costs.map((c: any) => {
          if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 60 || String(c.note || '').length > 500) fail('请填写有效的成本名称与说明')
          return { name: c.name.trim(), amountFen: integer(c.amountFen, '成本金额'), note: String(c.note || '') }
        })
        integer(costs.reduce((s: number, c: any) => s + c.amountFen, 0), '直接成本合计')
        const history = Array.isArray(session.costHistory) ? session.costHistory : []
        data.costHistory = json([...history, { revision: session.costRevision + 1, previous: session.costs, costs, confirmed: input.costsConfirmed === true, operator, at: new Date().toISOString() }])
        data.costRevision = { increment: 1 }
        data.costs = json(costs)
        data.costsConfirmed = input.costsConfirmed === true
      } else if (input.costsConfirmed !== undefined) fail('确认成本须同时提交成本明细；零成本提交空列表')
      return tx.teacherSession.update({ where: { id }, data })
    })
  }

  /** 退款流水为权威；兼容历史只落 orders.refundAmount 的成功退款，不双算。 */
  private refund(order: any) {
    const successful = order.refunds.filter((r: any) => r.status === 'SUCCESS')
    const sum = successful.reduce((s: number, r: any) => s + r.amountFen, 0)
    const legacy = !order.refunds.length && order.status === 'REFUNDED' && order.refundTime && Number(order.refundAmount) > 0 ? Number(order.refundAmount) : 0
    return {
      amountFen: Math.min(Number(order.actualPaid), Math.max(sum, legacy)),
      pending: order.refunds.some((r: any) => ['PROCESSING', 'UNKNOWN'].includes(r.status)) || (order.status === 'REFUNDING' && !successful.length),
      receipts: successful.map((r: any) => ({ id: r.id, amountFen: r.amountFen, settledAt: r.settledAt })),
    }
  }

  private async postTarget(tx: Tx, data: { businessKey: string; trainerId: string; courseId?: string; sessionId?: string; orderId?: string; kind: string; serviceMonth: string; targetFen: number; heldReason: string | null; snapshot: any }, now = new Date()) {
    const seed = { businessKey: data.businessKey, trainerId: data.trainerId, courseId: data.courseId, sessionId: data.sessionId, orderId: data.orderId, kind: data.kind, serviceMonth: data.serviceMonth, snapshot: json(data.snapshot) }
    const initial = await tx.teacherFeeItem.upsert({ where: { businessKey: data.businessKey }, create: seed, update: {} })
    await tx.$queryRaw`SELECT id FROM teacher_fee_items WHERE id = ${initial.id} FOR UPDATE`
    const item = (await tx.teacherFeeItem.findUnique({ where: { id: initial.id } }))!
    if (data.heldReason) return tx.teacherFeeItem.update({ where: { id: item.id }, data: { heldReason: data.heldReason, snapshot: json(data.snapshot) } })
    integer(data.targetFen, '累计费用', -2_000_000_000)
    const delta = integer(data.targetFen - item.amountFen, '差额费用', -2_000_000_000)
    if (!delta) return tx.teacherFeeItem.update({ where: { id: item.id }, data: { heldReason: null, snapshot: json(data.snapshot) } })
    let month = data.serviceMonth
    for (let i = 0; i < 120; i++) {
      const closed = await tx.presenceFinancePeriod.findUnique({ where: { month } })
      const batch = await tx.teacherSettlementBatch.findUnique({ where: { trainerId_month: { trainerId: data.trainerId, month } } })
      if (closed?.status !== 'CLOSED' && !batch) break
      month = month < cstMonth(now) ? cstMonth(now) : nextMonth(month)
      if (i === 119) fail('没有可用的开放结算月份')
    }
    // 与月结生成共享导师行锁，保证新流水不会被遗漏在已经生成的账单月份中。
    const course = data.courseId ? await tx.course.findUnique({ where: { id: data.courseId }, include: { venue: true } }) : null
    const snapshot = { ...data.snapshot, priorAmountFen: item.amountFen, targetAmountFen: data.targetFen, deltaFen: delta, bookingMonth: month, trainerName: (await tx.trainerProfile.findUnique({ where: { id: data.trainerId } }))?.displayName, courseName: course?.title, computedAt: now.toISOString() }
    const revision = item.revision + 1
    await tx.teacherFeeEntry.create({ data: { itemId: item.id, revision, trainerId: data.trainerId, courseId: data.courseId, orgId: course?.venue.orgId, kind: data.kind, month, serviceMonth: data.serviceMonth, amountFen: delta, dueAt: dueDate(month, data.snapshot.policy.settlementDay), snapshot: json(snapshot) } })
    return tx.teacherFeeItem.update({ where: { id: item.id }, data: { revision, amountFen: data.targetFen, heldReason: null, snapshot: json(snapshot) } })
  }

  async reconcileCourse(courseId: string, now = new Date()) {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`key\` FROM system_configs WHERE \`key\` = 'teacher_fee_defaults' FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId} FOR UPDATE`
      const sessions = await tx.teacherSession.findMany({ where: { courseId }, orderBy: { ordinal: 'asc' } })
      if (!sessions.length) return []
      for (const id of [...new Set(sessions.map(s => s.trainerId))].sort()) await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${id} FOR UPDATE`
      const course = await tx.course.findUnique({ where: { id: courseId } })
      const orders = await tx.order.findMany({ where: { courseId, orderType: 'COURSE', paymentTime: { not: null }, status: { in: [...paidStates] } }, include: { refunds: true }, orderBy: [{ paymentTime: 'asc' }, { id: 'asc' }] })
      const totals = sessions.map(() => ({ paidFen: 0, refundFen: 0, pending: false, orders: [] as any[] }))
      for (const order of orders) {
        const paid = allocateFen(Number(order.actualPaid), sessions.length)
        const refund = this.refund(order)
        const refunded = allocateFen(refund.amountFen, sessions.length)
        for (let i = 0; i < sessions.length; i++) {
          const allocation = await tx.teacherOrderAllocation.upsert({ where: { orderId_sessionId: { orderId: order.id, sessionId: sessions[i].id } }, create: { orderId: order.id, sessionId: sessions[i].id, paidFen: paid[i] }, update: {} })
          totals[i].paidFen += allocation.paidFen
          totals[i].refundFen += refunded[i]
          totals[i].pending ||= refund.pending
          totals[i].orders.push({ orderId: order.id, allocationId: allocation.id, paidFen: allocation.paidFen, refundFen: refunded[i], refunds: refund.receipts })
        }
      }
      const items = []
      for (let i = 0; i < sessions.length; i++) {
        const session = sessions[i]
        if (session.status === 'SCHEDULED' && session.endAt > now && !['CANCELLED', 'EXPIRED'].includes(course?.status || '')) continue
        const rule = session.policySnapshot as any
        const p = policy(rule.policy)
        const cancelled = session.status === 'CANCELLED' || ['CANCELLED', 'EXPIRED'].includes(course?.status || '')
        const costs = Array.isArray(session.costs) ? session.costs : []
        const directCostFen = costs.reduce((sum: number, c: any) => sum + c.amountFen, 0)
        const calculated = calculateTeachingFee(p, totals[i].paidFen - totals[i].refundFen, directCostFen, session.costsConfirmed, totals[i].pending)
        items.push(await this.postTarget(tx, { businessKey: `session:${session.id}`, trainerId: session.trainerId, courseId, sessionId: session.id, kind: p.feeMode, serviceMonth: cstMonth(session.endAt), targetFen: cancelled ? 0 : calculated.amountFen, heldReason: cancelled ? null : session.status === 'SCHEDULED' ? 'SESSION_UNCONFIRMED' : calculated.heldReason, snapshot: { ...rule, policy: p, ...totals[i], costs, directCostFen, costRevision: session.costRevision, cancelled, formula: p.feeMode === 'FIXED' ? '完成课次×锁定单价' : 'max(0,实收−成功退款−确认直接成本)×分成比例' } }, now))
      }
      return items
    }, { timeout: 60000 })
  }

  async reconcileReferral(studentUserId: string, now = new Date()) {
    const defaults = await this.settings()
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`key\` FROM system_configs WHERE \`key\` = 'teacher_fee_defaults' FOR UPDATE`
      await tx.$queryRaw`SELECT student_user_id FROM teacher_referrals WHERE student_user_id = ${studentUserId} FOR UPDATE`
      let referral = await tx.teacherReferral.findUnique({ where: { studentUserId } })
      if (!referral) return null
      await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${referral.trainerId} FOR UPDATE`
      if (!referral.firstOrderId) {
        const first = await tx.order.findFirst({ where: { userId: studentUserId, orderType: 'COURSE', actualPaid: { gt: 0 }, paymentTime: { not: null }, status: { in: [...paidStates] } }, orderBy: [{ paymentTime: 'asc' }, { id: 'asc' }] })
        if (!first?.paymentTime) return null
        // 课程讲师的规则不能覆盖推荐老师的渠道费。
        const rule = await this.resolveRule(referral.trainerId, undefined, first.paymentTime, tx)
        const snapshot = rule || { ruleId: 'initial-defaults', policy: { feeMode: 'FIXED', fixedFen: 0, shareBps: defaults.shareBps, channelBps: defaults.channelBps, settlementDay: defaults.settlementDay } }
        referral = await tx.teacherReferral.update({ where: { studentUserId }, data: { firstOrderId: first.id, firstPaidAt: first.paymentTime, policySnapshot: json(snapshot) } })
      }
      const order = await tx.order.findUnique({ where: { id: referral.firstOrderId! }, include: { refunds: true } })
      if (!order) fail('已锁定首单不存在，需人工核对；不能释放首单资格')
      const refund = this.refund(order)
      const rule = referral.policySnapshot as any
      return this.postTarget(tx, { businessKey: `referral:${studentUserId}`, trainerId: referral.trainerId, courseId: order.courseId || undefined, orderId: order.id, kind: 'CHANNEL', serviceMonth: cstMonth(referral.firstPaidAt!), targetFen: commissionFen(Number(order.actualPaid) - refund.amountFen, rule.policy.channelBps), heldReason: refund.pending ? 'REFUND_PENDING' : null, snapshot: { ...rule, studentUserId, firstOrderId: order.id, paidFen: Number(order.actualPaid), refundFen: refund.amountFen, refunds: refund.receipts, refundRecount: false, formula: '(首单实收−成功退款)×渠道费比例' } }, now)
    }, { timeout: 30000 })
  }

  async reconcileAll() {
    const courses = await this.db.teacherSession.findMany({ distinct: ['courseId'], select: { courseId: true } })
    const referrals = await this.db.teacherReferral.findMany({ select: { studentUserId: true } })
    const errors: Array<{ source: string; message: string }> = []
    for (const c of courses) try { await this.reconcileCourse(c.courseId) } catch (e) { errors.push({ source: `course:${c.courseId}`, message: (e as Error).message }) }
    for (const r of referrals) try { await this.reconcileReferral(r.studentUserId) } catch (e) { errors.push({ source: `referral:${r.studentUserId}`, message: (e as Error).message }) }
    if (errors.length) this.logger.error(`老师费用核算待处理：${JSON.stringify(errors)}`)
    return { courses: courses.length, referrals: referrals.length, errors }
  }

  async generateBatches(month: string, now = new Date(), trainerId?: string) {
    assertMonth(month)
    const rows = await this.db.teacherFeeEntry.findMany({ where: { month, ...(trainerId ? { trainerId } : {}) }, distinct: ['trainerId'], select: { trainerId: true } })
    const batches = []
    for (const row of rows) {
      const batch = await this.db.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`key\` FROM system_configs WHERE \`key\` = 'teacher_fee_defaults' FOR UPDATE`
        await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${row.trainerId} FOR UPDATE`
        const existing = await tx.teacherSettlementBatch.findUnique({ where: { trainerId_month: { trainerId: row.trainerId, month } } })
        if (existing) return existing
        if (await tx.teacherFeeItem.count({ where: { trainerId: row.trainerId, serviceMonth: { lte: month }, heldReason: { not: null } } })) return null
        const entries = await tx.teacherFeeEntry.findMany({ where: { month, trainerId: row.trainerId, batchId: null } })
        if (!entries.length || entries.some(e => e.dueAt > now)) return null
        const created = await tx.teacherSettlementBatch.create({ data: { trainerId: row.trainerId, month, amountFen: integer(entries.reduce((s, e) => s + e.amountFen, 0), '月结合计', -2_000_000_000), dueAt: new Date(Math.max(...entries.map(e => +e.dueAt))) } })
        await tx.teacherFeeEntry.updateMany({ where: { id: { in: entries.map(e => e.id) }, batchId: null }, data: { batchId: created.id } })
        return created
      })
      if (batch) batches.push(batch)
    }
    return batches
  }

  async confirmBatch(id: string, operator: string) {
    const row = await this.db.teacherSettlementBatch.findUnique({ where: { id } })
    if (!row) fail('账单不存在')
    if (row.status === 'CONFIRMED') return row
    const checked = await this.reconcileAll()
    if (checked.errors.length) fail('存在待核对费用，不能确认结算')
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`key\` FROM system_configs WHERE \`key\` = 'teacher_fee_defaults' FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${row.trainerId} FOR UPDATE`
      const current = await tx.teacherSettlementBatch.findUnique({ where: { id } })
      if (!current) fail('账单不存在')
      if (current.status === 'CONFIRMED') return current
      if (await tx.teacherFeeItem.count({ where: { trainerId: row.trainerId, heldReason: { not: null } } })) fail('存在待核对费用，不能确认结算')
      return tx.teacherSettlementBatch.update({ where: { id }, data: { status: 'CONFIRMED', confirmedAt: new Date(), confirmedBy: operator } })
    })
  }

  async adjustment(input: { itemId: string; amountFen: number; reason: string; requestId: string }, operator: string) {
    integer(input.amountFen, '调整金额', -2_000_000_000)
    if (!input.amountFen || !input.reason?.trim() || input.reason.length > 500 || !/^[a-zA-Z0-9-]{8,64}$/.test(input.requestId)) fail('请填写调整原因、非零金额及唯一请求编号')
    const item = await this.db.teacherFeeItem.findUnique({ where: { id: input.itemId } })
    if (!item) fail('原始结算项不存在')
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`key\` FROM system_configs WHERE \`key\` = 'teacher_fee_defaults' FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${item.trainerId} FOR UPDATE`
      const key = `adjustment:${input.requestId}`
      const old = await tx.teacherFeeItem.findUnique({ where: { businessKey: key } })
      if (old && (old.amountFen !== input.amountFen || old.trainerId !== item.trainerId || (old.snapshot as any).originalItemId !== item.id || (old.snapshot as any).reason !== input.reason.trim())) fail('重复请求内容不一致')
      return this.postTarget(tx, { businessKey: key, trainerId: item.trainerId, courseId: item.courseId || undefined, kind: 'ADJUSTMENT', serviceMonth: cstMonth(new Date()), targetFen: input.amountFen, heldReason: null, snapshot: { ...(item.snapshot as any), originalItemId: item.id, originalKind: (item.snapshot as any).originalKind || item.kind, reason: input.reason.trim(), operator, formula: '经授权人工差额调整' } })
    })
  }
}
