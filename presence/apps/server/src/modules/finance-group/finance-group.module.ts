import { Module } from '@nestjs/common'
import { FinanceGroupController } from './finance-group.controller'
import { BankController } from './bank.controller'
import { ReimbursementController } from './reimbursement.controller'
import { SupplierController } from './supplier.controller'
import { MatchController } from './match.controller'
import { ExceptionController } from './exception.controller'
import { ImportService } from './services/import.service'
import { MetaService } from './services/meta.service'
import { OverviewService } from './services/overview.service'
import { BankService } from './services/bank.service'
import { ReimbursementService } from './services/reimbursement.service'
import { SupplierService } from './services/supplier.service'
import { AccountSuggestService } from './services/account-suggest.service'
import { MatchingService } from './services/matching.service'
import { ExceptionService } from './services/exception.service'

@Module({
  controllers: [
    FinanceGroupController,
    BankController,
    ReimbursementController,
    SupplierController,
    MatchController,
    ExceptionController,
  ],
  providers: [
    ImportService,
    MetaService,
    OverviewService,
    BankService,
    ReimbursementService,
    SupplierService,
    AccountSuggestService,
    MatchingService,
    ExceptionService,
  ],
  exports: [SupplierService, BankService],
})
export class FinanceGroupModule {}
