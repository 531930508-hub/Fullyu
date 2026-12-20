import { Injectable, Logger } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { randomBytes } from 'crypto'
import { courseDurationHours, courseEndAt } from '@fullyu/shared'
import { PrismaService } from '../../common/prisma.service'
import { BusinessException } from '../../common/exceptions/business.exception'
import {
  DEFAULT_CHANNEL_BPS,
  DEFAULT_SHARE_BPS,
  SETTLEMENT_DAY,
  assertMonth,
  commissionFen,
  cstMonth,
  dueDate,
  hourlyFen,
  integer,
  monthRange,
  nextMonth,
  settlementMode,
  shareFen,
} from './teacher-fees.rules'

type Tx = Prisma.TransactionClient
type Operator = { id: string; name: string }
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
const paidStates = ['PAID', 'COMPLETED', 'REFUNDING', 'REFUNDED'] as const
function fail(message: string): never { throw new BusinessException(message, 4002) }
const bps = (value: unknown, fallback: number) =>
  Number.isSafeInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 10000 ? Number(value) : fallback

@Injectable()
export class TeacherFeesService {
  private readonly logger = new Logger(TeacherFeesService.name)
  constructor(private readonly db: PrismaService) {}

  async settings() {
    const row = await this.db.systemConfig.findUnique({ where: { key: 'teacher_fee_defaults' } })
    const value = (row?.value ?? {}) as any
    // 出账日已全局固定为次月 3 号，不再读取 settlementDay。
    return {
      shareBps: bps(value.shareBps, DEFAULT_SHARE_BPS),
      channelBps: bps(value.channelBps, DEFAULT_CHANNEL_BPS),
      settlementDay: SETTLEMENT_DAY,
    }
  }

  async invite(trainerId: string) {
    const trainer = await this.db.trainerProfile.findUnique({ where: { id: trainerId } })
    if (!trainer || trainer.status !== 'ACTIVE') fail('导师不存在或已停止合作')
    return this.db.teacherInvite.upsert({ where: { trainerId }, create: { trainerId, code: randomBytes(7).toString('hex').toUpperCase() }, update: {} })
  }

  /** 课程结算设置：默认按小时；可改分成。每次实际变更都留操作人与前后值。 */
  async saveCourseSettlement(
    courseId: string,
    input: { mode?: unknown; hourlyRateFen?: unknown; shareBps?: unknown },
    operator: Operator,
  ) {
    const course = await this.db.course.findUnique({ where: { id: courseId } })
    if (!course) fail('课程不存在')
    const mode = settlementMode(input.mode ?? course.settlementMode)
    const hourlyRateFen = input.hourlyRateFen === undefined || input.hourlyRateFen === null
      ? course.settlementHourlyRateFen
      : integer(input.hourlyRateFen, '时薪', 1, 10_000_000)
    const shareBps = input.shareBps === undefined || input.shareBps === null
      ? course.settlementShareBps
      : integer(input.shareBps, '分成比例', 1, 10000)
    const changed = mode !== course.settlementMode
      || hourlyRateFen !== course.settlementHourlyRateFen
      || shareBps !== course.settlementShareBps
    if (!changed) return { course, changed: false }

    const updated = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId} FOR UPDATE`
      await tx.courseSettlementChange.create({
        data: {
          courseId,
          mode,
          hourlyRateFen,
          shareBps,
          operatorId: operator.id || 'SYSTEM',
          operatorName: operator.name || '系统',
        },
      })
      return tx.course.update({
        where: { id: courseId },
        data: {
          settlementMode: mode,
          settlementHourlyRateFen: hourlyRateFen,
          settlementShareBps: shareBps,
          settlementUpdatedBy: operator.name || '系统',
        },
      })
    })
    // 设置变化后按最新口径重算；人工调整锁定过的课程会在 reconcile 中直接跳过。
    await this.reconcileCourse(courseId).catch((e) => this.logger.warn(`课程结算设置重算失败 [${courseId}] ${(e as Error).message}`))
    return { course: updated, changed: true }
  }

  async courseSettlement(courseId: string) {
    const course = await this.db.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        title: true,
        status: true,
        trainerId: true,
        totalSessions: true,
        startTime: true,
        endTime: true,
        settlementMode: true,
        settlementHourlyRateFen: true,
        settlementShareBps: true,
        settlementUpdatedBy: true,
        trainer: { select: { displayName: true } },
      },
    })
    if (!course) fail('课程不存在')
    const changes = await this.db.courseSettlementChange.findMany({ where: { courseId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100 })
    return { course, changes }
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

  private async postTarget(
    tx: Tx,
    data: {
      businessKey: string
      trainerId: string
      courseId?: string
      sessionId?: string
      orderId?: string
      kind: string
      serviceMonth: string
      targetFen: number
      heldReason: string | null
      snapshot: any
      manual?: boolean
    },
    now = new Date(),
  ) {
    const seed = { businessKey: data.businessKey, trainerId: data.trainerId, courseId: data.courseId, sessionId: data.sessionId, orderId: data.orderId, kind: data.kind, serviceMonth: data.serviceMonth, snapshot: json(data.snapshot) }
    const initial = await tx.teacherFeeItem.upsert({ where: { businessKey: data.businessKey }, create: seed, update: {} })
    // 与月结生成共享导师行锁：保证核算不会错过刚生成的账单，也不会把差额写进已确认账单。
    await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${data.trainerId} FOR UPDATE`
    await tx.$queryRaw`SELECT id FROM teacher_fee_items WHERE id = ${initial.id} FOR UPDATE`
    let item = (await tx.teacherFeeItem.findUnique({ where: { id: initial.id } }))!
    if (item.locked && !data.manual) return item

    const course = data.courseId ? await tx.course.findUnique({ where: { id: data.courseId }, include: { venue: true } }) : null
    const trainerName = (await tx.trainerProfile.findUnique({ where: { id: data.trainerId } }))?.displayName
    const writeEntry = async (kind: string, amountFen: number, month: string, batchId: string | null, snapshot: any) => {
      const revision = item.revision + 1
      await tx.teacherFeeEntry.create({
        data: {
          itemId: item.id,
          revision,
          trainerId: data.trainerId,
          courseId: data.courseId,
          orgId: course?.venue.orgId,
          kind,
          month,
          serviceMonth: data.serviceMonth,
          amountFen,
          dueAt: dueDate(month),
          batchId,
          snapshot: json(snapshot),
        },
      })
      if (batchId) await tx.teacherSettlementBatch.update({ where: { id: batchId }, data: { amountFen: { increment: amountFen } } })
      item = await tx.teacherFeeItem.update({ where: { id: item.id }, data: { revision } })
    }

    // 结算方式变化时先在旧口径下冲回，再按新口径累计，避免两种口径在入账流水中并存。
    let reversedFen = 0
    let reversalMonth = ''
    if (!data.manual && item.kind !== data.kind && item.amountFen !== 0) {
      const { month, batchId } = await this.resolveBookingMonth(tx, data.trainerId, data.serviceMonth, now)
      reversedFen = item.amountFen
      reversalMonth = month
      await writeEntry(item.kind, -reversedFen, month, batchId, {
        ...data.snapshot,
        priorAmountFen: reversedFen,
        targetAmountFen: 0,
        deltaFen: -reversedFen,
        bookingMonth: month,
        trainerName,
        courseName: course?.title,
        formula: `结算方式由 ${item.kind} 变更为 ${data.kind}，冲回原口径累计`,
        computedAt: now.toISOString(),
      })
      item = await tx.teacherFeeItem.update({ where: { id: item.id }, data: { amountFen: 0 } })
    }
    const extra = reversedFen ? { modeChangeReversedFen: reversedFen, bookingMonth: reversalMonth } : {}

    if (data.heldReason) {
      return tx.teacherFeeItem.update({
        where: { id: item.id },
        data: { kind: data.kind, heldReason: data.heldReason, snapshot: json({ ...data.snapshot, ...extra }) },
      })
    }
    integer(data.targetFen, '累计费用', -2_000_000_000)
    const delta = integer(data.targetFen - item.amountFen, '差额费用', -2_000_000_000)
    if (!delta) {
      return tx.teacherFeeItem.update({
        where: { id: item.id },
        data: { kind: data.kind, heldReason: null, snapshot: json({ ...data.snapshot, ...extra }) },
      })
    }

    const { month, batchId } = await this.resolveBookingMonth(tx, data.trainerId, data.serviceMonth, now)
    const snapshot = {
      ...data.snapshot,
      priorAmountFen: item.amountFen,
      targetAmountFen: data.targetFen,
      deltaFen: delta,
      bookingMonth: month,
      trainerName,
      courseName: course?.title,
      ...extra,
      computedAt: now.toISOString(),
    }
    await writeEntry(data.kind, delta, month, batchId, snapshot)
    return tx.teacherFeeItem.update({ where: { id: item.id }, data: { amountFen: data.targetFen, heldReason: null, kind: data.kind, snapshot: json(snapshot) } })
  }

  /** 找到可写入差额的月份：跳过已关账月份和已确认账单；未确认账单可继续吸收差额。 */
  private async resolveBookingMonth(tx: Tx, trainerId: string, serviceMonth: string, now: Date): Promise<{ month: string; batchId: string | null }> {
    let month = serviceMonth
    for (let i = 0; i < 240; i++) {
      const closed = await tx.presenceFinancePeriod.findUnique({ where: { month } })
      const batch = await tx.teacherSettlementBatch.findUnique({ where: { trainerId_month: { trainerId, month } } })
      if (closed?.status !== 'CLOSED' && (!batch || batch.status === 'READY')) return { month, batchId: batch?.id ?? null }
      month = month < cstMonth(now) ? cstMonth(now) : nextMonth(month)
    }
    fail('没有可用的开放结算月份')
  }

  /**
   * 按课程 + 业务月核算一笔（一堂课一条）。
   * - 按小时：课程单次时长 × 课程时薪（总节数只做档案参考，不参与计费）；
   * - 分成：(实收 − 成功退款 − 确认直接成本) × 分成比例，未确认成本/退款在途时挂起；
   * - 人工调整锁定过的课程不再重算。
   */
  async reconcileCourse(courseId: string, month?: string, now = new Date()): Promise<{ item?: any; skipped?: string }> {
    if (month) assertMonth(month)
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId} FOR UPDATE`
      const course = await tx.course.findUnique({ where: { id: courseId }, include: { trainer: { select: { displayName: true } } } })
      if (!course) return { skipped: 'COURSE_NOT_FOUND' }
      const endAt = courseEndAt(course)
      if (!Number.isFinite(endAt.getTime())) return { skipped: 'COURSE_END_INVALID' }
      const serviceMonth = month || cstMonth(endAt)
      if (cstMonth(endAt) !== serviceMonth) return { skipped: 'MONTH_MISMATCH' }
      const businessKey = `course-month:${courseId}:${serviceMonth}`
      const item = await tx.teacherFeeItem.findUnique({ where: { businessKey } })
      if (item?.locked) return { item, skipped: 'LOCKED' }
      const cancelled = ['CANCELLED', 'EXPIRED'].includes(course.status)
      if (!cancelled && course.status !== 'COMPLETED') return { item: item ?? undefined, skipped: course.status === 'PUBLISHED' ? 'NOT_COMPLETED' : 'NOT_ENDED' }
      if (cancelled && !item) return { skipped: 'CANCELLED' }

      const hoursPerSession = courseDurationHours(course)
      const mode = settlementMode(course.settlementMode)
      const orders = await tx.order.findMany({
        where: { courseId, orderType: 'COURSE', paymentTime: { not: null }, status: { in: [...paidStates] } },
        include: { refunds: true },
        orderBy: [{ paymentTime: 'asc' }, { id: 'asc' }],
      })
      let paidFen = 0
      let refundFen = 0
      let refundPending = false
      const orderDetails = orders.map((order) => {
        const refund = this.refund(order)
        paidFen += Number(order.actualPaid)
        refundFen += refund.amountFen
        refundPending ||= refund.pending
        return { orderId: order.id, paidFen: Number(order.actualPaid), refundFen: refund.amountFen, refunds: refund.receipts }
      })
      const netFen = Math.max(0, paidFen - refundFen)

      let targetFen = 0
      let heldReason: string | null = null
      let directCostFen = 0
      let costConfirmed = false
      let costDefaulted = false
      let costId: string | null = null
      if (cancelled) {
        targetFen = 0
      } else if (mode === 'HOURLY') {
        if (!course.settlementHourlyRateFen || course.settlementHourlyRateFen <= 0) return { item: item ?? undefined, skipped: 'RATE_MISSING' }
        if (!(hoursPerSession > 0)) return { item: item ?? undefined, skipped: 'HOURS_ZERO' }
        targetFen = hourlyFen(hoursPerSession, course.settlementHourlyRateFen)
      } else {
        const cost = await tx.courseSettlementCost.findUnique({ where: { courseId_month: { courseId, month: serviceMonth } } })
        directCostFen = cost?.amountFen ?? 0
        costConfirmed = cost?.confirmed === true
        costId = cost?.id ?? null
        // 成本未登记或未确认时按 0 计提并打标，避免因漏确认导致分成长期挂起
        costDefaulted = !costConfirmed
        if (refundPending) heldReason = 'REFUND_PENDING'
        else targetFen = shareFen(netFen, costConfirmed ? directCostFen : 0, course.settlementShareBps)
      }
      const hours = Math.round(hoursPerSession * 100) / 100
      const formula = cancelled
        ? '课程已取消，费用冲回'
        : mode === 'HOURLY'
          ? '课程单次时长 × 课程时薪'
          : 'max(0, 实收 − 成功退款 − 确认直接成本) × 分成比例'
      const snapshot = {
        courseId,
        courseName: course.title,
        trainerId: course.trainerId,
        trainerName: course.trainer.displayName,
        mode,
        serviceMonth,
        courseEndAt: endAt.toISOString(),
        totalSessions: course.totalSessions,
        hoursPerSession,
        hours,
        hourlyRateFen: course.settlementHourlyRateFen,
        shareBps: course.settlementShareBps,
        paidFen,
        refundFen,
        netFen,
        refundPending,
        directCostFen,
        costConfirmed,
        costDefaulted,
        costId,
        orders: orderDetails,
        cancelled,
        formula,
        computedAt: now.toISOString(),
      }
      const posted = await this.postTarget(tx, {
        businessKey,
        trainerId: course.trainerId,
        courseId,
        kind: mode,
        serviceMonth,
        targetFen,
        heldReason: cancelled ? null : heldReason,
        snapshot,
      }, now)
      return { item: posted }
    }, { timeout: 30000 })
  }

  /** 按业务月核算：该月结束的课程逐门重算；返回跳过的课程与原因，供后台提示。 */
  async reconcileMonth(month: string, now = new Date()) {
    assertMonth(month)
    const { start, end } = monthRange(month)
    // 跨天课程可能 endDate 在月末、实际结束在次月 0 点，所以结束日期下限放宽一天。
    const rows = await this.db.course.findMany({
      where: {
        status: { in: ['COMPLETED', 'CANCELLED', 'EXPIRED', 'PUBLISHED'] },
        endDate: { gte: new Date(start.getTime() - 36 * 3600_000), lt: end },
      },
      select: {
        id: true,
        title: true,
        status: true,
        trainerId: true,
        startDate: true,
        endDate: true,
        startTime: true,
        endTime: true,
        totalSessions: true,
        settlementMode: true,
        settlementHourlyRateFen: true,
        settlementShareBps: true,
        trainer: { select: { displayName: true } },
      },
    })
    const targets = rows.filter((course) => cstMonth(courseEndAt(course)) === month)
    const items: any[] = []
    const skipped: Array<{ courseId: string; courseName: string; trainerId: string; trainerName: string; reason: string; message?: string }> = []
    const errors: Array<{ courseId: string; message: string }> = []
    for (const course of targets) {
      try {
        const result = await this.reconcileCourse(course.id, month, now)
        if (result.item && !result.skipped) items.push(result.item)
        if (result.skipped && result.skipped !== 'NOT_ENDED') {
          skipped.push({ courseId: course.id, courseName: course.title, trainerId: course.trainerId, trainerName: course.trainer?.displayName ?? '', reason: result.skipped })
        }
      } catch (e) {
        errors.push({ courseId: course.id, message: (e as Error).message })
        this.logger.warn(`课程结算核算失败 [${course.id}] ${course.title}: ${(e as Error).message}`)
      }
    }
    return { month, items, skipped, errors }
  }

  /** 近 N 天已结束课程的对账补偿（退款/设置变化）；跨月差额按关账规则顺延。 */
  async reconcileRecent(days = 45, now = new Date()) {
    const since = new Date(now.getTime() - days * 24 * 3600_000)
    const courses = await this.db.course.findMany({ where: { status: 'COMPLETED', endDate: { gte: since } }, select: { id: true, title: true }, orderBy: { endDate: 'asc' } })
    const errors: Array<{ source: string; message: string }> = []
    for (const course of courses) {
      try { await this.reconcileCourse(course.id, undefined, now) } catch (e) { errors.push({ source: `course:${course.id}`, message: (e as Error).message }) }
    }
    return { courses: courses.length, errors }
  }

  /** 推荐渠道费：首单归因后按全局渠道费比例计提，合并进推荐老师的月度账单。 */
  async reconcileReferral(studentUserId: string, now = new Date()) {
    const defaults = await this.settings()
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT student_user_id FROM teacher_referrals WHERE student_user_id = ${studentUserId} FOR UPDATE`
      let referral = await tx.teacherReferral.findUnique({ where: { studentUserId } })
      if (!referral) return null
      await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${referral.trainerId} FOR UPDATE`
      if (!referral.firstOrderId) {
        const first = await tx.order.findFirst({ where: { userId: studentUserId, orderType: 'COURSE', actualPaid: { gt: 0 }, paymentTime: { not: null }, status: { in: [...paidStates] } }, orderBy: [{ paymentTime: 'asc' }, { id: 'asc' }] })
        if (!first?.paymentTime) return null
        // 首单锁定时落快照；之后渠道费比例不再随全局配置变化。
        const snapshot = { ruleId: 'global-defaults', policy: { channelBps: defaults.channelBps, shareBps: defaults.shareBps, settlementDay: SETTLEMENT_DAY } }
        referral = await tx.teacherReferral.update({ where: { studentUserId }, data: { firstOrderId: first.id, firstPaidAt: first.paymentTime, policySnapshot: json(snapshot) } })
      }
      const order = await tx.order.findUnique({ where: { id: referral.firstOrderId! }, include: { refunds: true } })
      if (!order) fail('已锁定首单不存在，需人工核对；不能释放首单资格')
      const refund = this.refund(order)
      const policy = ((referral.policySnapshot as any)?.policy ?? {}) as any
      const channelBps = bps(policy.channelBps, defaults.channelBps)
      return this.postTarget(tx, {
        businessKey: `referral:${studentUserId}`,
        trainerId: referral.trainerId,
        courseId: order.courseId || undefined,
        orderId: order.id,
        kind: 'CHANNEL',
        serviceMonth: cstMonth(referral.firstPaidAt!),
        targetFen: commissionFen(Number(order.actualPaid) - refund.amountFen, channelBps),
        heldReason: refund.pending ? 'REFUND_PENDING' : null,
        snapshot: {
          studentUserId,
          firstOrderId: order.id,
          channelBps,
          paidFen: Number(order.actualPaid),
          refundFen: refund.amountFen,
          refunds: refund.receipts,
          formula: '(首单实收 − 成功退款) × 渠道费比例',
        },
      }, now)
    }, { timeout: 30000 })
  }

  async reconcileReferrals(now = new Date()) {
    const referrals = await this.db.teacherReferral.findMany({ select: { studentUserId: true } })
    const errors: Array<{ source: string; message: string }> = []
    for (const referral of referrals) {
      try { await this.reconcileReferral(referral.studentUserId, now) } catch (e) { errors.push({ source: `referral:${referral.studentUserId}`, message: (e as Error).message }) }
    }
    if (errors.length) this.logger.error(`推荐渠道费核算待处理：${JSON.stringify(errors)}`)
    return { referrals: referrals.length, errors }
  }

  /** 手动出账：按所选业务月重算课程与渠道费，再按老师生成/更新未确认账单。 */
  async billMonth(month: string, trainerId?: string, now = new Date()) {
    assertMonth(month)
    const reconciled = await this.reconcileMonth(month, now)
    const referrals = await this.reconcileReferrals(now)
    const generated = await this.generateBatches(month, { now, trainerId, force: true })
    const [batches, held] = await Promise.all([
      this.db.teacherSettlementBatch.findMany({ where: { month, ...(trainerId ? { trainerId } : {}) }, orderBy: { createdAt: 'asc' } }),
      this.db.teacherFeeItem.findMany({
        where: { serviceMonth: month, heldReason: { not: null }, ...(trainerId ? { trainerId } : {}) },
        select: { id: true, trainerId: true, courseId: true, kind: true, heldReason: true, amountFen: true, snapshot: true },
      }),
    ])
    return {
      month,
      batches,
      skipped: reconciled.skipped,
      errors: [
        ...reconciled.errors.map((e) => ({ source: `course:${e.courseId}`, message: e.message })),
        ...referrals.errors,
      ],
      held,
      generated,
    }
  }

  /**
   * 按导师+入账月生成账单：只绑定该月未入账单的流水；挂起费用阻止该月出账。
   * 自动任务只生成已到期（次月3号）账单；人工出账可强制生成未到期月份。
   */
  async generateBatches(month: string, opts: { now?: Date; trainerId?: string; force?: boolean } = {}) {
    assertMonth(month)
    const now = opts.now ?? new Date()
    const rows = await this.db.teacherFeeEntry.findMany({
      where: { month, batchId: null, ...(opts.trainerId ? { trainerId: opts.trainerId } : {}) },
      distinct: ['trainerId'],
      select: { trainerId: true },
    })
    const batches: any[] = []
    const skipped: Array<{ trainerId: string; reason: string }> = []
    for (const row of rows) {
      const result = await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${row.trainerId} FOR UPDATE`
        const existing = await tx.teacherSettlementBatch.findUnique({ where: { trainerId_month: { trainerId: row.trainerId, month } } })
        if (existing) {
          if (existing.status !== 'READY') return { existing }
          // 已生成但未确认的账单可继续吸收补录流水，保证重新出账时金额同步。
          const stragglers = await tx.teacherFeeEntry.findMany({ where: { month, trainerId: row.trainerId, batchId: null } })
          if (!stragglers.length) return { existing }
          await tx.teacherFeeEntry.updateMany({ where: { id: { in: stragglers.map((entry) => entry.id) }, batchId: null }, data: { batchId: existing.id } })
          const updated = await tx.teacherSettlementBatch.update({ where: { id: existing.id }, data: { amountFen: { increment: integer(stragglers.reduce((sum, entry) => sum + entry.amountFen, 0), '补录差额', -2_000_000_000) } } })
          return { batch: updated }
        }
        if (await tx.teacherFeeItem.count({ where: { trainerId: row.trainerId, serviceMonth: month, heldReason: { not: null } } })) return { skipped: 'HELD_ITEMS' }
        const entries = await tx.teacherFeeEntry.findMany({ where: { month, trainerId: row.trainerId, batchId: null } })
        if (!entries.length) return { skipped: 'NO_ENTRIES' }
        if (!opts.force && entries.some((entry) => entry.dueAt > now)) return { skipped: 'NOT_DUE' }
        const created = await tx.teacherSettlementBatch.create({
          data: {
            trainerId: row.trainerId,
            month,
            amountFen: integer(entries.reduce((sum, entry) => sum + entry.amountFen, 0), '月结合计', -2_000_000_000),
            dueAt: new Date(Math.max(...entries.map((entry) => +entry.dueAt))),
          },
        })
        await tx.teacherFeeEntry.updateMany({ where: { id: { in: entries.map((entry) => entry.id) }, batchId: null }, data: { batchId: created.id } })
        return { batch: created }
      })
      if (result.batch) batches.push(result.batch)
      else if (result.existing) batches.push(result.existing)
      else if (result.skipped) skipped.push({ trainerId: row.trainerId, reason: result.skipped })
    }
    return { batches, skipped }
  }

  async confirmBatch(id: string, operator: string) {
    const row = await this.db.teacherSettlementBatch.findUnique({ where: { id } })
    if (!row) fail('账单不存在')
    if (row.status === 'CONFIRMED') return row
    const checked = await this.reconcileMonth(row.month)
    if (checked.errors.length) fail('存在核算失败的课程，不能确认结算')
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${row.trainerId} FOR UPDATE`
      const current = await tx.teacherSettlementBatch.findUnique({ where: { id } })
      if (!current) fail('账单不存在')
      if (current.status === 'CONFIRMED') return current
      if (await tx.teacherFeeItem.count({ where: { trainerId: row.trainerId, serviceMonth: row.month, heldReason: { not: null } } })) fail('存在待核对费用，不能确认结算')
      const entries = await tx.teacherFeeEntry.findMany({ where: { batchId: id }, select: { amountFen: true } })
      const sum = entries.reduce((total, entry) => total + entry.amountFen, 0)
      if (!entries.length || sum !== current.amountFen) fail('账单金额与流水不一致，请重新出账')
      return tx.teacherSettlementBatch.update({ where: { id }, data: { status: 'CONFIRMED', confirmedAt: new Date(), confirmedBy: operator } })
    })
  }

  /** 人工调整课程结算：设为最终金额并锁定，此后不再按课程设置重算。 */
  async adjustment(input: { itemId: string; amountFen: number; reason: string; requestId: string }, operator: string) {
    integer(input.amountFen, '调整金额', -2_000_000_000)
    if (!input.amountFen || !input.reason?.trim() || input.reason.length > 500 || !/^[a-zA-Z0-9-]{8,64}$/.test(input.requestId)) fail('请填写调整原因、非零金额及唯一请求编号')
    const item = await this.db.teacherFeeItem.findUnique({ where: { id: input.itemId } })
    if (!item) fail('原始结算项不存在')
    if (!item.courseId || !['HOURLY', 'SHARE'].includes(item.kind)) fail('仅支持调整课程结算项')
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM trainer_profiles WHERE id = ${item.trainerId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM teacher_fee_items WHERE id = ${item.id} FOR UPDATE`
      const current = (await tx.teacherFeeItem.findUnique({ where: { id: item.id } }))!
      const previous = (current.snapshot as any)?.manualAdjustment
      if (previous?.requestId === input.requestId) {
        if (previous.amountFen !== input.amountFen || previous.reason !== input.reason.trim()) fail('重复请求内容不一致')
        return current
      }
      const now = new Date()
      await tx.teacherFeeItem.update({ where: { id: current.id }, data: { locked: true, lockedAt: now, lockedBy: operator } })
      return this.postTarget(tx, {
        businessKey: current.businessKey,
        trainerId: current.trainerId,
        courseId: current.courseId || undefined,
        kind: current.kind,
        serviceMonth: current.serviceMonth,
        targetFen: input.amountFen,
        heldReason: null,
        manual: true,
        snapshot: {
          ...(current.snapshot as any),
          manualAdjustment: { amountFen: input.amountFen, reason: input.reason.trim(), requestId: input.requestId, operator, at: now.toISOString() },
          formula: '人工调整（锁定，不再自动重算）',
        },
      }, now)
    })
  }

  /** 课程按月直接成本（分成口径）；保存后可确认，未确认时分成挂起。 */
  async saveCourseCost(input: { courseId: string; month: string; items: unknown; confirmed?: boolean }, operator: Operator) {
    assertMonth(input.month)
    const course = await this.db.course.findUnique({ where: { id: input.courseId }, select: { id: true } })
    if (!course) fail('课程不存在')
    if (!Array.isArray(input.items) || input.items.length > 100) fail('直接成本格式无效')
    const items = input.items.map((raw: any) => {
      if (typeof raw?.name !== 'string' || !raw.name.trim() || raw.name.length > 60 || String(raw.note || '').length > 500) fail('请填写有效的成本名称与说明')
      return { name: raw.name.trim(), amountFen: integer(raw.amountFen, '成本金额'), note: String(raw.note || '') }
    })
    const amountFen = integer(items.reduce((sum: number, item: any) => sum + item.amountFen, 0), '直接成本合计')
    const confirmed = input.confirmed === true
    const cost = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM courses WHERE id = ${input.courseId} FOR UPDATE`
      const existing = await tx.courseSettlementCost.findUnique({ where: { courseId_month: { courseId: input.courseId, month: input.month } } })
      const history = Array.isArray(existing?.history) ? (existing!.history as any[]) : []
      history.push({ at: new Date().toISOString(), by: operator.name || '系统', items: existing?.items ?? [], amountFen: existing?.amountFen ?? 0, confirmed: existing?.confirmed ?? false })
      return tx.courseSettlementCost.upsert({
        where: { courseId_month: { courseId: input.courseId, month: input.month } },
        create: { courseId: input.courseId, month: input.month, items: json(items), amountFen, confirmed, updatedBy: operator.name || '系统' },
        update: { items: json(items), amountFen, confirmed, updatedBy: operator.name || '系统', history: json(history.slice(-50)) },
      })
    })
    const reconciled = await this.reconcileCourse(input.courseId, input.month).catch((e) => ({ skipped: 'ERROR', message: (e as Error).message }))
    return { cost, reconciled }
  }

  /** 结算管理页数据：账单、应计明细、成本与未出账原因一次返回。 */
  async overview(month: string, query: { trainerId?: string; courseId?: string } = {}) {
    assertMonth(month)
    const { start, end } = monthRange(month)
    const trainerFilter = query.trainerId ? { trainerId: query.trainerId } : {}
    const courseFilter = query.courseId ? { courseId: query.courseId } : {}
    const [settings, trainers, itemRows, entryRows, batches, costs, referrals, courseRows] = await Promise.all([
      this.settings(),
      this.db.trainerProfile.findMany({ select: { id: true, displayName: true, status: true }, orderBy: { displayName: 'asc' } }),
      this.db.teacherFeeItem.findMany({ where: { serviceMonth: month, ...trainerFilter, ...courseFilter }, orderBy: [{ trainerId: 'asc' }, { updatedAt: 'desc' }], take: 500 }),
      this.db.teacherFeeEntry.findMany({ where: { month, ...trainerFilter, ...courseFilter }, orderBy: { createdAt: 'desc' }, take: 1000 }),
      this.db.teacherSettlementBatch.findMany({ where: { month, ...trainerFilter }, orderBy: { createdAt: 'asc' }, take: 200 }),
      this.db.courseSettlementCost.findMany({ where: { month, ...courseFilter }, take: 500 }),
      this.db.teacherReferral.findMany({ where: query.trainerId ? { trainerId: query.trainerId } : {}, orderBy: { registeredAt: 'desc' }, take: 200 }),
      this.db.course.findMany({
        where: { endDate: { gte: new Date(start.getTime() - 36 * 3600_000), lt: end } },
        select: {
          id: true,
          title: true,
          status: true,
          startDate: true,
          endDate: true,
          startTime: true,
          endTime: true,
          trainerId: true,
          totalSessions: true,
          settlementMode: true,
          settlementHourlyRateFen: true,
          settlementShareBps: true,
          trainer: { select: { displayName: true } },
        },
      }),
    ])
    const courses = courseRows.filter((course) => cstMonth(courseEndAt(course)) === month && (!query.courseId || course.id === query.courseId))
    const itemViews = itemRows.map((item) => {
      const snapshot = (item.snapshot ?? {}) as any
      return {
        id: item.id,
        businessKey: item.businessKey,
        trainerId: item.trainerId,
        courseId: item.courseId,
        kind: item.kind,
        serviceMonth: item.serviceMonth,
        amountFen: item.amountFen,
        revision: item.revision,
        heldReason: item.heldReason,
        locked: item.locked,
        lockedBy: item.lockedBy,
        updatedAt: item.updatedAt,
        courseName: snapshot.courseName ?? '',
        trainerName: snapshot.trainerName ?? '',
        mode: snapshot.mode ?? item.kind,
        hours: snapshot.hours ?? null,
        hoursPerSession: snapshot.hoursPerSession ?? null,
        totalSessions: snapshot.totalSessions ?? null,
        hourlyRateFen: snapshot.hourlyRateFen ?? null,
        shareBps: snapshot.shareBps ?? null,
        paidFen: snapshot.paidFen ?? null,
        refundFen: snapshot.refundFen ?? null,
        netFen: snapshot.netFen ?? null,
        directCostFen: snapshot.directCostFen ?? null,
        costConfirmed: snapshot.costConfirmed ?? null,
        costDefaulted: snapshot.costDefaulted ?? null,
        formula: snapshot.formula ?? '',
        bookingMonth: snapshot.bookingMonth ?? null,
        manualAdjustment: snapshot.manualAdjustment ?? null,
        computedAt: snapshot.computedAt ?? null,
      }
    })
    const entryViews = entryRows.map((entry) => {
      const snapshot = (entry.snapshot ?? {}) as any
      return {
        id: entry.id,
        itemId: entry.itemId,
        batchId: entry.batchId,
        trainerId: entry.trainerId,
        courseId: entry.courseId,
        kind: entry.kind,
        month: entry.month,
        serviceMonth: entry.serviceMonth,
        amountFen: entry.amountFen,
        dueAt: entry.dueAt,
        courseName: snapshot.courseName ?? '',
        trainerName: snapshot.trainerName ?? '',
      }
    })
    const billedCourseIds = new Set(itemViews.map((item) => item.courseId).filter(Boolean))
    const pendingCourses = courses.filter((course) => !billedCourseIds.has(course.id))
    const unbilled = pendingCourses
      .filter((course) => course.status !== 'CANCELLED' && course.status !== 'EXPIRED')
      .map((course) => {
        let reason = 'PENDING'
        if (course.status !== 'COMPLETED') reason = course.status === 'PUBLISHED' ? 'NOT_COMPLETED' : 'NOT_ENDED'
        else if (course.settlementMode === 'HOURLY' && !(course.settlementHourlyRateFen && course.settlementHourlyRateFen > 0)) reason = 'RATE_MISSING'
        else if (!(courseDurationHours(course) > 0)) reason = 'HOURS_ZERO'
        return {
          courseId: course.id,
          courseName: course.title,
          status: course.status,
          trainerId: course.trainerId,
          trainerName: course.trainer?.displayName ?? '',
          startDate: course.startDate,
          mode: course.settlementMode,
          hourlyRateFen: course.settlementHourlyRateFen,
          shareBps: course.settlementShareBps,
          reason,
        }
      })
    const courseViews = courses.map((course) => ({
      id: course.id,
      title: course.title,
      status: course.status,
      startDate: course.startDate,
      endDate: course.endDate,
      trainerId: course.trainerId,
      trainerName: course.trainer?.displayName ?? '',
      totalSessions: course.totalSessions,
      settlementMode: course.settlementMode,
      settlementHourlyRateFen: course.settlementHourlyRateFen,
      settlementShareBps: course.settlementShareBps,
    }))
    const held = itemViews.filter((item) => item.heldReason)
    return {
      month,
      settings,
      trainers,
      courses: courseViews,
      items: itemViews,
      entries: entryViews,
      batches,
      costs,
      referrals,
      unbilled,
      summary: {
        itemTotalFen: itemViews.reduce((sum, item) => sum + item.amountFen, 0),
        batchedFen: batches.reduce((sum, batch) => sum + batch.amountFen, 0),
        heldCount: held.length,
        unbilledCount: unbilled.length,
        lockedCount: itemViews.filter((item) => item.locked).length,
      },
      pageSize: 500,
    }
  }
}