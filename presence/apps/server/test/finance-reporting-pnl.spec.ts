import { PnlReportService } from '../src/modules/finance-reporting/services/pnl-report.service'
import { ReportPeriodService } from '../src/modules/finance-reporting/services/report-period.service'

function voucher(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v1',
    voucherNo: 'FU-202601-001',
    entityCode: 'FU',
    period: '2026-01',
    voucherDate: new Date('2026-01-31T00:00:00.000Z'),
    sourceType: 'MANUAL',
    status: 'CONFIRMED',
    entries: [
      {
        id: 'e1',
        lineNo: 1,
        summary: '房租',
        accountCode: '6601.17',
        accountName: '房租',
        debit: 1000,
        credit: 0,
        auxJson: null,
      },
    ],
    ...overrides,
  }
}

function reimbursement(overrides: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    date: new Date('2026-01-15T00:00:00.000Z'),
    month: '2026-01',
    sourceTable: '报销主表',
    sourceNo: 'B-001',
    item: '办公用品',
    payerCode: 'FU',
    attributionEntityCode: 'FU',
    amountAbs: 500,
    accountOverride: null,
    accountSuggested: '6602.01',
    accountSuggestedName: '办公费',
    sellerName: null,
    voucherStatus: 'NONE',
    links: [],
    ...overrides,
  }
}

function makeService(data: {
  vouchers?: unknown[]
  reimbursements?: unknown[]
  operating?: unknown[]
  labor?: unknown[]
  eliminations?: unknown[]
}) {
  const prisma = {
    fgReportLineMap: { findMany: jest.fn().mockResolvedValue([]) },
    fgIntercompanyElimination: {
      findMany: jest.fn().mockResolvedValue(data.eliminations || []),
    },
  } as any
  const sources = {
    loadVouchers: jest.fn().mockResolvedValue(data.vouchers || []),
    loadReimbursements: jest.fn().mockResolvedValue(data.reimbursements || []),
    loadOperating: jest.fn().mockResolvedValue(data.operating || []),
    loadLabor: jest.fn().mockResolvedValue(data.labor || []),
  } as any
  return new PnlReportService(prisma, new ReportPeriodService(), sources)
}

describe('PnlReportService', () => {
  it('does not count an unlinked reimbursement when a formal non-R09 voucher exists', async () => {
    const service = makeService({
      vouchers: [voucher()],
      reimbursements: [reimbursement()],
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU' })
    expect(result.data.lines.find((line) => line.key === 'MANAGEMENT_EXPENSE')?.actual.amount).toBe(0)
    expect(result.gaps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'REIMB_VOUCHER_LINK_MISSING', status: 'BLOCKING' }),
      ]),
    )
  })

  it('keeps qingliao receipts pending and out of revenue', async () => {
    const service = makeService({
      operating: [
        {
          id: 'o1',
          period: '2026-01',
          entityCode: 'FU',
          storeName: '来福士店',
          category: '产品订单（服务实收）',
          channel: '美团点评',
          orderCount: 470,
          amount: 137631.87,
          refund: 0,
          netAmount: 169213.38,
          sourceFile: 'x.xlsx',
          sourceSheet: '渠道明细',
          sourceRow: 2,
          importBatchId: 'b1',
        },
      ],
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU' })
    expect(result.data.lines.find((line) => line.key === 'REVENUE')?.actual.amount).toBe(0)
    expect(result.data.pending.receipts).toBe(169213.38)
    expect(result.gaps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'QINGLIAO_REVENUE_PENDING' }),
      ]),
    )
  })

  it('counts unlinked reimbursements when the entity only has R09 vouchers', async () => {
    const service = makeService({
      vouchers: [
        voucher({
          sourceType: 'R09',
          entries: [
            {
              id: 'e1',
              lineNo: 1,
              summary: '平台收入',
              accountCode: '6001',
              accountName: '主营业务收入',
              debit: 0,
              credit: 1000,
              auxJson: null,
            },
          ],
        }),
      ],
      reimbursements: [reimbursement()],
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU' })
    expect(result.data.lines.find((line) => line.key === 'MANAGEMENT_EXPENSE')?.actual.amount).toBe(500)
    expect(result.gaps.find((gap) => gap.key === 'REIMB_VOUCHER_LINK_MISSING')).toBeUndefined()
  })

  it('computes gross profit but hides operating profit when depreciation data is missing', async () => {
    const service = makeService({
      vouchers: [
        voucher({
          entries: [
            {
              id: 'e1',
              lineNo: 1,
              summary: '服务收入',
              accountCode: '6001',
              accountName: '主营业务收入',
              debit: 0,
              credit: 2000,
              auxJson: null,
            },
            {
              id: 'e2',
              lineNo: 2,
              summary: '成本',
              accountCode: '6401',
              accountName: '主营业务成本',
              debit: 500,
              credit: 0,
              auxJson: null,
            },
            {
              id: 'e3',
              lineNo: 3,
              summary: '房租',
              accountCode: '6601.17',
              accountName: '房租',
              debit: 300,
              credit: 0,
              auxJson: null,
            },
          ],
        }),
      ],
      labor: [
        {
          id: 'l1',
          period: '2026-01',
          entityCode: 'FU',
          storeName: '来福士店',
          therapist: '刘莎',
          duration: 100,
          coefficient: 1.3,
          payAmount: 200,
          pretaxAmount: 200,
          taxWithheld: 0,
          netPay: 200,
          importBatchId: 'b2',
        },
      ],
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU' })
    const gross = result.data.lines.find((line) => line.key === 'GROSS_PROFIT')!
    const operating = result.data.lines.find((line) => line.key === 'OPERATING_PROFIT')!
    expect(gross.actual.amount).toBe(1500)
    expect(operating.actual.amount).toBeNull()
    expect(operating.actual.status).toBe('MISSING')
    expect(result.gaps).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'DEPRECIATION_MISSING' })]),
    )
  })

  it('allocates qingliao labor to the store instead of the HQ payroll line', async () => {
    const service = makeService({
      labor: [
        {
          id: 'l1',
          period: '2026-01',
          entityCode: 'FU',
          storeName: '来福士店',
          therapist: '刘莎',
          duration: 100,
          coefficient: 1.3,
          payAmount: 35000,
          pretaxAmount: 35498,
          taxWithheld: 346.06,
          netPay: 34779.3,
          importBatchId: 'b2',
        },
      ],
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU' })
    const labor = result.data.lines.find((line) => line.key === 'LABOR')!
    expect(labor.allocated.amount).toBe(35498)
    expect(labor.allocated.status).toBe('ALLOCATED')
    expect(result.data.effectiveLabor).toBe(35498)
  })

  it('builds the legacy workbook bridge without importing old numbers as data', async () => {
    const service = makeService({
      operating: [
        {
          id: 'o1',
          period: '2026-01',
          entityCode: 'FU',
          storeName: '来福士店',
          category: '产品订单（服务实收）',
          channel: '美团点评',
          orderCount: 470,
          amount: 169213.38,
          refund: 0,
          netAmount: 169213.38,
          sourceFile: 'x.xlsx',
          sourceSheet: '渠道明细',
          sourceRow: 2,
          importBatchId: 'b1',
        },
      ],
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU', legacyRevenue: 182090.08 })
    expect(result.data.bridges).toMatchObject({
      oldWorkbookRevenue: 182090.08,
      currentPendingReceipts: 169213.38,
      currentRecognizedRevenue: 0,
      difference: 12876.7,
    })
  })
})