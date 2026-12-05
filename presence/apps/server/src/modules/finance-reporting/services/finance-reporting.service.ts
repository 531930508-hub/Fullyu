import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import type { ReportGap, ReportPayload, ReportValue } from '../types/report.types'
import { CashFlowReportService } from './cash-flow-report.service'
import { ChannelReportService } from './channel-report.service'
import { DataQualityReportService } from './data-quality-report.service'
import { PnlReportService } from './pnl-report.service'
import { ReportPeriodService } from './report-period.service'
import type { ResolvedReportPeriod } from './report-period.service'
import { LaborReportService } from './labor-report.service'

const CATEGORIES = new Set(['OPERATING', 'INVESTING', 'FINANCING', 'INTERCOMPANY', 'UNCLASSIFIED'])

export interface OverviewKpi {
  key: string
  label: string
  amount: number | null
  status: ReportValue['status'] | 'ACTUAL'
  unit?: 'PERCENT' | 'COUNT'
}

export interface OverviewData {
  reportType: 'OVERVIEW'
  period: ResolvedReportPeriod
  generatedAt: string
  kpis: OverviewKpi[]
  cash: {
    opening: number | null
    netMovement: number | null
    closing: number | null
    diff: number | null
  }
  labor: { pretaxAmount: number; glDifference: number | null }
  quality: { summary: { ok: number; warning: number; blocking: number; missing: number }; gaps: ReportGap[] }
  gaps: ReportGap[]
}

@Injectable()
export class FinanceReportingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly periods: ReportPeriodService,
    private readonly pnl: PnlReportService,
    private readonly cashFlow: CashFlowReportService,
    private readonly channel: ChannelReportService,
    private readonly labor: LaborReportService,
    private readonly dataQuality: DataQualityReportService,
  ) {}

  async overview(periodInput?: string): Promise<OverviewData> {
    const period = await this.periods.resolve(periodInput)
    const [pnl, cash, channel, labor, quality] = await Promise.all([
      this.pnl.build({ period: period.value }),
      this.cashFlow.build({ period: period.value }),
      this.channel.build({ period: period.value }),
      this.labor.build({ period: period.value }),
      this.dataQuality.build({ period: period.value }),
    ])

    const line = (key: string) => pnl.data.lines.find((item) => item.key === key)?.actual
    const cashLine = (key: string) => cash.data.lines.find((item) => item.key === key)
    const revenue = line('REVENUE')
    const operatingCash = cashLine('OPERATING_NET')
    const closingCash = cashLine('CLOSING')
    const completenessTotal =
      quality.data.summary.ok +
      quality.data.summary.warning +
      quality.data.summary.blocking +
      quality.data.summary.missing
    const completeness = completenessTotal
      ? Math.round((quality.data.summary.ok / completenessTotal) * 1000) / 10
      : null
    const allGaps = this.mergeGaps([
      ...quality.gaps,
      ...pnl.gaps,
      ...cash.gaps,
      ...channel.gaps,
      ...labor.gaps,
    ])

    const kpis: OverviewKpi[] = [
      {
        key: 'revenue',
        label: '已确认营业收入',
        amount: revenue?.amount ?? null,
        status: revenue?.status || 'MISSING',
      },
      {
        key: 'pendingReceipts',
        label: '轻疗待确认实收',
        amount: pnl.data.pending.receipts,
        status: 'PENDING',
      },
      {
        key: 'storeContribution',
        label: '门店直达贡献',
        amount: line('OPERATING_PROFIT')?.amount ?? null,
        status: line('OPERATING_PROFIT')?.status || 'MISSING',
      },
      {
        key: 'afterAllocation',
        label: '总部分摊后贡献',
        amount: line('AFTER_ALLOCATION_CONTRIBUTION')?.amount ?? null,
        status: line('AFTER_ALLOCATION_CONTRIBUTION')?.status || 'MISSING',
      },
      {
        key: 'operatingCash',
        label: '经营活动现金净额',
        amount: operatingCash?.amount ?? null,
        status: operatingCash?.status || 'MISSING',
      },
      {
        key: 'closingCash',
        label: '期末现金',
        amount: closingCash?.amount ?? null,
        status: closingCash?.status || 'MISSING',
      },
      {
        key: 'dataCompleteness',
        label: '数据完整度',
        amount: completeness,
        status: 'ACTUAL',
        unit: 'PERCENT',
      },
      {
        key: 'blockingGaps',
        label: '阻塞缺口',
        amount: allGaps.filter((gap) => gap.status === 'BLOCKING').length,
        status: 'ACTUAL',
        unit: 'COUNT',
      },
    ]

    return {
      reportType: 'OVERVIEW',
      period: pnl.period,
      generatedAt: new Date().toISOString(),
      kpis,
      cash: cash.data.reconciliation,
      labor: { pretaxAmount: labor.data.totals.pretaxAmount, glDifference: labor.data.glDifference },
      quality: { summary: quality.data.summary, gaps: quality.gaps },
      gaps: allGaps,
    }
  }

  async classifyCashFlow(
    body: { bankTxnId: string; category: string; subcategory?: string; note?: string },
    operator: string,
  ) {
    if (!body.bankTxnId) throw new BadRequestException('缺少银行流水 id')
    if (!CATEGORIES.has(body.category)) throw new BadRequestException(`现金流分类无效：${body.category}`)
    const txn = await this.prisma.fgBankTxn.findUnique({ where: { id: body.bankTxnId } })
    if (!txn) throw new NotFoundException('银行流水不存在')
    return this.prisma.fgCashFlowClassification.upsert({
      where: { bankTxnId: body.bankTxnId },
      update: {
        category: body.category,
        subcategory: body.subcategory || null,
        source: 'MANUAL',
        ruleCode: null,
        note: body.note || null,
        confirmedBy: operator,
        confirmedAt: new Date(),
      },
      create: {
        bankTxnId: body.bankTxnId,
        category: body.category,
        subcategory: body.subcategory || null,
        source: 'MANUAL',
        ruleCode: null,
        note: body.note || null,
        confirmedBy: operator,
        confirmedAt: new Date(),
      },
    })
  }

  async confirmIntercompany(body: { id: string; action: 'CONFIRM' | 'REJECT'; note?: string }, operator: string) {
    if (!body.id) throw new BadRequestException('缺少抵销项目 id')
    if (body.action !== 'CONFIRM' && body.action !== 'REJECT') {
      throw new BadRequestException(`操作无效：${body.action}`)
    }
    const item = await this.prisma.fgIntercompanyElimination.findUnique({ where: { id: body.id } })
    if (!item) throw new NotFoundException('抵销项目不存在')
    return this.prisma.fgIntercompanyElimination.update({
      where: { id: body.id },
      data: {
        status: body.action === 'CONFIRM' ? 'CONFIRMED' : 'REJECTED',
        note: body.note || item.note,
        confirmedBy: operator,
        confirmedAt: new Date(),
      },
    })
  }

  async listExports(pageInput?: string, pageSizeInput?: string) {
    const page = Math.max(1, Number(pageInput) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeInput) || 20))
    const [total, items] = await Promise.all([
      this.prisma.fgReportExport.count(),
      this.prisma.fgReportExport.findMany({
        orderBy: { exportedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])
    const snapshotIds = items
      .map((item) => item.snapshotId)
      .filter((id): id is string => Boolean(id))
    const snapshots = snapshotIds.length
      ? await this.prisma.fgReportSnapshot.findMany({
          where: { id: { in: snapshotIds } },
          select: { id: true, status: true, sourceFingerprint: true, createdAt: true },
        })
      : []
    const snapshotMap = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]))
    return {
      total,
      page,
      pageSize,
      items: items.map((item) => ({
        ...item,
        snapshot: item.snapshotId ? snapshotMap.get(item.snapshotId) || null : null,
      })),
    }
  }

  async getSnapshot(id: string) {
    const snapshot = await this.prisma.fgReportSnapshot.findUnique({ where: { id } })
    if (!snapshot) throw new NotFoundException('报表快照不存在')
    return snapshot
  }

  private mergeGaps(gaps: ReportGap[]): ReportGap[] {
    const order = { BLOCKING: 0, MISSING: 1, WARNING: 2, OK: 3 }
    const map = new Map<string, ReportGap>()
    for (const gap of gaps) {
      const existing = map.get(gap.key)
      if (!existing) {
        map.set(gap.key, { ...gap })
        continue
      }
      existing.status = order[gap.status] < order[existing.status] ? gap.status : existing.status
      existing.amount = this.round2((existing.amount || 0) + (gap.amount || 0)) || existing.amount
      existing.count = (existing.count || 0) + (gap.count || 0) || existing.count
    }
    return [...map.values()].sort((a, b) => order[a.status] - order[b.status] || a.key.localeCompare(b.key))
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
  }
}