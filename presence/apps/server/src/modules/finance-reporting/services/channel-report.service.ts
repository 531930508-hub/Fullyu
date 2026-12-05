import { Injectable } from '@nestjs/common'
import type { OperatingFact, ReportGap, ReportPayload } from '../types/report.types'
import { ReportPeriodService } from './report-period.service'
import { ReportSourceService } from './report-source.service'

export interface ChannelRow {
  entityCode: string | null
  storeName: string | null
  category: string
  channel: string
  orderCount: number
  amount: number
  refund: number
  netAmount: number
  status: 'ACTUAL' | 'PENDING'
}

export interface ChannelReportData {
  channels: Array<{
    channel: string
    orderCount: number
    amount: number
    refund: number
    netAmount: number
    storeCount: number
    status: 'ACTUAL' | 'PENDING'
  }>
  stores: ChannelRow[]
  totals: { orderCount: number; amount: number; refund: number; netAmount: number }
  r09: { revenue: number | null; voucherCount: number; status: 'ACTUAL' | 'MISSING' }
  difference: number | null
}

@Injectable()
export class ChannelReportService {
  constructor(
    private readonly periods: ReportPeriodService,
    private readonly sources: ReportSourceService,
  ) {}

  async build(input: { period?: string }): Promise<ReportPayload<ChannelReportData>> {
    const period = await this.periods.resolve(input.period)
    const [facts, vouchers] = await Promise.all([
      this.sources.loadOperating(period.months),
      this.sources.loadVouchers(period.months),
    ])

    const stores = this.byStore(facts)
    const channels = this.byChannel(facts)
    const totals = this.totals(facts)

    const r09Vouchers = vouchers.filter((voucher) => voucher.sourceType === 'R09')
    const r09Revenue = r09Vouchers.length
      ? this.round2(
          r09Vouchers.reduce((total, voucher) => {
            const revenue = voucher.entries
              .filter((entry) => entry.accountCode.startsWith('6001'))
              .reduce((sum, entry) => sum + entry.credit - entry.debit, 0)
            return total + revenue
          }, 0),
        )
      : null
    const difference = r09Revenue === null ? null : this.round2(r09Revenue - totals.netAmount)

    const gaps: ReportGap[] = []
    const unattributed = facts.filter((fact) => !fact.entityCode || !fact.storeName)
    if (unattributed.length) {
      gaps.push({
        key: 'QINGLIAO_UNATTRIBUTED',
        label: '轻疗经营数据未归属主体或门店',
        status: 'WARNING',
        count: unattributed.length,
        amount: this.round2(unattributed.reduce((sum, fact) => sum + fact.netAmount, 0)),
        reason: '存在主体码或门店为空的渠道明细，需补归属后再进入门店报表',
      })
    }
    if (r09Revenue === null) {
      gaps.push({
        key: 'QINGLIAO_R09_MISSING',
        label: '缺少 R-09 平台收入',
        status: 'MISSING',
        reason: '本期没有已确认的 R-09 平台凭证，无法与轻疗实收并列比较',
      })
    } else if (difference !== null && Math.abs(difference) > 0.005) {
      gaps.push({
        key: 'QINGLIAO_R09_DIFF',
        label: 'R-09 平台收入与轻疗实收差异',
        status: 'WARNING',
        amount: difference,
        count: r09Vouchers.length,
        reason: 'R-09 为平台对账口径，轻疗实收为渠道明细净额，两者并列展示、不自动相加',
      })
    }

    return {
      reportType: 'CHANNEL',
      period,
      scopeKey: 'ALL',
      generatedAt: new Date().toISOString(),
      data: { channels, stores, totals, r09: { revenue: r09Revenue, voucherCount: r09Vouchers.length, status: r09Revenue === null ? 'MISSING' : 'ACTUAL' }, difference },
      gaps,
      sources: this.sourcesOf(facts, r09Vouchers.length ? 'R-09 平台凭证' : null),
    }
  }

  private byStore(facts: OperatingFact[]): ChannelRow[] {
    const map = new Map<string, ChannelRow>()
    for (const fact of facts) {
      const key = [fact.entityCode || '', fact.storeName || '', fact.category, fact.channel].join('|')
      const row = map.get(key) || {
        entityCode: fact.entityCode,
        storeName: fact.storeName,
        category: fact.category,
        channel: fact.channel,
        orderCount: 0,
        amount: 0,
        refund: 0,
        netAmount: 0,
        status: fact.entityCode && fact.storeName ? ('ACTUAL' as const) : ('PENDING' as const),
      }
      row.orderCount += fact.orderCount
      row.amount = this.round2(row.amount + fact.amount)
      row.refund = this.round2(row.refund + fact.refund)
      row.netAmount = this.round2(row.netAmount + fact.netAmount)
      map.set(key, row)
    }
    return [...map.values()].sort(
      (a, b) =>
        (a.entityCode || '').localeCompare(b.entityCode || '') ||
        (a.storeName || '').localeCompare(b.storeName || '') ||
        a.channel.localeCompare(b.channel) ||
        a.category.localeCompare(b.category),
    )
  }

  private byChannel(facts: OperatingFact[]): ChannelReportData['channels'] {
    const map = new Map<string, ChannelReportData['channels'][number] & { stores: Set<string> }>()
    for (const fact of facts) {
      const row = map.get(fact.channel) || {
        channel: fact.channel,
        orderCount: 0,
        amount: 0,
        refund: 0,
        netAmount: 0,
        storeCount: 0,
        status: 'ACTUAL' as const,
        stores: new Set<string>(),
      }
      row.orderCount += fact.orderCount
      row.amount = this.round2(row.amount + fact.amount)
      row.refund = this.round2(row.refund + fact.refund)
      row.netAmount = this.round2(row.netAmount + fact.netAmount)
      if (!fact.entityCode || !fact.storeName) row.status = 'PENDING'
      if (fact.storeName) row.stores.add(fact.storeName)
      map.set(fact.channel, row)
    }
    return [...map.values()]
      .map(({ stores, ...row }) => ({ ...row, storeCount: stores.size }))
      .sort((a, b) => b.netAmount - a.netAmount || a.channel.localeCompare(b.channel))
  }

  private totals(facts: OperatingFact[]): ChannelReportData['totals'] {
    return {
      orderCount: facts.reduce((sum, fact) => sum + fact.orderCount, 0),
      amount: this.round2(facts.reduce((sum, fact) => sum + fact.amount, 0)),
      refund: this.round2(facts.reduce((sum, fact) => sum + fact.refund, 0)),
      netAmount: this.round2(facts.reduce((sum, fact) => sum + fact.netAmount, 0)),
    }
  }

  private sourcesOf(facts: OperatingFact[], voucherLabel: string | null) {
    const batchIds = [...new Set(facts.map((fact) => fact.importBatchId))]
    return [
      ...batchIds.map((id) => ({ type: 'IMPORT_BATCH' as const, id, label: `轻疗经营批次 ${id}` })),
      ...(voucherLabel ? [{ type: 'VOUCHER' as const, id: 'R09', label: voucherLabel }] : []),
    ]
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
  }
}