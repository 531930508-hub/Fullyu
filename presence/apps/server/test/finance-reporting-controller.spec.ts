import { BadRequestException, ForbiddenException } from '@nestjs/common'
import { PermissionGuard } from '../src/common/guards/permission.guard'
import { FinanceReportingController } from '../src/modules/finance-reporting/finance-reporting.controller'
import { PnlReportService } from '../src/modules/finance-reporting/services/pnl-report.service'
import { ReportPeriodService } from '../src/modules/finance-reporting/services/report-period.service'

function pnlPayload() {
  const period = {
    value: '2026-01',
    months: ['2026-01'],
    label: '2026年1月',
    from: new Date('2026-01-01T00:00:00.000Z'),
    to: new Date('2026-02-01T00:00:00.000Z'),
  }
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
          pending: { amount: 0, status: 'ACTUAL' },
        },
        {
          key: 'COST',
          label: '营业成本',
          actual: { amount: 600, status: 'ACTUAL' },
          allocated: { amount: 0, status: 'ACTUAL' },
          pending: { amount: 0, status: 'ACTUAL' },
        },
        {
          key: 'GROSS_PROFIT',
          label: '毛利',
          actual: { amount: 400, status: 'ACTUAL' },
          allocated: { amount: 0, status: 'ACTUAL' },
          pending: { amount: 0, status: 'ACTUAL' },
        },
      ],
      pending: { receipts: 100, orders: 2, byChannel: [] },
      effectiveLabor: 50,
      laborGlDiff: 10,
    },
    gaps: [],
    sources: [],
  }
}

function makeController(pnlOverride?: any) {
  const mgmtDashboard = {
    snapshot: jest.fn().mockResolvedValue({
      meta: { period: '2025-07 至 2026-10' },
      totals: { revenue: 4272805.36, groupBase: -895922.04 },
    }),
  }
  return new FinanceReportingController(
    {} as any,
    pnlOverride || { build: jest.fn().mockResolvedValue(pnlPayload()) },
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    mgmtDashboard as any,
  )
}

function guardContext(permissions: string[]) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user: { permissions } }) }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as any
}

describe('FinanceReportingController permissions', () => {
  it('rejects reading without finance:report:view', () => {
    const guard = new PermissionGuard({ getAllAndOverride: () => ['finance:report:view'] } as any)
    expect(() => guard.canActivate(guardContext([]))).toThrow(ForbiddenException)
  })

  it('rejects export without finance:report:export', () => {
    const guard = new PermissionGuard({ getAllAndOverride: () => ['finance:report:export'] } as any)
    expect(() => guard.canActivate(guardContext(['finance:report:view']))).toThrow(ForbiddenException)
  })
})

describe('FinanceReportingController profit field redaction', () => {
  it('removes profit and cost fields without finance:report:profit', async () => {
    const controller = makeController()
    const result: any = await controller.pnlReport('2026-01', undefined, {
      user: { permissions: ['finance:report:view'] },
    })
    expect(result.data.lines.map((line: any) => line.key)).toEqual(['REVENUE'])
    expect(result.data.effectiveLabor).toBeUndefined()
    expect(result.data.laborGlDiff).toBeUndefined()
    expect(result.restricted).toBe(true)
  })

  it('keeps cost lines with finance:report:profit', async () => {
    const controller = makeController()
    const result: any = await controller.pnlReport('2026-01', undefined, {
      user: { permissions: ['finance:report:view', 'finance:report:profit'] },
    })
    expect(result.data.lines.map((line: any) => line.key)).toContain('GROSS_PROFIT')
    expect(result.data.effectiveLabor).toBe(50)
  })

  it('blocks exporting profit reports without profit permission', async () => {
    const controller = makeController()
    await expect(
      controller.export(
        { reportType: 'PNL', period: '2026-01', scopeKey: 'GROUP' },
        { user: { permissions: ['finance:report:export'] } },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })
})

describe('FinanceReportingController management dashboard', () => {
  it('requires finance:report:profit', async () => {
    const controller = makeController()
    await expect(
      controller.managementDashboard({ user: { permissions: ['finance:report:view'] } }),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('returns the protected management snapshot', async () => {
    const controller = makeController()
    const result: any = await controller.managementDashboard({
      user: { permissions: ['finance:report:view', 'finance:report:profit'] },
    })
    expect(result.meta.period).toBe('2025-07 至 2026-10')
    expect(result.totals.revenue).toBe(4272805.36)
    expect(result.totals.groupBase).toBe(-895922.04)
  })

  it('serves the dashboard script only with profit permission', () => {
    const controller = makeController()
    const res = { setHeader: jest.fn(), send: jest.fn() } as any
    expect(() =>
      controller.managementDashboardApp({ user: { permissions: ['finance:report:view'] } }, res),
    ).toThrow(ForbiddenException)
    controller.managementDashboardApp(
      { user: { permissions: ['finance:report:view', 'finance:report:profit'] } },
      res,
    )
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store')
    expect(res.send.mock.calls[0][0]).toContain('DEMO_DATA')
  })
})

describe('FinanceReportingController period validation', () => {
  it('returns 400 for an invalid period', async () => {
    const prisma = { fgReportLineMap: { findMany: jest.fn().mockResolvedValue([]) } } as any
    const sources = {
      loadVouchers: jest.fn().mockResolvedValue([]),
      loadReimbursements: jest.fn().mockResolvedValue([]),
      loadOperating: jest.fn().mockResolvedValue([]),
      loadLabor: jest.fn().mockResolvedValue([]),
    } as any
    const real = new PnlReportService(prisma, new ReportPeriodService(), sources)
    const controller = makeController(real)
    await expect(
      controller.pnlReport('2026-13', undefined, {
        user: { permissions: ['finance:report:view', 'finance:report:profit'] },
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })
})