import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import type { BankTxnFact, CashFlowLine, ReportGap, ReportPayload, ReportSourceRef } from '../types/report.types'
import { ReportPeriodService } from './report-period.service'
import { ReportSourceService } from './report-source.service'
import { CashFlowCategory, classifyBankTxn } from './rules/cash-flow-rules'

export interface CashFlowAccountReconciliation {
  entityCode: string
  accountNo: string
  opening: number | null
  inflow: number
  outflow: number
  closing: number | null
  netMovement: number
  diff: number | null
}

export interface CashFlowPendingTxn {
  id: string
  entityCode: string
  storeName: string | null
  accountNo: string
  txnDate: Date
  direction: string
  amount: number
  counterpartyName: string
  memo: string | null
  serialNo: string
  suggestedCategory: CashFlowCategory
  suggestedSubcategory: string | null
  ruleCode: string
}

export interface CashFlowReportData {
  lines: CashFlowLine[]
  reconciliation: {
    opening: number | null
    netMovement: number | null
    closing: number | null
    diff: number | null
    accounts: CashFlowAccountReconciliation[]
  }
  bySubcategory: Array<{ category: string; subcategory: string; amount: number; count: number }>
  pendingClassifications: CashFlowPendingTxn[]
}

interface ClassifiedTxn {
  txn: BankTxnFact
  category: CashFlowCategory
  subcategory: string | null
  confirmed: boolean
  ruleCode: string
}

const CATEGORY_LABELS: Record<CashFlowCategory, string> = {
  OPERATING: '经营活动',
  INVESTING: '投资活动',
  FINANCING: '筹资活动',
  INTERCOMPANY: '公司间往来',
  UNCLASSIFIED: '未分类',
}

@Injectable()
export class CashFlowReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly periods: ReportPeriodService,
    private readonly sources: ReportSourceService,
  ) {}

  async build(input: { period?: string; entityCode?: string }): Promise<ReportPayload<CashFlowReportData>> {
    const period = await this.periods.resolve(input.period)
    const entityCode = input.entityCode?.trim() || undefined
    const facts = (await this.sources.loadBank(period)).filter(
      (txn) => !entityCode || txn.entityCode === entityCode,
    )

    const internalSerials = await this.loadInternalSerials(period.months)
    const classified = facts.map((txn) => this.classify(txn, internalSerials))
    const lines = this.buildLines(classified, facts.length)
    const reconciliation = await this.reconcile(period, entityCode, facts)
    lines.push(
      this.line('OPENING', '期初现金余额', reconciliation.opening, reconciliation.opening === null ? 'MISSING' : 'ACTUAL', 0),
      this.line(
        'NET_MOVEMENT',
        '本期现金净变动',
        facts.length ? reconciliation.netMovement : null,
        facts.length ? 'ACTUAL' : 'MISSING',
        facts.length,
      ),
      this.line('CLOSING', '期末现金余额', reconciliation.closing, reconciliation.closing === null ? 'MISSING' : 'ACTUAL', 0),
      this.line(
        'DIFF',
        '勾稽差额',
        reconciliation.diff,
        reconciliation.diff === null ? 'MISSING' : 'ACTUAL',
        0,
      ),
    )

    const gaps = this.buildGaps(classified, reconciliation, facts.length)
    return {
      reportType: 'CASH_FLOW',
      period,
      scopeKey: entityCode || 'ALL',
      generatedAt: new Date().toISOString(),
      data: {
        lines,
        reconciliation,
        bySubcategory: this.subcategories(classified),
        pendingClassifications: classified
          .filter((row) => !row.confirmed)
          .map((row) => ({
            id: row.txn.id,
            entityCode: row.txn.entityCode,
            storeName: row.txn.storeName,
            accountNo: row.txn.accountNo,
            txnDate: row.txn.txnDate,
            direction: row.txn.direction,
            amount: row.txn.amount,
            counterpartyName: row.txn.counterpartyName,
            memo: row.txn.memo,
            serialNo: row.txn.serialNo,
            suggestedCategory: row.category,
            suggestedSubcategory: row.subcategory,
            ruleCode: row.ruleCode,
          })),
      },
      gaps,
      sources: await this.buildSources(facts),
    }
  }

  private classify(txn: BankTxnFact, internalSerials: Set<string>): ClassifiedTxn {
    if (txn.classification) {
      return {
        txn,
        category: txn.classification.category as CashFlowCategory,
        subcategory: txn.classification.subcategory,
        confirmed: true,
        ruleCode: txn.classification.ruleCode || 'MANUAL',
      }
    }
    const suggestion = classifyBankTxn(txn, internalSerials)
    return { txn, ...suggestion, confirmed: false }
  }

  private buildLines(classified: ClassifiedTxn[], txnCount: number): CashFlowLine[] {
    const lines: CashFlowLine[] = []
    const categories: CashFlowCategory[] = ['OPERATING', 'INVESTING', 'FINANCING', 'INTERCOMPANY']
    for (const category of categories) {
      const inflow = classified.filter((row) => row.category === category && row.txn.direction === 'IN')
      const outflow = classified.filter((row) => row.category === category && row.txn.direction === 'OUT')
      const inAmount = this.sum(inflow.map((row) => row.txn.amount))
      const outAmount = this.sum(outflow.map((row) => row.txn.amount))
      lines.push(
        this.line(`${category}_IN`, `${CATEGORY_LABELS[category]}现金流入`, txnCount ? inAmount : null, this.status(inflow, txnCount), inflow.length),
        this.line(`${category}_OUT`, `${CATEGORY_LABELS[category]}现金流出`, txnCount ? outAmount : null, this.status(outflow, txnCount), outflow.length),
        this.line(
          `${category}_NET`,
          `${CATEGORY_LABELS[category]}净额`,
          txnCount ? this.round2(inAmount - outAmount) : null,
          this.status([...inflow, ...outflow], txnCount),
          inflow.length + outflow.length,
        ),
      )
    }
    const unclassified = classified.filter((row) => row.category === 'UNCLASSIFIED')
    const unclassifiedIn = this.sum(unclassified.filter((row) => row.txn.direction === 'IN').map((row) => row.txn.amount))
    const unclassifiedOut = this.sum(unclassified.filter((row) => row.txn.direction === 'OUT').map((row) => row.txn.amount))
    lines.push(
      this.line(
        'UNCLASSIFIED_NET',
        '未分类净额',
        txnCount ? this.round2(unclassifiedIn - unclassifiedOut) : null,
        this.status(unclassified, txnCount),
        unclassified.length,
      ),
    )
    return lines
  }

  private status(rows: ClassifiedTxn[], txnCount: number): CashFlowLine['status'] {
    if (!txnCount) return 'MISSING'
    if (rows.some((row) => !row.confirmed)) return 'PENDING'
    return 'ACTUAL'
  }

  private async reconcile(
    period: { from: Date; to: Date },
    entityCode: string | undefined,
    facts: BankTxnFact[],
  ): Promise<CashFlowReportData['reconciliation']> {
    const accounts = await this.prisma.fgBankTxn.findMany({
      where: {
        txnDate: { gte: period.from, lt: period.to },
        ...(entityCode ? { entityCode } : {}),
      },
      select: { entityCode: true, accountNo: true },
      distinct: ['entityCode', 'accountNo'],
      orderBy: [{ entityCode: 'asc' }, { accountNo: 'asc' }],
    })

    const rows: CashFlowAccountReconciliation[] = []
    for (const account of accounts) {
      const scope = { entityCode: account.entityCode, accountNo: account.accountNo }
      const before = await this.prisma.fgBankTxn.findFirst({
        where: { ...scope, txnDate: { lt: period.from }, balance: { not: null } },
        orderBy: [{ txnDate: 'desc' }, { id: 'desc' }],
      })
      const firstInPeriod = await this.prisma.fgBankTxn.findFirst({
        where: { ...scope, txnDate: { gte: period.from, lt: period.to }, balance: { not: null } },
        orderBy: [{ txnDate: 'asc' }, { id: 'asc' }],
      })
      const lastInPeriod = await this.prisma.fgBankTxn.findFirst({
        where: { ...scope, txnDate: { gte: period.from, lt: period.to }, balance: { not: null } },
        orderBy: [{ txnDate: 'desc' }, { id: 'desc' }],
      })

      const opening = before
        ? Number(before.balance)
        : firstInPeriod
          ? this.round2(Number(firstInPeriod.balance) - this.signed(firstInPeriod.direction, Number(firstInPeriod.amount)))
          : null
      const closing = lastInPeriod
        ? Number(lastInPeriod.balance)
        : before
          ? Number(before.balance)
          : null
      const accountFacts = facts.filter(
        (txn) => txn.entityCode === account.entityCode && txn.accountNo === account.accountNo,
      )
      const inflow = this.sum(
        accountFacts.filter((txn) => txn.direction === 'IN').map((txn) => txn.amount),
      )
      const outflow = this.sum(
        accountFacts.filter((txn) => txn.direction === 'OUT').map((txn) => txn.amount),
      )
      const netMovement = this.round2(inflow - outflow)
      rows.push({
        entityCode: account.entityCode,
        accountNo: account.accountNo,
        opening: opening === null ? null : this.round2(opening),
        inflow,
        outflow,
        closing: closing === null ? null : this.round2(closing),
        netMovement,
        diff: opening === null || closing === null ? null : this.round2(opening + netMovement - closing),
      })
    }

    if (!rows.length) {
      return { opening: null, netMovement: facts.length ? 0 : null, closing: null, diff: null, accounts: [] }
    }
    const opening = rows.every((row) => row.opening !== null)
      ? this.sum(rows.map((row) => row.opening as number))
      : null
    const closing = rows.every((row) => row.closing !== null)
      ? this.sum(rows.map((row) => row.closing as number))
      : null
    const netMovement = this.sum(rows.map((row) => row.netMovement))
    return {
      opening,
      netMovement,
      closing,
      diff: opening === null || closing === null ? null : this.round2(opening + netMovement - closing),
      accounts: rows,
    }
  }

  private buildGaps(
    classified: ClassifiedTxn[],
    reconciliation: CashFlowReportData['reconciliation'],
    txnCount: number,
  ): ReportGap[] {
    const gaps: ReportGap[] = []
    if (!txnCount) {
      gaps.push({
        key: 'CASH_OPENING_MISSING',
        label: '期初现金缺失',
        status: 'MISSING',
        reason: '期间内没有银行流水，无法确定期初与期末余额，未做估算',
      })
      return gaps
    }
    if (reconciliation.opening === null) {
      gaps.push({
        key: 'CASH_OPENING_MISSING',
        label: '期初现金缺失',
        status: 'MISSING',
        reason: '至少一个账户缺少期间前余额且期间内首笔无余额，期初未估算',
      })
    }
    if (reconciliation.closing === null) {
      gaps.push({
        key: 'CASH_CLOSING_MISSING',
        label: '期末现金缺失',
        status: 'MISSING',
        reason: '至少一个账户期间内无可用余额且无期间前余额，期末未估算',
      })
    }
    if (reconciliation.diff !== null && Math.abs(reconciliation.diff) > 0.005) {
      gaps.push({
        key: 'CASH_RECONCILIATION_DIFF',
        label: '现金勾稽差异',
        status: 'BLOCKING',
        amount: reconciliation.diff,
        reason: '期初 + 本期净变动 ≠ 期末，需逐账户核对余额连续性',
      })
    }
    const unclassified = classified.filter((row) => row.category === 'UNCLASSIFIED')
    if (unclassified.length) {
      gaps.push({
        key: 'CASH_UNCLASSIFIED',
        label: '未分类流水',
        status: 'WARNING',
        amount: this.sum(unclassified.map((row) => row.txn.amount)),
        count: unclassified.length,
        reason: '存在无法按规则归入经营/投资/筹资/往来的流水，报表内单列',
      })
    }
    const pending = classified.filter((row) => !row.confirmed)
    if (pending.length) {
      gaps.push({
        key: 'CASH_UNCONFIRMED_CLASSIFICATION',
        label: '现金流分类待确认',
        status: 'WARNING',
        amount: this.sum(pending.map((row) => row.txn.amount)),
        count: pending.length,
        reason: '分类来自规则建议，尚未人工确认',
      })
    }
    return gaps
  }

  private async loadInternalSerials(months: string[]): Promise<Set<string>> {
    const rows = await this.prisma.fgInternalTransfer.findMany({
      where: { period: { in: months } },
      select: { payerSerialNo: true, payeeSerialNo: true },
    })
    const serials = new Set<string>()
    for (const row of rows) {
      if (row.payerSerialNo) serials.add(row.payerSerialNo)
      if (row.payeeSerialNo) serials.add(row.payeeSerialNo)
    }
    return serials
  }

  private async buildSources(facts: BankTxnFact[]): Promise<ReportSourceRef[]> {
    if (!facts.length) return []
    const rows = await this.prisma.fgBankTxn.findMany({
      where: {
        id: { in: facts.map((txn) => txn.id) },
      },
      select: { importBatchId: true },
      distinct: ['importBatchId'],
    })
    return rows.map((row) => ({
      type: 'IMPORT_BATCH' as const,
      id: row.importBatchId,
      label: `银行流水批次 ${row.importBatchId}`,
    }))
  }

  private subcategories(classified: ClassifiedTxn[]): CashFlowReportData['bySubcategory'] {
    const map = new Map<string, { category: string; subcategory: string; amount: number; count: number }>()
    for (const row of classified) {
      if (!row.subcategory) continue
      const key = `${row.category}|${row.subcategory}`
      const entry = map.get(key) || { category: row.category, subcategory: row.subcategory, amount: 0, count: 0 }
      entry.amount = this.round2(entry.amount + this.signed(row.txn.direction, row.txn.amount))
      entry.count += 1
      map.set(key, entry)
    }
    return [...map.values()].sort((a, b) => a.category.localeCompare(b.category) || a.subcategory.localeCompare(b.subcategory))
  }

  private line(
    key: string,
    label: string,
    amount: number | null,
    status: CashFlowLine['status'],
    count: number,
  ): CashFlowLine {
    return { key, label, amount, status, count }
  }

  private signed(direction: string, amount: number): number {
    return direction === 'IN' ? amount : -amount
  }

  private sum(values: number[]): number {
    return this.round2(values.reduce((total, value) => total + value, 0))
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
  }
}