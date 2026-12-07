import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { createHash } from 'crypto'
import * as path from 'path'
import { FgDataset, FgImportStatus, Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import { parseBankWorkbook } from '../parsers/bank.parser'
import { parseCoaWorkbook } from '../parsers/coa.parser'
import { parseExceptionWorkbook } from '../parsers/exception.parser'
import { parseInternalTransferWorkbook } from '../parsers/internal-transfer.parser'
import { parseInvoiceWorkbook } from '../parsers/invoice.parser'
import { MgmtPackRow, parseMgmtPackWorkbook } from '../parsers/mgmt-pack.parser'
import { MonthlyDetailMeta, parseMonthlyDetailWorkbook } from '../parsers/monthly-detail.parser'
import { parseQingliaoLaborWorkbook } from '../parsers/qingliao-labor.parser'
import { parseQingliaoOperatingWorkbook } from '../parsers/qingliao-operating.parser'
import { parseR09VoucherWorkbook } from '../parsers/r09-voucher.parser'
import {
  parseMainLedgerWorkbook,
  parseReimbursementPaymentWorkbook,
  parseReimbursementWorkbook,
} from '../parsers/reimbursement.parser'
import { loadWorkbookFromBase64, ParseResult, ParsedRow } from '../parsers/workbook'
import { AccountSuggestService } from './account-suggest.service'
import { KingdeeService } from './kingdee.service'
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

export interface ImportOptions {
  supplierId?: string
  supplierName?: string
  period?: string
  businessLine?: string
  entityCode?: string
}

const MAX_FILE_BYTES = 10 * 1024 * 1024

@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly accountSuggest: AccountSuggestService,
    private readonly supplierService: SupplierService,
    private readonly kingdee: KingdeeService,
  ) {}

  async import(
    dataset: FgDataset,
    fileName: string,
    base64: string,
    operator: string,
    options: ImportOptions = {},
  ): Promise<ImportResult> {
    const buffer = Buffer.from(base64 || '', 'base64')
    if (!buffer.length) throw new BadRequestException('文件内容为空')
    if (buffer.length > MAX_FILE_BYTES) throw new BadRequestException('文件超过 10MB，请拆分后上传')
    const safeName = path.basename(fileName || 'upload.xlsx').slice(0, 200)
    const hash = createHash('sha256').update(buffer).digest('hex')

    const monthlyMeta = dataset === 'MONTHLY_DETAIL' ? await this.resolveMonthlyMeta(options) : null

    // 月结账单同一文件可能分业务线多次导入，重复控制交给行级 dedupeKey
    const duplicate = dataset === 'MONTHLY_DETAIL' ? null : await this.prisma.fgImportBatch.findFirst({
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
      const result = await this.dispatchParse(dataset, wb, safeName, hash, monthlyMeta)
      const rows = result.rows
      if (!rows.length && result.errors.length) {
        throw new BadRequestException(result.errors[0]?.message || '没有可导入的数据行')
      }

      const amountTotal = rows.reduce((sum, row) => sum + this.amountOf(row), 0)
      await this.dispatchWrite(dataset, rows, batch.id, operator)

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
            ...(result.meta ? { datasetMeta: result.meta } : {}),
            ...(monthlyMeta
              ? {
                  supplierId: monthlyMeta.supplierId,
                  supplierName: monthlyMeta.supplierName,
                  period: monthlyMeta.period,
                  businessLine: monthlyMeta.businessLine,
                  entityCode: monthlyMeta.entityCode,
                }
              : {}),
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

  private dispatchParse(
    dataset: FgDataset,
    wb: Awaited<ReturnType<typeof loadWorkbookFromBase64>>,
    fileName: string,
    fileHash: string,
    monthlyMeta: MonthlyDetailMeta | null,
  ) {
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
      case 'MONTHLY_DETAIL':
        if (!monthlyMeta) throw new BadRequestException('月结明细缺少供应商或账期')
        return parseMonthlyDetailWorkbook(wb, monthlyMeta, fileName)
      case 'INTERNAL_TRANSFER':
        return parseInternalTransferWorkbook(wb, fileName)
      case 'R09_VOUCHER':
        return parseR09VoucherWorkbook(wb)
      case 'QINGLIAO_OPERATING':
        return parseQingliaoOperatingWorkbook(wb, fileName, fileHash)
      case 'QINGLIAO_LABOR':
        return parseQingliaoLaborWorkbook(wb, fileName, fileHash)
      case 'MGMT_PACK':
        return parseMgmtPackWorkbook(wb, fileName, fileHash)
      default:
        throw new BadRequestException(`不支持的数据集：${dataset}`)
    }
  }

  private amountOf(row: ParsedRow<any>): number {
    const data = row.data
    if (data.kind === 'COST') return Math.abs(data.amountA)
    if (data.kind === 'DEPRECIATION') return Math.abs(data.currentAmountA)
    if (
      data.kind === 'DEPRECIATION_MONTH' ||
      data.kind === 'RENT' ||
      data.kind === 'HQ_FEE' ||
      data.kind === 'MONTHLY' ||
      data.kind === 'MONTHLY_REVENUE'
    ) {
      return 0
    }
    if (typeof data.total === 'number') return Math.abs(data.total)
    if (typeof data.amountTotal === 'number') return Math.abs(data.amountTotal)
    if (typeof data.amountAbs === 'number') return Math.abs(data.amountAbs)
    if (typeof data.netAmount === 'number') return Math.abs(data.netAmount)
    if (typeof data.amount === 'number') return Math.abs(data.amount)
    if (typeof data.debit === 'number') return Math.abs(data.debit)
    return 0
  }

  private async dispatchWrite(
    dataset: FgDataset,
    rows: ParsedRow<any>[],
    batchId: string,
    operator: string,
  ) {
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
      case 'MONTHLY_DETAIL':
        return this.writeChunks(rows, (row) => this.upsertMonthlyDetail(row.data, batchId))
      case 'INTERNAL_TRANSFER':
        return this.writeChunks(rows, (row) => this.upsertInternalTransfer(row.data, batchId))
      case 'R09_VOUCHER':
        return this.writeR09VoucherGroups(rows, operator)
      case 'QINGLIAO_OPERATING':
        return this.writeChunks(rows, (row) => this.upsertQingliaoOperating(row.data, batchId))
      case 'QINGLIAO_LABOR':
        return this.writeChunks(rows, (row) => this.upsertQingliaoLabor(row.data, batchId))
      case 'MGMT_PACK':
        return this.writeMgmtPack(rows as ParsedRow<MgmtPackRow>[], batchId)
      default:
        throw new BadRequestException(`不支持的数据集：${dataset}`)
    }
  }

  private async resolveMonthlyMeta(options: ImportOptions): Promise<MonthlyDetailMeta> {
    if (!options.supplierId) throw new BadRequestException('月结明细必须先选择供应商')
    if (!options.period) throw new BadRequestException('月结明细必须选择账期')
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(options.period)) {
      throw new BadRequestException(`账期格式应为 YYYY-MM：${options.period}`)
    }
    const supplier = await this.prisma.fgSupplier.findUnique({ where: { id: options.supplierId } })
    if (!supplier) throw new BadRequestException('供应商不存在，请先导入银行流水或报销数据')
    return {
      supplierId: supplier.id,
      supplierName: supplier.name,
      period: options.period,
      businessLine: options.businessLine?.trim() || null,
      entityCode: options.entityCode?.trim() || null,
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
      // 原始招行导出没有门店列，重复导入时不能把已归属的门店清空
      update: { ...payload, storeName: data.storeName ?? undefined },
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

  private async upsertMonthlyDetail(data: any, batchId: string) {
    const payload = {
      supplierId: data.supplierId,
      supplierName: data.supplierName,
      entityCode: data.entityCode,
      period: data.period,
      businessLine: data.businessLine,
      detailNo: data.detailNo,
      detailDate: data.detailDate,
      amount: new Prisma.Decimal(Number(data.amount).toFixed(2)),
      taxAmount: data.taxAmount == null ? null : new Prisma.Decimal(Number(data.taxAmount).toFixed(2)),
      category: data.category,
      userRef: data.userRef,
      storeName: data.storeName,
      remark: data.remark,
      rawJson: data.rawJson as Prisma.InputJsonValue,
      sourceFile: data.sourceFile,
      sourceRow: data.sourceRow,
      importBatchId: batchId,
    } as Prisma.FgMonthlyDetailUncheckedUpdateInput
    return this.prisma.fgMonthlyDetail.upsert({
      where: { dedupeKey: data.dedupeKey },
      update: payload,
      create: { ...payload, dedupeKey: data.dedupeKey } as Prisma.FgMonthlyDetailUncheckedCreateInput,
    })
  }

  private async upsertInternalTransfer(data: any, batchId: string) {
    const payload = {
      period: data.period,
      txnDate: data.txnDate,
      fromEntityCode: data.fromEntityCode,
      toEntityCode: data.toEntityCode,
      amount: new Prisma.Decimal(Number(data.amount).toFixed(2)),
      payerSerialNo: data.payerSerialNo,
      payeeSerialNo: data.payeeSerialNo,
      bothSides: data.bothSides,
      memo: data.memo,
      sourceFile: data.sourceFile,
      sourceRow: data.sourceRow,
      importBatchId: batchId,
    }
    return this.prisma.fgInternalTransfer.upsert({
      where: { dedupeKey: data.dedupeKey },
      update: payload,
      create: { ...payload, dedupeKey: data.dedupeKey },
    })
  }

  private async upsertQingliaoOperating(data: any, batchId: string) {
    const payload = {
      period: data.period,
      entityCode: data.entityCode,
      storeName: data.storeName,
      category: data.category,
      channel: data.channel,
      orderCount: data.orderCount,
      amount: new Prisma.Decimal(Number(data.amount).toFixed(2)),
      refund: new Prisma.Decimal(Number(data.refund).toFixed(2)),
      netAmount: new Prisma.Decimal(Number(data.netAmount).toFixed(2)),
      sourceFile: data.sourceFile,
      sourceSheet: data.sourceSheet,
      sourceRow: data.sourceRow,
      importBatchId: batchId,
    }
    return this.prisma.fgQingliaoOperating.upsert({
      where: { dedupeKey: data.dedupeKey },
      update: payload,
      create: { ...payload, dedupeKey: data.dedupeKey },
    })
  }

  private async upsertQingliaoLabor(data: any, batchId: string) {
    const payload = {
      period: data.period,
      entityCode: data.entityCode,
      storeName: data.storeName,
      therapist: data.therapist,
      duration: new Prisma.Decimal(Number(data.duration).toFixed(2)),
      coefficient: new Prisma.Decimal(Number(data.coefficient).toFixed(4)),
      payAmount: new Prisma.Decimal(Number(data.payAmount).toFixed(2)),
      adjustment: new Prisma.Decimal(Number(data.adjustment).toFixed(2)),
      pretaxAmount: new Prisma.Decimal(Number(data.pretaxAmount).toFixed(2)),
      taxWithheld: new Prisma.Decimal(Number(data.taxWithheld).toFixed(2)),
      netPay: new Prisma.Decimal(Number(data.netPay).toFixed(2)),
      sourceFile: data.sourceFile,
      sourceSheet: data.sourceSheet,
      sourceRow: data.sourceRow,
      importBatchId: batchId,
    }
    return this.prisma.fgQingliaoLabor.upsert({
      where: { dedupeKey: data.dedupeKey },
      update: payload,
      create: { ...payload, dedupeKey: data.dedupeKey },
    })
  }

  private async writeR09VoucherGroups(rows: ParsedRow<any>[], operator: string) {
    const groups = new Map<string, ParsedRow<any>[]>()
    for (const row of rows) {
      const list = groups.get(row.data.batchNo) || []
      list.push(row)
      groups.set(row.data.batchNo, list)
    }

    for (const [batchNo, group] of groups) {
      const lines = group.slice().sort((a, b) => a.data.lineNo - b.data.lineNo)
      const periods = new Set(lines.map((line) => line.data.period))
      const entities = new Set(lines.map((line) => line.data.entityCode))
      if (periods.size !== 1 || entities.size !== 1) {
        throw new BadRequestException(`R-09 批次 ${batchNo} 的期间或主体不一致`)
      }
      const totalDebit = lines.reduce((sum, line) => sum + Number(line.data.debit || 0), 0)
      const totalCredit = lines.reduce((sum, line) => sum + Number(line.data.credit || 0), 0)
      if (Math.abs(totalDebit - totalCredit) > 0.005) {
        throw new BadRequestException(
          `R-09 批次 ${batchNo} 借贷不平衡：借方 ${totalDebit.toFixed(2)}，贷方 ${totalCredit.toFixed(2)}`,
        )
      }
      const period = lines[0].data.period as string
      const entityCode = lines[0].data.entityCode as string
      const voucherDate = lines[0].data.voucherDate as Date
      const bookCode = this.kingdee.bookOfEntity(entityCode) || `UNCONFIGURED-${entityCode}`

      const existing = await this.prisma.fgGlVoucher.findUnique({ where: { voucherNo: batchNo } })
      if (existing && existing.sourceType !== 'R09') {
        throw new BadRequestException(`凭证号 ${batchNo} 已被非 R-09 凭证占用`)
      }

      const voucherPayload = {
        voucherNo: batchNo,
        voucherWord: '记',
        bookCode,
        entityCode,
        period,
        voucherDate,
        currency: 'CNY',
        exchangeRate: new Prisma.Decimal(1),
        status: 'CONFIRMED' as const,
        sourceType: 'R09' as const,
        sourceId: batchNo,
        remark: `R-09 美团平台凭证 ${batchNo}${bookCode.startsWith('UNCONFIGURED-') ? '（金蝶账簿待配置）' : ''}`,
        totalDebit: new Prisma.Decimal(totalDebit.toFixed(2)),
        totalCredit: new Prisma.Decimal(totalCredit.toFixed(2)),
        createdBy: operator,
        confirmedBy: operator,
        confirmedAt: new Date(),
      }
      const entries = lines.map((line) => ({
        lineNo: line.data.lineNo as number,
        summary: line.data.summary as string,
        accountCode: line.data.accountCode as string,
        accountName: line.data.accountName as string,
        debit: new Prisma.Decimal(Number(line.data.debit || 0).toFixed(2)),
        credit: new Prisma.Decimal(Number(line.data.credit || 0).toFixed(2)),
        auxJson: line.data.auxText ? ({ text: line.data.auxText } as Prisma.InputJsonValue) : Prisma.JsonNull,
      }))

      if (existing) {
        await this.prisma.$transaction(async (tx) => {
          await tx.fgGlVoucherEntry.deleteMany({ where: { voucherId: existing.id } })
          await tx.fgGlVoucher.update({
            where: { id: existing.id },
            data: { ...voucherPayload, entries: { create: entries } },
          })
        })
      } else {
        await this.prisma.fgGlVoucher.create({
          data: { ...voucherPayload, entries: { create: entries } },
        })
      }
    }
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

  private async writeMgmtPack(rows: ParsedRow<MgmtPackRow>[], batchId: string) {
    const cost = rows.filter((r) => r.data.kind === 'COST').map((r) => r.data as Extract<MgmtPackRow, { kind: 'COST' }>)
    const depreciation = rows
      .filter((r) => r.data.kind === 'DEPRECIATION')
      .map((r) => r.data as Extract<MgmtPackRow, { kind: 'DEPRECIATION' }>)
    const depreciationMonths = rows
      .filter((r) => r.data.kind === 'DEPRECIATION_MONTH')
      .map((r) => r.data as Extract<MgmtPackRow, { kind: 'DEPRECIATION_MONTH' }>)
    const rent = rows.filter((r) => r.data.kind === 'RENT').map((r) => r.data as Extract<MgmtPackRow, { kind: 'RENT' }>)
    const hqFee = rows.filter((r) => r.data.kind === 'HQ_FEE').map((r) => r.data as Extract<MgmtPackRow, { kind: 'HQ_FEE' }>)
    const monthly = rows
      .filter((r) => r.data.kind === 'MONTHLY')
      .map((r) => r.data as Extract<MgmtPackRow, { kind: 'MONTHLY' }>)
    const monthlyRevenue = rows
      .filter((r) => r.data.kind === 'MONTHLY_REVENUE')
      .map((r) => r.data as Extract<MgmtPackRow, { kind: 'MONTHLY_REVENUE' }>)

    const missing = [
      cost.length ? '' : '成本明细',
      depreciation.length ? '' : '折旧资产',
      depreciationMonths.length ? '' : '折旧月度',
      rent.length ? '' : '房租分摊',
      hqFee.length ? '' : '管理费',
      monthly.length ? '' : '月度损益',
      monthlyRevenue.length ? '' : '月度收入',
    ].filter(Boolean)
    if (missing.length) {
      throw new BadRequestException(`管理口径数据集不完整，未写入：缺少 ${missing.join('、')}`)
    }

    const dec = (value: number) => new Prisma.Decimal(Number(value).toFixed(2))

    await this.prisma.$transaction(
      async (tx) => {
        await tx.fgMgmtCostLine.deleteMany({})
        await tx.fgMgmtDepreciation.deleteMany({})
        await tx.fgMgmtDepreciationMonth.deleteMany({})
        await tx.fgMgmtRentAllocation.deleteMany({})
        await tx.fgMgmtHqFee.deleteMany({})
        await tx.fgMgmtMonthlyPnl.deleteMany({})
        await tx.fgMgmtMonthlyRevenue.deleteMany({})

        await tx.fgMgmtCostLine.createMany({
          data: cost.map((data) => ({
            dedupeKey: data.dedupeKey,
            period: data.period,
            lineDate: data.lineDate,
            entityCode: data.entityCode,
            storeName: data.storeName,
            l1Key: data.l1Key,
            l1Name: data.l1Name,
            l2Key: data.l2Key,
            l2Name: data.l2Name,
            party: data.party,
            summary: data.summary,
            amountA: dec(data.amountA),
            amountB: dec(data.amountB),
            source: data.source,
            invoiceStatus: data.invoiceStatus,
            invoiceNo: data.invoiceNo,
            note: data.note,
            sourceRef: data.sourceRef,
            sourceFile: data.sourceFile,
            sourceSheet: data.sourceSheet,
            sourceRow: data.sourceRow,
            importBatchId: batchId,
          })),
        })

        await tx.fgMgmtDepreciation.createMany({
          data: depreciation.map((data) => ({
            dedupeKey: data.dedupeKey,
            period: data.period,
            entityCode: data.entityCode,
            storeName: data.storeName,
            assetName: data.assetName,
            category: data.category,
            l2Key: data.l2Key,
            firstPaymentDate: data.firstPaymentDate,
            lastPaymentDate: data.lastPaymentDate,
            originalValue: dec(data.originalValue),
            monthlyAmount: dec(data.monthlyAmount),
            currentAmountA: dec(data.currentAmountA),
            currentAmountB: dec(data.currentAmountB),
            accumulatedAmount: dec(data.accumulatedAmount),
            netValue: dec(data.netValue),
            note: data.note,
            sourceFile: data.sourceFile,
            sourceSheet: data.sourceSheet,
            sourceRow: data.sourceRow,
            importBatchId: batchId,
          })),
        })

        await tx.fgMgmtDepreciationMonth.createMany({
          data: depreciationMonths.map((data) => ({
            dedupeKey: data.dedupeKey,
            period: data.period,
            amountA: dec(data.amountA),
            amountB: data.amountB == null ? null : dec(data.amountB),
            note: data.note,
            sourceFile: data.sourceFile,
            sourceSheet: data.sourceSheet,
            sourceRow: data.sourceRow,
            importBatchId: batchId,
          })),
        })

        await tx.fgMgmtRentAllocation.createMany({
          data: rent.map((data) => ({
            dedupeKey: data.dedupeKey,
            period: data.period,
            entityCode: data.entityCode,
            storeName: data.storeName,
            revenueInclTax: dec(data.revenueInclTax),
            guaranteedRent: dec(data.guaranteedRent),
            percentageRent: dec(data.percentageRent),
            contractRent: dec(data.contractRent),
            propertyFee: dec(data.propertyFee),
            contractTotal: dec(data.contractTotal),
            paidRentProperty: dec(data.paidRentProperty),
            difference: dec(data.difference),
            statedUtilities: dec(data.statedUtilities),
            note: data.note,
            sourceFile: data.sourceFile,
            sourceSheet: data.sourceSheet,
            sourceRow: data.sourceRow,
            importBatchId: batchId,
          })),
        })

        await tx.fgMgmtHqFee.createMany({
          data: hqFee.map((data) => ({
            dedupeKey: data.dedupeKey,
            period: data.period,
            entityCode: data.entityCode,
            storeName: data.storeName,
            revenueInclTax: dec(data.revenueInclTax),
            feeNet: dec(data.feeNet),
            vatAmount: dec(data.vatAmount),
            invoiceInclTax: dec(data.invoiceInclTax),
            sourceFile: data.sourceFile,
            sourceSheet: data.sourceSheet,
            sourceRow: data.sourceRow,
            importBatchId: batchId,
          })),
        })

        await tx.fgMgmtMonthlyPnl.createMany({
          data: monthly.map((data) => ({
            dedupeKey: data.dedupeKey,
            period: data.period,
            entityCode: data.entityCode,
            storeName: data.storeName,
            revenue: dec(data.revenue),
            laborCost: dec(data.laborCost),
            rentProperty: dec(data.rentProperty),
            dormitory: dec(data.dormitory),
            meals: dec(data.meals),
            laundry: dec(data.laundry),
            consumables: dec(data.consumables),
            meituanPromotion: dec(data.meituanPromotion),
            meituanTechFee: dec(data.meituanTechFee),
            teamBuilding: dec(data.teamBuilding),
            directCostSubtotal: dec(data.directCostSubtotal),
            storeContributionExFee: dec(data.storeContributionExFee),
            managementFee: dec(data.managementFee),
            storeContributionIncFee: dec(data.storeContributionIncFee),
            sourceFile: data.sourceFile,
            sourceSheet: data.sourceSheet,
            sourceRow: data.sourceRow,
            importBatchId: batchId,
          })),
        })

        await tx.fgMgmtMonthlyRevenue.createMany({
          data: monthlyRevenue.map((data) => ({
            dedupeKey: data.dedupeKey,
            period: data.period,
            revenueInclTax: dec(data.revenueInclTax),
            sourceFile: data.sourceFile,
            sourceSheet: data.sourceSheet,
            sourceRow: data.sourceRow,
            importBatchId: batchId,
          })),
        })
      },
      { timeout: 120_000, maxWait: 10_000 },
    )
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
