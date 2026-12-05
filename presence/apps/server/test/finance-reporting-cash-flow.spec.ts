import { CashFlowReportService } from '../src/modules/finance-reporting/services/cash-flow-report.service'
import { ReportPeriodService } from '../src/modules/finance-reporting/services/report-period.service'

function bankTxn(overrides: Record<string, unknown> = {}) {
  return {
    id: 't1',
    entityCode: 'FU',
    storeName: '来福士店',
    accountNo: '6222',
    txnDate: new Date('2026-01-10T00:00:00.000Z'),
    direction: 'IN',
    amount: 500,
    balance: 1500,
    counterpartyName: '美团',
    memo: '平台结算',
    serialNo: 'S1',
    category: null,
    classification: null,
    ...overrides,
  }
}

function makeService(options: {
  facts?: unknown[]
  accounts?: Array<{ entityCode: string; accountNo: string }>
  balances?: {
    before?: unknown
    first?: unknown
    last?: unknown
  }
  internalTransfers?: unknown[]
}) {
  const prisma = {
    fgBankTxn: {
      findMany: jest
        .fn()
        .mockResolvedValueOnce(options.accounts || [])
        .mockResolvedValueOnce([{ importBatchId: 'batch-bank' }]),
      findFirst: jest
        .fn()
        .mockResolvedValueOnce(options.balances?.before ?? null)
        .mockResolvedValueOnce(options.balances?.first ?? null)
        .mockResolvedValueOnce(options.balances?.last ?? null),
    },
    fgInternalTransfer: {
      findMany: jest.fn().mockResolvedValue(options.internalTransfers || []),
    },
  } as any
  const sources = {
    loadBank: jest.fn().mockResolvedValue(options.facts || []),
  } as any
  return new CashFlowReportService(prisma, new ReportPeriodService(), sources)
}

describe('CashFlowReportService', () => {
  it('reconciles opening plus net movement to closing', async () => {
    const service = makeService({
      facts: [bankTxn()],
      accounts: [{ entityCode: 'FU', accountNo: '6222' }],
      balances: {
        before: { balance: 1000, direction: 'IN', amount: 0 },
        first: { balance: 1500, direction: 'IN', amount: 500 },
        last: { balance: 1500 },
      },
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU' })
    expect(result.data.reconciliation.diff).toBe(0)
    expect(result.data.reconciliation.opening).toBe(1000)
    expect(result.data.reconciliation.closing).toBe(1500)
    expect(result.data.reconciliation.netMovement).toBe(500)
  })

  it('does not estimate opening balance when no prior balance exists', async () => {
    const service = makeService({
      facts: [bankTxn({ balance: null, direction: 'OUT', amount: 200, counterpartyName: '某供应商', memo: null })],
      accounts: [{ entityCode: 'FU', accountNo: '6222' }],
      balances: { before: null, first: null, last: null },
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU' })
    expect(result.data.reconciliation.opening).toBeNull()
    expect(result.data.reconciliation.closing).toBeNull()
    expect(result.gaps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'CASH_OPENING_MISSING', status: 'MISSING' }),
      ]),
    )
  })

  it('marks internal transfer serials as intercompany before keyword rules', async () => {
    const service = makeService({
      facts: [bankTxn({ direction: 'OUT', amount: 300, serialNo: 'S9', memo: '房租' })],
      accounts: [],
      internalTransfers: [{ payerSerialNo: 'S9', payeeSerialNo: null }],
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU' })
    const line = (key: string) => result.data.lines.find((item) => item.key === key)
    expect(line('INTERCOMPANY_OUT')?.amount).toBe(300)
    expect(line('OPERATING_OUT')?.amount).toBe(0)
    expect(line('INTERCOMPANY_OUT')?.status).toBe('PENDING')
    expect(result.gaps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'CASH_UNCONFIRMED_CLASSIFICATION' }),
      ]),
    )
  })

  it('uses confirmed classifications as actual amounts', async () => {
    const service = makeService({
      facts: [
        bankTxn({
          direction: 'OUT',
          amount: 800,
          classification: {
            category: 'OPERATING',
            subcategory: 'RENT_PROPERTY',
            source: 'MANUAL',
            ruleCode: 'MANUAL',
            confirmedBy: 'tianhao',
            confirmedAt: new Date('2026-02-01T00:00:00.000Z'),
          },
        }),
      ],
      accounts: [],
    })
    const result = await service.build({ period: '2026-01', entityCode: 'FU' })
    const line = result.data.lines.find((item) => item.key === 'OPERATING_OUT')
    expect(line?.amount).toBe(800)
    expect(line?.status).toBe('ACTUAL')
    expect(result.gaps.find((gap) => gap.key === 'CASH_UNCONFIRMED_CLASSIFICATION')).toBeUndefined()
  })
})