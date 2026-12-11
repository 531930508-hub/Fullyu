import { Module } from '@nestjs/common'
import { FinanceGroupController } from './finance-group.controller'
import { BankController } from './bank.controller'
import { ReimbursementController } from './reimbursement.controller'
import { SupplierController } from './supplier.controller'
import { MatchController } from './match.controller'
import { ExceptionController } from './exception.controller'
import { GlVoucherController } from './gl.controller'
import { ScenarioVoucherController } from './scenario/scenario.controller'
import { IntercompanyController } from './intercompany.controller'
import { PnlController } from './pnl.controller'
import { ImportService } from './services/import.service'
import { MetaService } from './services/meta.service'
import { OverviewService } from './services/overview.service'
import { BankService } from './services/bank.service'
import { ReimbursementService } from './services/reimbursement.service'
import { ReimbursementSettlementService } from './services/reimbursement-settlement.service'
import { SupplierService } from './services/supplier.service'
import { AccountSuggestService } from './services/account-suggest.service'
import { AutoMatchService } from './services/auto-match.service'
import { MatchingService } from './services/matching.service'
import { ExceptionService } from './services/exception.service'
import { GlVoucherService } from './services/gl-voucher.service'
import { ReimbursementVoucherLinkService } from './services/reimbursement-voucher-link.service'
import { KingdeeService } from './services/kingdee.service'
import { IntercompanyService } from './services/intercompany.service'
import { PnlService } from './services/pnl.service'
import { ScenarioVoucherService } from './scenario/scenario-voucher.service'

@Module({
  controllers: [
    FinanceGroupController,
    BankController,
    ReimbursementController,
    SupplierController,
    MatchController,
    ExceptionController,
    GlVoucherController,
    ScenarioVoucherController,
    IntercompanyController,
    PnlController,
  ],
  providers: [
    ImportService,
    MetaService,
    OverviewService,
    BankService,
    ReimbursementService,
    ReimbursementSettlementService,
    SupplierService,
    AccountSuggestService,
    AutoMatchService,
    MatchingService,
    ExceptionService,
    GlVoucherService,
    ReimbursementVoucherLinkService,
    KingdeeService,
    IntercompanyService,
    PnlService,
    ScenarioVoucherService,
  ],
  exports: [SupplierService, BankService],
})
export class FinanceGroupModule {}
