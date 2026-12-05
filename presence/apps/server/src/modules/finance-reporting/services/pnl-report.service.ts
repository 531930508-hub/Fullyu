import { BadRequestException, Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import type { PnlLine, ReportGap, ReportPayload, ReportSourceRef, ReportValue } from '../types/report.types'
import { ReportPeriodService } from './report-period.service'
import { ReportSourceService } from './report-source.service'

export const PNL_LINE_ORDER = [
  'REVENUE',
  'OTHER_REVENUE',
  'COST',
  'OTHER_COST',
  'TAX_SURCHARGES',
  'GROSS_PROFIT',
  'LABOR',
  'PROMOTION',
  'COMMISSION',
  'RENT',
  'PROPERTY',
  'CONSUMABLES',
  'OTHER_SELLING_EXPENSE',
  'MANAGEMENT_EXPENSE',
  'FINANCE_EXPENSE',
  'OPERATING_PROFIT',
  'NON_OPERATING',
  'INCOME_TAX',
  'HQ_ALLOCATION',
  'AFTER_ALLOCATION_CONTRIBUTION',
] as const

type PnlLineKey = (typeof PNL_LINE_ORDER)[number]

const LINE_LABELS: Record<PnlLineKey, string> = {
  REVENUE: '营业收入',
  OTHER_REVENUE: '其他业务收入',
  COST: '营业成本',
  OTHER_COST: '其他业务成本',
  TAX_SURCHARGES: '税金及附加',
  GROSS_PROFIT: '毛利',
  LABOR: '劳务 / 人工',
  PROMOTION: '推广费',
  COMMISSION: '平台佣金',
  RENT: '房租',
  PROPERTY: '物业',
  CONSUMABLES: '耗材',
  OTHER_SELLING_EXPENSE: '其他销售费用',
  MANAGEMENT_EXPENSE: '管理费用',
  FINANCE_EXPENSE: '财务费用',
  OPERATING_PROFIT: '经营利润',
  NON_OPERATING: '营业外收支',
  INCOME_TAX: '所得税',
  HQ_ALLOCATION: '总部管理分摊',
  AFTER_ALLOCATION_CONTRIBUTION: '分摊后贡献',
}

const REVENUE_KEYS = new Set<PnlLineKey>(['REVENUE', 'OTHER_REVENUE'])
const HQ_ENTITY = 'FY'
const EPSILON = 0.005

interface Bucket {
  actual: number
  actualCount: number
  allocated: number
  allocatedCount: number
}

function emptyBucket(): Bucket {
  return { actual: 0, actualCount: 0, allocated: 0, allocatedCount: 0 }
}

@Injectable()
export class PnlReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly periods: ReportPeriodService,
    private readonly sources: ReportSourceService,
  ) {}

  async build(input: {
    period?: string
    entityCode?: string
    legacyRevenue?: number
  }): Promise<
    ReportPayload<{
      entityCode: string | null
      lines: PnlLine[]
      pending: {
        receipts: number
        orders: number
        byChannel: Array<{ channel: string; netAmount: number; orderCount: number }>
      }
      effectiveLabor: number
      laborGlDiff: number
      bridges?: Record<string, unknown>
    }>
  > {
    const period = await this.periods.resolve(input.period)
    const entityCode = input.entityCode?.trim() || null
    const [vouchers, reimbursements, operating, labor, lineMaps, eliminations] = await Promise.all([
      this.sources.loadVouchers(period.months),
      this.sources.loadReimbursements(period.months),
      this.sources.loadOperating(period.months),
      this.sources.loadLabor(period.months),
      this.prisma.fgReportLineMap.findMany({
        where: {
          reportType: 'PNL',
          active: true,
          scope: { in: entityCode ? ['ALL', entityCode] : ['ALL'] },
        },
      }),
      this.prisma.fgIntercompanyElimination.findMany({
        where: { period: { in: period.months } },
      }),
    ])

    const scopedVouchers = entityCode
      ? vouchers.filter((voucher) => voucher.entityCode === entityCode)
      : vouchers
    const scopedReimbursements = reimbursements.filter((row) => {
      const code = row.attributionEntityCode || row.payerCode
      return entityCode ? code === entityCode : true
    })
    const scopedOperating = entityCode
      ? operating.filter((row) => row.entityCode === entityCode)
      : operating
    const scopedLabor = entityCode ? labor.filter((row) => row.entityCode === entityCode) : labor
    const globalLabor = labor.reduce((sum, row) => sum + row.pretaxAmount, 0)

    const buckets = new Map<PnlLineKey, Bucket>()
    for (const key of PNL_LINE_ORDER) buckets.set(key, emptyBucket())
    const add = (key: PnlLineKey, side: 'actual' | 'allocated', amount: number) => {
      const bucket = buckets.get(key)!
      bucket[side] += amount
      if (side === 'actual') bucket.actualCount += 1
      else bucket.allocatedCount += 1
    }

    const gaps: ReportGap[] = []
    const sources: ReportSourceRef[] = []
    let hasDepreciation = false

    for (const voucher of scopedVouchers) {
      sources.push({
        type: 'VOUCHER',
        id: voucher.id,
        label: `${voucher.voucherNo} ${voucher.entityCode} ${voucher.period}`,
      })
      for (const entry of voucher.entries) {
        if (/折旧|摊销/.test(entry.accountName)) hasDepreciation = true
        const key = this.lineForAccount(entry.accountCode, lineMaps)
        if (!key) {
          gaps.push({
            key: 'PNL_UNMAPPED_ACCOUNT',
            label: `凭证科目未映射：${entry.accountCode}`,
            status: 'WARNING',
            reason: '该科目没有报表行映射，金额未进入管理损益，请补 FgReportLineMap。',
          })
          continue
        }
        const signed = REVENUE_KEYS.has(key) ? entry.credit - entry.debit : entry.debit - entry.credit
        if (Math.abs(signed) > EPSILON) add(key, 'actual', signed)
      }
    }

    const nonR09Entities = new Set(
      scopedVouchers.filter((voucher) => voucher.sourceType !== 'R09').map((voucher) => voucher.entityCode),
    )
    const blockingUnlinked: Array<{ id: string; amount: number }> = []
    const potentialDuplicates: Array<{ id: string; amount: number }> = []
    const unmappedReimbursements: Array<{ id: string; amount: number; accountCode: string }> = []

    for (const row of scopedReimbursements) {
      if (row.voucherStatus !== 'NONE') continue
      const accountCode = row.accountOverride || row.accountSuggested || ''
      if (accountCode.startsWith('6601.10') || accountCode.startsWith('6601.02')) {
        potentialDuplicates.push({ id: row.id, amount: row.amountAbs })
        continue
      }
      const entity = row.attributionEntityCode || row.payerCode
      if (!entity) {
        unmappedReimbursements.push({ id: row.id, amount: row.amountAbs, accountCode })
        continue
      }
      if (nonR09Entities.has(entity)) {
        blockingUnlinked.push({ id: row.id, amount: row.amountAbs })
        continue
      }
      const key = this.lineForAccount(accountCode, lineMaps) || 'MANAGEMENT_EXPENSE'
      add(key, 'actual', row.amountAbs)
      sources.push({
        type: 'REIMBURSEMENT',
        id: row.id,
        label: `${row.sourceNo} ${row.item.slice(0, 40)}`,
      })
    }

    if (blockingUnlinked.length) {
      gaps.push({
        key: 'REIMB_VOUCHER_LINK_MISSING',
        label: '报销与正式凭证关系未确认',
        status: 'BLOCKING',
        amount: this.sum(blockingUnlinked),
        count: blockingUnlinked.length,
        reason: '该主体期间已有非 R-09 正式凭证；未关联报销先暂停计入，避免重复。',
      })
    }
    if (potentialDuplicates.length) {
      gaps.push({
        key: 'POTENTIAL_DUPLICATE_R09',
        label: '疑似与平台凭证重复的报销',
        status: 'BLOCKING',
        amount: this.sum(potentialDuplicates),
        count: potentialDuplicates.length,
        reason: '未关联报销的科目为佣金或推广费，可能已在 R-09 平台凭证中；默认不进入报销管理层。',
      })
    }
    if (unmappedReimbursements.length) {
      gaps.push({
        key: 'REIMB_UNALLOCATED',
        label: '未归属主体的报销',
        status: 'WARNING',
        amount: this.sum(unmappedReimbursements),
        count: unmappedReimbursements.length,
        reason: '报销缺少归属主体，未进入当前主体损益，需人工归属。',
      })
    }

    for (const row of scopedLabor) {
      add('LABOR', 'allocated', row.pretaxAmount)
      sources.push({
        type: 'QINGLIAO_LABOR',
        id: row.id,
        label: `${row.period} ${row.storeName || '未归属'} ${row.therapist}`,
      })
    }

    const pendingReceipts = scopedOperating.reduce((sum, row) => sum + row.netAmount, 0)
    const pendingOrders = scopedOperating.reduce((sum, row) => sum + row.orderCount, 0)
    const channelMap = new Map<string, { netAmount: number; orderCount: number }>()
    for (const row of scopedOperating) {
      const item = channelMap.get(row.channel) || { netAmount: 0, orderCount: 0 }
      item.netAmount += row.netAmount
      item.orderCount += row.orderCount
      channelMap.set(row.channel, item)
    }
    if (pendingReceipts || pendingOrders) {
      gaps.push({
        key: 'QINGLIAO_REVENUE_PENDING',
        label: '轻疗实收待确认收入',
        status: 'WARNING',
        amount: pendingReceipts,
        count: pendingOrders,
        reason: '轻疗实收仅列待确认收入，未做履约确认，不并入营业收入。',
      })
      sources.push({
        type: 'QINGLIAO_OPERATING',
        id: scopedOperating[0].importBatchId,
        label: `轻疗经营数据 ${scopedOperating.length} 行`,
      })
    }

    const appliedEliminations = eliminations.filter(
      (row) =>
        row.status === 'CONFIRMED' &&
        (!entityCode || row.fromEntityCode === entityCode || row.toEntityCode === entityCode),
    )
    let hqAllocation = 0
    for (const row of appliedEliminations) {
      const amount = Number(row.amount)
      if (row.lineKey === 'HQ_ALLOCATION') {
        hqAllocation += row.toEntityCode === entityCode || !entityCode ? amount : -amount
        continue
      }
      if ((PNL_LINE_ORDER as readonly string[]).includes(row.lineKey)) {
        const bucket = buckets.get(row.lineKey as PnlLineKey)!
        bucket.actual -= amount
      }
    }
    const proposedEliminations = eliminations.filter((row) => row.status !== 'CONFIRMED')
    if (proposedEliminations.length) {
      gaps.push({
        key: 'INTERCOMPANY_ELIMINATION_UNCONFIRMED',
        label: '公司间抵销未确认',
        status: 'WARNING',
        count: proposedEliminations.length,
        reason: '只有已确认的公司间抵销才进入报表，未确认项目未抵销。',
      })
    }

    const actualLabor = buckets.get('LABOR')!.actual
    const allocatedLabor = buckets.get('LABOR')!.allocated
    const effectiveLabor =
      entityCode === HQ_ENTITY
        ? actualLabor - globalLabor
        : entityCode
          ? allocatedLabor || actualLabor
          : actualLabor
    const laborGlDiff = this.round2(actualLabor - globalLabor)

    const revenue = this.round2(buckets.get('REVENUE')!.actual)
    const otherRevenue = this.round2(buckets.get('OTHER_REVENUE')!.actual)
    const cost = this.round2(buckets.get('COST')!.actual)
    const otherCost = this.round2(buckets.get('OTHER_COST')!.actual)
    const taxSurcharges = this.round2(buckets.get('TAX_SURCHARGES')!.actual)
    const grossProfit = this.round2(revenue + otherRevenue - cost - otherCost - taxSurcharges)

    const laborMissing = buckets.get('LABOR')!.actualCount + buckets.get('LABOR')!.allocatedCount === 0
    const rentMissing = buckets.get('RENT')!.actualCount === 0
    const depreciationMissing = !hasDepreciation
    if (laborMissing) {
      gaps.push({
        key: 'LABOR_MISSING',
        label: '劳务 / 人工数据缺失',
        status: 'MISSING',
        reason: '本期没有正式凭证人工行，也没有轻疗劳务明细，经营利润不完整。',
      })
    }
    if (rentMissing) {
      gaps.push({
        key: 'RENT_MISSING',
        label: '房租数据缺失',
        status: 'MISSING',
        reason: '本期没有房租类凭证，经营利润不完整。',
      })
    }
    if (depreciationMissing) {
      gaps.push({
        key: 'DEPRECIATION_MISSING',
        label: '折旧与摊销缺失',
        status: 'MISSING',
        reason: '固定资产与长期待摊台账未接入，本期损益不含折旧摊销。',
      })
    }

    const operatingProfitRaw = this.round2(
      grossProfit -
        effectiveLabor -
        buckets.get('PROMOTION')!.actual -
        buckets.get('COMMISSION')!.actual -
        buckets.get('RENT')!.actual -
        buckets.get('PROPERTY')!.actual -
        buckets.get('CONSUMABLES')!.actual -
        buckets.get('OTHER_SELLING_EXPENSE')!.actual -
        buckets.get('MANAGEMENT_EXPENSE')!.actual -
        buckets.get('FINANCE_EXPENSE')!.actual,
    )
    const operatingProfitMissing = laborMissing || rentMissing || depreciationMissing
    const operatingProfit = operatingProfitMissing ? null : operatingProfitRaw
    const afterAllocation =
      operatingProfit === null ? null : this.round2(operatingProfit - hqAllocation)

    const lines: PnlLine[] = PNL_LINE_ORDER.map((key) => {
      if (key === 'GROSS_PROFIT') {
        return this.line(key, grossProfit, true)
      }
      if (key === 'OPERATING_PROFIT') {
        return {
          key,
          label: LINE_LABELS[key],
          actual: {
            amount: operatingProfit,
            status: operatingProfitMissing ? 'MISSING' : 'ACTUAL',
            source: operatingProfitMissing ? '关键数据缺失，不显示净利润' : undefined,
          },
          allocated: { amount: 0, status: 'PENDING' },
          pending: { amount: null, status: 'PENDING' },
        }
      }
      if (key === 'HQ_ALLOCATION') {
        return {
          key,
          label: LINE_LABELS[key],
          actual: {
            amount: this.round2(hqAllocation),
            status: appliedEliminations.some((row) => row.lineKey === 'HQ_ALLOCATION') ? 'ACTUAL' : 'PENDING',
          },
          allocated: { amount: 0, status: 'PENDING' },
          pending: { amount: null, status: 'PENDING' },
        }
      }
      if (key === 'AFTER_ALLOCATION_CONTRIBUTION') {
        return {
          key,
          label: LINE_LABELS[key],
          actual: {
            amount: afterAllocation,
            status: afterAllocation === null ? 'MISSING' : 'ACTUAL',
          },
          allocated: { amount: 0, status: 'PENDING' },
          pending: { amount: null, status: 'PENDING' },
        }
      }
      const bucket = buckets.get(key)!
      if (key === 'LABOR') {
        const actualValue: ReportValue = {
          amount: this.round2(bucket.actual),
          status: bucket.actualCount ? 'ACTUAL' : 'MISSING',
        }
        const allocatedValue: ReportValue = {
          amount: this.round2(bucket.allocated),
          status: bucket.allocatedCount ? 'ALLOCATED' : 'PENDING',
        }
        return {
          key,
          label: LINE_LABELS[key],
          actual: entityCode === HQ_ENTITY ? { ...actualValue, amount: this.round2(effectiveLabor) } : actualValue,
          allocated: allocatedValue,
          pending: { amount: null, status: 'PENDING' },
        }
      }
      if (key === 'REVENUE') {
        return {
          key,
          label: LINE_LABELS[key],
          actual: { amount: revenue, status: bucket.actualCount ? 'ACTUAL' : 'MISSING' },
          allocated: { amount: 0, status: 'PENDING' },
          pending: { amount: this.round2(pendingReceipts), status: 'PENDING' },
        }
      }
      return this.line(key, this.round2(bucket.actual), bucket.actualCount > 0)
    })

    const data: {
      entityCode: string | null
      lines: PnlLine[]
      pending: {
        receipts: number
        orders: number
        byChannel: Array<{ channel: string; netAmount: number; orderCount: number }>
      }
      effectiveLabor: number
      laborGlDiff: number
      bridges?: Record<string, unknown>
    } = {
      entityCode,
      lines,
      pending: {
        receipts: this.round2(pendingReceipts),
        orders: pendingOrders,
        byChannel: [...channelMap.entries()]
          .map(([channel, value]) => ({ channel, ...value }))
          .sort((a, b) => b.netAmount - a.netAmount),
      },
      effectiveLabor: this.round2(effectiveLabor),
      laborGlDiff,
    }

    if (typeof input.legacyRevenue === 'number') {
      data.bridges = {
        oldWorkbookRevenue: this.round2(input.legacyRevenue),
        currentPendingReceipts: this.round2(pendingReceipts),
        currentRecognizedRevenue: revenue,
        difference: this.round2(input.legacyRevenue - pendingReceipts),
        explanation:
          '旧表为含税/渠道估算口径，当前轻疗实收尚未确认收入；差异进入桥接，不强制调平。',
      }
    }

    return {
      reportType: 'PNL',
      period,
      scopeKey: entityCode || 'GROUP',
      generatedAt: new Date().toISOString(),
      data,
      gaps,
      sources: sources.slice(0, 200),
    }
  }

  async detail(input: {
    period?: string
    entityCode?: string
    lineKey?: string
    page?: number
    pageSize?: number
  }): Promise<{
    lineKey: PnlLineKey
    label: string
    total: number
    page: number
    pageSize: number
    items: Array<{
      sourceType: 'VOUCHER' | 'REIMBURSEMENT' | 'QINGLIAO_LABOR'
      documentNo: string
      date: string
      entityCode: string | null
      storeName: string | null
      accountCode: string
      accountName: string
      summary: string
      debit: number
      credit: number
      reportAmount: number
      sourceFile: string | null
      importBatchId: string | null
    }>
  }> {
    const lineKey = input.lineKey as PnlLineKey
    if (!lineKey || !PNL_LINE_ORDER.includes(lineKey)) {
      throw new BadRequestException(`报表行无效：${input.lineKey || '空'}`)
    }
    const period = await this.periods.resolve(input.period)
    const entityCode = input.entityCode?.trim() || undefined
    const page = Math.max(1, Math.floor(input.page || 1))
    const pageSize = Math.min(200, Math.max(1, Math.floor(input.pageSize || 20)))

    const [vouchers, reimbursements, labor, lineMaps] = await Promise.all([
      this.sources.loadVouchers(period.months),
      this.sources.loadReimbursements(period.months),
      this.sources.loadLabor(period.months),
      this.prisma.fgReportLineMap.findMany({
        where: {
          reportType: 'PNL',
          active: true,
          scope: { in: entityCode ? ['ALL', entityCode] : ['ALL'] },
        },
      }),
    ])

    const items: Array<{
      sourceType: 'VOUCHER' | 'REIMBURSEMENT' | 'QINGLIAO_LABOR'
      documentNo: string
      date: string
      entityCode: string | null
      storeName: string | null
      accountCode: string
      accountName: string
      summary: string
      debit: number
      credit: number
      reportAmount: number
      sourceFile: string | null
      importBatchId: string | null
    }> = []

    for (const voucher of vouchers) {
      if (entityCode && voucher.entityCode !== entityCode) continue
      for (const entry of voucher.entries) {
        if (this.lineForAccount(entry.accountCode, lineMaps) !== lineKey) continue
        const signed = REVENUE_KEYS.has(lineKey) ? entry.credit - entry.debit : entry.debit - entry.credit
        items.push({
          sourceType: 'VOUCHER',
          documentNo: voucher.voucherNo,
          date: voucher.voucherDate.toISOString().slice(0, 10),
          entityCode: voucher.entityCode,
          storeName: this.storeOf(entry.auxJson),
          accountCode: entry.accountCode,
          accountName: entry.accountName,
          summary: entry.summary,
          debit: entry.debit,
          credit: entry.credit,
          reportAmount: this.round2(signed),
          sourceFile: voucher.sourceType,
          importBatchId: null,
        })
      }
    }

    const nonR09Entities = new Set(
      vouchers
        .filter((voucher) => voucher.sourceType !== 'R09')
        .map((voucher) => voucher.entityCode),
    )
    for (const row of reimbursements) {
      if (row.voucherStatus !== 'NONE') continue
      const accountCode = row.accountOverride || row.accountSuggested || ''
      if (accountCode.startsWith('6601.10') || accountCode.startsWith('6601.02')) continue
      const entity = row.attributionEntityCode || row.payerCode
      if (!entity) continue
      if (entityCode && entity !== entityCode) continue
      if (nonR09Entities.has(entity)) continue
      const key = this.lineForAccount(accountCode, lineMaps) || 'MANAGEMENT_EXPENSE'
      if (key !== lineKey) continue
      items.push({
        sourceType: 'REIMBURSEMENT',
        documentNo: row.sourceNo,
        date: row.date.toISOString().slice(0, 10),
        entityCode: entity,
        storeName: null,
        accountCode,
        accountName: row.accountSuggestedName || '',
        summary: row.item,
        debit: row.amountAbs,
        credit: 0,
        reportAmount: row.amountAbs,
        sourceFile: row.sourceTable,
        importBatchId: null,
      })
    }

    if (lineKey === 'LABOR') {
      for (const fact of labor) {
        if (entityCode && fact.entityCode !== entityCode) continue
        items.push({
          sourceType: 'QINGLIAO_LABOR',
          documentNo: `${fact.period}-${fact.therapist}`,
          date: `${fact.period}-01`,
          entityCode: fact.entityCode,
          storeName: fact.storeName,
          accountCode: '6601.01',
          accountName: '管理劳务分摊',
          summary: `${fact.therapist} 税前计薪（管理口径）`,
          debit: fact.pretaxAmount,
          credit: 0,
          reportAmount: fact.pretaxAmount,
          sourceFile: '轻疗劳务数据',
          importBatchId: fact.importBatchId,
        })
      }
    }

    items.sort((a, b) => b.date.localeCompare(a.date) || a.documentNo.localeCompare(b.documentNo))
    return {
      lineKey,
      label: LINE_LABELS[lineKey],
      total: items.length,
      page,
      pageSize,
      items: items.slice((page - 1) * pageSize, page * pageSize),
    }
  }

  private line(key: PnlLineKey, amount: number, hasData: boolean): PnlLine {
    return {
      key,
      label: LINE_LABELS[key],
      actual: { amount: hasData ? amount : 0, status: hasData ? 'ACTUAL' : 'MISSING' },
      allocated: { amount: 0, status: 'PENDING' },
      pending: { amount: null, status: 'PENDING' },
    }
  }

  private storeOf(auxJson: unknown): string | null {
    if (!auxJson) return null
    if (typeof auxJson === 'string') return null
    if (typeof auxJson === 'object') {
      const record = auxJson as Record<string, unknown>
      const value = record.storeName || record.store || record['门店']
      return typeof value === 'string' ? value : null
    }
    return null
  }

  private lineForAccount(
    accountCode: string,
    maps: Array<{ accountPrefix: string; lineKey: string; scope: string; active: boolean }>,
  ): PnlLineKey | null {
    let best: { accountPrefix: string; lineKey: string; scope: string } | null = null
    for (const map of maps) {
      if (!map.active || !accountCode.startsWith(map.accountPrefix)) continue
      if (
        !best ||
        map.accountPrefix.length > best.accountPrefix.length ||
        (map.accountPrefix.length === best.accountPrefix.length && map.scope !== 'ALL' && best.scope === 'ALL')
      ) {
        best = map
      }
    }
    if (best) return best.lineKey as PnlLineKey
    if (accountCode.startsWith('6001')) return 'REVENUE'
    if (accountCode.startsWith('6051')) return 'OTHER_REVENUE'
    if (accountCode.startsWith('6401')) return 'COST'
    if (accountCode.startsWith('6402')) return 'OTHER_COST'
    if (accountCode.startsWith('6403')) return 'TAX_SURCHARGES'
    if (accountCode.startsWith('6601.01') || accountCode.startsWith('6601.19')) return 'LABOR'
    if (accountCode.startsWith('6601.02')) return 'PROMOTION'
    if (accountCode.startsWith('6601.10')) return 'COMMISSION'
    if (accountCode.startsWith('6601.17')) return 'RENT'
    if (accountCode.startsWith('6601.18')) return 'PROPERTY'
    if (accountCode.startsWith('6601.21')) return 'CONSUMABLES'
    if (accountCode.startsWith('6601')) return 'OTHER_SELLING_EXPENSE'
    if (accountCode.startsWith('6602')) return 'MANAGEMENT_EXPENSE'
    if (accountCode.startsWith('6603')) return 'FINANCE_EXPENSE'
    if (accountCode.startsWith('6711')) return 'NON_OPERATING'
    if (accountCode.startsWith('6801')) return 'INCOME_TAX'
    return null
  }

  private sum(rows: Array<{ amount: number }>): number {
    return this.round2(rows.reduce((total, row) => total + row.amount, 0))
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
  }
}