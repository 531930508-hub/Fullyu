import { ReportSourceService } from '../src/modules/finance-reporting/services/report-source.service'

describe('ReportSourceService', () => {
  it('selects the latest non-failed batch for each period', async () => {
    const repo = {
      fgQingliaoOperating: {
        findMany: jest.fn().mockResolvedValue([
          { period: '2026-01', importBatchId: 'old' },
          { period: '2026-01', importBatchId: 'new' },
          { period: '2026-01', importBatchId: 'failed' },
        ]),
      },
      fgImportBatch: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'old', status: 'IMPORTED', importedAt: new Date('2026-01-01') },
          { id: 'new', status: 'PARTIAL', importedAt: new Date('2026-02-01') },
          { id: 'failed', status: 'FAILED', importedAt: new Date('2026-03-01') },
        ]),
      },
    } as any
    const service = new ReportSourceService(repo)
    await expect(service.latestBatchIds('QINGLIAO_OPERATING' as any, ['2026-01'])).resolves.toEqual({
      '2026-01': 'new',
    })
  })

  it('returns no batch for a period whose only import failed', async () => {
    const repo = {
      fgQingliaoLabor: {
        findMany: jest.fn().mockResolvedValue([{ period: '2026-02', importBatchId: 'failed' }]),
      },
      fgImportBatch: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'failed', status: 'FAILED', importedAt: new Date('2026-03-01') }]),
      },
    } as any
    const service = new ReportSourceService(repo)
    await expect(service.latestBatchIds('QINGLIAO_LABOR' as any, ['2026-02'])).resolves.toEqual({})
  })

  it('produces a stable fingerprint regardless of object key order', () => {
    const service = new ReportSourceService({} as any)
    const first = service.fingerprint({ period: '2026-01', ids: ['a', 'b'], nested: { x: 1, y: 2 } })
    const second = service.fingerprint({ nested: { y: 2, x: 1 }, ids: ['a', 'b'], period: '2026-01' })
    expect(first).toBe(second)
    expect(first).toMatch(/^[0-9a-f]{64}$/)
    expect(service.fingerprint({ period: '2026-02' })).not.toBe(first)
  })
})