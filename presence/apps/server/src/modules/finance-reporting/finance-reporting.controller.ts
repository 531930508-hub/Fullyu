import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, Post, Query, Req, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'
import { hasPermission } from '@fullyu/shared'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { FinanceReportingService } from './services/finance-reporting.service'
import { PnlReportService } from './services/pnl-report.service'
import { CashFlowReportService } from './services/cash-flow-report.service'
import { ChannelReportService } from './services/channel-report.service'
import { LaborReportService } from './services/labor-report.service'
import { IntercompanyReportService } from './services/intercompany-report.service'
import { DataQualityReportService } from './services/data-quality-report.service'
import { ReportExportService, ReportType } from './services/report-export.service'
import { MgmtPackService } from './services/mgmt-pack.service'
import { MgmtDashboardService } from './services/mgmt-dashboard.service'
import { MANAGEMENT_DASHBOARD_APP_SOURCE } from './dashboard/management-dashboard.app.source'
import type { ReportPayload } from './types/report.types'

const SENSITIVE_PNL_LINES = new Set([
  'COST',
  'OTHER_COST',
  'TAX_SURCHARGES',
  'GROSS_PROFIT',
  'LABOR',
  'PROMOTION',
  'COMMISSION',
  'RENT',
  'PROPERTY',
  'CONSUMABLES',
  'OTHER_SELLING_EXPENSE',
  'MANAGEMENT_EXPENSE',
  'FINANCE_EXPENSE',
  'OPERATING_PROFIT',
  'NON_OPERATING',
  'INCOME_TAX',
  'HQ_ALLOCATION',
  'AFTER_ALLOCATION_CONTRIBUTION',
])

const REPORT_TYPES = new Set<ReportType>(['PNL', 'CASH_FLOW', 'CHANNEL', 'LABOR', 'INTERCOMPANY', 'DATA_QUALITY'])
const PROFIT_REPORT_TYPES = new Set<ReportType>(['PNL', 'LABOR'])

interface ReportingRequest {
  user?: { permissions?: string[]; username?: string; adminId?: string }
}

@ApiTags('财务报表')
@Controller('finance/reports')
export class FinanceReportingController {
  constructor(
    private readonly reporting: FinanceReportingService,
    private readonly pnl: PnlReportService,
    private readonly cashFlow: CashFlowReportService,
    private readonly channel: ChannelReportService,
    private readonly labor: LaborReportService,
    private readonly intercompany: IntercompanyReportService,
    private readonly dataQuality: DataQualityReportService,
    private readonly exporter: ReportExportService,
    private readonly mgmtPack: MgmtPackService,
    private readonly mgmtDashboard: MgmtDashboardService,
  ) {}

  @Get('overview')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '财务健康总览' })
  async overview(@Query('period') period: string | undefined, @Req() req: ReportingRequest) {
    const data = await this.reporting.overview(period)
    if (this.canProfit(req)) return data
    return {
      ...data,
      kpis: data.kpis.filter(
        (kpi) => !['storeContribution', 'afterAllocation'].includes(kpi.key),
      ),
      labor: null,
      restricted: true,
    }
  }

  @Get('management-dashboard')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '管理损益看板（由 fg_mgmt_* 数据集生成）' })
  async managementDashboard(@Req() req: ReportingRequest) {
    if (!this.canProfit(req)) {
      throw new ForbiddenException('管理损益看板需要利润与成本明细权限')
    }
    return this.mgmtDashboard.snapshot()
  }

  @Get('management-dashboard/drilldown')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '费用下钻（7 个一级、A/B 折旧口径、三档置信区间）' })
  async managementDashboardDrilldown(@Req() req: ReportingRequest) {
    if (!this.canProfit(req)) {
      throw new ForbiddenException('费用下钻需要利润与成本明细权限')
    }
    return this.mgmtDashboard.drilldown()
  }

  @Get('management-dashboard/app.js')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '管理损益看板脚本（鉴权后下发，避免财务说明进入公开静态资源）' })
  managementDashboardApp(@Req() req: ReportingRequest, @Res() res: Response) {
    if (!this.canProfit(req)) {
      throw new ForbiddenException('管理损益看板需要利润与成本明细权限')
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.send(MANAGEMENT_DASHBOARD_APP_SOURCE)
  }

  @Get('mgmt-pack/status')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '管理口径数据集导入状态与勾稽' })
  async mgmtPackStatus(@Req() req: ReportingRequest) {
    if (!this.canProfit(req)) {
      throw new ForbiddenException('管理口径数据集需要利润与成本明细权限')
    }
    return this.mgmtPack.status()
  }

  @Get('pnl')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '管理口径门店 P&L' })
  async pnlReport(
    @Query('period') period: string | undefined,
    @Query('entityCode') entityCode: string | undefined,
    @Req() req: ReportingRequest,
  ) {
    const payload = await this.pnl.build({ period, entityCode })
    return this.canProfit(req) ? payload : this.withoutProfit(payload)
  }

  @Get('pnl/detail')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: 'P&L 行下钻，分页' })
  async pnlDetail(
    @Query('period') period: string | undefined,
    @Query('lineKey') lineKey: string | undefined,
    @Query('entityCode') entityCode: string | undefined,
    @Query('page') page: string | undefined,
    @Query('pageSize') pageSize: string | undefined,
    @Req() req: ReportingRequest,
  ) {
    const data = await this.pnl.detail({ period, lineKey, entityCode, page: Number(page) || undefined, pageSize: Number(pageSize) || undefined })
    if (this.canProfit(req)) return data
    return {
      ...data,
      items: data.items.map((item) => ({
        sourceType: item.sourceType,
        documentNo: item.documentNo,
        date: item.date,
        entityCode: item.entityCode,
        storeName: item.storeName,
        summary: item.summary,
        sourceFile: item.sourceFile,
        importBatchId: item.importBatchId,
      })),
      restricted: true,
    }
  }

  @Get('cash-flow')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '现金流量表与账户勾稽' })
  async cashFlowReport(@Query('period') period: string | undefined, @Query('entityCode') entityCode: string | undefined) {
    return this.cashFlow.build({ period, entityCode })
  }

  @Get('channel')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '渠道收入与 R-09 对照' })
  async channelReport(@Query('period') period: string | undefined) {
    return this.channel.build({ period })
  }

  @Get('labor')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '劳务成本按门店分摊' })
  async laborReport(@Query('period') period: string | undefined, @Req() req: ReportingRequest) {
    const payload = await this.labor.build({ period })
    if (this.canProfit(req)) return payload
    return this.restrictedLabor(payload)
  }

  @Get('intercompany')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '公司间往来与关联交易证据' })
  async intercompanyReport(@Query('period') period: string | undefined) {
    return this.intercompany.build({ period })
  }

  @Get('data-quality')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '数据质量与税务风险' })
  async dataQualityReport(@Query('period') period: string | undefined, @Req() req: ReportingRequest) {
    const payload = await this.dataQuality.build({ period })
    if (this.canProfit(req)) return payload
    return {
      ...payload,
      data: {
        ...payload.data,
        checks: payload.data.checks.map((check) => ({ ...check, amount: null })),
      },
      gaps: payload.gaps.map((gap) => ({ ...gap, amount: undefined })),
      restricted: true,
    }
  }

  @Post('cash-flow/classify')
  @AdminAuth('finance:report:classify')
  @ApiOperation({ summary: '人工确认现金流分类' })
  async classifyCashFlow(
    @Body() body: { bankTxnId: string; category: string; subcategory?: string; note?: string },
    @Req() req: ReportingRequest,
  ) {
    return this.reporting.classifyCashFlow(body, this.operatorOf(req))
  }

  @Post('intercompany/confirm')
  @AdminAuth('finance:report:classify')
  @ApiOperation({ summary: '确认或驳回公司间抵销候选' })
  async confirmIntercompany(
    @Body() body: { id: string; action: 'CONFIRM' | 'REJECT'; note?: string },
    @Req() req: ReportingRequest,
  ) {
    return this.reporting.confirmIntercompany(body, this.operatorOf(req))
  }

  @Post('export')
  @AdminAuth('finance:report:export')
  @ApiOperation({ summary: '导出报表 Excel 并留存快照' })
  async export(
    @Body() body: { reportType: ReportType; period: string; scopeKey?: string; entityCode?: string },
    @Req() req: ReportingRequest,
  ) {
    if (!body?.reportType || !REPORT_TYPES.has(body.reportType)) {
      throw new BadRequestException(`报表类型无效：${body?.reportType || '空'}`)
    }
    if (!body.period) throw new BadRequestException('导出必须指定期间')
    if (PROFIT_REPORT_TYPES.has(body.reportType) && !this.canProfit(req)) {
      throw new ForbiddenException('导出利润与成本类报表需要利润明细权限')
    }
    return this.exporter.export(
      {
        reportType: body.reportType,
        period: body.period,
        scopeKey: body.scopeKey || 'GROUP',
        entityCode: body.entityCode,
      },
      this.operatorOf(req),
    )
  }

  @Get('exports')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '导出记录' })
  async exports(@Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.reporting.listExports(page, pageSize)
  }

  @Get('exports/:id/download')
  @AdminAuth('finance:report:export')
  @ApiOperation({ summary: '按快照重新生成导出文件' })
  async reDownload(@Param('id') id: string) {
    return this.exporter.rebuild(id)
  }

  @Get('snapshots/detail')
  @AdminAuth('finance:report:view')
  @ApiOperation({ summary: '报表快照详情' })
  async snapshot(@Query('id') id: string) {
    if (!id) throw new BadRequestException('缺少快照 id')
    return this.reporting.getSnapshot(id)
  }

  private canProfit(req: ReportingRequest): boolean {
    return hasPermission(req.user?.permissions, 'finance:report:profit')
  }

  private operatorOf(req: ReportingRequest): string {
    return req.user?.username || req.user?.adminId || 'system'
  }

  private withoutProfit(payload: ReportPayload<any>) {
    const data: Record<string, unknown> = {
      ...payload.data,
      lines: (payload.data.lines as Array<{ key: string }>).filter(
        (line) => !SENSITIVE_PNL_LINES.has(line.key),
      ),
    }
    delete data.effectiveLabor
    delete data.laborGlDiff
    delete data.bridges
    return { ...payload, data, restricted: true }
  }

  private restrictedLabor(payload: ReportPayload<any>) {
    return {
      ...payload,
      data: {
        stores: (payload.data.stores as any[]).map((store) => ({
          entityCode: store.entityCode,
          storeName: store.storeName,
          therapistCount: store.therapistCount,
          duration: store.duration,
          weightedCoefficient: store.weightedCoefficient,
        })),
        therapists: (payload.data.therapists as any[]).map((row) => ({
          storeName: row.storeName,
          therapist: row.therapist,
          duration: row.duration,
          coefficient: row.coefficient,
          importBatchId: row.importBatchId,
        })),
        totals: { duration: payload.data.totals.duration },
        gl: null,
        glDifference: null,
        restricted: true,
      },
      restricted: true,
    }
  }
}