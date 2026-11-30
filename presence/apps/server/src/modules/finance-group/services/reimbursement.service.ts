import { BadRequestException, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'

type ReimbursementQuery = {
  page?: number
  pageSize?: number
  month?: string
  entityCode?: string
  handler?: string
  status?: string
  paymentStatus?: string
  invoiceStatus?: string
  direction?: string
  keyword?: string
  problemOnly?: boolean
}

@Injectable()
export class ReimbursementService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params: ReimbursementQuery) {
    const page = Math.max(1, Number(params.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20))
    const where: Prisma.FgReimbursementWhereInput = {}
    if (params.month) where.month = params.month
    if (params.entityCode) {
      where.OR = [
        { payerCode: params.entityCode },
        { expenseEntityCode: params.entityCode },
        { attributionEntityCode: params.entityCode },
      ]
    }
    if (params.handler) where.handler = { contains: params.handler }
    if (params.status) where.statusRaw = params.status
    if (params.paymentStatus) where.paymentStatus = params.paymentStatus as any
    if (params.invoiceStatus) where.invoiceStatus = params.invoiceStatus as any
    if (params.direction) where.direction = params.direction as any
    if (params.keyword) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        {
          OR: [
            { item: { contains: params.keyword } },
            { remark: { contains: params.keyword } },
            { sellerName: { contains: params.keyword } },
            { handler: { contains: params.keyword } },
            { invoiceNo: { contains: params.keyword } },
          ],
        },
      ]
    }
    if (params.problemOnly) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        {
          OR: [
            { paymentStatus: { in: ['UNPAID', 'TO_CONFIRM'] } },
            { invoiceStatus: 'MISSING' },
            { matchStatus: 'UNMATCHED' },
          ],
        },
      ]
    }

    const [total, rows, aggregate] = await Promise.all([
      this.prisma.fgReimbursement.count({ where }),
      this.prisma.fgReimbursement.findMany({
        where,
        orderBy: [{ date: 'desc' }, { sourceNo: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.fgReimbursement.aggregate({
        where,
        _sum: { amountAbs: true },
      }),
    ])

    return {
      items: rows.map((row) => this.toView(row)),
      total,
      page,
      pageSize,
      summary: {
        amountTotal: Number(aggregate._sum.amountAbs ?? 0),
      },
    }
  }

  async summary(month?: string) {
    const where: Prisma.FgReimbursementWhereInput = month ? { month } : {}
    const [total, expenseRows, paid, unpaid, toConfirm, missingInvoice] = await Promise.all([
      this.prisma.fgReimbursement.count({ where }),
      this.prisma.fgReimbursement.aggregate({ where: { ...where, direction: 'EXPENSE' }, _sum: { amountAbs: true } }),
      this.prisma.fgReimbursement.count({ where: { ...where, paymentStatus: 'PAID' } }),
      this.prisma.fgReimbursement.count({ where: { ...where, paymentStatus: 'UNPAID' } }),
      this.prisma.fgReimbursement.count({ where: { ...where, paymentStatus: 'TO_CONFIRM' } }),
      this.prisma.fgReimbursement.count({ where: { ...where, invoiceStatus: 'MISSING' } }),
    ])
    return {
      total,
      expenseAmount: Number(expenseRows._sum.amountAbs ?? 0),
      paid,
      unpaid,
      toConfirm,
      missingInvoice,
    }
  }

  async detail(id: string) {
    const row = await this.prisma.fgReimbursement.findUnique({ where: { id } })
    if (!row) return null
    const center = row.date.getTime()
    const day = 86_400_000
    const [bankCandidates, invoiceCandidates, matchItems] = await Promise.all([
      this.prisma.fgBankTxn.findMany({
        where: {
          direction: 'OUT',
          amount: { gte: new Prisma.Decimal(row.amountAbs).minus(0.01), lte: new Prisma.Decimal(row.amountAbs).plus(0.01) },
          txnDate: { gte: new Date(center - 15 * day), lte: new Date(center + 15 * day) },
        },
        orderBy: { txnDate: 'desc' },
        take: 20,
      }),
      this.prisma.fgInvoice.findMany({
        where: {
          kind: 'INPUT',
          OR: [
            ...(row.invoiceNo ? [{ invoiceNo: row.invoiceNo }] : []),
            {
              total: { gte: new Prisma.Decimal(row.amountAbs).minus(0.01), lte: new Prisma.Decimal(row.amountAbs).plus(0.01) },
              invoiceDate: { gte: new Date(center - 30 * day), lte: new Date(center + 30 * day) },
            },
          ],
        },
        orderBy: { invoiceDate: 'desc' },
        take: 20,
      }),
      this.prisma.fgMatchItem.findMany({
        where: { leftType: 'REIMBURSEMENT', leftId: id },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ])
    return {
      ...this.toView(row),
      raw: row,
      bankCandidates,
      invoiceCandidates,
      matchItems,
    }
  }

  async updateAccount(id: string, accountCode: string, operator: { adminId: string; username: string }, note?: string) {
    const account = await this.prisma.fgAccount.findUnique({ where: { code: accountCode } })
    if (!account) throw new BadRequestException(`科目不存在：${accountCode}`)
    const before = await this.prisma.fgReimbursement.findUnique({ where: { id } })
    if (!before) throw new BadRequestException('报销记录不存在')
    const updated = await this.prisma.fgReimbursement.update({
      where: { id },
      data: {
        accountOverride: accountCode,
        accountSuggested: accountCode,
        accountSuggestedName: account.name,
        accountKeyword: null,
        accountConfidence: 1,
      },
    })
    await this.prisma.fgAuditLog.create({
      data: {
        action: 'REIMB_ACCOUNT_OVERRIDE',
        objectType: 'REIMBURSEMENT',
        objectId: id,
        beforeJson: { accountOverride: before.accountOverride } as Prisma.InputJsonValue,
        afterJson: { accountOverride: accountCode, note: note || null } as Prisma.InputJsonValue,
        operatorId: operator.adminId,
        operatorName: operator.username,
      },
    })
    return this.toView(updated)
  }

  private toView(row: any) {
    return {
      id: row.id,
      sourceTable: row.sourceTable,
      sourceNo: row.sourceNo,
      date: row.date,
      month: row.month,
      item: row.item,
      handler: row.handler,
      statusRaw: row.statusRaw,
      payerName: row.payerName,
      payerCode: row.payerCode,
      expenseEntityName: row.expenseEntityName,
      expenseEntityCode: row.expenseEntityCode,
      attributionEntityCode: row.attributionEntityCode,
      attributionBasis: row.attributionBasis,
      amountOriginal: Number(row.amountOriginal),
      amountAbs: Number(row.amountAbs),
      direction: row.direction,
      invoiceNo: row.invoiceNo,
      sellerName: row.sellerName,
      invoiceDate: row.invoiceDate,
      bankAmount: row.bankAmount == null ? null : Number(row.bankAmount),
      bankTime: row.bankTime,
      bankCounterparty: row.bankCounterparty,
      remark: row.remark,
      dataFlag: row.dataFlag,
      account: {
        code: row.accountOverride || row.accountSuggested || '6602.99',
        name: row.accountSuggestedName || '其他',
        keyword: row.accountKeyword,
        confidence: row.accountConfidence,
        overridden: Boolean(row.accountOverride),
      },
      paymentStatus: row.paymentStatus,
      invoiceStatus: row.invoiceStatus,
      matchStatus: row.matchStatus,
      matchedAmount: Number(row.matchedAmount),
      voucherStatus: row.voucherStatus,
    }
  }
}
