import { BadRequestException, Injectable } from '@nestjs/common'
import { FgSupplierType, Prisma } from '@prisma/client'
import { PrismaService } from '../../../common/prisma.service'
import { entityCodeFromName } from '../parsers/types'

const COMPANY_HINTS = [
  '公司', '企业', '中心', '店', '厂', '工作室', '事务所', '局', '院', '所',
  '平台', '集团', '银行', '酒店', '餐饮', '商贸', '科技', '文化', '咨询',
  '服务部', '合作社', '学校', '医院', '政府', '委员会', '商行', '经营部',
]

const INTERNAL_HINTS = ['馥愈', '富愈', '世纪福愈', '时叙', '云阶', '香复', '赋愈之盟']

export function normalizeSupplierName(name: string): string {
  return (name || '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[（]/g, '(')
    .replace(/[）]/g, ')')
    .trim()
}

export function shouldCreateSupplier(name: string): boolean {
  const text = normalizeSupplierName(name)
  if (!text || text === '未知对方') return false
  if (entityCodeFromName(text)) return false
  if (/^[\u4e00-\u9fa5·]{2,4}$/.test(text)) return false
  return COMPANY_HINTS.some((hint) => text.includes(hint))
}

export function isInternalCounterparty(name: string): boolean {
  if (entityCodeFromName(name)) return true
  const text = normalizeSupplierName(name)
  return INTERNAL_HINTS.some((hint) => text.includes(hint))
}

export function classifySupplier(name: string, memo = ''): FgSupplierType {
  const text = `${name} ${memo}`
  if (/房租|租金|租赁/.test(text)) return 'RENT'
  if (/物业|物业管理/.test(text)) return 'PROPERTY'
  if (/灵活用工|云账户|好活|用工结算|劳务派遣|人力资源/.test(text)) return 'LABOR_PLATFORM'
  if (/美团|抖音|大众点评|小红书|支付宝|微信支付|财付通|平台结算|开店宝/.test(text)) return 'PLATFORM'
  if (/税务|税务局|社保|公积金|医保|财政局/.test(text)) return 'TAX'
  if (/物流|快递|运输|货运|顺丰|京东物流/.test(text)) return 'LOGISTICS'
  if (/采购|供应链|商贸|食品|茶叶|咖啡|原料|材料|经营部|商行/.test(text)) return 'PROCUREMENT'
  if (/咨询|顾问|设计|广告|文化|科技|信息|服务|工作室|事务所/.test(text)) return 'SERVICE'
  return 'OTHER'
}

@Injectable()
export class SupplierService {
  constructor(private readonly prisma: PrismaService) {}

  async enrichBankBatch(): Promise<void> {
    const rows = await this.prisma.fgBankTxn.findMany({
      where: { direction: 'OUT', supplierId: null },
      select: { counterpartyName: true, memo: true, category: true },
    })
    const names = new Map<string, { name: string; type: FgSupplierType; internal: boolean }>()
    for (const row of rows) {
      const name = row.counterpartyName?.trim()
      if (!name || name === '未知对方') continue
      if (names.has(name)) continue
      const internal = isInternalCounterparty(name)
      names.set(name, {
        name,
        type: internal ? 'INTERNAL' : classifySupplier(name, row.memo || ''),
        internal,
      })
    }

    for (const item of names.values()) {
      if (item.internal) {
        await this.prisma.fgBankTxn.updateMany({
          where: { counterpartyName: item.name, direction: 'OUT' },
          data: { category: '内部往来', supplierId: null },
        })
        continue
      }
      if (!shouldCreateSupplier(item.name)) {
        await this.prisma.fgBankTxn.updateMany({
          where: { counterpartyName: item.name, direction: 'OUT', supplierId: null },
          data: { category: '个人往来' },
        })
        continue
      }
      const supplier = await this.prisma.fgSupplier.upsert({
        where: { name: item.name },
        update: { normalizedName: normalizeSupplierName(item.name) },
        create: {
          name: item.name,
          normalizedName: normalizeSupplierName(item.name),
          type: item.type,
          isRelatedParty: false,
        },
      })
      await this.prisma.fgBankTxn.updateMany({
        where: { counterpartyName: item.name, direction: 'OUT', supplierId: null },
        data: { supplierId: supplier.id, category: item.type },
      })
    }
  }

  async list(params: {
    page?: number
    pageSize?: number
    keyword?: string
    type?: FgSupplierType
    relatedParty?: boolean
    contractStatus?: string
  }) {
    const page = Math.max(1, Number(params.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20))
    const where: Prisma.FgSupplierWhereInput = {}
    if (params.keyword) {
      where.OR = [
        { name: { contains: params.keyword } },
        { normalizedName: { contains: normalizeSupplierName(params.keyword) } },
      ]
    }
    if (params.type) where.type = params.type
    if (params.relatedParty != null) where.isRelatedParty = params.relatedParty
    if (params.contractStatus) where.contractStatus = params.contractStatus as any

    const [total, suppliers] = await Promise.all([
      this.prisma.fgSupplier.count({ where }),
      this.prisma.fgSupplier.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])
    if (!suppliers.length) return { items: [], total, page, pageSize }

    const ids = suppliers.map((s) => s.id)
    const names = suppliers.map((s) => s.name)
    const [payments, invoices] = await Promise.all([
      this.prisma.fgBankTxn.groupBy({
        by: ['supplierId'],
        where: { supplierId: { in: ids }, direction: 'OUT' },
        _count: { _all: true },
        _sum: { amount: true },
        _max: { txnDate: true },
      }),
      this.prisma.fgInvoice.groupBy({
        by: ['sellerName'],
        where: { kind: 'INPUT', sellerName: { in: names } },
        _count: { _all: true },
        _sum: { total: true },
      }),
    ])
    const payMap = new Map(payments.map((p) => [p.supplierId, p]))
    const invMap = new Map(invoices.map((i) => [i.sellerName, i]))

    const items = suppliers.map((s) => {
      const pay = payMap.get(s.id)
      const inv = invMap.get(s.name)
      return {
        ...s,
        paymentCount: pay?._count._all ?? 0,
        paymentTotal: Number(pay?._sum.amount ?? 0),
        lastPaymentAt: pay?._max.txnDate ?? null,
        invoiceCount: inv?._count._all ?? 0,
        invoiceTotal: Number(inv?._sum.total ?? 0),
      }
    })
    return { items, total, page, pageSize }
  }

  async detail(id: string) {
    const supplier = await this.prisma.fgSupplier.findUnique({ where: { id } })
    if (!supplier) return null
    const [bankTxns, invoices] = await Promise.all([
      this.prisma.fgBankTxn.findMany({
        where: { supplierId: id },
        orderBy: [{ txnDate: 'desc' }, { id: 'desc' }],
        take: 200,
      }),
      this.prisma.fgInvoice.findMany({
        where: { kind: 'INPUT', sellerName: supplier.name },
        orderBy: [{ invoiceDate: 'desc' }, { id: 'desc' }],
        take: 200,
      }),
    ])
    return {
      supplier,
      bankTxns,
      invoices,
      summary: {
        paymentCount: bankTxns.length,
        paymentTotal: bankTxns.reduce((sum, t) => sum + Number(t.amount), 0),
        invoiceCount: invoices.length,
        invoiceTotal: invoices.reduce((sum, i) => sum + Number(i.total), 0),
        unmatchedAmount: bankTxns
          .filter((t) => t.matchStatus !== 'CONFIRMED' && t.matchStatus !== 'SETTLED')
          .reduce((sum, t) => sum + Number(t.amount), 0),
      },
    }
  }

  async update(
    id: string,
    data: {
      type?: FgSupplierType
      contractStatus?: string
      note?: string
      settlementMode?: 'OTHER' | 'PER_ORDER' | 'MONTHLY'
      settlementDay?: number | null
      billingCycle?: string | null
      defaultExpenseNature?: 'UNKNOWN' | 'EXPENSE' | 'COST' | null
    },
  ) {
    if (data.settlementDay != null && (data.settlementDay < 1 || data.settlementDay > 31)) {
      throw new BadRequestException('结算日应在 1-31 之间')
    }
    return this.prisma.fgSupplier.update({
      where: { id },
      data: {
        ...(data.type ? { type: data.type } : {}),
        ...(data.contractStatus ? { contractStatus: data.contractStatus as any } : {}),
        ...(data.note !== undefined ? { note: data.note } : {}),
        ...(data.settlementMode ? { settlementMode: data.settlementMode } : {}),
        ...(data.settlementDay !== undefined ? { settlementDay: data.settlementDay } : {}),
        ...(data.billingCycle !== undefined ? { billingCycle: data.billingCycle } : {}),
        ...(data.defaultExpenseNature !== undefined ? { defaultExpenseNature: data.defaultExpenseNature } : {}),
      },
    })
  }

  async monthlyOverview(period: string) {
    this.assertPeriod(period)
    const details = await this.prisma.fgMonthlyDetail.groupBy({
      by: ['supplierId', 'supplierName'],
      where: { period },
      _count: { _all: true },
      _sum: { amount: true },
      _max: { detailDate: true },
    })
    const detailSupplierIds = details.map((d) => d.supplierId).filter((id): id is string => Boolean(id))
    const suppliers = await this.prisma.fgSupplier.findMany({
      where: {
        OR: [
          { settlementMode: 'MONTHLY' },
          ...(detailSupplierIds.length ? [{ id: { in: detailSupplierIds } }] : []),
        ],
      },
      orderBy: { name: 'asc' },
    })
    const supplierIds = suppliers.map((s) => s.id)
    const supplierNames = suppliers.map((s) => s.name)
    const start = this.monthStart(period)
    const end = this.monthEnd(period)

    const [bankRows, invoices, payees] = await Promise.all([
      this.prisma.fgBankTxn.groupBy({
        by: ['supplierId'],
        where: {
          supplierId: { in: supplierIds },
          direction: 'OUT',
          txnDate: { gte: start, lte: end },
        },
        _count: { _all: true },
        _sum: { amount: true },
      }),
      this.prisma.fgInvoice.groupBy({
        by: ['sellerName'],
        where: { kind: 'INPUT', sellerName: { in: supplierNames }, yearMonth: period },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.fgReimbursement.groupBy({
        by: ['payeeSupplierId'],
        where: { payeeType: 'SUPPLIER', payeeSupplierId: { in: supplierIds }, month: period },
        _count: { _all: true },
        _sum: { amountAbs: true },
      }),
    ])
    const detailMap = new Map(details.map((d) => [d.supplierId, d]))
    const bankMap = new Map(bankRows.map((b) => [b.supplierId, b]))
    const invoiceMap = new Map(invoices.map((i) => [i.sellerName, i]))
    const payeeMap = new Map(payees.map((p) => [p.payeeSupplierId, p]))

    const items = suppliers.map((supplier) => {
      const detail = detailMap.get(supplier.id)
      const detailTotal = Number(detail?._sum.amount ?? 0)
      const invoiceTotal = Number(invoiceMap.get(supplier.name)?._sum.total ?? 0)
      const bankPaid = Number(bankMap.get(supplier.id)?._sum.amount ?? 0)
      return {
        supplierId: supplier.id,
        supplierName: supplier.name,
        settlementMode: supplier.settlementMode,
        settlementDay: supplier.settlementDay,
        billingCycle: supplier.billingCycle,
        detailCount: detail?._count._all ?? 0,
        detailTotal,
        invoiceCount: invoiceMap.get(supplier.name)?._count._all ?? 0,
        invoiceTotal,
        bankPaidCount: bankMap.get(supplier.id)?._count._all ?? 0,
        bankPaid,
        payeeCount: payeeMap.get(supplier.id)?._count._all ?? 0,
        payeeTotal: Number(payeeMap.get(supplier.id)?._sum.amountAbs ?? 0),
        detailDiff: Number((detailTotal - invoiceTotal).toFixed(2)),
        invoiceDiff: Number((invoiceTotal - bankPaid).toFixed(2)),
        lastDetailDate: detail?._max.detailDate ?? null,
      }
    })
    const summary = items.reduce(
      (acc, item) => {
        acc.detailTotal += item.detailTotal
        acc.invoiceTotal += item.invoiceTotal
        acc.bankPaid += item.bankPaid
        acc.payeeTotal += item.payeeTotal
        return acc
      },
      { detailTotal: 0, invoiceTotal: 0, bankPaid: 0, payeeTotal: 0 },
    )
    return {
      period,
      items,
      summary: {
        ...summary,
        detailDiff: Number((summary.detailTotal - summary.invoiceTotal).toFixed(2)),
        invoiceDiff: Number((summary.invoiceTotal - summary.bankPaid).toFixed(2)),
      },
    }
  }

  async monthlyDetail(id: string, period: string) {
    this.assertPeriod(period)
    const supplier = await this.prisma.fgSupplier.findUnique({ where: { id } })
    if (!supplier) throw new BadRequestException('供应商不存在')
    const start = this.monthStart(period)
    const end = this.monthEnd(period)
    const [details, invoices, bankTxns, payees] = await Promise.all([
      this.prisma.fgMonthlyDetail.findMany({
        where: { supplierId: id, period },
        orderBy: [{ detailDate: 'asc' }, { sourceRow: 'asc' }],
        take: 1000,
      }),
      this.prisma.fgInvoice.findMany({
        where: { kind: 'INPUT', sellerName: supplier.name, yearMonth: period },
        orderBy: { invoiceDate: 'asc' },
        take: 500,
      }),
      this.prisma.fgBankTxn.findMany({
        where: { supplierId: id, direction: 'OUT', txnDate: { gte: start, lte: end } },
        orderBy: { txnDate: 'asc' },
        take: 500,
      }),
      this.prisma.fgReimbursement.findMany({
        where: { payeeType: 'SUPPLIER', payeeSupplierId: id, month: period },
        orderBy: { date: 'asc' },
        take: 500,
      }),
    ])
    const byLine = new Map<string, { businessLine: string; count: number; amount: number }>()
    for (const detail of details) {
      const line = detail.businessLine || '未分类'
      const item = byLine.get(line) || { businessLine: line, count: 0, amount: 0 }
      item.count += 1
      item.amount += Number(detail.amount)
      byLine.set(line, item)
    }
    const detailTotal = details.reduce((sum, d) => sum + Number(d.amount), 0)
    const invoiceTotal = invoices.reduce((sum, i) => sum + Number(i.total), 0)
    const bankPaid = bankTxns.reduce((sum, t) => sum + Number(t.amount), 0)
    const payeeTotal = payees.reduce((sum, p) => sum + Number(p.amountAbs), 0)
    return {
      period,
      supplier,
      details,
      invoices,
      bankTxns,
      payees,
      lineSummary: [...byLine.values()].map((line) => ({
        ...line,
        amount: Number(line.amount.toFixed(2)),
      })),
      summary: {
        detailCount: details.length,
        detailTotal: Number(detailTotal.toFixed(2)),
        invoiceCount: invoices.length,
        invoiceTotal: Number(invoiceTotal.toFixed(2)),
        bankPaidCount: bankTxns.length,
        bankPaid: Number(bankPaid.toFixed(2)),
        payeeCount: payees.length,
        payeeTotal: Number(payeeTotal.toFixed(2)),
        detailDiff: Number((detailTotal - invoiceTotal).toFixed(2)),
        invoiceDiff: Number((invoiceTotal - bankPaid).toFixed(2)),
      },
    }
  }

  async directPayments(params: {
    page?: number
    pageSize?: number
    period?: string
    expenseNature?: string
    keyword?: string
  }) {
    const page = Math.max(1, Number(params.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20))
    const where: Prisma.FgReimbursementWhereInput = {
      payeeType: 'SUPPLIER',
      direction: 'EXPENSE',
    }
    if (params.period) where.month = params.period
    if (params.expenseNature) where.expenseNature = params.expenseNature as any
    if (params.keyword) where.payeeName = { contains: params.keyword }
    const [total, rows, aggregate] = await Promise.all([
      this.prisma.fgReimbursement.count({ where }),
      this.prisma.fgReimbursement.findMany({
        where,
        orderBy: [{ date: 'desc' }, { sourceNo: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.fgReimbursement.aggregate({ where, _sum: { amountAbs: true } }),
    ])
    return {
      items: rows.map((row) => ({
        id: row.id,
        date: row.date,
        month: row.month,
        item: row.item,
        supplierId: row.payeeSupplierId,
        supplierName: row.payeeName,
        expenseNature: row.expenseNature,
        amount: Number(row.amountAbs),
        paymentStatus: row.paymentStatus,
        invoiceStatus: row.invoiceStatus,
        invoiceNo: row.invoiceNo,
        handler: row.handler,
        remark: row.remark,
        attributionEntityCode: row.attributionEntityCode,
      })),
      total,
      page,
      pageSize,
      summary: {
        amountTotal: Number(aggregate._sum.amountAbs ?? 0),
      },
    }
  }

  private assertPeriod(period: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period || '')) {
      throw new BadRequestException(`账期格式应为 YYYY-MM：${period}`)
    }
  }

  private monthStart(period: string): Date {
    return new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)) - 1, 1))
  }

  private monthEnd(period: string): Date {
    return new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0))
  }
}
