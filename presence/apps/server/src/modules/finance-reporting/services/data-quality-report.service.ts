import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import type { ReportGap, ReportPayload } from '../types/report.types'
import { CashFlowReportService } from './cash-flow-report.service'
import { ReportPeriodService } from './report-period.service'
import { ReportSourceService } from './report-source.service'

export interface DataQualityCheck {
  key: string
  label: string
  status: 'OK' | 'WARNING' | 'BLOCKING' | 'MISSING'
  count: number
  amount: number | null
  reason: string
  drillPath: string | null
}

export interface DataQualityReportData {
  checks: DataQualityCheck[]
  summary: { ok: number; warning: number; blocking: number; missing: number }
}

const REQUIRED_MAPPING_PREFIXES = ['6001', '6401', '6601.01', '6601.17']

@Injectable()
export class DataQualityReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly periods: ReportPeriodService,
    private readonly sources: ReportSourceService,
    private readonly cashFlow: CashFlowReportService,
  ) {}

  async build(input: { period?: string }): Promise<ReportPayload<DataQualityReportData>> {
    const period = await this.periods.resolve(input.period)
    const months = period.months
    const txnRange = { gte: period.from, lt: period.to }

    const [
      bankCount,
      reimbursementCount,
      mainLedgerCount,
      inputCount,
      outputCount,
      r09Count,
      monthlyCount,
      transferCount,
      inputUnmatched,
      redInvoices,
      reimbursements,
      operating,
      labor,
      bankFacts,
      vouchers,
      maps,
    ] = await Promise.all([
      this.prisma.fgBankTxn.count({ where: { txnDate: txnRange } }),
      this.prisma.fgReimbursement.count({ where: { month: { in: months }, sourceTable: '05-报销主表' } }),
      this.prisma.fgReimbursement.count({ where: { month: { in: months }, sourceTable: '07-2025馥愈主账' } }),
      this.prisma.fgInvoice.count({ where: { yearMonth: { in: months }, kind: 'INPUT' } }),
      this.prisma.fgInvoice.count({ where: { yearMonth: { in: months }, kind: 'OUTPUT' } }),
      this.prisma.fgGlVoucher.count({ where: { period: { in: months }, sourceType: 'R09' } }),
      this.prisma.fgMonthlyDetail.count({ where: { period: { in: months } } }),
      this.prisma.fgInternalTransfer.count({ where: { period: { in: months } } }),
      this.prisma.fgInvoice.aggregate({
        where: { yearMonth: { in: months }, kind: 'INPUT', matchStatus: 'UNMATCHED' },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.fgInvoice.findMany({
        where: { yearMonth: { in: months }, isPositive: false },
        select: { id: true, invoiceNo: true, checkStatus: true },
      }),
      this.sources.loadReimbursements(months),
      this.sources.loadOperating(months),
      this.sources.loadLabor(months),
      this.sources.loadBank(period),
      this.sources.loadVouchers(months),
      this.prisma.fgReportLineMap.findMany({ where: { reportType: 'PNL', active: true }, select: { accountPrefix: true } }),
    ])

    const checks: DataQualityCheck[] = []
    const check = (
      key: string,
      label: string,
      status: DataQualityCheck['status'],
      count: number,
      amount: number | null,
      reason: string,
      drillPath: string | null,
    ) => checks.push({ key, label, status, count, amount, reason, drillPath })

    check('DATASET_BANK', '银行流水', bankCount ? 'OK' : 'MISSING', bankCount, null, bankCount ? '本期已导入银行流水' : '本期没有银行流水，现金类报表无法出数', '/finance/group/import')
    check('DATASET_REIMBURSEMENT', '报销数据', reimbursementCount ? 'OK' : 'MISSING', reimbursementCount, null, reimbursementCount ? '本期已导入报销主表' : '本期没有报销主表数据', '/finance/group/import')
    check('DATASET_INVOICE_INPUT', '进项发票', inputCount ? 'OK' : 'MISSING', inputCount, null, inputCount ? '本期已导入进项发票' : '本期没有进项发票', '/finance/group/import')
    check('DATASET_INVOICE_OUTPUT', '销项发票', outputCount ? 'OK' : 'MISSING', outputCount, null, outputCount ? '本期已导入销项发票' : '本期没有销项发票', '/finance/group/import')
    check('DATASET_R09', 'R-09 平台凭证', r09Count ? 'OK' : 'MISSING', r09Count, null, r09Count ? '本期已有 R-09 平台凭证' : '本期没有 R-09 平台凭证，平台收入无法与实收对照', '/finance/group/vouchers')
    check('DATASET_OPERATING', '轻疗经营数据', operating.length ? 'OK' : 'MISSING', operating.length, null, operating.length ? '本期已导入轻疗经营明细' : '本期没有轻疗经营明细', '/finance/group/import')
    check('DATASET_LABOR', '轻疗劳务数据', labor.length ? 'OK' : 'MISSING', labor.length, null, labor.length ? '本期已导入轻疗劳务明细' : '本期没有轻疗劳务明细，门店劳务成本无法分摊', '/finance/group/import')
    check('DATASET_INTERNAL_TRANSFER', '公司间往来', transferCount ? 'OK' : 'MISSING', transferCount, null, transferCount ? '本期已导入公司间往来' : '本期没有公司间往来数据', '/finance/group/import')
    check('DATASET_MAIN_LEDGER', '历史主账（可选）', mainLedgerCount ? 'OK' : 'WARNING', mainLedgerCount, null, mainLedgerCount ? '本期有历史主账数据' : '本期未导入历史主账，仅影响历史对照', '/finance/group/import')
    check('DATASET_MONTHLY_DETAIL', '月结账单（可选）', monthlyCount ? 'OK' : 'WARNING', monthlyCount, null, monthlyCount ? '本期有月结账单明细' : '本期未导入月结账单，仅影响供应商月结核对', '/finance/group/import')

    const unlinked = reimbursements.filter(
      (row) => row.sourceTable === '05-报销主表' && row.voucherStatus === 'NONE',
    )
    check(
      'REIMBURSEMENT_VOUCHER_UNLINKED',
      '报销未关联凭证',
      unlinked.length ? 'WARNING' : 'OK',
      unlinked.length,
      this.round2(unlinked.reduce((sum, row) => sum + row.amountAbs, 0)),
      unlinked.length ? '存在未关联正式凭证的报销，管理费用按防重规则排除' : '本期报销均已关联凭证或无需入账',
      '/finance/group/vouchers',
    )

    const unmatchedCount = inputUnmatched._count._all
    const unmatchedAmount = Number(inputUnmatched._sum.total || 0)
    check(
      'INVOICE_INPUT_UNMATCHED',
      '进项发票未匹配',
      unmatchedCount ? 'WARNING' : 'OK',
      unmatchedCount,
      unmatchedAmount,
      unmatchedCount ? '进项发票尚未匹配到流水、报销或月结账单' : '进项发票已完成匹配',
      '/finance/group/match',
    )

    const unpairedRed = redInvoices.filter((invoice) => invoice.checkStatus !== '已配对')
    check(
      'INVOICE_RED_UNPAIRED',
      '红票待配对',
      unpairedRed.length ? 'WARNING' : 'OK',
      unpairedRed.length,
      null,
      unpairedRed.length ? '红字发票尚未确认对应的蓝票或退款依据' : '红票均已标记配对',
      '/finance/group/match',
    )

    const unclassified = bankFacts.filter((txn) => !txn.classification)
    let reconciliation: Awaited<ReturnType<CashFlowReportService['build']>> | null = null
    if (bankFacts.length) {
      reconciliation = await this.cashFlow.build({ period: period.value })
    }
    check(
      'BANK_UNCLASSIFIED',
      '银行流水未分类',
      !bankFacts.length ? 'MISSING' : unclassified.length ? 'WARNING' : 'OK',
      unclassified.length,
      this.round2(unclassified.reduce((sum, txn) => sum + txn.amount, 0)),
      !bankFacts.length ? '没有银行流水可分类' : unclassified.length ? '流水仅有规则建议，尚未人工确认现金流分类' : '本期流水已完成现金流分类',
      '/finance/reports/cash-flow',
    )
    const cashDiff = reconciliation?.data.reconciliation.diff ?? null
    check(
      'BANK_RECONCILIATION',
      '银行余额勾稽',
      cashDiff === null ? 'MISSING' : Math.abs(cashDiff) > 0.005 ? 'BLOCKING' : 'OK',
      0,
      cashDiff,
      cashDiff === null
        ? '期初或期末余额不可得，未做估算'
        : Math.abs(cashDiff) > 0.005
          ? '期初 + 本期净变动 ≠ 期末，需逐账户核对'
          : '期初 + 本期净变动 = 期末',
      '/finance/reports/cash-flow',
    )

    const operatingUnattributed = operating.filter((fact) => !fact.entityCode || !fact.storeName)
    check(
      'OPERATING_UNATTRIBUTED',
      '轻疗经营未归属',
      operatingUnattributed.length ? 'WARNING' : 'OK',
      operatingUnattributed.length,
      this.round2(operatingUnattributed.reduce((sum, fact) => sum + fact.netAmount, 0)),
      operatingUnattributed.length ? '存在主体或门店为空的经营明细' : '经营明细均已归属',
      '/finance/reports/channel',
    )
    const laborUnattributed = labor.filter((fact) => !fact.storeName)
    check(
      'LABOR_UNATTRIBUTED',
      '轻疗劳务未归属',
      laborUnattributed.length ? 'WARNING' : 'OK',
      laborUnattributed.length,
      this.round2(laborUnattributed.reduce((sum, fact) => sum + fact.pretaxAmount, 0)),
      laborUnattributed.length ? '存在门店为空的劳务明细，未摊入门店' : '劳务明细均已归属门店',
      '/finance/reports/labor',
    )

    const r09Entries = vouchers
      .filter((voucher) => voucher.sourceType === 'R09')
      .flatMap((voucher) => voucher.entries)
    const r09Unresolved = r09Entries.filter((entry) => !this.auxText(entry.auxJson).trim())
    check(
      'R09_STORE_UNRESOLVED',
      'R-09 门店未解析',
      r09Entries.length && r09Unresolved.length ? 'WARNING' : r09Entries.length ? 'OK' : 'MISSING',
      r09Unresolved.length,
      null,
      r09Entries.length
        ? r09Unresolved.length
          ? '部分 R-09 分录缺少辅助核算，门店归属无法解析'
          : 'R-09 分录均带辅助核算'
        : '本期没有 R-09 凭证',
      '/finance/group/vouchers',
    )

    const singleSided = await this.prisma.fgInternalTransfer.count({
      where: { period: { in: months }, bothSides: false },
    })
    check(
      'INTERCOMPANY_SINGLE_SIDED',
      '公司间往来单边',
      transferCount && singleSided ? 'WARNING' : transferCount ? 'OK' : 'MISSING',
      singleSided,
      null,
      transferCount ? (singleSided ? '存在单边内部往来，需补对手方流水' : '内部往来双边齐备') : '本期没有内部往来数据',
      '/finance/group/intercompany',
    )

    const activePrefixes = new Set(maps.map((map) => map.accountPrefix))
    const missingMappings = REQUIRED_MAPPING_PREFIXES.filter((prefix) => !activePrefixes.has(prefix))
    check(
      'PNL_LINE_MAPPING',
      'P&L 关键科目映射',
      missingMappings.length ? 'BLOCKING' : 'OK',
      missingMappings.length,
      null,
      missingMappings.length ? `缺少关键科目映射：${missingMappings.join('、')}` : '关键科目映射齐全',
      '/finance/reports/pnl',
    )

    const summary = { ok: 0, warning: 0, blocking: 0, missing: 0 }
    for (const item of checks) {
      if (item.status === 'OK') summary.ok += 1
      else if (item.status === 'WARNING') summary.warning += 1
      else if (item.status === 'BLOCKING') summary.blocking += 1
      else summary.missing += 1
    }
    const gaps: ReportGap[] = checks
      .filter((item) => item.status !== 'OK')
      .map((item) => ({
        key: item.key,
        label: item.label,
        status: item.status,
        amount: item.amount ?? undefined,
        count: item.count || undefined,
        reason: item.reason,
      }))

    return {
      reportType: 'DATA_QUALITY',
      period,
      scopeKey: 'GROUP',
      generatedAt: new Date().toISOString(),
      data: { checks, summary },
      gaps,
      sources: [],
    }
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