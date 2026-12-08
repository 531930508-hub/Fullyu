import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'
import { buildMgmtDashboard } from '../dashboard/build-mgmt-dashboard'
import { MANAGEMENT_DASHBOARD_UI_SUPPORT } from '../dashboard/management-dashboard.ui-support'

@Injectable()
export class MgmtDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async snapshot() {
    const { snapshot } = await this.build()
    return { ...snapshot, ...MANAGEMENT_DASHBOARD_UI_SUPPORT }
  }

  async drilldown() {
    const { drilldown } = await this.build()
    return drilldown
  }

  private async build() {
    const batch = await this.prisma.fgImportBatch.findFirst({
      where: {
        dataset: 'MGMT_PACK',
        status: { in: ['IMPORTED', 'PARTIAL'] },
        rowsImported: { gt: 0 },
      },
      orderBy: { importedAt: 'desc' },
    })
    if (!batch) {
      throw new NotFoundException('尚未导入管理口径数据集，请先在财务导入页上传管报数据集')
    }

    const [costLines, depreciation, monthly, monthlyRevenue] = await Promise.all([
      this.prisma.fgMgmtCostLine.findMany({
        where: { importBatchId: batch.id },
        orderBy: [{ period: 'asc' }, { lineDate: 'asc' }, { sourceRow: 'asc' }],
      }),
      this.prisma.fgMgmtDepreciation.findMany({
        where: { importBatchId: batch.id },
        orderBy: [{ l2Key: 'asc' }, { sourceRow: 'asc' }],
      }),
      this.prisma.fgMgmtMonthlyPnl.findMany({
        where: { importBatchId: batch.id },
        orderBy: [{ period: 'asc' }, { sourceRow: 'asc' }],
      }),
      this.prisma.fgMgmtMonthlyRevenue.findMany({
        where: { importBatchId: batch.id },
        orderBy: [{ period: 'asc' }],
      }),
    ])

    if (!costLines.length || !monthly.length || !monthlyRevenue.length) {
      throw new NotFoundException('管理口径数据集不完整，请重新导入管报数据集')
    }

    return buildMgmtDashboard({
      asOf: this.dateInShanghai(batch.importedAt),
      costLines: costLines.map((row) => ({
        period: row.period,
        lineDate: row.lineDate,
        entityCode: row.entityCode,
        storeName: row.storeName,
        l1Key: row.l1Key,
        l1Name: row.l1Name,
        l2Key: row.l2Key,
        l2Name: row.l2Name,
        party: row.party,
        summary: row.summary,
        amountA: Number(row.amountA),
        amountB: Number(row.amountB),
        source: row.source,
        invoiceStatus: row.invoiceStatus,
        invoiceNo: row.invoiceNo,
        note: row.note,
        sourceRef: row.sourceRef,
        sourceRow: row.sourceRow,
      })),
      depreciation: depreciation.map((row) => ({
        storeName: row.storeName,
        assetName: row.assetName,
        category: row.category,
        l2Key: row.l2Key,
        originalValue: Number(row.originalValue),
        currentAmountA: Number(row.currentAmountA),
        currentAmountB: Number(row.currentAmountB),
        note: row.note,
        sourceRow: row.sourceRow,
      })),
      monthly: monthly.map((row) => ({
        period: row.period,
        entityCode: row.entityCode,
        storeName: row.storeName,
        revenue: Number(row.revenue),
        directCostSubtotal: Number(row.directCostSubtotal),
        managementFee: Number(row.managementFee),
      })),
      monthlyRevenue: monthlyRevenue.map((row) => ({
        period: row.period,
        revenueInclTax: Number(row.revenueInclTax),
      })),
    })
  }

  private dateInShanghai(date: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  }
}