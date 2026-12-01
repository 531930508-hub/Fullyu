import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import { BankService } from './bank.service'

function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function monthStart(month: string): Date {
  return new Date(`${month}-01T00:00:00.000Z`)
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bankService: BankService,
  ) {}

  async overview(monthInput?: string) {
    const [latestBank, latestReimb] = await Promise.all([
      this.prisma.fgBankTxn.aggregate({ _max: { txnDate: true } }),
      this.prisma.fgReimbursement.aggregate({ _max: { month: true } }),
    ])
    const latestMonth = latestReimb._max.month
      || (latestBank._max.txnDate
        ? `${latestBank._max.txnDate.getUTCFullYear()}-${String(latestBank._max.txnDate.getUTCMonth() + 1).padStart(2, '0')}`
        : new Date().toISOString().slice(0, 7))
    const month = monthInput && /^\d{4}-\d{2}$/.test(monthInput) ? monthInput : latestMonth
    const from = monthStart(month)
    const to = monthStart(nextMonth(month))

    const [
      bankBalance,
      bankIn,
      bankOut,
      reimbExpense,
      reimbUnpaid,
      reimbMissingInvoice,
      bankUnmatched,
      bankSuggested,
      supplierCount,
      exceptionOpen,
    ] = await Promise.all([
      this.bankService.latestBalance(),
      this.prisma.fgBankTxn.aggregate({
        where: { direction: 'IN', txnDate: { gte: from, lt: to } },
        _sum: { amount: true },
      }),
      this.prisma.fgBankTxn.aggregate({
        where: { direction: 'OUT', txnDate: { gte: from, lt: to } },
        _sum: { amount: true },
      }),
      this.prisma.fgReimbursement.aggregate({
        where: { direction: 'EXPENSE', month },
        _sum: { amountAbs: true },
      }),
      this.prisma.fgReimbursement.count({
        where: { month, paymentStatus: { in: ['UNPAID', 'TO_CONFIRM'] } },
      }),
      this.prisma.fgReimbursement.count({ where: { month, invoiceStatus: 'MISSING' } }),
      this.prisma.fgBankTxn.count({ where: { matchStatus: { in: ['UNMATCHED', 'SUGGESTED'] } } }),
      this.prisma.fgBankTxn.count({ where: { matchStatus: 'SUGGESTED' } }),
      this.prisma.fgSupplier.count(),
      this.prisma.fgException.count({ where: { status: 'OPEN' } }),
    ])

    const [trend, entities, datasets] = await Promise.all([
      this.trend(month),
      this.entityStats(month, from, to),
      this.datasets(),
    ])

    return {
      month,
      cards: {
        bankBalance,
        bankInflow: Number(bankIn._sum.amount ?? 0),
        bankOutflow: Number(bankOut._sum.amount ?? 0),
        reimbExpense: Number(reimbExpense._sum.amountAbs ?? 0),
        reimbUnpaid,
        reimbMissingInvoice,
        bankUnmatched,
        bankSuggested,
        supplierCount,
        exceptionOpen,
      },
      trend,
      entities,
      datasets,
    }
  }

  private async trend(month: string) {
    const months = Array.from({ length: 12 }, (_, i) => shiftMonth(month, i - 11))
    const from = monthStart(months[0])
    const to = monthStart(nextMonth(month))
    const rows = await this.prisma.$queryRaw<Array<{ ym: string; direction: string; total: Prisma.Decimal }>>`
      SELECT DATE_FORMAT(txn_date, '%Y-%m') AS ym, direction, SUM(amount) AS total
      FROM fg_bank_txn
      WHERE txn_date >= ${from} AND txn_date < ${to}
      GROUP BY ym, direction
      ORDER BY ym ASC
    `
    const reimb = await this.prisma.fgReimbursement.groupBy({
      by: ['month'],
      where: { month: { in: months }, direction: 'EXPENSE' },
      _sum: { amountAbs: true },
    })
    const bankMap = new Map<string, { in: number; out: number }>()
    for (const row of rows) {
      const item = bankMap.get(row.ym) || { in: 0, out: 0 }
      if (row.direction === 'IN') item.in += Number(row.total)
      else item.out += Number(row.total)
      bankMap.set(row.ym, item)
    }
    const reimbMap = new Map(reimb.map((r) => [r.month, Number(r._sum.amountAbs ?? 0)]))
    return months.map((m) => ({
      month: m,
      bankIn: bankMap.get(m)?.in ?? 0,
      bankOut: bankMap.get(m)?.out ?? 0,
      reimbExpense: reimbMap.get(m) ?? 0,
    }))
  }

  private async entityStats(month: string, from: Date, to: Date) {
    const entities = await this.prisma.fgEntity.findMany({ where: { active: true }, orderBy: { code: 'asc' } })
    const stats = await Promise.all(
      entities.map(async (entity) => {
        const [bankIn, bankOut, reimbExpense, invoiceInput, invoiceOutput, unmatchedBank] = await Promise.all([
          this.prisma.fgBankTxn.aggregate({
            where: { entityCode: entity.code, direction: 'IN', txnDate: { gte: from, lt: to } },
            _sum: { amount: true },
          }),
          this.prisma.fgBankTxn.aggregate({
            where: { entityCode: entity.code, direction: 'OUT', txnDate: { gte: from, lt: to } },
            _sum: { amount: true },
          }),
          this.prisma.fgReimbursement.aggregate({
            where: {
              month,
              direction: 'EXPENSE',
              OR: [{ attributionEntityCode: entity.code }, { attributionEntityCode: null, payerCode: entity.code }],
            },
            _sum: { amountAbs: true },
          }),
          this.prisma.fgInvoice.aggregate({
            where: { entityCode: entity.code, kind: 'INPUT', yearMonth: month },
            _sum: { total: true },
          }),
          this.prisma.fgInvoice.aggregate({
            where: { entityCode: entity.code, kind: 'OUTPUT', yearMonth: month },
            _sum: { total: true },
          }),
          this.prisma.fgBankTxn.count({
            where: { entityCode: entity.code, matchStatus: { in: ['UNMATCHED', 'SUGGESTED'] }, direction: 'OUT' },
          }),
        ])
        const latest = await this.prisma.fgBankTxn.findFirst({
          where: { entityCode: entity.code },
          orderBy: [{ txnDate: 'desc' }, { id: 'desc' }],
          select: { balance: true, txnDate: true },
        })
        return {
          code: entity.code,
          name: entity.name,
          balance: Number(latest?.balance ?? 0),
          balanceDate: latest?.txnDate ?? null,
          bankIn: Number(bankIn._sum.amount ?? 0),
          bankOut: Number(bankOut._sum.amount ?? 0),
          reimbExpense: Number(reimbExpense._sum.amountAbs ?? 0),
          invoiceInput: Number(invoiceInput._sum.total ?? 0),
          invoiceOutput: Number(invoiceOutput._sum.total ?? 0),
          unmatchedBank,
        }
      }),
    )
    return stats
  }

  private async datasets() {
    const datasets = ['BANK', 'REIMBURSEMENT', 'MAIN_LEDGER', 'REIMB_PAYMENT', 'INVOICE_INPUT', 'INVOICE_OUTPUT', 'COA', 'EXCEPTION'] as const
    return Promise.all(
      datasets.map(async (dataset) => {
        const latest = await this.prisma.fgImportBatch.findFirst({
          where: { dataset },
          orderBy: { importedAt: 'desc' },
          select: { id: true, fileName: true, status: true, rowsImported: true, importedAt: true },
        })
        return { dataset, latest }
      }),
    )
  }
}
