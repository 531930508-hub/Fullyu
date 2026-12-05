import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import type { LaborFact, ReportGap, ReportPayload, VoucherFact } from '../types/report.types'
import { ReportPeriodService } from './report-period.service'
import { ReportSourceService } from './report-source.service'

export interface LaborStoreRow {
  entityCode: string | null
  storeName: string
  therapistCount: number
  duration: number
  weightedCoefficient: number | null
  payAmount: number
  otherAdjustment: number
  pretaxAmount: number
  taxWithheld: number
  netPay: number
}

export interface LaborReportData {
  stores: LaborStoreRow[]
  therapists: Array<{
    storeName: string
    therapist: string
    duration: number
    coefficient: number
    payAmount: number
    pretaxAmount: number
    taxWithheld: number
    netPay: number
    importBatchId: string
  }>
  totals: {
    duration: number
    payAmount: number
    otherAdjustment: number
    pretaxAmount: number
    taxWithheld: number
    netPay: number
  }
  gl: { laborAmount: number | null; voucherCount: number }
  glDifference: number | null
}

const DEFAULT_LABOR_PREFIXES = ['6601.01', '6601.19']

@Injectable()
export class LaborReportService {
  constructor(
    private readonly periods: ReportPeriodService,
    private readonly sources: ReportSourceService,
    private readonly prisma: PrismaService,
  ) {}

  async build(input: { period?: string }): Promise<ReportPayload<LaborReportData>> {
    const period = await this.periods.resolve(input.period)
    const [facts, vouchers, maps] = await Promise.all([
      this.sources.loadLabor(period.months),
      this.sources.loadVouchers(period.months),
      this.prisma.fgReportLineMap.findMany({
        where: { reportType: 'PNL', lineKey: 'LABOR', active: true },
        select: { accountPrefix: true },
      }),
    ])
    const prefixes = maps.length ? maps.map((map: { accountPrefix: string }) => map.accountPrefix) : DEFAULT_LABOR_PREFIXES

    const stores = this.byStore(facts)
    const totals = this.totals(facts)
    const headquarters = vouchers.filter((voucher) => voucher.entityCode === 'FY')
    const laborAmount = headquarters.length ? this.glLabor(headquarters, prefixes) : null
    const glDifference =
      laborAmount === null || !facts.length ? null : this.round2(totals.pretaxAmount - laborAmount)

    const gaps: ReportGap[] = []
    const unattributed = facts.filter((fact) => !fact.storeName)
    if (unattributed.length) {
      gaps.push({
        key: 'LABOR_STORE_UNATTRIBUTED',
        label: '劳务明细未归属门店',
        status: 'WARNING',
        count: unattributed.length,
        amount: this.round2(unattributed.reduce((sum, fact) => sum + fact.pretaxAmount, 0)),
        reason: '无法按门店归集的劳务只能留在未归属，不摊入门店成本',
      })
    }
    if (laborAmount === null) {
      gaps.push({
        key: 'LABOR_GL_MISSING',
        label: '缺少总部劳务凭证',
        status: 'MISSING',
        reason: '本期没有总部（FY）已确认凭证，无法计算管理劳务与法定账差额',
      })
    } else if (glDifference !== null && Math.abs(glDifference) > 0.005) {
      gaps.push({
        key: 'LABOR_GL_DIFF',
        label: '管理劳务成本与总部凭证差额',
        status: 'WARNING',
        amount: glDifference,
        reason: '管理口径按疗愈师税前计薪归集门店，法定劳务仍在总部，差额单列不调平',
      })
    }
    gaps.push({
      key: 'LABOR_EMPLOYER_COST_MISSING',
      label: '社保公积金等雇主成本未纳入',
      status: 'WARNING',
      reason: '劳务事实表只有税前计薪、代扣个税与实发，社保、公积金、平台服务费未齐，管理劳务成本不包含这些项目',
    })

    return {
      reportType: 'LABOR',
      period,
      scopeKey: 'ALL',
      generatedAt: new Date().toISOString(),
      data: {
        stores,
        therapists: facts.map((fact) => ({
          storeName: fact.storeName || '未归属',
          therapist: fact.therapist,
          duration: fact.duration,
          coefficient: fact.coefficient,
          payAmount: fact.payAmount,
          pretaxAmount: fact.pretaxAmount,
          taxWithheld: fact.taxWithheld,
          netPay: fact.netPay,
          importBatchId: fact.importBatchId,
        })),
        totals,
        gl: { laborAmount, voucherCount: headquarters.length },
        glDifference,
      },
      gaps,
      sources: [...new Set(facts.map((fact) => fact.importBatchId))].map((id) => ({
        type: 'IMPORT_BATCH' as const,
        id,
        label: `轻疗劳务批次 ${id}`,
      })),
    }
  }

  private byStore(facts: LaborFact[]): LaborStoreRow[] {
    const map = new Map<string, LaborStoreRow & { weightedSum: number; therapistSet: Set<string> }>()
    for (const fact of facts) {
      const storeName = fact.storeName || '未归属'
      const key = `${fact.entityCode || ''}|${storeName}`
      const row = map.get(key) || {
        entityCode: fact.entityCode,
        storeName,
        therapistCount: 0,
        duration: 0,
        weightedCoefficient: null,
        payAmount: 0,
        otherAdjustment: 0,
        pretaxAmount: 0,
        taxWithheld: 0,
        netPay: 0,
        weightedSum: 0,
        therapistSet: new Set<string>(),
      }
      row.therapistSet.add(fact.therapist)
      row.duration = this.round2(row.duration + fact.duration)
      row.weightedSum += fact.duration * fact.coefficient
      row.payAmount = this.round2(row.payAmount + fact.payAmount)
      row.otherAdjustment = this.round2(row.otherAdjustment + (fact.pretaxAmount - fact.payAmount))
      row.pretaxAmount = this.round2(row.pretaxAmount + fact.pretaxAmount)
      row.taxWithheld = this.round2(row.taxWithheld + fact.taxWithheld)
      row.netPay = this.round2(row.netPay + fact.netPay)
      map.set(key, row)
    }
    return [...map.values()]
      .map(({ weightedSum, therapistSet, ...row }) => ({
        ...row,
        therapistCount: therapistSet.size,
        weightedCoefficient: row.duration ? Math.round((weightedSum / row.duration) * 10000) / 10000 : null,
      }))
      .sort((a, b) => (a.entityCode || '').localeCompare(b.entityCode || '') || a.storeName.localeCompare(b.storeName))
  }

  private totals(facts: LaborFact[]): LaborReportData['totals'] {
    return {
      duration: this.round2(facts.reduce((sum, fact) => sum + fact.duration, 0)),
      payAmount: this.round2(facts.reduce((sum, fact) => sum + fact.payAmount, 0)),
      otherAdjustment: this.round2(
        facts.reduce((sum, fact) => sum + (fact.pretaxAmount - fact.payAmount), 0),
      ),
      pretaxAmount: this.round2(facts.reduce((sum, fact) => sum + fact.pretaxAmount, 0)),
      taxWithheld: this.round2(facts.reduce((sum, fact) => sum + fact.taxWithheld, 0)),
      netPay: this.round2(facts.reduce((sum, fact) => sum + fact.netPay, 0)),
    }
  }

  private glLabor(vouchers: VoucherFact[], prefixes: string[]): number {
    return this.round2(
      vouchers.reduce((total, voucher) => {
        const amount = voucher.entries
          .filter((entry) => prefixes.some((prefix) => entry.accountCode.startsWith(prefix)))
          .reduce((sum, entry) => sum + entry.debit - entry.credit, 0)
        return total + amount
      }, 0),
    )
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
  }
}