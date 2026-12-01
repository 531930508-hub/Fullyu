import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'

const PREFERRED = ['FY', 'FU', 'SJ', 'SX', 'YJ', 'XF', 'FM']
const CATEGORY_ORDER = [
  '工资薪酬',
  '房租物业',
  '差旅交通',
  '招待餐饮',
  '办公行政',
  '咨询服务',
  '采购耗材',
  '其他/未分类',
]

interface EntityAgg {
  code: string
  name: string
  revenue: number
  commission: number
  promotion: number
  reimbExpense: number
  reimbAd: number
  assetSpend: number
  unclassified: number
  reimbCount: number
  breakdown: Map<string, { amount: number; count: number }>
  r09Count: number
  bankIn: number
  bankOut: number
  bankCount: number
  balance: number
  balanceDate: Date | null
}

@Injectable()
export class PnlService {
  constructor(private readonly prisma: PrismaService) {}

  async board(periodInput?: string) {
    const period = await this.resolvePeriod(periodInput)
    const entities = await this.prisma.fgEntity.findMany({ where: { active: true } })

    const ordered = entities
      .filter((entity) => entity.code !== 'BJ')
      .sort((a, b) => {
        const ai = PREFERRED.indexOf(a.code)
        const bi = PREFERRED.indexOf(b.code)
        if (ai >= 0 || bi >= 0) {
          if (ai < 0) return 1
          if (bi < 0) return -1
          return ai - bi
        }
        return a.code.localeCompare(b.code)
      })

    const map = new Map<string, EntityAgg>()
    for (const entity of ordered) {
      map.set(entity.code, this.emptyAgg(entity.code, entity.name))
    }

    const from = new Date(`${period.months[0]}-01T00:00:00.000Z`)
    const lastMonth = period.months[period.months.length - 1]
    const to = new Date(Date.UTC(Number(lastMonth.slice(0, 4)), Number(lastMonth.slice(5, 7)), 1))

    const [vouchers, reimbs, bankGroups] = await Promise.all([
      this.prisma.fgGlVoucher.findMany({
        where: { sourceType: 'R09', period: { in: period.months } },
        select: {
          id: true,
          entityCode: true,
          period: true,
          voucherDate: true,
          voucherNo: true,
          entries: {
            select: {
              lineNo: true,
              summary: true,
              accountCode: true,
              accountName: true,
              debit: true,
              credit: true,
              auxJson: true,
            },
          },
        },
      }),
      this.prisma.fgReimbursement.findMany({
        where: { direction: 'EXPENSE', month: { in: period.months } },
        select: {
          id: true,
          date: true,
          month: true,
          sourceNo: true,
          item: true,
          payerCode: true,
          attributionEntityCode: true,
          amountAbs: true,
          accountOverride: true,
          accountSuggested: true,
          accountSuggestedName: true,
          sellerName: true,
        },
      }),
      this.prisma.fgBankTxn.groupBy({
        by: ['entityCode', 'direction'],
        where: { txnDate: { gte: from, lt: to } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
    ])

    for (const voucher of vouchers) {
      const agg = map.get(voucher.entityCode)
      if (!agg) continue
      agg.r09Count += 1
      for (const entry of voucher.entries) {
        const debit = Number(entry.debit)
        const credit = Number(entry.credit)
        if (entry.accountCode.startsWith('6001')) {
          agg.revenue += credit - debit
        } else if (entry.accountCode.startsWith('6601.10')) {
          agg.commission += debit - credit
        } else if (entry.accountCode.startsWith('6601.02')) {
          agg.promotion += debit - credit
        }
      }
    }

    for (const row of reimbs) {
      const code = row.attributionEntityCode || row.payerCode || 'UNALLOCATED'
      let agg = map.get(code)
      if (!agg) {
        agg = this.emptyAgg('UNALLOCATED', '待归属主体')
        map.set('UNALLOCATED', agg)
      }
      const accountCode = row.accountOverride || row.accountSuggested || ''
      const category = this.reimbCategory(accountCode)
      const amount = Number(row.amountAbs)
      agg.reimbCount += 1
      if (category === '装修/资产（未进损益）') {
        agg.assetSpend += amount
        continue
      }
      if (category === '推广费（报销）') {
        agg.reimbAd += amount
        continue
      }
      agg.reimbExpense += amount
      const item = agg.breakdown.get(category) || { amount: 0, count: 0 }
      item.amount += amount
      item.count += 1
      agg.breakdown.set(category, item)
      if (category === '其他/未分类') agg.unclassified += amount
    }

    for (const group of bankGroups) {
      const agg = map.get(group.entityCode)
      if (!agg) continue
      const amount = Number(group._sum.amount ?? 0)
      const count = group._count._all
      if (group.direction === 'IN') agg.bankIn += amount
      else agg.bankOut += amount
      agg.bankCount += count
    }

    await Promise.all(
      ordered.map(async (entity) => {
        const agg = map.get(entity.code)!
        const latest = await this.prisma.fgBankTxn.findFirst({
          where: { entityCode: entity.code },
          orderBy: [{ txnDate: 'desc' }, { id: 'desc' }],
          select: { balance: true, txnDate: true },
        })
        agg.balance = Number(latest?.balance ?? 0)
        agg.balanceDate = latest?.txnDate ?? null
      }),
    )

    const rows = [...map.values()].map((agg) => {
      const contribution = agg.revenue - agg.commission - agg.promotion - agg.reimbExpense
      return {
        code: agg.code,
        name: agg.name,
        management: {
          revenue: agg.revenue,
          commission: agg.commission,
          promotion: agg.promotion,
          reimbExpense: agg.reimbExpense,
          reimbAd: agg.reimbAd,
          assetSpend: agg.assetSpend,
          contribution,
          margin: agg.revenue ? contribution / agg.revenue : null,
          breakdown: CATEGORY_ORDER.filter((category) => agg.breakdown.has(category)).map((category) => ({
            category,
            ...agg.breakdown.get(category)!,
          })),
        },
        cash: {
          inflow: agg.bankIn,
          outflow: agg.bankOut,
          net: agg.bankIn - agg.bankOut,
          count: agg.bankCount,
          balance: agg.balance,
          balanceDate: agg.balanceDate,
        },
        sources: {
          r09Vouchers: agg.r09Count,
          reimbursements: agg.reimbCount,
          unclassifiedReimbursements: agg.unclassified,
        },
        status: this.statusOf(agg),
      }
    })

    const total = rows.reduce(
      (acc, row) => {
        acc.revenue += row.management.revenue
        acc.commission += row.management.commission
        acc.promotion += row.management.promotion
        acc.reimbExpense += row.management.reimbExpense
        acc.reimbAd += row.management.reimbAd
        acc.assetSpend += row.management.assetSpend
        acc.contribution += row.management.contribution
        acc.cashIn += row.cash.inflow
        acc.cashOut += row.cash.outflow
        acc.cashNet += row.cash.net
        return acc
      },
      {
        revenue: 0,
        commission: 0,
        promotion: 0,
        reimbExpense: 0,
        reimbAd: 0,
        assetSpend: 0,
        contribution: 0,
        cashIn: 0,
        cashOut: 0,
        cashNet: 0,
      },
    )

    const unclassifiedCount = reimbs.filter((row) => {
      const code = row.accountOverride || row.accountSuggested || ''
      return this.reimbCategory(code) === '其他/未分类'
    }).length
    const unclassifiedAmount = reimbs
      .filter((row) => {
        const code = row.accountOverride || row.accountSuggested || ''
        return this.reimbCategory(code) === '其他/未分类'
      })
      .reduce((sum, row) => sum + Number(row.amountAbs), 0)

    return {
      period: period.value,
      months: period.months,
      label: period.label,
      rows,
      totals: {
        ...total,
        margin: total.revenue ? total.contribution / total.revenue : null,
      },
      gaps: [
        {
          key: 'payroll',
          label: '工资、社保、公积金',
          status: 'missing',
          reason: '工资表与社保台账尚未接入，当前损益只含报销中的薪酬类支出。',
        },
        {
          key: 'lease',
          label: '房租、物业、免租期',
          status: 'missing',
          reason: '租赁合同、免租期与押金台账未齐，未按权责发生制完整入损益。',
        },
        {
          key: 'depreciation',
          label: '折旧与摊销',
          status: 'missing',
          reason: '固定资产、装修与长期待摊台账未接，管理口径暂不含折旧摊销。',
        },
        {
          key: 'invoice-period',
          label: '发票期间缺口',
          status: period.months.includes('2026-11') ? 'pending' : 'ok',
          reason: '当前进销项发票数据截至 2026-10，2026-11 发票待补导。',
        },
        {
          key: 'unclassified',
          label: '未分类报销',
          status: unclassifiedCount ? 'warning' : 'ok',
          amount: unclassifiedAmount,
          count: unclassifiedCount,
          reason: '未匹配到科目规则的报销仍计入管理费用，但需人工确认科目后再出正式凭证。',
        },
        {
          key: 'platform-revenue',
          label: '轻疗及其他收入确认',
          status: 'missing',
          reason: '仅有实收，未做履约确认，不并入管理收入，避免虚增。',
        },
        {
          key: 'r09-book',
          label: 'R-09 金蝶账簿',
          status: 'warning',
          reason: 'R-09 已按批次入凭证中心；FU/SJ 金蝶账簿编码未配置，推送金蝶前必须补配置并逐次确认。',
        },
      ],
      notes: [
        '管理口径 = R-09 平台收入 - 平台佣金 - 平台推广费 - 报销经营费用；不含工资社保、房租合同、折旧摊销。',
        '现金口径直接取银行流水收付，不等于损益，不用银行余额倒推利润。',
        '缺口单列，不为了凑净利润强行补数。',
      ],
    }
  }

  async detail(params: { period?: string; entityCode?: string; category?: string }) {
    const period = await this.resolvePeriod(params.period)
    const category = params.category || 'all'
    const entityCode = params.entityCode?.trim() || null

    const [vouchers, reimbs] = await Promise.all([
      this.prisma.fgGlVoucher.findMany({
        where: {
          sourceType: 'R09',
          period: { in: period.months },
          ...(entityCode ? { entityCode } : {}),
        },
        select: {
          id: true,
          voucherNo: true,
          entityCode: true,
          period: true,
          voucherDate: true,
          entries: {
            select: {
              lineNo: true,
              summary: true,
              accountCode: true,
              accountName: true,
              debit: true,
              credit: true,
              auxJson: true,
            },
          },
        },
      }),
      this.prisma.fgReimbursement.findMany({
        where: { direction: 'EXPENSE', month: { in: period.months } },
        select: {
          id: true,
          date: true,
          month: true,
          sourceNo: true,
          item: true,
          payerCode: true,
          attributionEntityCode: true,
          amountAbs: true,
          accountOverride: true,
          accountSuggested: true,
          accountSuggestedName: true,
          sellerName: true,
        },
      }),
    ])

    const items: Array<{
      id: string
      date: Date
      period: string
      source: 'R09' | 'REIMBURSEMENT'
      entityCode: string
      refNo: string
      summary: string
      accountCode: string
      accountName: string
      amount: number
      debit: number
      credit: number
      aux: string | null
    }> = []

    for (const voucher of vouchers) {
      for (const entry of voucher.entries) {
        const debit = Number(entry.debit)
        const credit = Number(entry.credit)
        const itemCategory = this.r09Category(entry.accountCode)
        if (category !== 'all' && category !== itemCategory) continue
        items.push({
          id: `${voucher.id}-${entry.lineNo}`,
          date: voucher.voucherDate,
          period: voucher.period,
          source: 'R09',
          entityCode: voucher.entityCode,
          refNo: `${voucher.voucherNo} / 行 ${entry.lineNo}`,
          summary: entry.summary,
          accountCode: entry.accountCode,
          accountName: entry.accountName,
          amount: entry.accountCode.startsWith('6001') ? credit - debit : debit - credit,
          debit,
          credit,
          aux: this.auxText(entry.auxJson),
        })
      }
    }

    for (const row of reimbs) {
      const rowEntity = row.attributionEntityCode || row.payerCode || 'UNALLOCATED'
      if (entityCode && rowEntity !== entityCode) continue
      const accountCode = row.accountOverride || row.accountSuggested || ''
      const itemCategory = this.reimbCategory(accountCode)
      if (category !== 'all' && category !== itemCategory) continue
      items.push({
        id: row.id,
        date: row.date,
        period: row.month,
        source: 'REIMBURSEMENT',
        entityCode: rowEntity,
        refNo: row.sourceNo,
        summary: row.item,
        accountCode: accountCode || 'UNCLASSIFIED',
        accountName: row.accountSuggestedName || this.reimbCategory(accountCode),
        amount: Number(row.amountAbs),
        debit: Number(row.amountAbs),
        credit: 0,
        aux: row.sellerName,
      })
    }

    items.sort((a, b) => b.date.getTime() - a.date.getTime())
    return {
      period: period.value,
      months: period.months,
      label: period.label,
      entityCode,
      category,
      total: items.length,
      amount: items.reduce((sum, item) => sum + item.amount, 0),
      items: items.slice(0, 500),
    }
  }

  private async resolvePeriod(input?: string): Promise<{ value: string; months: string[]; label: string }> {
    const text = (input || '').trim()
    const quarter = /^(\d{4})-Q([1-4])$/.exec(text)
    if (quarter) {
      const year = Number(quarter[1])
      const q = Number(quarter[2])
      const start = (q - 1) * 3 + 1
      const months = Array.from({ length: 3 }, (_, i) => `${year}-${String(start + i).padStart(2, '0')}`)
      return { value: text, months, label: `${year} 年 Q${q}` }
    }
    if (/^\d{4}-\d{2}$/.test(text)) {
      return { value: text, months: [text], label: text }
    }
    const latest = await this.prisma.fgGlVoucher.aggregate({ where: { sourceType: 'R09' }, _max: { period: true } })
    const month = latest._max.period || new Date().toISOString().slice(0, 7)
    return { value: month, months: [month], label: month }
  }

  private emptyAgg(code: string, name: string): EntityAgg {
    return {
      code,
      name,
      revenue: 0,
      commission: 0,
      promotion: 0,
      reimbExpense: 0,
      reimbAd: 0,
      assetSpend: 0,
      unclassified: 0,
      reimbCount: 0,
      breakdown: new Map(),
      r09Count: 0,
      bankIn: 0,
      bankOut: 0,
      bankCount: 0,
      balance: 0,
      balanceDate: null,
    }
  }

  private statusOf(agg: EntityAgg): string {
    if (agg.code === 'UNALLOCATED') return 'UNALLOCATED'
    if (!agg.r09Count && !agg.reimbCount && !agg.bankCount) return 'EMPTY'
    if (!agg.r09Count) return 'MISSING_R09'
    if (!agg.reimbCount) return 'MISSING_REIMBURSEMENT'
    return 'PARTIAL'
  }

  private r09Category(accountCode: string): string {
    if (accountCode.startsWith('6001')) return 'revenue'
    if (accountCode.startsWith('6601.10')) return 'commission'
    if (accountCode.startsWith('6601.02')) return 'promotion'
    return 'other'
  }

  private reimbCategory(code: string): string {
    if (!code) return '其他/未分类'
    if (code.startsWith('1801')) return '装修/资产（未进损益）'
    if (code.startsWith('6601.02') || code.startsWith('6601.03')) return '推广费（报销）'
    if (code.startsWith('6601.01') || code.startsWith('6602.01')) return '工资薪酬'
    if (code.startsWith('6602.15') || code.startsWith('6602.16') || code.startsWith('6601.17') || code.startsWith('6601.18')) return '房租物业'
    if (code.startsWith('6601.12') || code.startsWith('6602.10')) return '差旅交通'
    if (code.startsWith('6601.04') || code.startsWith('6602.02')) return '招待餐饮'
    if (
      code.startsWith('6601.13') ||
      code.startsWith('6601.14') ||
      code.startsWith('6601.15') ||
      code.startsWith('6601.16') ||
      code.startsWith('6601.20') ||
      code.startsWith('6602.11') ||
      code.startsWith('6602.12') ||
      code.startsWith('6602.13') ||
      code.startsWith('6602.14') ||
      code.startsWith('6602.18')
    ) {
      return '办公行政'
    }
    if (
      code.startsWith('6601.11') ||
      code.startsWith('6601.19') ||
      code.startsWith('6602.09') ||
      code.startsWith('6602.17') ||
      code.startsWith('6602.19')
    ) {
      return '咨询服务'
    }
    if (code.startsWith('6601.21')) return '采购耗材'
    if (code.startsWith('6601.05') || code.startsWith('6601.06') || code.startsWith('6601.08') || code.startsWith('6602.03') || code.startsWith('6602.04') || code.startsWith('6602.06')) {
      return '其他/未分类'
    }
    return '其他/未分类'
  }

  private auxText(value: any): string | null {
    if (!value || typeof value !== 'object') return null
    const text = (value as Record<string, unknown>).text
    return typeof text === 'string' ? text : null
  }
}