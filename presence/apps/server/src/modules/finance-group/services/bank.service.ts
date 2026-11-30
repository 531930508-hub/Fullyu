import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'

type BankQuery = {
  page?: number
  pageSize?: number
  entityCode?: string
  dateFrom?: string
  dateTo?: string
  direction?: string
  keyword?: string
  counterpartyName?: string
  storeName?: string
  matchStatus?: string
  supplierId?: string
  minAmount?: number
  maxAmount?: number
}

@Injectable()
export class BankService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params: BankQuery) {
    const page = Math.max(1, Number(params.page) || 1)
    const pageSize = Math.min(200, Math.max(1, Number(params.pageSize) || 20))
    const where: Prisma.FgBankTxnWhereInput = {}
    if (params.entityCode) where.entityCode = params.entityCode
    if (params.direction) where.direction = params.direction as any
    if (params.storeName) where.storeName = params.storeName
    if (params.matchStatus) where.matchStatus = params.matchStatus as any
    if (params.supplierId) where.supplierId = params.supplierId
    if (params.counterpartyName) where.counterpartyName = { contains: params.counterpartyName }
    if (params.dateFrom || params.dateTo) {
      where.txnDate = {}
      if (params.dateFrom) where.txnDate.gte = new Date(`${params.dateFrom}T00:00:00.000Z`)
      if (params.dateTo) where.txnDate.lte = new Date(`${params.dateTo}T00:00:00.000Z`)
    }
    if (params.minAmount != null || params.maxAmount != null) {
      where.amount = {}
      if (params.minAmount != null) where.amount.gte = new Prisma.Decimal(params.minAmount)
      if (params.maxAmount != null) where.amount.lte = new Prisma.Decimal(params.maxAmount)
    }
    if (params.keyword) {
      where.OR = [
        { counterpartyName: { contains: params.keyword } },
        { memo: { contains: params.keyword } },
        { txnType: { contains: params.keyword } },
        { serialNo: { contains: params.keyword } },
      ]
    }

    const [total, rows, inflow, outflow] = await Promise.all([
      this.prisma.fgBankTxn.count({ where }),
      this.prisma.fgBankTxn.findMany({
        where,
        orderBy: [{ txnDate: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.fgBankTxn.aggregate({ where: { ...where, direction: 'IN' }, _sum: { amount: true } }),
      this.prisma.fgBankTxn.aggregate({ where: { ...where, direction: 'OUT' }, _sum: { amount: true } }),
    ])

    const supplierIds = [...new Set(rows.map((r) => r.supplierId).filter(Boolean))] as string[]
    const suppliers = supplierIds.length
      ? await this.prisma.fgSupplier.findMany({ where: { id: { in: supplierIds } }, select: { id: true, name: true, type: true } })
      : []
    const supplierMap = new Map(suppliers.map((s) => [s.id, s]))

    return {
      items: rows.map((row) => ({
        ...row,
        amount: Number(row.amount),
        balance: row.balance == null ? null : Number(row.balance),
        matchedAmount: Number(row.matchedAmount),
        supplier: row.supplierId ? supplierMap.get(row.supplierId) ?? null : null,
      })),
      total,
      page,
      pageSize,
      summary: {
        inflow: Number(inflow._sum.amount ?? 0),
        outflow: Number(outflow._sum.amount ?? 0),
        balance: await this.latestBalance(),
      },
    }
  }

  async latestBalance(): Promise<number> {
    const latest = await this.prisma.fgBankTxn.groupBy({
      by: ['entityCode'],
      _max: { txnDate: true },
    })
    let total = 0
    for (const item of latest) {
      if (!item._max.txnDate) continue
      const row = await this.prisma.fgBankTxn.findFirst({
        where: { entityCode: item.entityCode, txnDate: item._max.txnDate },
        orderBy: { id: 'desc' },
        select: { balance: true },
      })
      total += Number(row?.balance ?? 0)
    }
    return total
  }

  async detail(id: string) {
    const txn = await this.prisma.fgBankTxn.findUnique({ where: { id } })
    if (!txn) return null
    const [supplier, matchItems] = await Promise.all([
      txn.supplierId ? this.prisma.fgSupplier.findUnique({ where: { id: txn.supplierId } }) : null,
      this.prisma.fgMatchItem.findMany({ where: { rightType: 'BANK', rightId: id }, orderBy: { createdAt: 'desc' } }),
    ])
    return {
      ...txn,
      amount: Number(txn.amount),
      balance: txn.balance == null ? null : Number(txn.balance),
      matchedAmount: Number(txn.matchedAmount),
      supplier,
      matchItems,
    }
  }

  async updateCategory(
    id: string,
    data: { category?: string; supplierId?: string | null },
    operator: { adminId: string; username: string },
  ) {
    const before = await this.prisma.fgBankTxn.findUnique({ where: { id } })
    const updated = await this.prisma.fgBankTxn.update({
      where: { id },
      data: {
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.supplierId !== undefined ? { supplierId: data.supplierId } : {}),
      },
    })
    await this.prisma.fgAuditLog.create({
      data: {
        action: 'BANK_CATEGORY_UPDATE',
        objectType: 'BANK_TXN',
        objectId: id,
        beforeJson: { category: before?.category, supplierId: before?.supplierId },
        afterJson: { category: updated.category, supplierId: updated.supplierId },
        operatorId: operator.adminId,
        operatorName: operator.username,
      },
    })
    return updated
  }
}
