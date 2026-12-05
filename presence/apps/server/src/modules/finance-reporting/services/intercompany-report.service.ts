import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import type { ReportGap, ReportPayload } from '../types/report.types'
import { ReportPeriodService } from './report-period.service'
import { ReportSourceService } from './report-source.service'

export interface IntercompanyPair {
  fromEntityCode: string
  toEntityCode: string
  periods: string[]
  amount: number
  count: number
  singleSidedCount: number
  evidence: {
    contract: boolean | null
    pricing: boolean | null
    service: boolean | null
    invoice: boolean | null
    missing: string[]
  }
}

export interface IntercompanyReportData {
  pairs: IntercompanyPair[]
  eliminations: {
    confirmed: Array<{
      id: string
      period: string
      lineKey: string
      fromEntityCode: string
      toEntityCode: string
      amount: number
      note: string | null
    }>
    proposed: Array<{
      id: string
      period: string
      lineKey: string
      fromEntityCode: string
      toEntityCode: string
      amount: number
      note: string | null
    }>
  }
  relatedInvoices: Array<{
    id: string
    yearMonth: string
    invoiceNo: string
    sellerName: string
    buyerName: string
    total: number
    isPositive: boolean
  }>
  candidates: Array<{
    voucherId: string
    voucherNo: string
    entityCode: string
    period: string
    lineNo: number
    accountCode: string
    accountName: string
    amount: number
  }>
}

@Injectable()
export class IntercompanyReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly periods: ReportPeriodService,
    private readonly sources: ReportSourceService,
  ) {}

  async build(input: { period?: string }): Promise<ReportPayload<IntercompanyReportData>> {
    const period = await this.periods.resolve(input.period)
    const [transfers, invoices, eliminationRows, entities, vouchers] = await Promise.all([
      this.prisma.fgInternalTransfer.findMany({
        where: { period: { in: period.months } },
        orderBy: [{ txnDate: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.fgInvoice.findMany({
        where: { yearMonth: { in: period.months }, relatedParty: true },
        orderBy: [{ yearMonth: 'asc' }, { invoiceNo: 'asc' }],
      }),
      this.prisma.fgIntercompanyElimination.findMany({
        where: { period: { in: period.months } },
        orderBy: [{ period: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.fgEntity.findMany({ select: { code: true, name: true } }),
      this.sources.loadVouchers(period.months),
    ])

    const entityNames = new Map(entities.map((entity) => [entity.code, entity.name]))
    const pairs = this.buildPairs(transfers, invoices, entityNames)
    const eliminations = {
      confirmed: eliminationRows
        .filter((row) => row.status === 'CONFIRMED')
        .map((row) => ({
          id: row.id,
          period: row.period,
          lineKey: row.lineKey,
          fromEntityCode: row.fromEntityCode,
          toEntityCode: row.toEntityCode,
          amount: Number(row.amount),
          note: row.note,
        })),
      proposed: eliminationRows
        .filter((row) => row.status !== 'CONFIRMED')
        .map((row) => ({
          id: row.id,
          period: row.period,
          lineKey: row.lineKey,
          fromEntityCode: row.fromEntityCode,
          toEntityCode: row.toEntityCode,
          amount: Number(row.amount),
          note: row.note,
        })),
    }

    const candidates = vouchers.flatMap((voucher) =>
      voucher.entries
        .filter((entry) => this.auxText(entry.auxJson).includes('内部往来'))
        .map((entry) => ({
          voucherId: voucher.id,
          voucherNo: voucher.voucherNo,
          entityCode: voucher.entityCode,
          period: voucher.period,
          lineNo: entry.lineNo,
          accountCode: entry.accountCode,
          accountName: entry.accountName,
          amount: this.round2(entry.debit - entry.credit),
        })),
    )

    const singleSided = transfers.filter((transfer) => !transfer.bothSides)
    const gaps: ReportGap[] = []
    if (singleSided.length) {
      gaps.push({
        key: 'INTERCOMPANY_UNPAIRED',
        label: '公司间往来单边',
        status: 'WARNING',
        count: singleSided.length,
        amount: this.round2(singleSided.reduce((sum, transfer) => sum + Number(transfer.amount), 0)),
        reason: '付款方与收款方流水未双边齐备，需补对手方流水后再确认',
      })
    }
    const missingEvidence = pairs.filter((pair) => pair.evidence.missing.length)
    if (missingEvidence.length) {
      gaps.push({
        key: 'INTERCOMPANY_EVIDENCE_MISSING',
        label: '关联交易四件套不完整',
        status: 'WARNING',
        count: missingEvidence.length,
        amount: this.round2(missingEvidence.reduce((sum, pair) => sum + pair.amount, 0)),
        reason: '合同、定价依据、服务证据、发票缺件只进差异清单，不自动入账或抵销',
      })
    }
    if (eliminations.proposed.length) {
      gaps.push({
        key: 'INTERCOMPANY_ELIMINATION_PENDING',
        label: '抵销候选待确认',
        status: 'WARNING',
        count: eliminations.proposed.length,
        amount: this.round2(eliminations.proposed.reduce((sum, row) => sum + row.amount, 0)),
        reason: '只有已确认的抵销项目才进入报表，候选项目保持原样',
      })
    }

    return {
      reportType: 'INTERCOMPANY',
      period,
      scopeKey: 'GROUP',
      generatedAt: new Date().toISOString(),
      data: {
        pairs,
        eliminations,
        relatedInvoices: invoices.map((invoice) => ({
          id: invoice.id,
          yearMonth: invoice.yearMonth,
          invoiceNo: invoice.invoiceNo,
          sellerName: invoice.sellerName,
          buyerName: invoice.buyerName,
          total: Number(invoice.total),
          isPositive: invoice.isPositive,
        })),
        candidates,
      },
      gaps,
      sources: [
        ...new Set(transfers.map((transfer) => transfer.importBatchId)),
      ].map((id) => ({ type: 'IMPORT_BATCH' as const, id, label: `内部往来批次 ${id}` })),
    }
  }

  private buildPairs(
    transfers: Array<{
      period: string
      fromEntityCode: string
      toEntityCode: string
      amount: unknown
      bothSides: boolean
    }>,
    invoices: Array<{ sellerName: string; buyerName: string; total: unknown }>,
    entityNames: Map<string, string>,
  ): IntercompanyPair[] {
    const map = new Map<string, IntercompanyPair & { periodSet: Set<string> }>()
    for (const transfer of transfers) {
      const key = `${transfer.fromEntityCode}|${transfer.toEntityCode}`
      const row = map.get(key) || {
        fromEntityCode: transfer.fromEntityCode,
        toEntityCode: transfer.toEntityCode,
        periods: [],
        amount: 0,
        count: 0,
        singleSidedCount: 0,
        evidence: { contract: null, pricing: null, service: null, invoice: null, missing: [] },
        periodSet: new Set<string>(),
      }
      row.periodSet.add(transfer.period)
      row.amount = this.round2(row.amount + Number(transfer.amount))
      row.count += 1
      if (!transfer.bothSides) row.singleSidedCount += 1
      map.set(key, row)
    }

    return [...map.values()].map(({ periodSet, ...pair }) => {
      const fromName = entityNames.get(pair.fromEntityCode)
      const toName = entityNames.get(pair.toEntityCode)
      const hasInvoice = Boolean(
        fromName &&
          toName &&
          invoices.some(
            (invoice) =>
              (invoice.sellerName.includes(fromName) && invoice.buyerName.includes(toName)) ||
              (invoice.sellerName.includes(toName) && invoice.buyerName.includes(fromName)),
          ),
      )
      const evidence = {
        contract: null,
        pricing: null,
        service: null,
        invoice: hasInvoice,
        missing: ['合同', '定价依据', '服务证据', ...(hasInvoice ? [] : ['发票'])],
      }
      return { ...pair, periods: [...periodSet].sort(), evidence }
    })
  }

  private auxText(auxJson: unknown): string {
    if (auxJson === null || auxJson === undefined) return ''
    if (typeof auxJson === 'string') return auxJson
    try {
      return JSON.stringify(auxJson)
    } catch {
      return ''
    }
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
  }
}