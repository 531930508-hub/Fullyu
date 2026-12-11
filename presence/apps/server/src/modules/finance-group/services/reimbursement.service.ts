import { BadRequestException, Injectable } from '@nestjs/common'
import { FgExpenseNature, FgPayeeType, Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import { AccountSuggestService } from './account-suggest.service'
import { EMPLOYEE_REIMBURSEMENT_WHERE, advanceNameOf, advanceNameWhere } from './reimbursement-scope'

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
  origin?: string
  payeeType?: string
  expenseNature?: string
  scope?: string
  advanceName?: string
}

export interface ManualReimbursementInput {
  date: string
  item: string
  amount: number
  direction?: 'EXPENSE' | 'INCOME'
  handler?: string
  remark?: string
  invoiceNo?: string
  sellerName?: string
  payerCode?: string
  expenseEntityCode?: string
  attributionEntityCode?: string
  payeeType: 'EMPLOYEE' | 'SUPPLIER'
  payeeUserId?: string
  payeeSupplierId?: string
  expenseNature?: 'EXPENSE' | 'COST'
  accountCode?: string
}

export interface PayeeInput {
  payeeType: 'UNKNOWN' | 'EMPLOYEE' | 'SUPPLIER'
  payeeUserId?: string
  payeeSupplierId?: string
  expenseNature?: 'UNKNOWN' | 'EXPENSE' | 'COST'
}

@Injectable()
export class ReimbursementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountSuggest: AccountSuggestService,
  ) {}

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
    if (params.origin) where.origin = params.origin as any
    if (params.payeeType) where.payeeType = params.payeeType as any
    if (params.expenseNature) where.expenseNature = params.expenseNature as any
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
    this.applyScope(where, params.scope, params.advanceName)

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

  async summary(month?: string, scope?: string) {
    const where: Prisma.FgReimbursementWhereInput = month ? { month } : {}
    this.applyScope(where, scope)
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
    const [bankCandidates, invoiceCandidates, matchItems, settlementItem] = await Promise.all([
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
      this.prisma.fgReimbursementSettlementItem.findFirst({
        where: { reimbursementId: id },
        include: { settlement: true },
      }),
    ])
    return {
      ...this.toView(row),
      raw: row,
      bankCandidates,
      invoiceCandidates,
      matchItems,
      settlement: settlementItem?.settlement || null,
    }
  }

  private applyScope(where: Prisma.FgReimbursementWhereInput, scope?: string, advanceName?: string) {
    const conditions = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [])]
    if (scope === 'EMPLOYEE') conditions.push(EMPLOYEE_REIMBURSEMENT_WHERE)
    else if (scope === 'OTHER') conditions.push({ NOT: EMPLOYEE_REIMBURSEMENT_WHERE })
    if (advanceName) conditions.push(advanceNameWhere(advanceName))
    if (conditions.length) where.AND = conditions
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

  async createManual(input: ManualReimbursementInput, operator: { adminId: string; username: string }) {
    const amount = Math.abs(Number(input.amount))
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('金额必须大于 0')
    const item = (input.item || '').trim()
    if (!item) throw new BadRequestException('请填写报销事项')
    const date = this.parseBizDate(input.date)
    if (!date) throw new BadRequestException('日期格式无效')
    const direction = input.direction === 'INCOME' ? 'INCOME' : 'EXPENSE'
    const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`

    const attributionCode = (input.attributionEntityCode || input.expenseEntityCode || '').trim()
    if (!attributionCode) throw new BadRequestException('请选择费用归属主体')
    const attribution = await this.entityOf(attributionCode)
    const payerCode = (input.payerCode || attributionCode).trim()
    const payer = payerCode === attributionCode ? attribution : await this.entityOf(payerCode)
    const expenseCode = (input.expenseEntityCode || attributionCode).trim()
    const expenseEntity = expenseCode === attributionCode ? attribution : await this.entityOf(expenseCode)

    const payee = await this.resolvePayee({
      payeeType: input.payeeType,
      payeeUserId: input.payeeUserId,
      payeeSupplierId: input.payeeSupplierId,
      expenseNature: input.expenseNature,
    })
    const accountOverride = await this.accountOf(input.accountCode)
    const suggestion = await this.accountSuggest.suggest({
      item,
      remark: input.remark,
      sellerName: input.sellerName,
      override: accountOverride,
    })
    const invoiceNo = (input.invoiceNo || '').trim() || null
    const sourceNo = `MAN-${month}-${Date.now().toString(36).toUpperCase()}`

    const row = await this.prisma.fgReimbursement.create({
      data: {
        sourceTable: 'MANUAL',
        sourceNo,
        origin: 'MANUAL',
        date,
        month,
        item,
        handler: input.handler?.trim() || null,
        statusRaw: '手工录入',
        payerName: payer.name,
        payerCode,
        expenseEntityName: expenseEntity.name,
        expenseEntityCode: expenseCode,
        attributionEntityCode: attributionCode,
        attributionBasis: '手工录入',
        amountOriginal: new Prisma.Decimal((direction === 'EXPENSE' ? -amount : amount).toFixed(2)),
        direction,
        amountAbs: new Prisma.Decimal(amount.toFixed(2)),
        invoiceNo,
        sellerName: input.sellerName?.trim() || null,
        invoiceDate: null,
        bankAmount: null,
        bankTime: null,
        bankCounterparty: null,
        remark: input.remark?.trim() || null,
        payeeType: payee.payeeType,
        payeeUserId: payee.payeeUserId,
        payeeName: payee.payeeName,
        payeeSupplierId: payee.payeeSupplierId,
        expenseNature: payee.expenseNature,
        accountOverride,
        accountSuggested: suggestion.accountCode,
        accountSuggestedName: suggestion.accountName,
        accountKeyword: suggestion.keyword,
        accountConfidence: suggestion.confidence,
        paymentStatus: direction === 'INCOME' ? 'NO_PAYMENT' : 'UNPAID',
        invoiceStatus: invoiceNo ? 'PENDING' : 'MISSING',
      },
    })
    await this.log(operator, 'REIMB_MANUAL_CREATE', row.id, null, this.toView(row))
    return this.toView(row)
  }

  async updateManual(id: string, input: Partial<ManualReimbursementInput>, operator: { adminId: string; username: string }) {
    const before = await this.prisma.fgReimbursement.findUnique({ where: { id } })
    if (!before) throw new BadRequestException('报销记录不存在')
    if (before.origin !== 'MANUAL') throw new BadRequestException('仅手工录入的报销可编辑，导入记录请调整支付对象或科目')

    const data: Prisma.FgReimbursementUpdateInput = {}
    if (input.date !== undefined) {
      const date = this.parseBizDate(input.date)
      if (!date) throw new BadRequestException('日期格式无效')
      data.date = date
      data.month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
    }
    if (input.item !== undefined) {
      const item = input.item.trim()
      if (!item) throw new BadRequestException('请填写报销事项')
      data.item = item
    }
    if (input.amount !== undefined) {
      const amount = Math.abs(Number(input.amount))
      if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('金额必须大于 0')
      const direction = input.direction || (before.direction as 'EXPENSE' | 'INCOME')
      data.amountAbs = new Prisma.Decimal(amount.toFixed(2))
      data.amountOriginal = new Prisma.Decimal((direction === 'INCOME' ? amount : -amount).toFixed(2))
    } else if (input.direction !== undefined) {
      const amount = Number(before.amountAbs)
      data.amountOriginal = new Prisma.Decimal((input.direction === 'INCOME' ? amount : -amount).toFixed(2))
    }
    if (input.direction !== undefined) data.direction = input.direction === 'INCOME' ? 'INCOME' : 'EXPENSE'
    if (input.handler !== undefined) data.handler = input.handler?.trim() || null
    if (input.remark !== undefined) data.remark = input.remark?.trim() || null
    if (input.sellerName !== undefined) data.sellerName = input.sellerName?.trim() || null
    if (input.invoiceNo !== undefined) {
      const invoiceNo = input.invoiceNo?.trim() || null
      data.invoiceNo = invoiceNo
      data.invoiceStatus = invoiceNo ? 'PENDING' : 'MISSING'
    }
    if (input.payerCode) {
      const entity = await this.entityOf(input.payerCode)
      data.payerCode = entity.code
      data.payerName = entity.name
    }
    if (input.expenseEntityCode) {
      const entity = await this.entityOf(input.expenseEntityCode)
      data.expenseEntityCode = entity.code
      data.expenseEntityName = entity.name
    }
    if (input.attributionEntityCode) {
      const entity = await this.entityOf(input.attributionEntityCode)
      data.attributionEntityCode = entity.code
    }
    if (input.accountCode !== undefined) {
      const accountOverride = await this.accountOf(input.accountCode)
      data.accountOverride = accountOverride
      if (accountOverride) {
        const account = await this.prisma.fgAccount.findUnique({ where: { code: accountOverride } })
        data.accountSuggested = accountOverride
        data.accountSuggestedName = account?.name || accountOverride
        data.accountConfidence = 1
        data.accountKeyword = null
      }
    }
    if (input.payeeType !== undefined) {
      const payee = await this.resolvePayee({
        payeeType: input.payeeType,
        payeeUserId: input.payeeUserId,
        payeeSupplierId: input.payeeSupplierId,
        expenseNature: input.expenseNature,
      })
      Object.assign(data, {
        payeeType: payee.payeeType,
        payeeUserId: payee.payeeUserId,
        payeeName: payee.payeeName,
        payeeSupplierId: payee.payeeSupplierId,
        expenseNature: payee.expenseNature,
      })
    } else if (input.expenseNature !== undefined) {
      data.expenseNature = input.expenseNature as FgExpenseNature
    }
    if (!Object.keys(data).length) return this.toView(before)

    const updated = await this.prisma.fgReimbursement.update({ where: { id }, data })
    await this.log(operator, 'REIMB_MANUAL_UPDATE', id, this.toView(before), this.toView(updated))
    return this.toView(updated)
  }

  async deleteManual(id: string, operator: { adminId: string; username: string }) {
    const row = await this.prisma.fgReimbursement.findUnique({ where: { id } })
    if (!row) throw new BadRequestException('报销记录不存在')
    if (row.origin !== 'MANUAL') throw new BadRequestException('仅手工录入的报销可删除')
    await this.prisma.fgMatchItem.deleteMany({ where: { leftType: 'REIMBURSEMENT', leftId: id } })
    await this.prisma.fgReimbursement.delete({ where: { id } })
    await this.log(operator, 'REIMB_MANUAL_DELETE', id, this.toView(row), null)
    return { ok: true }
  }

  async updatePayee(id: string, input: PayeeInput, operator: { adminId: string; username: string }) {
    const before = await this.prisma.fgReimbursement.findUnique({ where: { id } })
    if (!before) throw new BadRequestException('报销记录不存在')
    const payee = await this.resolvePayee(input)
    const updated = await this.prisma.fgReimbursement.update({
      where: { id },
      data: {
        payeeType: payee.payeeType,
        payeeUserId: payee.payeeUserId,
        payeeName: payee.payeeName,
        payeeSupplierId: payee.payeeSupplierId,
        expenseNature: payee.expenseNature,
      },
    })
    await this.log(operator, 'REIMB_PAYEE_SET', id, {
      payeeType: before.payeeType,
      payeeName: before.payeeName,
      expenseNature: before.expenseNature,
    }, {
      payeeType: payee.payeeType,
      payeeName: payee.payeeName,
      expenseNature: payee.expenseNature,
    })
    return this.toView(updated)
  }

  private async resolvePayee(input: {
    payeeType: 'UNKNOWN' | 'EMPLOYEE' | 'SUPPLIER'
    payeeUserId?: string
    payeeSupplierId?: string
    expenseNature?: 'UNKNOWN' | 'EXPENSE' | 'COST'
  }) {
    if (input.payeeType === 'EMPLOYEE') {
      if (!input.payeeUserId) throw new BadRequestException('请选择垫资员工')
      const user = await this.prisma.adminUser.findFirst({
        where: { id: input.payeeUserId, isActive: true },
        select: { id: true, name: true },
      })
      if (!user) throw new BadRequestException('垫资员工不存在或已停用')
      return {
        payeeType: FgPayeeType.EMPLOYEE,
        payeeUserId: user.id,
        payeeName: user.name,
        payeeSupplierId: null,
        expenseNature: (input.expenseNature as FgExpenseNature) || FgExpenseNature.UNKNOWN,
      }
    }
    if (input.payeeType === 'SUPPLIER') {
      if (!input.payeeSupplierId) throw new BadRequestException('请选择收款供应商')
      const supplier = await this.prisma.fgSupplier.findUnique({ where: { id: input.payeeSupplierId } })
      if (!supplier) throw new BadRequestException('供应商不存在')
      const nature = input.expenseNature === 'UNKNOWN' ? undefined : (input.expenseNature as FgExpenseNature)
      const resolved = nature || supplier.defaultExpenseNature
      if (!resolved) throw new BadRequestException('对公直付必须选择费用化或进成本')
      return {
        payeeType: FgPayeeType.SUPPLIER,
        payeeUserId: null,
        payeeName: supplier.name,
        payeeSupplierId: supplier.id,
        expenseNature: resolved,
      }
    }
    return {
      payeeType: FgPayeeType.UNKNOWN,
      payeeUserId: null,
      payeeName: null,
      payeeSupplierId: null,
      expenseNature: FgExpenseNature.UNKNOWN,
    }
  }

  private async entityOf(code: string) {
    const entity = await this.prisma.fgEntity.findUnique({ where: { code } })
    if (!entity || !entity.active) throw new BadRequestException(`主体不存在：${code}`)
    return entity
  }

  private async accountOf(code?: string | null) {
    const value = (code || '').trim()
    if (!value) return null
    const account = await this.prisma.fgAccount.findUnique({ where: { code: value } })
    if (!account) throw new BadRequestException(`科目不存在：${value}`)
    return account.code
  }

  private parseBizDate(value: string): Date | null {
    const match = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (!match) return null
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    return Number.isNaN(date.getTime()) ? null : date
  }

  private async log(
    operator: { adminId: string; username: string },
    action: string,
    objectId: string,
    before: unknown,
    after: unknown,
  ) {
    await this.prisma.fgAuditLog.create({
      data: {
        action,
        objectType: 'REIMBURSEMENT',
        objectId,
        beforeJson: (before ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        afterJson: (after ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        operatorId: operator.adminId,
        operatorName: operator.username,
      },
    })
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
      origin: row.origin,
      payeeType: row.payeeType,
      payeeUserId: row.payeeUserId,
      payeeName: row.payeeName,
      payeeSupplierId: row.payeeSupplierId,
      expenseNature: row.expenseNature,
      advanceName: advanceNameOf(row),
      attachments: row.attachments,
    }
  }
}
