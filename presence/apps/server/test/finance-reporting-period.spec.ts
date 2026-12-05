import { BadRequestException } from '@nestjs/common'
import { ReportPeriodService } from '../src/modules/finance-reporting/services/report-period.service'

describe('ReportPeriodService', () => {
  it('accepts a single month and expands a range', async () => {
    const service = new ReportPeriodService()
    await expect(service.resolve('2026-01')).resolves.toMatchObject({
      value: '2026-01',
      months: ['2026-01'],
      label: '2026年1月',
    })
    await expect(service.resolve('2026-01..2026-03')).resolves.toMatchObject({
      value: '2026-01..2026-03',
      months: ['2026-01', '2026-02', '2026-03'],
      label: '2026年1月—3月',
    })
  })

  it('labels cross-year ranges with both years', async () => {
    const service = new ReportPeriodService()
    const resolved = await service.resolve('2025-12..2026-01')
    expect(resolved.months).toEqual(['2025-12', '2026-01'])
    expect(resolved.label).toBe('2025年12月—2026年1月')
    expect(resolved.from.toISOString()).toBe('2025-12-01T00:00:00.000Z')
    expect(resolved.to.toISOString()).toBe('2026-02-01T00:00:00.000Z')
  })

  it('rejects invalid periods', async () => {
    const service = new ReportPeriodService()
    await expect(service.resolve('2026-13')).rejects.toThrow(
      '期间格式应为 YYYY-MM 或 YYYY-MM..YYYY-MM',
    )
    await expect(service.resolve('2026-03..2026-01')).rejects.toThrow(BadRequestException)
  })
})