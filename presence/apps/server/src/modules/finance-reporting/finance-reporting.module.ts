import { Module } from '@nestjs/common'
import { FinanceReportingController } from './finance-reporting.controller'
import { ReportPeriodService } from './services/report-period.service'
import { ReportSourceService } from './services/report-source.service'
import { PnlReportService } from './services/pnl-report.service'
import { CashFlowReportService } from './services/cash-flow-report.service'
import { ChannelReportService } from './services/channel-report.service'
import { LaborReportService } from './services/labor-report.service'
import { IntercompanyReportService } from './services/intercompany-report.service'
import { DataQualityReportService } from './services/data-quality-report.service'
import { ReportSnapshotService } from './services/report-snapshot.service'
import { ReportExportService } from './services/report-export.service'
import { FinanceReportingService } from './services/finance-reporting.service'
import { MgmtPackService } from './services/mgmt-pack.service'
import { MgmtDashboardService } from './services/mgmt-dashboard.service'

@Module({
  controllers: [FinanceReportingController],
  providers: [
    ReportPeriodService,
    ReportSourceService,
    PnlReportService,
    CashFlowReportService,
    ChannelReportService,
    LaborReportService,
    IntercompanyReportService,
    DataQualityReportService,
    ReportSnapshotService,
    ReportExportService,
    FinanceReportingService,
    MgmtPackService,
    MgmtDashboardService,
  ],
  exports: [ReportPeriodService, ReportSourceService, MgmtPackService],
})
export class FinanceReportingModule {}