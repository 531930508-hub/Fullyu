import { ChannelReportService } from '../src/modules/finance-reporting/services/channel-report.service'
import { LaborReportService } from '../src/modules/finance-reporting/services/labor-report.service'
import { IntercompanyReportService } from '../src/modules/finance-reporting/services/intercompany-report.service'
import { DataQualityReportService } from '../src/modules/finance-reporting/services/data-quality-report.service'
import { ReportPeriodService } from '../src/modules/finance-reporting/services/report-period.service'

function operatingFact(overrides: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    period: '2026-01',
    entityCode: 'FU',
    storeName: '来福士店',
    category: '疗愈服务',
    channel: '美团',
    orderCount: 100,
    amount: 140000,
    refund: 2368.13,
    netAmount: 137631.87,
    sourceFile: '轻疗经营.xlsx',
    sourceSheet: '渠道明细',
    sourceRow: 2,
    importBatchId: 'batch-op',
    ...overrides,
  }
}

function laborFact(overrides: Record<string, unknown> = {}) {
  return {
    id: 'l1',
    period: '2026-01',
    entityCode: 'FU',
    storeName: '来福士店',
    therapist: '疗愈师A',
    duration: 10,
    coefficient: 1.2,
    payAmount: 1200,
    pretaxAmount: 1200,
    taxWithheld: 0,
    netPay: 1200,
    importBatchId: 'batch-labor',
    ...overrides,
  }
}

function voucher(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v1',
    voucherNo: 'FY-202601-001',
    entityCode: 'FY',
    period: '2026-01',
    voucherDate: new Date('2026-01-31T00:00:00.000Z'),
    sourceType: 'MANUAL',
    status: 'CONFIRMED',
    entries: [],
    ...overrides,
  }
}

describe('ChannelReportService', () => {
  it('separates meituan and self-operated receipts', async () => {
    const sources = {
      loadOperating: jest.fn().mockResolvedValue([
        operatingFact(),
        operatingFact({
          id: 'o2',
          channel: '自营',
          orderCount: 10,
          amount: 5000,
          refund: 0,
          netAmount: 5000,
        }),
      ]),
      loadVouchers: jest.fn().mockResolvedValue([]),
    } as any
    const service = new ChannelReportService(new ReportPeriodService(), sources)
    const result = await service.build({ period: '2026-01' })
    expect(result.data.channels).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ channel: '美团', netAmount: 137631.87 }),
        expect.objectContaining({ channel: '自营', netAmount: 5000 }),
      ]),
    )
    expect(result.data.totals.netAmount).toBe(142631.87)
    expect(result.gaps).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'QINGLIAO_R09_MISSING' })]),
    )
  })
})

describe('LaborReportService', () => {
  it('allocates labor by store and shows gl difference', async () => {
    const prisma = {
      fgReportLineMap: { findMany: jest.fn().mockResolvedValue([{ accountPrefix: '6601.01' }]) },
    } as any
    const sources = {
      loadLabor: jest.fn().mockResolvedValue([laborFact()]),
      loadVouchers: jest.fn().mockResolvedValue([
        voucher({
          entries: [
            {
              id: 'e1',
              lineNo: 1,
              summary: '劳务',
              accountCode: '6601.01',
              accountName: '劳务费',
              debit: 1000,
              credit: 0,
              auxJson: null,
            },
          ],
        }),
      ]),
    } as any
    const service = new LaborReportService(new ReportPeriodService(), sources, prisma)
    const result = await service.build({ period: '2026-01' })
    expect(result.data.stores).toEqual(
      expect.arrayContaining([expect.objectContaining({ storeName: '来福士店', pretaxAmount: 1200 })]),
    )
    expect(result.data.glDifference).toBe(200)
  })
})

describe('IntercompanyReportService', () => {
  it('lists pairs, evidence gaps and elimination candidates without applying them', async () => {
    const prisma = {
      fgInternalTransfer: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 't1',
            period: '2026-01',
            fromEntityCode: 'FU',
            toEntityCode: 'SJ',
            amount: 500,
            bothSides: false,
            importBatchId: 'batch-it',
          },
        ]),
      },
      fgInvoice: { findMany: jest.fn().mockResolvedValue([]) },
      fgIntercompanyElimination: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'el1',
            period: '2026-01',
            lineKey: 'REVENUE',
            fromEntityCode: 'FU',
            toEntityCode: 'SJ',
            amount: 100,
            status: 'PROPOSED',
            note: null,
          },
          {
            id: 'el2',
            period: '2026-01',
            lineKey: 'REVENUE',
            fromEntityCode: 'FU',
            toEntityCode: 'SJ',
            amount: 80,
            status: 'REJECTED',
            note: '证据不足',
          },
        ]),
      },
      fgEntity: {
        findMany: jest.fn().mockResolvedValue([
          { code: 'FU', name: '富愈' },
          { code: 'SJ', name: '世纪福愈' },
        ]),
      },
    } as any
    const sources = {
      loadVouchers: jest.fn().mockResolvedValue([
        voucher({
          entries: [
            {
              id: 'e1',
              lineNo: 1,
              summary: '内部往来',
              accountCode: '1221',
              accountName: '其他应收款',
              debit: 500,
              credit: 0,
              auxJson: { text: '内部往来 FU→SJ' },
            },
          ],
        }),
      ]),
    } as any
    const service = new IntercompanyReportService(prisma, new ReportPeriodService(), sources)
    const result = await service.build({ period: '2026-01' })
    expect(result.data.pairs).toEqual([
      expect.objectContaining({ fromEntityCode: 'FU', toEntityCode: 'SJ', amount: 500, singleSidedCount: 1 }),
    ])
    expect(result.data.eliminations.proposed).toHaveLength(1)
    expect(result.data.candidates).toHaveLength(1)
    expect(result.gaps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'INTERCOMPANY_UNPAIRED' }),
        expect.objectContaining({ key: 'INTERCOMPANY_EVIDENCE_MISSING' }),
        expect.objectContaining({ key: 'INTERCOMPANY_ELIMINATION_PENDING' }),
      ]),
    )
  })
})

describe('DataQualityReportService', () => {
  it('reports missing datasets and blocking mapping gaps', async () => {
    const model = () => ({
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      aggregate: jest.fn().mockResolvedValue({ _count: { _all: 0 }, _sum: { total: null } }),
    })
    const prisma = new Proxy({}, { get: () => model() }) as any
    const sources = {
      loadReimbursements: jest.fn().mockResolvedValue([]),
      loadOperating: jest.fn().mockResolvedValue([]),
      loadLabor: jest.fn().mockResolvedValue([]),
      loadBank: jest.fn().mockResolvedValue([]),
      loadVouchers: jest.fn().mockResolvedValue([]),
    } as any
    const cashFlow = { build: jest.fn() } as any
    const service = new DataQualityReportService(prisma, new ReportPeriodService(), sources, cashFlow)
    const result = await service.build({ period: '2026-01' })
    const byKey = (key: string) => result.data.checks.find((item) => item.key === key)
    expect(byKey('DATASET_BANK')?.status).toBe('MISSING')
    expect(byKey('PNL_LINE_MAPPING')?.status).toBe('BLOCKING')
    expect(result.data.summary.missing).toBeGreaterThan(0)
    expect(result.gaps.length).toBe(result.data.checks.filter((item) => item.status !== 'OK').length)
  })
})