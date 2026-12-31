import { BadRequestException, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { buildOrgScope, type OrgScope } from '../../common/utils/data-scope.util'
import { PrismaService } from '../../common/prisma.service'
import { PresenceLedgerService } from './presence-ledger.service'

/**
 * 在场业务财务报表。
 *
 * 所有数字只从 presence_finance_entries 聚合，不读订单/结算业务表；
 * 业务表只由 PresenceLedgerService 生成台账时消费。
 *
 * 查询范围三种：
 * - 按月：month=yyyy-MM（默认当前月），口径与原先一致；
 * - 按日：startDate=endDate=yyyy-MM-dd；
 * - 按区间：startDate..endDate（最长 366 天）。
 * 台账每条流水都带 entryDate（财务事件发生日），按日/区间聚合按 entryDate 过滤；
 * 累计口径（期末预收、累计确认等）一律截至所选范围最后一天。
 */

const CST_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_RANGE_DAYS = 366

function currentCstMonth(): string {
  const shifted = new Date(Date.now() + CST_OFFSET_MS)
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`
}

function cstTodayDay(): Date {
  const shifted = new Date(Date.now() + CST_OFFSET_MS)
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()))
}

function shiftMonth(month: string, offset: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + offset, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function normalizeMonth(raw?: string): string {
  const now = currentCstMonth()
  if (!raw) return now
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) {
    throw new BadRequestException('月份格式应为 yyyy-MM')
  }
  if (raw > now) throw new BadRequestException('不能查询未来月份')
  return raw
}

function monthFirstDay(month: string): Date {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1))
}

function monthLastDay(month: string): Date {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0))
}

function formatDay(day: Date): string {
  return day.toISOString().slice(0, 10)
}

function monthOfDay(day: Date): string {
  return `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, '0')}`
}

function parseDay(raw: string, label: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new BadRequestException(`${label}格式应为 yyyy-MM-dd`)
  const [y, m, d] = raw.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    throw new BadRequestException(`${label}不是有效日期`)
  }
  return date
}

export type PresenceRangeMode = 'month' | 'day' | 'range'

export interface PresenceRange {
  mode: PresenceRangeMode
  startDate: string
  endDate: string
  /** 范围结束日所在月份；按月查询即所选月份 */
  month: string
  days: number
}

export interface ResolvedRange extends PresenceRange {
  start: Date
  end: Date
  startMonth: string
  endMonth: string
}

export interface PresenceQuery {
  month?: string
  startDate?: string
  endDate?: string
  orgId?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface PresenceCourseRow {
  orderId: string
  orderNo: string
  orderType: string
  category: 'COURSE' | 'MEMBER_CARD'
  name: string
  orgId: string | null
  orgName: string | null
  serviceStart: Date | null
  serviceEnd: Date | null
  periodCashFen: number
  periodRevenueFen: number
  periodReversalFen: number
  cumulativeCashFen: number
  cumulativeRevenueFen: number
  deferredFen: number
}

export interface PresenceCommunityRow {
  communityId: string
  communityName: string
  hostUserId: string | null
  hostName: string
  periodCashFen: number
  periodFeeFen: number
  periodReversalFen: number
  cumulativeCashFen: number
  cumulativeFeeFen: number
  payableFen: number
}

export interface PresenceTrainerRow {
  settlementId: string
  trainerId: string | null
  trainerName: string
  courseName: string
  orgName: string | null
  hours: number | null
  rate: number | null
  amountFen: number
  entryDate: Date
  adjusted: boolean
}

interface GroupRow {
  account: string
  eventType: string
  category: string
  teacherFeeKind?: string | null
  month?: string
  _sum: { amountFen: number | null }
}

function sumRows(rows: GroupRow[], predicate: (row: GroupRow) => boolean): number {
  return rows.reduce((acc, row) => (predicate(row) ? acc + (row._sum.amountFen ?? 0) : acc), 0)
}

export function resolvePresenceRange(query: PresenceQuery): ResolvedRange {
  const startRaw = query.startDate?.trim()
  const endRaw = query.endDate?.trim()
  if (startRaw || endRaw) {
    if (!startRaw || !endRaw) throw new BadRequestException('请同时选择开始日期和结束日期')
    const start = parseDay(startRaw, '开始日期')
    const end = parseDay(endRaw, '结束日期')
    if (start.getTime() > end.getTime()) throw new BadRequestException('开始日期不能晚于结束日期')
    if (end.getTime() > cstTodayDay().getTime()) throw new BadRequestException('不能查询未来日期')
    const days = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1
    if (days > MAX_RANGE_DAYS) {
      throw new BadRequestException(`按时间段查询最长支持 ${MAX_RANGE_DAYS} 天`)
    }
    const endMonth = monthOfDay(end)
    return {
      mode: start.getTime() === end.getTime() ? 'day' : 'range',
      startDate: formatDay(start),
      endDate: formatDay(end),
      month: endMonth,
      days,
      start,
      end,
      startMonth: monthOfDay(start),
      endMonth,
    }
  }

  const month = normalizeMonth(query.month)
  const start = monthFirstDay(month)
  const end = monthLastDay(month)
  return {
    mode: 'month',
    startDate: formatDay(start),
    endDate: formatDay(end),
    month,
    days: Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1,
    start,
    end,
    startMonth: month,
    endMonth: month,
  }
}

@Injectable()
export class PresenceReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: PresenceLedgerService,
  ) {}

  // ==================== 总览 ====================

  async dashboard(admin: any, query: PresenceQuery) {
    const range = resolvePresenceRange(query)
    await this.ledger.ensureThrough(range.endMonth)

    const scope = await buildOrgScope(this.prisma, admin)
    const orgWhere = this.orgWhere(scope, query.orgId)

    const [rangeRows, cumRows, trend, orderRows, trainerRows, period] = await Promise.all([
      this.prisma.presenceFinanceEntry.groupBy({
        by: ['account', 'eventType', 'category', 'teacherFeeKind'],
        where: { ...this.rangeWhere(range), ...orgWhere },
        _sum: { amountFen: true },
      }),
      this.prisma.presenceFinanceEntry.groupBy({
        by: ['account', 'eventType', 'category', 'teacherFeeKind'],
        where: { ...this.cumWhere(range), ...orgWhere },
        _sum: { amountFen: true },
      }),
      this.trendSeries(range, orgWhere),
      this.prisma.presenceFinanceEntry.findMany({
        where: {
          ...this.rangeWhere(range),
          account: 'CASH',
          eventType: 'CASH_IN',
          orderId: { not: null },
          ...orgWhere,
        },
        distinct: ['orderId'],
        select: { orderId: true, category: true },
      }),
      this.prisma.presenceFinanceEntry.findMany({
        where: {
          ...this.rangeWhere(range),
          account: 'TRAINER_COST',
          settlementId: { not: null },
          ...orgWhere,
        },
        distinct: ['settlementId'],
        select: { settlementId: true },
      }),
      this.prisma.presenceFinancePeriod.findUnique({ where: { month: range.endMonth } }),
    ])

    const m = rangeRows as unknown as GroupRow[]
    const c = cumRows as unknown as GroupRow[]

    const cashByCategory = (rows: GroupRow[], category: string) =>
      sumRows(rows, (r) => r.account === 'CASH' && r.category === category)
    const revenueByCategory = (rows: GroupRow[], category: string) =>
      sumRows(rows, (r) => r.account === 'REVENUE' && r.category === category)

    const cashTotal = sumRows(m, (r) => r.account === 'CASH')
    const revenueTotal = sumRows(m, (r) => r.account === 'REVENUE')
    const trainerCost = sumRows(m, (r) => r.account === 'TRAINER_COST')
    const reversal = sumRows(m, (r) => r.account === 'REVENUE' && r.eventType === 'REVERSAL')

    const communityCash = cashByCategory(m, 'COMMUNITY_FEE')
    const communityFee = revenueByCategory(m, 'COMMUNITY_FEE')
    const communityFeeReversal = sumRows(
      m,
      (r) => r.account === 'REVENUE' && r.category === 'COMMUNITY_FEE' && r.eventType === 'REVERSAL',
    )
    const communityCashCum = cashByCategory(c, 'COMMUNITY_FEE')
    const communityFeeCum = revenueByCategory(c, 'COMMUNITY_FEE')

    const deferredCourse = cashByCategory(c, 'COURSE') - revenueByCategory(c, 'COURSE')
    const deferredMemberCard =
      cashByCategory(c, 'MEMBER_CARD') - revenueByCategory(c, 'MEMBER_CARD')
    const deferredWaitlist = cashByCategory(c, 'WAITLIST')

    const countOf = (category: string) =>
      new Set(orderRows.filter((r) => r.category === category).map((r) => r.orderId)).size

    const trendMap = new Map<string, { cashFen: number; revenueFen: number; trainerFen: number }>()
    for (const row of trend.rows) {
      const item = trendMap.get(row.key) ?? { cashFen: 0, revenueFen: 0, trainerFen: 0 }
      if (row.account === 'CASH') item.cashFen += row.amountFen
      if (row.account === 'REVENUE') item.revenueFen += row.amountFen
      if (row.account === 'TRAINER_COST') item.trainerFen += row.amountFen
      trendMap.set(row.key, item)
    }

    return {
      month: range.month,
      orgId: query.orgId ?? null,
      range: this.rangeInfo(range),
      trendUnit: trend.unit,
      period: {
        status: period?.status ?? (range.endMonth < currentCstMonth() ? 'CLOSED' : 'OPEN'),
        closedAt: period?.closedAt ?? null,
        closedBy: period?.closedBy ?? null,
      },
      cash: {
        totalFen: cashTotal,
        courseFen: cashByCategory(m, 'COURSE'),
        memberCardFen: cashByCategory(m, 'MEMBER_CARD'),
        waitlistFen: cashByCategory(m, 'WAITLIST'),
        communityFen: communityCash,
      },
      revenue: {
        totalFen: revenueTotal,
        courseFen: revenueByCategory(m, 'COURSE'),
        memberCardFen: revenueByCategory(m, 'MEMBER_CARD'),
        communityFeeFen: communityFee,
        reversalFen: reversal,
      },
      deferred: {
        totalFen: deferredCourse + deferredMemberCard + deferredWaitlist,
        courseFen: deferredCourse,
        memberCardFen: deferredMemberCard,
        waitlistFen: deferredWaitlist,
      },
      community: {
        cashFen: communityCash,
        feeFen: communityFee,
        feeReversalFen: communityFeeReversal,
        payableFen: communityCashCum - communityFeeCum,
      },
      trainer: {
        costFen: trainerCost,
        settlementCount: trainerRows.length,
      },
      netIncomeFen: revenueTotal - trainerCost,
      feeBreakdown: {
        hourlyFen: sumRows(m, (r) => r.account === 'TRAINER_COST' && r.teacherFeeKind === 'HOURLY'),
        fixedFen: sumRows(m, (r) => r.account === 'TRAINER_COST' && r.teacherFeeKind === 'FIXED'),
        shareFen: sumRows(m, (r) => r.account === 'TRAINER_COST' && r.teacherFeeKind === 'SHARE'),
        channelFen: sumRows(m, (r) => r.account === 'TRAINER_COST' && r.teacherFeeKind === 'CHANNEL'),
        legacyFen: sumRows(m, (r) => r.account === 'TRAINER_COST' && !r.teacherFeeKind),
      },
      grossProfitFen: revenueTotal - trainerCost,
      orders: {
        course: countOf('COURSE'),
        memberCard: countOf('MEMBER_CARD'),
        waitlist: countOf('WAITLIST'),
        community: countOf('COMMUNITY_FEE'),
      },
      trend: trend.keys.map((key) => ({
        month: key,
        ...(trendMap.get(key) ?? { cashFen: 0, revenueFen: 0, trainerFen: 0 }),
      })),
    }
  }

  private async trendSeries(
    range: ResolvedRange,
    orgWhere: Prisma.PresenceFinanceEntryWhereInput,
  ): Promise<{
    unit: 'day' | 'month'
    keys: string[]
    rows: { key: string; account: string; amountFen: number }[]
  }> {
    if (range.mode === 'month') {
      const keys = Array.from({ length: 6 }, (_, i) => shiftMonth(range.month, -i)).reverse()
      const rows = await this.prisma.presenceFinanceEntry.groupBy({
        by: ['month', 'account'],
        where: { month: { gte: keys[0], lte: range.month }, ...orgWhere },
        _sum: { amountFen: true },
      })
      return {
        unit: 'month',
        keys,
        rows: rows.map((r) => ({ key: r.month ?? '', account: r.account, amountFen: r._sum.amountFen ?? 0 })),
      }
    }

    if (range.days <= 31) {
      const rows = await this.prisma.presenceFinanceEntry.groupBy({
        by: ['entryDate', 'account'],
        where: { ...this.rangeWhere(range), ...orgWhere },
        _sum: { amountFen: true },
      })
      const keys: string[] = []
      for (let t = range.start.getTime(); t <= range.end.getTime(); t += DAY_MS) {
        keys.push(formatDay(new Date(t)))
      }
      return {
        unit: 'day',
        keys,
        rows: rows.map((r) => ({
          key: formatDay(r.entryDate),
          account: r.account,
          amountFen: r._sum.amountFen ?? 0,
        })),
      }
    }

    const keys: string[] = []
    for (let m = range.startMonth; m <= range.endMonth; m = shiftMonth(m, 1)) keys.push(m)
    const rows = await this.prisma.presenceFinanceEntry.groupBy({
      by: ['month', 'account'],
      where: { ...this.rangeWhere(range), ...orgWhere },
      _sum: { amountFen: true },
    })
    return {
      unit: 'month',
      keys,
      rows: rows.map((r) => ({ key: r.month ?? '', account: r.account, amountFen: r._sum.amountFen ?? 0 })),
    }
  }

  // ==================== 报课 / 会员卡确认明细 ====================

  async courseRevenue(admin: any, query: PresenceQuery) {
    const { rows, range } = await this.collectCourseRows(admin, query)
    const page = Math.max(1, Number(query.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20))
    return {
      list: rows.slice((page - 1) * pageSize, page * pageSize),
      total: rows.length,
      summary: this.courseSummary(rows),
      range: this.rangeInfo(range),
    }
  }

  async collectCourseRows(
    admin: any,
    query: PresenceQuery,
  ): Promise<{ rows: PresenceCourseRow[]; range: ResolvedRange }> {
    const range = resolvePresenceRange(query)
    await this.ledger.ensureThrough(range.endMonth)
    const scope = await buildOrgScope(this.prisma, admin)
    const orgWhere = this.orgWhere(scope, query.orgId)
    const baseWhere: Prisma.PresenceFinanceEntryWhereInput = {
      ...this.rangeWhere(range),
      category: { in: ['COURSE', 'MEMBER_CARD'] },
      orderId: { not: null },
      ...orgWhere,
    }

    const periodGroups = await this.prisma.presenceFinanceEntry.groupBy({
      by: ['orderId', 'account', 'eventType'],
      where: baseWhere,
      _sum: { amountFen: true },
    })
    const ids = [
      ...new Set(periodGroups.map((g) => g.orderId).filter((id): id is string => !!id)),
    ]
    if (!ids.length) return { rows: [], range }

    const [cumGroups, snapshots] = await Promise.all([
      this.prisma.presenceFinanceEntry.groupBy({
        by: ['orderId', 'account'],
        where: { ...this.cumWhere(range), orderId: { in: ids }, ...orgWhere },
        _sum: { amountFen: true },
      }),
      this.prisma.presenceFinanceEntry.findMany({
        where: {
          ...this.rangeWhere(range),
          orderId: { in: ids },
          category: { in: ['COURSE', 'MEMBER_CARD'] },
          ...orgWhere,
        },
        select: {
          orderId: true,
          orderNo: true,
          orderType: true,
          courseName: true,
          cardName: true,
          serviceStart: true,
          serviceEnd: true,
          orgId: true,
          orgName: true,
          account: true,
          eventType: true,
          amountFen: true,
        },
      }),
    ])

    const periodMap = new Map<string, { cash: number; revenue: number; reversal: number }>()
    for (const g of periodGroups) {
      if (!g.orderId) continue
      const cur = periodMap.get(g.orderId) ?? { cash: 0, revenue: 0, reversal: 0 }
      const amount = g._sum.amountFen ?? 0
      if (g.account === 'CASH') cur.cash += amount
      if (g.account === 'REVENUE') cur.revenue += amount
      if (g.account === 'REVENUE' && g.eventType === 'REVERSAL') cur.reversal += amount
      periodMap.set(g.orderId, cur)
    }

    const cumMap = new Map<string, { cash: number; revenue: number }>()
    for (const g of cumGroups) {
      if (!g.orderId) continue
      const cur = cumMap.get(g.orderId) ?? { cash: 0, revenue: 0 }
      const amount = g._sum.amountFen ?? 0
      if (g.account === 'CASH') cur.cash += amount
      if (g.account === 'REVENUE') cur.revenue += amount
      cumMap.set(g.orderId, cur)
    }

    const snapMap = new Map<string, (typeof snapshots)[number]>()
    for (const snap of snapshots) {
      if (!snap.orderId) continue
      const prev = snapMap.get(snap.orderId)
      // 优先使用带服务期的确认流水作为展示快照
      if (!prev || (!prev.serviceStart && snap.serviceStart)) snapMap.set(snap.orderId, snap)
    }

    const rows: PresenceCourseRow[] = ids.map((id) => {
      const snap = snapMap.get(id)
      const period = periodMap.get(id) ?? { cash: 0, revenue: 0, reversal: 0 }
      const cum = cumMap.get(id) ?? { cash: 0, revenue: 0 }
      return {
        orderId: id,
        orderNo: snap?.orderNo ?? '',
        orderType: snap?.orderType ?? '',
        category: snap?.orderType === 'MEMBER_CARD' ? 'MEMBER_CARD' : 'COURSE',
        name: snap?.courseName || snap?.cardName || '—',
        orgId: snap?.orgId ?? null,
        orgName: snap?.orgName ?? null,
        serviceStart: snap?.serviceStart ?? null,
        serviceEnd: snap?.serviceEnd ?? null,
        periodCashFen: period.cash,
        periodRevenueFen: period.revenue,
        periodReversalFen: period.reversal,
        cumulativeCashFen: cum.cash,
        cumulativeRevenueFen: cum.revenue,
        deferredFen: cum.cash - cum.revenue,
      }
    })

    const keyword = (query.keyword ?? '').trim().toLowerCase()
    const filtered = keyword
      ? rows.filter(
          (r) =>
            r.orderNo.toLowerCase().includes(keyword) ||
            r.name.toLowerCase().includes(keyword) ||
            (r.orgName ?? '').toLowerCase().includes(keyword),
        )
      : rows
    filtered.sort(
      (a, b) =>
        b.periodRevenueFen - a.periodRevenueFen || b.periodCashFen - a.periodCashFen,
    )
    return { rows: filtered, range }
  }

  private courseSummary(rows: PresenceCourseRow[]) {
    return {
      periodCashFen: rows.reduce((acc, r) => acc + r.periodCashFen, 0),
      periodRevenueFen: rows.reduce((acc, r) => acc + r.periodRevenueFen, 0),
      periodReversalFen: rows.reduce((acc, r) => acc + r.periodReversalFen, 0),
      deferredFen: rows.reduce((acc, r) => acc + r.deferredFen, 0),
    }
  }

  // ==================== 社群代收 ====================

  async communityRevenue(admin: any, query: PresenceQuery) {
    const { rows, range } = await this.collectCommunityRows(admin, query)
    const page = Math.max(1, Number(query.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20))
    return {
      list: rows.slice((page - 1) * pageSize, page * pageSize),
      total: rows.length,
      summary: this.communitySummary(rows),
      range: this.rangeInfo(range),
    }
  }

  async collectCommunityRows(
    admin: any,
    query: PresenceQuery,
  ): Promise<{ rows: PresenceCommunityRow[]; range: ResolvedRange }> {
    const range = resolvePresenceRange(query)
    await this.ledger.ensureThrough(range.endMonth)
    const scope = await buildOrgScope(this.prisma, admin)
    const orgWhere = this.orgWhere(scope)
    const baseWhere: Prisma.PresenceFinanceEntryWhereInput = {
      ...this.rangeWhere(range),
      category: 'COMMUNITY_FEE',
      communityId: { not: null },
      ...orgWhere,
    }

    const periodGroups = await this.prisma.presenceFinanceEntry.groupBy({
      by: ['communityId', 'account', 'eventType'],
      where: baseWhere,
      _sum: { amountFen: true },
    })
    const ids = [
      ...new Set(periodGroups.map((g) => g.communityId).filter((id): id is string => !!id)),
    ]
    if (!ids.length) return { rows: [], range }

    const [cumGroups, snapshots] = await Promise.all([
      this.prisma.presenceFinanceEntry.groupBy({
        by: ['communityId', 'account'],
        where: { ...this.cumWhere(range), communityId: { in: ids }, ...orgWhere },
        _sum: { amountFen: true },
      }),
      this.prisma.presenceFinanceEntry.findMany({
        where: { ...this.rangeWhere(range), communityId: { in: ids }, category: 'COMMUNITY_FEE', ...orgWhere },
        select: {
          communityId: true,
          communityName: true,
          hostUserId: true,
          hostName: true,
          eventType: true,
          amountFen: true,
        },
      }),
    ])

    const periodMap = new Map<string, { cash: number; fee: number; reversal: number }>()
    for (const g of periodGroups) {
      if (!g.communityId) continue
      const cur = periodMap.get(g.communityId) ?? { cash: 0, fee: 0, reversal: 0 }
      const amount = g._sum.amountFen ?? 0
      if (g.account === 'CASH') cur.cash += amount
      if (g.account === 'REVENUE') cur.fee += amount
      if (g.account === 'REVENUE' && g.eventType === 'REVERSAL') cur.reversal += amount
      periodMap.set(g.communityId, cur)
    }

    const cumMap = new Map<string, { cash: number; fee: number }>()
    for (const g of cumGroups) {
      if (!g.communityId) continue
      const cur = cumMap.get(g.communityId) ?? { cash: 0, fee: 0 }
      const amount = g._sum.amountFen ?? 0
      if (g.account === 'CASH') cur.cash += amount
      if (g.account === 'REVENUE') cur.fee += amount
      cumMap.set(g.communityId, cur)
    }

    const snapMap = new Map<string, (typeof snapshots)[number]>()
    for (const snap of snapshots) {
      if (snap.communityId && !snapMap.has(snap.communityId)) snapMap.set(snap.communityId, snap)
    }

    const rows: PresenceCommunityRow[] = ids.map((id) => {
      const snap = snapMap.get(id)
      const period = periodMap.get(id) ?? { cash: 0, fee: 0, reversal: 0 }
      const cum = cumMap.get(id) ?? { cash: 0, fee: 0 }
      return {
        communityId: id,
        communityName: snap?.communityName ?? '—',
        hostUserId: snap?.hostUserId ?? null,
        hostName: snap?.hostName ?? '—',
        periodCashFen: period.cash,
        periodFeeFen: period.fee,
        periodReversalFen: period.reversal,
        cumulativeCashFen: cum.cash,
        cumulativeFeeFen: cum.fee,
        payableFen: cum.cash - cum.fee,
      }
    })

    const keyword = (query.keyword ?? '').trim().toLowerCase()
    const filtered = keyword
      ? rows.filter(
          (r) =>
            r.communityName.toLowerCase().includes(keyword) ||
            r.hostName.toLowerCase().includes(keyword),
        )
      : rows
    filtered.sort((a, b) => b.periodCashFen - a.periodCashFen)
    return { rows: filtered, range }
  }

  private communitySummary(rows: PresenceCommunityRow[]) {
    return {
      periodCashFen: rows.reduce((acc, r) => acc + r.periodCashFen, 0),
      periodFeeFen: rows.reduce((acc, r) => acc + r.periodFeeFen, 0),
      periodReversalFen: rows.reduce((acc, r) => acc + r.periodReversalFen, 0),
      payableFen: rows.reduce((acc, r) => acc + r.payableFen, 0),
    }
  }

  // ==================== 导师结算 ====================

  async trainerSettlements(admin: any, query: PresenceQuery) {
    const { rows, range } = await this.collectTrainerRows(admin, query)
    const page = Math.max(1, Number(query.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20))
    return {
      list: rows.slice((page - 1) * pageSize, page * pageSize),
      total: rows.length,
      summary: {
        costFen: rows.reduce((acc, r) => acc + r.amountFen, 0),
        trainerCount: new Set(rows.map((r) => r.trainerId ?? r.trainerName)).size,
        settlementCount: rows.length,
      },
      range: this.rangeInfo(range),
    }
  }

  async collectTrainerRows(
    admin: any,
    query: PresenceQuery,
  ): Promise<{ rows: PresenceTrainerRow[]; range: ResolvedRange }> {
    const range = resolvePresenceRange(query)
    await this.ledger.ensureThrough(range.endMonth)
    const scope = await buildOrgScope(this.prisma, admin)
    const orgWhere = this.orgWhere(scope, query.orgId)

    const entries = await this.prisma.presenceFinanceEntry.findMany({
      where: { ...this.rangeWhere(range), account: 'TRAINER_COST', ...orgWhere },
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
    })

    const map = new Map<
      string,
      {
        settlementId: string
        trainerId: string | null
        trainerName: string
        courseName: string
        orgName: string | null
        hours: number | null
        rate: number | null
        amountFen: number
        entryDate: Date
        adjusted: boolean
      }
    >()

    for (const e of entries) {
      const key = e.settlementId ?? e.id
      const cur = map.get(key)
      if (cur) {
        cur.amountFen += e.amountFen
        if (e.remark?.includes('调整')) cur.adjusted = true
        continue
      }
      map.set(key, {
        settlementId: key,
        trainerId: e.trainerId,
        trainerName: e.trainerName ?? '—',
        courseName: e.courseName ?? '—',
        orgName: e.orgName,
        hours: e.hours === null ? null : Number(e.hours),
        rate: e.rate === null ? null : Number(e.rate),
        amountFen: e.amountFen,
        entryDate: e.entryDate,
        adjusted: !!e.remark?.includes('调整'),
      })
    }

    const all = [...map.values()]
    const keyword = (query.keyword ?? '').trim().toLowerCase()
    const filtered = keyword
      ? all.filter(
          (r) =>
            r.trainerName.toLowerCase().includes(keyword) ||
            r.courseName.toLowerCase().includes(keyword) ||
            (r.orgName ?? '').toLowerCase().includes(keyword),
        )
      : all
    filtered.sort((a, b) => b.entryDate.getTime() - a.entryDate.getTime())
    return { rows: filtered, range }
  }

  // ==================== 关账期间 ====================

  async periods() {
    return this.ledger.listPeriods()
  }

  /** 看板组织筛选选项：只需看板权限，不再依赖 org:view */
  async orgOptions(admin: any) {
    const scope = await buildOrgScope(this.prisma, admin)
    const where: Prisma.OrganizationWhereInput = { status: 'ACTIVE', accounting: true }
    if (!scope.unrestricted) where.id = { in: scope.orgIds ?? [] }
    return this.prisma.organization.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }],
      select: { id: true, name: true, shortName: true, code: true, type: true, parentId: true },
    })
  }

  // ==================== 工具 ====================

  private rangeInfo(range: ResolvedRange): PresenceRange {
    return {
      mode: range.mode,
      startDate: range.startDate,
      endDate: range.endDate,
      month: range.month,
      days: range.days,
    }
  }

  /** 按月保持原有 month 过滤；按日/区间按 entryDate 过滤 */
  private rangeWhere(range: ResolvedRange): Prisma.PresenceFinanceEntryWhereInput {
    if (range.mode === 'month') return { month: range.month }
    return {
      month: { gte: range.startMonth, lte: range.endMonth },
      entryDate: { gte: range.start, lte: range.end },
    }
  }

  /** 累计口径：截至所选范围最后一天 */
  private cumWhere(range: ResolvedRange): Prisma.PresenceFinanceEntryWhereInput {
    if (range.mode === 'month') return { month: { lte: range.month } }
    return {
      month: { lte: range.endMonth },
      entryDate: { lte: range.end },
    }
  }

  private orgWhere(scope: OrgScope, orgId?: string): Prisma.PresenceFinanceEntryWhereInput {
    if (orgId) {
      if (!scope.includes(orgId)) return { orgId: '__out_of_scope__' }
      return { orgId }
    }
    if (scope.unrestricted) return {}
    return { orgId: { in: scope.orgIds ?? [] } }
  }
}
