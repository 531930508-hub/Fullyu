import { CashFlowReportService } from '../src/modules/finance-reporting/services/cash-flow-report.service'
import { DataQualityReportService } from '../src/modules/finance-reporting/services/data-quality-report.service'
import { PnlReportService } from '../src/modules/finance-reporting/services/pnl-report.service'
import { ReportPeriodService } from '../src/modules/finance-reporting/services/report-period.service'
import {
  bankTxns,
  cashPrismaMock,
  expenseVoucher,
  laborFacts,
  operatingFacts,
  pnlLineMaps,
  reimbursements,
  revenueVoucher,
} from './fixtures/report-fixtures'

function makePnlService() {
  const prisma = {
    fgReportLineMap: { findMany: jest.fn().mockResolvedValue(pnlLineMaps()) },
    fgIntercompanyElimination: { findMany: jest.fn().mockResolvedValue([]) },
  } as any
  const sources = {
    loadVouchers: jest.fn().mockResolvedValue([revenueVoucher(), expenseVoucher()]),
    loadReimbursements: jest.fn().mockResolvedValue(reimbursements()),
    loadOperating: jest.fn().mockResolvedValue(operatingFacts()),
    loadLabor: jest.fn().mockResolvedValue(laborFacts()),
  } as any
  return new PnlReportService(prisma, new ReportPeriodService(), sources)
}

function makeCashService() {
  const sources = {
    loadBank: jest.fn().mockResolvedValue(bankTxns()),
  } as any
  return new CashFlowReportService(cashPrismaMock(), new ReportPeriodService(), sources)
}

function makeQualityService(cashFlow: CashFlowReportService) {
  const prisma = {
    fgBankTxn: { count: jest.fn().mockResolvedValue(3) },
    fgReimbursement: { count: jest.fn().mockResolvedValue(2) },
    fgInvoice: {
      count: jest.fn().mockResolvedValue(1),
      aggregate: jest.fn().mockResolvedValue({ _count: { _all: 1 }, _sum: { total: 234 } }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    fgGlVoucher: { count: jest.fn().mockResolvedValue(1) },
    fgMonthlyDetail: { count: jest.fn().mockResolvedValue(0) },
    fgInternalTransfer: { count: jest.fn().mockResolvedValue(1) },
    fgReportLineMap: { findMany: jest.fn().mockResolvedValue(pnlLineMaps()) },
  } as any
  const sources = {
    loadReimbursements: jest.fn().mockResolvedValue(reimbursements()),
    loadOperating: jest.fn().mockResolvedValue(operatingFacts()),
    loadLabor: jest.fn().mockResolvedValue(laborFacts()),
    loadBank: jest.fn().mockResolvedValue(bankTxns()),
    loadVouchers: jest.fn().mockResolvedValue([revenueVoucher(), expenseVoucher()]),
  } as any
  return new DataQualityReportService(prisma, new ReportPeriodService(), sources, cashFlow)
}

describe('finance reporting integration', () => {
  it('builds all reports from one fixture set without double counting', async () => {
    const pnl = await makePnlService().build({ period: '2026-01', entityCode: 'FU' })
    const cash = await makeCashService().build({ period: '2026-01', entityCode: 'FU' })
    const quality = await makeQualityService(makeCashService()).build({ period: '2026-01' })

    expect(pnl.gaps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'REIMB_VOUCHER_LINK_MISSING',
          status: 'BLOCKING',
          count: 1,
          amount: 200,
        }),
      ]),
    )

    const revenue = pnl.data.lines.find((line) => line.key === 'REVENUE')
    const managementExpense = pnl.data.lines.find((line) => line.key === 'MANAGEMENT_EXPENSE')
    expect(revenue?.actual.amount).toBe(1000)
    expect(revenue?.actual.status).toBe('ACTUAL')
    expect(pnl.data.pending.receipts).toBe(1500)
    expect(revenue?.actual.amount).not.toBe(1000 + 1500)
    expect(managementExpense?.actual.amount).toBe(300)

    expect(cash.data.reconciliation.diff).toBe(0)
    expect(cash.data.reconciliation.opening).toBe(1000)
    expect(cash.data.reconciliation.closing).toBe(1400)
    expect(cash.data.reconciliation.netMovement).toBe(400)
    expect(cash.gaps.find((gap) => gap.key === 'CASH_RECONCILIATION_DIFF')).toBeUndefined()

    const check = (key: string) => quality.data.checks.find((item) => item.key === key)
    expect(check('BANK_RECONCILIATION')?.status).toBe('OK')
    expect(check('PNL_LINE_MAPPING')?.status).toBe('OK')
    expect(check('DATASET_BANK')?.status).toBe('OK')
    expect(check('REIMBURSEMENT_VOUCHER_UNLINKED')).toEqual(
      expect.objectContaining({ status: 'WARNING', count: 1, amount: 200 }),
    )
    expect(quality.data.summary.blocking).toBe(0)
  })
})