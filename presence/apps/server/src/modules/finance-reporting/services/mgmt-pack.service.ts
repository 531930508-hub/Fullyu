import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'

const L1_ORDER = ['main', 'sales', 'mgmt', 'finance', 'dep', 'opening', 'unclassified'] as const
const L1_NAMES: Record<string, string> = {
  main: '主营业务成本',
  sales: '销售费用',
  mgmt: '管理费用',
  finance: '财务费用',
  dep: '折旧摊销',
  opening: '开办费',
  unclassified: '未归类',
}

interface Check {
  key: string
  label: string
  expected: number | null
  actual: number
  diff: number
  ok: boolean | null
}

@Injectable()
export class MgmtPackService {
  constructor(private readonly prisma: PrismaService) {}

  async status() {
    const batch = await this.prisma.fgImportBatch.findFirst({
      where: { dataset: 'MGMT_PACK' },
      orderBy: { importedAt: 'desc' },
    })
    if (!batch) {
      return {
        imported: false,
        batch: null,
        l1: [],
        totals: null,
        rent: null,
        hqFee: null,
        monthly: null,
        depreciation: null,
        checks: [],
        allOk: false,
      }
    }

    const [costGroups, depAgg, depMonthAgg, rentAgg, feeAgg, monthlyAgg, monthlyRevenueAgg, costRows, depRows, depMonthRows, rentRows, feeRows, monthlyRows, monthlyRevenueRows] =
      await Promise.all([
        this.prisma.fgMgmtCostLine.groupBy({
          by: ['l1Key', 'l1Name'],
          _sum: { amountA: true, amountB: true },
          _count: { _all: true },
        }),
        this.prisma.fgMgmtDepreciation.aggregate({
          _sum: { currentAmountA: true, currentAmountB: true },
          _count: { _all: true },
        }),
        this.prisma.fgMgmtDepreciationMonth.aggregate({
          _sum: { amountA: true },
          _count: { _all: true },
        }),
        this.prisma.fgMgmtRentAllocation.aggregate({
          _sum: { contractTotal: true, paidRentProperty: true, difference: true, statedUtilities: true },
          _count: { _all: true },
        }),
        this.prisma.fgMgmtHqFee.aggregate({
          _sum: { revenueInclTax: true, feeNet: true, vatAmount: true, invoiceInclTax: true },
          _count: { _all: true },
        }),
        this.prisma.fgMgmtMonthlyPnl.aggregate({
          _sum: {
            revenue: true,
            directCostSubtotal: true,
            storeContributionExFee: true,
            managementFee: true,
            storeContributionIncFee: true,
          },
          _count: { _all: true },
        }),
        this.prisma.fgMgmtMonthlyRevenue.aggregate({
          _sum: { revenueInclTax: true },
          _count: { _all: true },
        }),
        this.prisma.fgMgmtCostLine.count(),
        this.prisma.fgMgmtDepreciation.count(),
        this.prisma.fgMgmtDepreciationMonth.count(),
        this.prisma.fgMgmtRentAllocation.count(),
        this.prisma.fgMgmtHqFee.count(),
        this.prisma.fgMgmtMonthlyPnl.count(),
        this.prisma.fgMgmtMonthlyRevenue.count(),
      ])

    const depA = this.num(depAgg._sum.currentAmountA)
    const depB = this.num(depAgg._sum.currentAmountB)
    const l1 = L1_ORDER.map((key) => {
      if (key === 'dep') {
        return { key, name: L1_NAMES[key], amountA: depA, amountB: depB, count: depAgg._count._all }
      }
      const group = costGroups.find((item) => item.l1Key === key)
      return {
        key,
        name: group?.l1Name || L1_NAMES[key],
        amountA: this.num(group?._sum.amountA),
        amountB: this.num(group?._sum.amountB),
        count: group?._count._all ?? 0,
      }
    })

    const totalA = this.round(l1.reduce((sum, item) => sum + item.amountA, 0))
    const totalB = this.round(l1.reduce((sum, item) => sum + item.amountB, 0))

    const meta = (batch.meta || {}) as Record<string, any>
    const expected = (meta.datasetMeta?.expected || {}) as Record<string, number>
    const checks: Check[] = [
      this.check('costA', '成本 A 合计（含全部折旧）', expected['成本A合计'], totalA),
      this.check('costB', '成本 B 合计（剔除装修+软件折旧）', expected['成本B合计'], totalB),
      this.check('depA', '折旧 A 合计', expected['折旧A合计'], depA),
      this.check('depB', '折旧 B 合计', expected['折旧B合计'], depB),
      this.check('rentContract', '房租合同合计', expected['房租合同合计'], this.num(rentAgg._sum.contractTotal)),
      this.check('rentPaid', '房租实付合计', expected['房租实付合计'], this.num(rentAgg._sum.paidRentProperty)),
      this.check('feeNet', '管理费净额合计', expected['管理费净额合计'], this.num(feeAgg._sum.feeNet)),
      this.check('feeInvoice', '管理费发票含税合计', expected['管理费发票合计'], this.num(feeAgg._sum.invoiceInclTax)),
      this.check('monthlyRevenue', '月度损益收入合计', expected['月度收入合计'], this.num(monthlyAgg._sum.revenue)),
      this.check('revenueTotal', '收入清洗确认合计', expected['收入清洗合计'], this.num(monthlyRevenueAgg._sum.revenueInclTax)),
    ]

    return {
      imported: true,
      batch: {
        id: batch.id,
        fileName: batch.fileName,
        status: batch.status,
        importedAt: batch.importedAt,
        importedBy: batch.importedBy,
        rowsTotal: batch.rowsTotal,
        rowsImported: batch.rowsImported,
        rowsError: batch.rowsError,
        amountTotal: Number(batch.amountTotal),
        datasetMeta: meta.datasetMeta || null,
      },
      totals: {
        amountA: totalA,
        amountB: totalB,
        difference: this.round(totalA - totalB),
      },
      l1,
      depreciation: {
        assets: depRows,
        months: depMonthRows,
        currentAmountA: depA,
        currentAmountB: depB,
        monthlyAmountA: this.num(depMonthAgg._sum.amountA),
        monthlyAmountB: null,
        note: '折旧月度仅导入 A 口径；B 口径按资产级合计校验',
      },
      rent: {
        rows: rentRows,
        contractTotal: this.num(rentAgg._sum.contractTotal),
        paidRentProperty: this.num(rentAgg._sum.paidRentProperty),
        difference: this.num(rentAgg._sum.difference),
        statedUtilities: this.num(rentAgg._sum.statedUtilities),
      },
      hqFee: {
        rows: feeRows,
        revenueInclTax: this.num(feeAgg._sum.revenueInclTax),
        feeNet: this.num(feeAgg._sum.feeNet),
        vatAmount: this.num(feeAgg._sum.vatAmount),
        invoiceInclTax: this.num(feeAgg._sum.invoiceInclTax),
      },
      monthly: {
        rows: monthlyRows,
        revenue: this.num(monthlyAgg._sum.revenue),
        directCostSubtotal: this.num(monthlyAgg._sum.directCostSubtotal),
        storeContributionExFee: this.num(monthlyAgg._sum.storeContributionExFee),
        managementFee: this.num(monthlyAgg._sum.managementFee),
        storeContributionIncFee: this.num(monthlyAgg._sum.storeContributionIncFee),
      },
      revenueTotal: {
        rows: monthlyRevenueRows,
        revenueInclTax: this.num(monthlyRevenueAgg._sum.revenueInclTax),
      },
      counts: {
        costLines: costRows,
        depreciationAssets: depRows,
        depreciationMonths: depMonthRows,
        rentRows,
        hqFeeRows: feeRows,
        monthlyRows,
        monthlyRevenueRows,
      },
      checks,
      allOk: checks.every((item) => item.ok !== false),
    }
  }

  private num(value: unknown): number {
    if (value == null) return 0
    return this.round(Number(value))
  }

  private round(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100
  }

  private check(key: string, label: string, expected: number | undefined, actual: number): Check {
    if (expected == null) {
      return { key, label, expected: null, actual, diff: 0, ok: null }
    }
    const diff = this.round(actual - expected)
    return { key, label, expected, actual, diff, ok: Math.abs(diff) <= 0.01 }
  }
}