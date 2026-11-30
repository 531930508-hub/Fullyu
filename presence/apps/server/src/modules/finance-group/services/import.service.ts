import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { createHash } from 'crypto'
import * as path from 'path'
import { FgDataset, FgImportStatus, Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import { parseBankWorkbook } from '../parsers/bank.parser'
import { parseCoaWorkbook } from '../parsers/coa.parser'
import { parseExceptionWorkbook } from '../parsers/exception.parser'
import { parseInvoiceWorkbook } from '../parsers/invoice.parser'
import {
  parseMainLedgerWorkbook,
  parseReimbursementPaymentWorkbook,
  parseReimbursementWorkbook,
} from '../parsers/reimbursement.parser'
import { loadWorkbookFromBase64, ParseResult, ParsedRow } from '../parsers/workbook'
import { AccountSuggestService } from './account-suggest.service'
import { SupplierService } from './supplier.service'

export interface ImportResult {
  batchId: string
  dataset: FgDataset
  fileName: string
  rowsTotal: number
  rowsImported: number
  rowsSkipped: number
  rowsError: number
  amountTotal: number
  status: FgImportStatus
  duplicate: boolean
}

const MAX_FILE_BYTES = 10 * 1024 * 1024

@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly accountSuggest: AccountSuggestService,
    private readonly supplierService: SupplierService,
  ) {}

  async import(dataset: FgDataset, fileName: string, base64: string, operator: string): Promise<ImportResult> {
    const buffer = Buffer.from(base64 || '', 'base64')
    if (!buffer.length) throw new BadRequestException('文件内容为空')
    if (buffer.length > MAX_FILE_BYTES) throw new BadRequestException('文件超过 10MB，请拆分后上传')
    const safeName = path.basename(fileName || 'upload.xlsx').slice(0, 200)
    const hash = createHash('sha256').update(buffer).digest('hex')

    const duplicate = await this.prisma.fgImportBatch.findFirst({
      where: { dataset, fileHash: hash, status: 'IMPORTED' },
      orderBy: { importedAt: 'desc' },
    })
    if (duplicate) {
      return {
        batchId: duplicate.id,
        dataset,
        fileName: duplicate.fileName,
        rowsTotal: duplicate.rowsTotal,
        rowsImported: 0,
        rowsSkipped: duplicate.rowsTotal,
        rowsError: duplicate.rowsError,
        amountTotal: Number(duplicate.amountTotal),
        status: duplicate.status,
        duplicate: true,
      }
    }

    const batch = await this.prisma.fgImportBatch.create({
      data: {
        dataset,
        fileName: safeName,
        fileHash: hash,
        status: 'PROCESSING',
        importedBy: operator,
      },
    })

    try {
      const wb = await loadWorkbookFromBase64(base64)
      const result = await this.dispatchParse(dataset, wb, safeName)
      const rows = result.rows
      if (!rows.length && result.errors.length) {
        throw new BadRequestException(result.errors[0]?.message || '没有可导入的数据行')
      }

      const amountTotal = rows.reduce((sum, row) => sum + this.amountOf(row), 0)
      await this.dispatchWrite(dataset, rows, batch.id)

      const status: FgImportStatus = result.errors.length ? 'PARTIAL' : 'IMPORTED'
      const updated = await this.prisma.fgImportBatch.update({
        where: { id: batch.id },
        data: {
          rowsTotal: rows.length + result.errors.length,
          rowsImported: rows.length,
          rowsSkipped: 0,
          rowsError: result.errors.length,
          amountTotal: new Prisma.Decimal(amountTotal.toFixed(2)),
          status,
          errorJson: result.errors.slice(0, 200) as unknown as Prisma.InputJsonValue,
          meta: {
            fileSize: buffer.length,
            parserErrors: result.errors.length,
            warnings: rows.flatMap((r) => r.warnings).slice(0, 200),
          } as unknown as Prisma.InputJsonValue,
        },
      })

      if (dataset === 'BANK') {
        await this.supplierService.enrichBankBatch()
      }
      if (dataset === 'REIMBURSEMENT' || dataset === 'MAIN_LEDGER') {
        await this.accountSuggest.applyToBatch(batch.id)
        await this.refreshReimbursementFlags()
      }

      return {
        batchId: updated.id,
        dataset,
        fileName: updated.fileName,
        rowsTotal: updated.rowsTotal,
        rowsImported: updated.rowsImported,
        rowsSkipped: updated.rowsSkipped,
        rowsError: updated.rowsError,
        amountTotal: Number(updated.amountTotal),
        status: updated.status,
        duplicate: false,
      }
    } catch (error) {
      this.logger.error(`导入失败 ${dataset} ${safeName}: ${(error as Error).message}`)
      await this.prisma.fgImportBatch.update({
        where: { id: batch.id },
        data: {
          status: 'FAILED',
          errorJson: { message: (error as Error).message } as Prisma.InputJsonValue,
        },
      })
      if (error instanceof BadRequestException) throw error
      throw new BadRequestException(`导入失败：${(error as Error).message}`)
    }
  }

  private dispatchParse(dataset: FgDataset, wb: Awaited<ReturnType<typeof loadWorkbookFromBase64>>, fileName: string) {
    switch (dataset) {
      case 'BANK':
        return parseBankWorkbook(wb, fileName)
      case 'REIMBURSEMENT':
        return parseReimbursementWorkbook(wb)
      case 'MAIN_LEDGER':
        return parseMainLedgerWorkbook(wb)
      case 'REIMB_PAYMENT':
        return parseReimbursementPaymentWorkbook(wb)
      case 'INVOICE_INPUT':
        return parseInvoiceWorkbook(wb, 'INPUT')
      case 'INVOICE_OUTPUT':
        return parseInvoiceWorkbook(wb, 'OUTPUT')
      case 'COA':
        return parseCoaWorkbook(wb)
      case 'EXCEPTION':
        return parseExceptionWorkbook(wb)
      default:
        throw new BadRequestException(`不支持的数据集：${dataset}`)
    }
  }

  private amountOf(row: ParsedRow<any>): number {
    const data = row.data
    if (typeof data.total === 'number') return Math.abs(data.total)
    if (typeof data.amountTotal === 'number') return Math.abs(data.amountTotal)
    if (typeof data.amountAbs === 'number') return Math.abs(data.amountAbs)
    if (typeof data.amount === 'number') return Math.abs(data.amount)
    return 0
  }

  private async dispatchWrite(dataset: FgDataset, rows: ParsedRow<any>[], batchId: string) {
    switch (dataset) {
      case 'BANK':
        return this.writeChunks(rows, (row) => this.upsertBank(row.data, batchId))
      case 'REIMBURSEMENT':
      case 'MAIN_LEDGER':
        return this.writeChunks(rows, (row) => this.upsertReimbursement(row.data, batchId))
      case 'REIMB_PAYMENT':
        return this.writeChunks(rows, (row) => this.upsertPayment(row.data, batchId))
      case 'INVOICE_INPUT':
      case 'INVOICE_OUTPUT':
        return this.writeChunks(rows, (row) => this.upsertInvoice(row.data, batchId))
      case 'COA':
        return this.writeChunks(rows, (row) => this.upsertAccount(row.data))
      case 'EXCEPTION':
        return this.writeChunks(rows, (row) => this.upsertException(row.data, batchId))
      default:
        throw new BadRequestException(`不支持的数据集：${dataset}`)
    }
  }

  private async writeChunks(rows: ParsedRow<any>[], fn: (row: ParsedRow<any>) => Promise<unknown>) {
    const chunkSize = 25
    for (let i = 0; i < rows.length; i += chunkSize) {
      await Promise.all(rows.slice(i, i + chunkSize).map(fn))
    }
  }

  private async upsertBank(data: any, batchId: string) {
    const payload = {
      entityCode: data.entityCode,
      entityName: data.entityName,
      storeName: data.storeName,
      accountNo: data.accountNo,
      txnDate: data.txnDate,
      txnTime: data.txnTime,
      direction: data.direction,
      amount: new Prisma.Decimal(Number(data.amount).toFixed(2)),
      balance: data.balance == null ? null : new Prisma.Decimal(Number(data.balance).toFixed(2)),
      counterpartyName: data.counterpartyName,
      counterpartyAccount: data.counterpartyAccount,
      counterpartyBank: data.counterpartyBank,
      txnType: data.txnType,
      memo: data.memo,
      sourceFile: data.sourceFile,
      sourceRow: data.sourceRow,
      importBatchId: batchId,
    }
    return this.prisma.fgBankTxn.upsert({
      where: { serialNo: data.serialNo },
      update: payload,
      create: { ...payload, serialNo: data.serialNo },
    })
  }

  private async upsertReimbursement(data: any, batchId: string) {
    const payload = {
      date: data.date,
      month: data.month,
      item: data.item,
      handler: data.handler,
      statusRaw: data.statusRaw,
      payerName: data.payerName,
      payerCode: data.payerCode,
      expenseEntityName: data.expenseEntityName,
      expenseEntityCode: data.expenseEntityCode,
      attributionEntityCode: data.attributionEntityCode,
      attributionBasis: data.attributionBasis,
      amountOriginal: new Prisma.Decimal(Number(data.amountOriginal).toFixed(2)),
      direction: data.direction,
      amountAbs: new Prisma.Decimal(Number(data.amountAbs).toFixed(2)),
      invoiceNo: data.invoiceNo,
      sellerName: data.sellerName,
      invoiceDate: data.invoiceDate,
      bankAmount: data.bankAmount == null ? null : new Prisma.Decimal(Number(data.bankAmount).toFixed(2)),
      bankTime: data.bankTime,
      bankCounterparty: data.bankCounterparty,
      remark: data.remark,
      dataFlag: data.dataFlag,
      importBatchId: batchId,
      paymentStatus: this.paymentStatusOf(data),
      invoiceStatus: data.invoiceNo ? 'PENDING' : 'MISSING',
    } as Prisma.FgReimbursementUncheckedUpdateInput
    return this.prisma.fgReimbursement.upsert({
      where: { sourceTable_sourceNo: { sourceTable: data.sourceTable, sourceNo: data.sourceNo } },
      update: payload,
      create: { ...payload, sourceTable: data.sourceTable, sourceNo: data.sourceNo } as Prisma.FgReimbursementUncheckedCreateInput,
    })
  }

  private paymentStatusOf(data: any): 'PAID' | 'UNPAID' | 'TO_CONFIRM' | 'NO_PAYMENT' {
    if (data.direction === 'INCOME' || data.direction === 'ZERO' || data.direction === 'PAYMENT') return 'NO_PAYMENT'
    if (String(data.statusRaw || '').includes('未报销')) return 'UNPAID'
    if (String(data.statusRaw || '').includes('已报销')) {
      return data.bankAmount != null || data.bankTime || data.bankCounterparty ? 'PAID' : 'TO_CONFIRM'
    }
    return 'TO_CONFIRM'
  }

  private async upsertPayment(data: any, batchId: string) {
    const payload = {
      sourceTable: data.sourceTable,
      date: data.date,
      month: data.month,
      payerName: data.payerName,
      payerCode: data.payerCode,
      amount: new Prisma.Decimal(Number(data.amount).toFixed(2)),
      bankCounterparty: data.bankCounterparty,
      bankTime: data.bankTime,
      remark: data.remark,
      importBatchId: batchId,
    }
    return this.prisma.fgReimbursementPayment.upsert({
      where: { sourceNo: data.sourceNo },
      update: payload,
      create: { ...payload, sourceNo: data.sourceNo },
    })
  }

  private async upsertInvoice(data: any, batchId: string) {
    const payload = {
      kind: data.kind,
      entityCode: data.entityCode,
      entityName: data.entityName,
      yearMonth: data.yearMonth,
      invoiceDate: data.invoiceDate,
      invoiceNo: data.invoiceNo,
      sellerTaxNo: data.sellerTaxNo,
      sellerName: data.sellerName,
      buyerTaxNo: data.buyerTaxNo,
      buyerName: data.buyerName,
      amount: new Prisma.Decimal(Number(data.amount).toFixed(2)),
      tax: new Prisma.Decimal(Number(data.tax).toFixed(2)),
      total: new Prisma.Decimal(Number(data.total).toFixed(2)),
      taxRate: data.taxRate,
      status: data.status,
      isPositive: data.isPositive,
      invoiceType: data.invoiceType,
      riskLevel: data.riskLevel,
      relatedParty: data.relatedParty,
      checkStatus: data.checkStatus,
      evidence: data.evidence,
      importBatchId: batchId,
    } as Prisma.FgInvoiceUncheckedUpdateInput
    return this.prisma.fgInvoice.upsert({
      where: { dedupeKey: data.dedupeKey },
      update: payload,
      create: { ...payload, dedupeKey: data.dedupeKey } as Prisma.FgInvoiceUncheckedCreateInput,
    })
  }

  private async upsertAccount(data: any) {
    const payload = {
      name: data.name,
      level: data.level,
      isDetail: data.isDetail,
      direction: data.direction,
      category: data.category,
      presetAux: data.presetAux,
      suggestedAux: data.suggestedAux,
      requiredNote: data.requiredNote,
      usageNote: data.usageNote,
      applicableEntity: data.applicableEntity,
      fsItem: data.fsItem,
    }
    return this.prisma.fgAccount.upsert({
      where: { code: data.code },
      update: payload,
      create: { ...payload, code: data.code },
    })
  }

  private async upsertException(data: any, batchId: string) {
    const payload = {
      category: data.category,
      objectType: data.objectType,
      objectId: data.objectId,
      count: data.count,
      amount: data.amount == null ? null : new Prisma.Decimal(Number(data.amount).toFixed(2)),
      fact: data.fact,
      suggestion: data.suggestion,
      owner: data.owner,
      dueDate: data.dueDate,
      status: data.status,
      result: data.status === 'CLOSED' ? '历史台账已关闭' : null,
      closedAt: data.status === 'CLOSED' ? new Date() : null,
      importBatchId: batchId,
    } as Prisma.FgExceptionUncheckedUpdateInput
    return this.prisma.fgException.upsert({
      where: { code: data.code },
      update: payload,
      create: { ...payload, code: data.code } as Prisma.FgExceptionUncheckedCreateInput,
    })
  }

  private async refreshReimbursementFlags() {
    await this.prisma.$executeRawUnsafe(`
      UPDATE fg_reimbursement SET
        payment_status = CASE
          WHEN direction IN ('INCOME','ZERO','PAYMENT') THEN 'NO_PAYMENT'
          WHEN status_raw LIKE '%未报销%' THEN 'UNPAID'
          WHEN status_raw LIKE '%已报销%' AND (bank_amount IS NOT NULL OR bank_time IS NOT NULL OR bank_counterparty IS NOT NULL) THEN 'PAID'
          WHEN status_raw LIKE '%已报销%' THEN 'TO_CONFIRM'
          ELSE 'TO_CONFIRM'
        END,
        invoice_status = CASE
          WHEN invoice_no IS NULL OR invoice_no = '' THEN 'MISSING'
          ELSE 'PENDING'
        END
    `)
    await this.prisma.$executeRawUnsafe(`
      UPDATE fg_reimbursement r
      JOIN fg_invoice i ON i.kind = 'INPUT' AND i.invoice_no = r.invoice_no
      SET r.invoice_status = 'MATCHED'
      WHERE r.invoice_no IS NOT NULL AND r.invoice_no <> ''
    `)
  }
}
