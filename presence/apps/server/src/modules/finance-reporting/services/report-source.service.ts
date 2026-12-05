import { createHash } from 'crypto'
import { BadRequestException, Injectable } from '@nestjs/common'
import { FgDataset, FgImportStatus, FgVoucherStatus } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import type { ResolvedReportPeriod } from './report-period.service'
import type {
  BankTxnFact,
  LaborFact,
  OperatingFact,
  ReimbursementFact,
  ReimbursementLinkFact,
  VoucherFact,
} from '../types/report.types'

const SUCCESS_STATUSES: FgImportStatus[] = [FgImportStatus.IMPORTED, FgImportStatus.PARTIAL]

@Injectable()
export class ReportSourceService {
  constructor(private readonly prisma: PrismaService) {}

  async latestBatchIds(dataset: FgDataset, periods: string[]): Promise<Record<string, string>> {
    if (!periods.length) return {}
    const factRows = await this.findFactBatches(dataset, periods)
    if (!factRows.length) return {}

    const batchIds = [...new Set(factRows.map((row) => row.importBatchId))]
    const batches = await this.prisma.fgImportBatch.findMany({
      where: { id: { in: batchIds }, status: { in: SUCCESS_STATUSES } },
      select: { id: true, status: true, importedAt: true },
    })
    const eligible = new Map(
      batches
        .filter((batch) => SUCCESS_STATUSES.includes(batch.status))
        .map((batch) => [batch.id, batch]),
    )

    const result: Record<string, string> = {}
    for (const period of periods) {
      let picked: { id: string; importedAt: Date } | null = null
      for (const row of factRows) {
        if (row.period !== period) continue
        const batch = eligible.get(row.importBatchId)
        if (!batch) continue
        if (
          !picked ||
          batch.importedAt > picked.importedAt ||
          (batch.importedAt.getTime() === picked.importedAt.getTime() && batch.id > picked.id)
        ) {
          picked = { id: batch.id, importedAt: batch.importedAt }
        }
      }
      if (picked) result[period] = picked.id
    }
    return result
  }

  async loadOperating(periods: string[]): Promise<OperatingFact[]> {
    const batchIds = await this.latestBatchIds(FgDataset.QINGLIAO_OPERATING, periods)
    const facts: OperatingFact[] = []
    for (const period of periods) {
      const importBatchId = batchIds[period]
      if (!importBatchId) continue
      const rows = await this.prisma.fgQingliaoOperating.findMany({
        where: { period, importBatchId },
        orderBy: [{ storeName: 'asc' }, { channel: 'asc' }, { id: 'asc' }],
      })
      for (const row of rows) {
        facts.push({
          id: row.id,
          period: row.period,
          entityCode: row.entityCode,
          storeName: row.storeName,
          category: row.category,
          channel: row.channel,
          orderCount: row.orderCount,
          amount: Number(row.amount),
          refund: Number(row.refund),
          netAmount: Number(row.netAmount),
          sourceFile: row.sourceFile,
          sourceSheet: row.sourceSheet,
          sourceRow: row.sourceRow,
          importBatchId: row.importBatchId,
        })
      }
    }
    return facts
  }

  async loadLabor(periods: string[]): Promise<LaborFact[]> {
    const batchIds = await this.latestBatchIds(FgDataset.QINGLIAO_LABOR, periods)
    const facts: LaborFact[] = []
    for (const period of periods) {
      const importBatchId = batchIds[period]
      if (!importBatchId) continue
      const rows = await this.prisma.fgQingliaoLabor.findMany({
        where: { period, importBatchId },
        orderBy: [{ storeName: 'asc' }, { therapist: 'asc' }, { id: 'asc' }],
      })
      for (const row of rows) {
        facts.push({
          id: row.id,
          period: row.period,
          entityCode: row.entityCode,
          storeName: row.storeName,
          therapist: row.therapist,
          duration: Number(row.duration),
          coefficient: Number(row.coefficient),
          payAmount: Number(row.payAmount),
          pretaxAmount: Number(row.pretaxAmount),
          taxWithheld: Number(row.taxWithheld),
          netPay: Number(row.netPay),
          importBatchId: row.importBatchId,
        })
      }
    }
    return facts
  }

  async loadVouchers(periods: string[]): Promise<VoucherFact[]> {
    const vouchers = await this.prisma.fgGlVoucher.findMany({
      where: {
        period: { in: periods },
        status: { in: [FgVoucherStatus.CONFIRMED, FgVoucherStatus.EXPORTED] },
      },
      include: { entries: { orderBy: { lineNo: 'asc' } } },
      orderBy: [{ period: 'asc' }, { entityCode: 'asc' }, { voucherNo: 'asc' }],
    })
    return vouchers.map((voucher) => ({
      id: voucher.id,
      voucherNo: voucher.voucherNo,
      entityCode: voucher.entityCode,
      period: voucher.period,
      voucherDate: voucher.voucherDate,
      sourceType: voucher.sourceType,
      status: voucher.status,
      entries: voucher.entries.map((entry) => ({
        id: entry.id,
        lineNo: entry.lineNo,
        summary: entry.summary,
        accountCode: entry.accountCode,
        accountName: entry.accountName,
        debit: Number(entry.debit),
        credit: Number(entry.credit),
        auxJson: entry.auxJson,
      })),
    }))
  }

  async loadReimbursements(periods: string[]): Promise<ReimbursementFact[]> {
    const rows = await this.prisma.fgReimbursement.findMany({
      where: { month: { in: periods } },
      orderBy: [{ month: 'asc' }, { date: 'asc' }, { id: 'asc' }],
    })
    if (!rows.length) return []

    const links = await this.prisma.fgReimbursementVoucherLink.findMany({
      where: { reimbursementId: { in: rows.map((row) => row.id) } },
      orderBy: [{ reimbursementId: 'asc' }, { voucherId: 'asc' }],
    })
    const linksByReimbursement = new Map<string, ReimbursementLinkFact[]>()
    for (const link of links) {
      const list = linksByReimbursement.get(link.reimbursementId) || []
      list.push({ voucherId: link.voucherId, amount: Number(link.amount), linkType: link.linkType })
      linksByReimbursement.set(link.reimbursementId, list)
    }

    return rows.map((row) => ({
      id: row.id,
      date: row.date,
      month: row.month,
      sourceTable: row.sourceTable,
      sourceNo: row.sourceNo,
      item: row.item,
      payerCode: row.payerCode,
      attributionEntityCode: row.attributionEntityCode,
      amountAbs: Number(row.amountAbs),
      accountOverride: row.accountOverride,
      accountSuggested: row.accountSuggested,
      accountSuggestedName: row.accountSuggestedName,
      sellerName: row.sellerName,
      voucherStatus: row.voucherStatus,
      links: linksByReimbursement.get(row.id) || [],
    }))
  }

  async loadBank(period: ResolvedReportPeriod): Promise<BankTxnFact[]> {
    const rows = await this.prisma.fgBankTxn.findMany({
      where: { txnDate: { gte: period.from, lt: period.to } },
      orderBy: [{ txnDate: 'asc' }, { id: 'asc' }],
    })
    if (!rows.length) return []

    const tags = await this.prisma.fgCashFlowClassification.findMany({
      where: { bankTxnId: { in: rows.map((row) => row.id) } },
    })
    const tagByTxn = new Map(tags.map((tag) => [tag.bankTxnId, tag]))

    return rows.map((row) => {
      const tag = tagByTxn.get(row.id)
      return {
        id: row.id,
        entityCode: row.entityCode,
        storeName: row.storeName,
        accountNo: row.accountNo,
        txnDate: row.txnDate,
        direction: row.direction,
        amount: Number(row.amount),
        balance: row.balance === null ? null : Number(row.balance),
        counterpartyName: row.counterpartyName,
        memo: row.memo,
        serialNo: row.serialNo,
        category: row.category,
        classification: tag
          ? {
              category: tag.category,
              subcategory: tag.subcategory,
              source: tag.source,
              ruleCode: tag.ruleCode,
              confirmedBy: tag.confirmedBy,
              confirmedAt: tag.confirmedAt,
            }
          : null,
      }
    })
  }

  fingerprint(parts: unknown): string {
    return createHash('sha256').update(this.stableStringify(parts)).digest('hex')
  }

  private async findFactBatches(
    dataset: FgDataset,
    periods: string[],
  ): Promise<Array<{ period: string; importBatchId: string }>> {
    if (dataset === FgDataset.QINGLIAO_OPERATING) {
      return this.prisma.fgQingliaoOperating.findMany({
        where: { period: { in: periods } },
        select: { period: true, importBatchId: true },
        distinct: ['period', 'importBatchId'],
      })
    }
    if (dataset === FgDataset.QINGLIAO_LABOR) {
      return this.prisma.fgQingliaoLabor.findMany({
        where: { period: { in: periods } },
        select: { period: true, importBatchId: true },
        distinct: ['period', 'importBatchId'],
      })
    }
    throw new BadRequestException(`数据集 ${dataset} 不支持按批次取数`)
  }

  private stableStringify(value: unknown): string {
    if (value === null || value === undefined) return 'null'
    if (value instanceof Date) return JSON.stringify(value.toISOString())
    if (Array.isArray(value)) return `[${value.map((item) => this.stableStringify(item)).join(',')}]`
    if (typeof value === 'object') {
      const record = value as Record<string, unknown>
      const keys = Object.keys(record).sort()
      return `{${keys
        .map((key) => `${JSON.stringify(key)}:${this.stableStringify(record[key])}`)
        .join(',')}}`
    }
    return JSON.stringify(value)
  }
}