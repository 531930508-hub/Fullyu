import ExcelJS from 'exceljs'
import { ReportExportService } from '../src/modules/finance-reporting/services/report-export.service'
import { ReportPeriodService } from '../src/modules/finance-reporting/services/report-period.service'

async function buildPayload() {
  const period = await new ReportPeriodService().resolve('2026-01')
  return {
    reportType: 'PNL',
    period,
    scopeKey: 'GROUP',
    generatedAt: '2026-02-01T00:00:00.000Z',
    data: {
      entityCode: null,
      lines: [
        {
          key: 'REVENUE',
          label: '营业收入',
          actual: { amount: 1000, status: 'ACTUAL' },
          allocated: { amount: 0, status: 'ACTUAL' },
          pending: { amount: null, status: 'MISSING' },
        },
        {
          key: 'EBITDA',
          label: 'EBITDA',
          actual: { amount: null, status: 'MISSING' },
          allocated: { amount: null, status: 'MISSING' },
          pending: { amount: null, status: 'MISSING' },
        },
      ],
      pending: { receipts: 0, orders: 0, byChannel: [] },
      effectiveLabor: 0,
      laborGlDiff: 0,
    },
    gaps: [
      {
        key: 'CASH_OPENING_MISSING',
        label: '期初现金缺失',
        status: 'MISSING',
        reason: '未估算',
      },
    ],
    sources: [{ type: 'IMPORT_BATCH', id: 'batch-1', label: '批次 1' }],
  }
}

function makeService(payload: Awaited<ReturnType<typeof buildPayload>>) {
  const exportRecord = {
    create: jest.fn().mockResolvedValue({ id: 'export-1' }),
    findUnique: jest.fn(),
  }
  const snapshotRecord = {
    create: jest.fn().mockResolvedValue({ id: 'snapshot-1', sourceFingerprint: 'f'.repeat(64) }),
    findUnique: jest.fn(),
  }
  const prisma = { fgReportExport: exportRecord, fgReportSnapshot: snapshotRecord }
  const service = new ReportExportService(
    prisma as any,
    snapshotRecord as any,
    { build: jest.fn().mockResolvedValue(payload) } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  )
  return { service, exportRecord, snapshotRecord }
}

describe('ReportExportService', () => {
  it('exports a workbook with report and source sheets', async () => {
    const payload = await buildPayload()
    const { service, exportRecord } = makeService(payload)

    const result = await service.export(
      { reportType: 'PNL', period: '2026-01', scopeKey: 'GROUP' },
      'tianhao',
    )
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(Buffer.from(result.base64, 'base64'))
    expect(workbook.worksheets.map((ws) => ws.name)).toEqual(
      expect.arrayContaining(['说明', '管理P&L', '数据缺口', '来源索引']),
    )
    expect(result.fileName).toMatch(/^FY_财务报表_202601_.*\.xlsx$/)
    expect(exportRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          snapshotId: 'snapshot-1',
          fileName: result.fileName,
          fileHash: result.fileHash,
          exportedBy: 'tianhao',
        }),
      }),
    )
  })

  it('rebuilds from the snapshot payload and matches the original hash', async () => {
    const payload = await buildPayload()
    const { service, exportRecord, snapshotRecord } = makeService(payload)
    const first = await service.export(
      { reportType: 'PNL', period: '2026-01', scopeKey: 'GROUP' },
      'tianhao',
    )

    exportRecord.findUnique.mockResolvedValue({
      id: 'export-1',
      snapshotId: 'snapshot-1',
      fileName: first.fileName,
      fileHash: first.fileHash,
    })
    snapshotRecord.findUnique.mockResolvedValue({
      id: 'snapshot-1',
      payload,
      sourceFingerprint: 'f'.repeat(64),
      status: 'DRAFT',
    })

    const rebuilt = await service.rebuild('export-1')
    expect(rebuilt.hashMatches).toBe(true)
    expect(rebuilt.fileHash).toBe(first.fileHash)
    expect(rebuilt.fileName).toBe(first.fileName)
    expect(rebuilt.snapshotStatus).toBe('DRAFT')
  })

  it('rejects rebuild when the export has no snapshot', async () => {
    const payload = await buildPayload()
    const { service, exportRecord } = makeService(payload)
    exportRecord.findUnique.mockResolvedValue({
      id: 'export-2',
      snapshotId: null,
      fileName: 'x.xlsx',
      fileHash: 'x',
    })
    await expect(service.rebuild('export-2')).rejects.toThrow('导出记录没有关联快照')
  })
})