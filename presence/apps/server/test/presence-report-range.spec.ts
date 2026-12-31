import { BadRequestException } from '@nestjs/common'
import ExcelJS from 'exceljs'
import { PresenceReportService, resolvePresenceRange } from '../src/modules/finance/presence-report.service'
import { PresenceExportService } from '../src/modules/finance/presence-export.service'

describe('在场看板按日/按区间查询与导出（纯逻辑，不连库）', () => {
  it('按月保持原有范围：整月起止日，mode=month', () => {
    const range = resolvePresenceRange({ month: '2026-11' })
    expect(range.mode).toBe('month')
    expect(range.startDate).toBe('2026-11-01')
    expect(range.endDate).toBe('2026-11-30')
    expect(range.month).toBe('2026-11')
    expect(range.days).toBe(30)
  })

  it('同一天起止识别为按日；跨日识别为按区间并跨月', () => {
    const oneDay = resolvePresenceRange({ startDate: '2026-12-01', endDate: '2026-12-01' })
    expect(oneDay.mode).toBe('day')
    expect(oneDay.days).toBe(1)
    expect(oneDay.startDate).toBe('2026-12-01')
    expect(oneDay.endDate).toBe('2026-12-01')
    expect(oneDay.month).toBe('2026-12')

    const range = resolvePresenceRange({ startDate: '2026-11-25', endDate: '2026-12-05' })
    expect(range.mode).toBe('range')
    expect(range.days).toBe(11)
    expect(range.startMonth).toBe('2026-11')
    expect(range.endMonth).toBe('2026-12')
    expect(range.month).toBe('2026-12')
  })

  it('拒绝缺失、非法、倒置、未来和超长日期', () => {
    expect(() => resolvePresenceRange({ startDate: '2026-12-01' })).toThrow(BadRequestException)
    expect(() => resolvePresenceRange({ endDate: '2026-12-01' })).toThrow(BadRequestException)
    expect(() =>
      resolvePresenceRange({ startDate: '2026-02-30', endDate: '2026-03-01' }),
    ).toThrow(BadRequestException)
    expect(() =>
      resolvePresenceRange({ startDate: '2026-12-05', endDate: '2026-12-01' }),
    ).toThrow(BadRequestException)
    expect(() =>
      resolvePresenceRange({ startDate: '2026-12-01', endDate: '2999-01-01' }),
    ).toThrow(BadRequestException)
    expect(() =>
      resolvePresenceRange({ startDate: '2020-01-01', endDate: '2021-01-01' }),
    ).toThrow(BadRequestException)
  })

  it('按区间导出 Excel：筛选条件行、表头、明细与合计', async () => {
    const report = {
      collectCourseRows: async () => ({
        range: resolvePresenceRange({ startDate: '2026-12-01', endDate: '2026-12-02' }),
        rows: [
          {
            orderId: 'o1',
            orderNo: 'NO1',
            orderType: 'COURSE',
            category: 'COURSE',
            name: '晨间瑜伽',
            orgId: 'ORG',
            orgName: '西岸店',
            serviceStart: new Date('2026-12-01T00:00:00Z'),
            serviceEnd: new Date('2026-12-02T00:00:00Z'),
            periodCashFen: 10000,
            periodRevenueFen: 5000,
            periodReversalFen: 0,
            cumulativeCashFen: 10000,
            cumulativeRevenueFen: 5000,
            deferredFen: 5000,
          },
        ],
      }),
    } as any
    const prisma = {
      organization: {
        findUnique: async () => ({ name: 'Full愈西岸', shortName: '西岸店' }),
      },
    } as any
    const service = new PresenceExportService(prisma, report)
    const result = await service.exportTable({ dataScope: 'ALL' }, 'courses', {
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      orgId: 'ORG',
    })
    expect(result.fileName).toBe('在场业务_报课与畅练卡_2026-12-01至2026-12-02.xlsx')
    expect(result.count).toBe(1)

    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(Buffer.from(result.base64, 'base64'))
    const sheet = workbook.worksheets[0]
    expect(String(sheet.getCell('A1').value)).toBe('在场业务看板 · 报课与畅练卡（历史）')
    expect(String(sheet.getCell('A2').value)).toContain('按区间 2026-12-01 至 2026-12-02')
    expect(String(sheet.getCell('A2').value)).toContain('组织：西岸店')
    expect(sheet.getCell('A3').value).toBe('订单号')
    expect(sheet.getCell('A4').value).toBe('NO1')
    expect(sheet.getCell('G4').value).toBe(100)
    expect(sheet.getCell('K4').value).toBe(50)
    expect(sheet.getCell('A5').value).toBe('合计（1 笔）')
    expect(sheet.getCell('G5').value).toBe(100)
    expect(sheet.getCell('K5').value).toBe(50)
  })

  it('单日导出文件名按日，非法导出类型报错', async () => {
    const report = {
      collectCommunityRows: async () => ({
        range: resolvePresenceRange({ startDate: '2026-12-01', endDate: '2026-12-01' }),
        rows: [],
      }),
    } as any
    const service = new PresenceExportService({} as any, report)
    const result = await service.exportTable({ dataScope: 'ALL' }, 'community', {
      startDate: '2026-12-01',
      endDate: '2026-12-01',
    })
    expect(result.fileName).toBe('在场业务_社群代收_2026-12-01.xlsx')
    expect(result.count).toBe(0)
    await expect(service.exportTable({}, 'unknown', {})).rejects.toThrow(BadRequestException)
  })
})

describe('在场看板按区间聚合（mock prisma，不连库）', () => {
  const admin = { dataScope: 'ALL', orgId: null }
  const ledger = { ensureThrough: async () => {} } as any

  it('总览：按 entryDate 过滤区间流水，累计截至结束日，趋势按日分桶', async () => {
    const calls: any[] = []
    const entry = {
      groupBy: async (args: any) => {
        calls.push(args)
        if (args.by.includes('teacherFeeKind')) {
          if (args.where?.entryDate?.gte) {
            return [
              { account: 'CASH', eventType: 'CASH_IN', category: 'COURSE', teacherFeeKind: null, _sum: { amountFen: 30000 } },
              { account: 'REVENUE', eventType: 'RECOGNIZE', category: 'COURSE', teacherFeeKind: null, _sum: { amountFen: 12000 } },
              { account: 'TRAINER_COST', eventType: 'SETTLEMENT', category: 'TRAINER', teacherFeeKind: 'SHARE', _sum: { amountFen: 5000 } },
            ]
          }
          return [
            { account: 'CASH', eventType: 'CASH_IN', category: 'COURSE', teacherFeeKind: null, _sum: { amountFen: 100000 } },
            { account: 'REVENUE', eventType: 'RECOGNIZE', category: 'COURSE', teacherFeeKind: null, _sum: { amountFen: 40000 } },
          ]
        }
        if (args.by.includes('entryDate')) {
          return [{ entryDate: new Date(Date.UTC(2026, 11, 1)), account: 'CASH', _sum: { amountFen: 30000 } }]
        }
        return []
      },
      findMany: async (args: any) => {
        if (args.where?.account === 'CASH') return [{ orderId: 'o1', category: 'COURSE' }]
        return [{ settlementId: 's1' }]
      },
    }
    const period = {
      findUnique: async () => ({ status: 'OPEN', closedAt: null, closedBy: null }),
    }
    const service = new PresenceReportService({ presenceFinanceEntry: entry, presenceFinancePeriod: period } as any, ledger)
    const result = await service.dashboard(admin, { startDate: '2026-12-01', endDate: '2026-12-02' })

    expect(result.range).toEqual({
      mode: 'range',
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      month: '2026-12',
      days: 2,
    })
    expect(result.trendUnit).toBe('day')
    expect(result.trend.map((t) => t.month)).toEqual(['2026-12-01', '2026-12-02'])
    expect(result.trend[0].cashFen).toBe(30000)
    expect(result.trend[1].cashFen).toBe(0)
    expect(result.cash.totalFen).toBe(30000)
    expect(result.revenue.totalFen).toBe(12000)
    expect(result.trainer).toEqual({ costFen: 5000, settlementCount: 1 })
    expect(result.netIncomeFen).toBe(7000)
    expect(result.grossProfitFen).toBe(7000)
    expect(result.feeBreakdown.shareFen).toBe(5000)
    expect(result.deferred.totalFen).toBe(60000)

    const rangeCall = calls.find((c) => c.by.includes('teacherFeeKind') && c.where?.entryDate?.gte)
    expect(rangeCall.where.entryDate).toEqual({
      gte: new Date(Date.UTC(2026, 11, 1)),
      lte: new Date(Date.UTC(2026, 11, 2)),
    })
    expect(rangeCall.where.month).toEqual({ gte: '2026-12', lte: '2026-12' })
    const cumCall = calls.find((c) => c.by.includes('teacherFeeKind') && !c.where?.entryDate?.gte)
    expect(cumCall.where.entryDate).toEqual({ lte: new Date(Date.UTC(2026, 11, 2)) })
  })

  it('报课明细：按区间聚合实收/确认/冲减，累计截至结束日，支持分页', async () => {
    const calls: any[] = []
    const entry = {
      groupBy: async (args: any) => {
        calls.push(args)
        if (args.by.includes('eventType')) {
          return [
            { orderId: 'o1', account: 'CASH', eventType: 'CASH_IN', _sum: { amountFen: 30000 } },
            { orderId: 'o1', account: 'REVENUE', eventType: 'RECOGNIZE', _sum: { amountFen: 12000 } },
            { orderId: 'o1', account: 'REVENUE', eventType: 'REVERSAL', _sum: { amountFen: -2000 } },
            { orderId: 'o2', account: 'CASH', eventType: 'CASH_IN', _sum: { amountFen: 5000 } },
            { orderId: 'o2', account: 'REVENUE', eventType: 'RECOGNIZE', _sum: { amountFen: 1000 } },
          ]
        }
        return [
          { orderId: 'o1', account: 'CASH', _sum: { amountFen: 100000 } },
          { orderId: 'o1', account: 'REVENUE', _sum: { amountFen: 40000 } },
          { orderId: 'o2', account: 'CASH', _sum: { amountFen: 5000 } },
          { orderId: 'o2', account: 'REVENUE', _sum: { amountFen: 1000 } },
        ]
      },
      findMany: async () => [
        {
          orderId: 'o1',
          orderNo: 'NO1',
          orderType: 'COURSE',
          courseName: '晨间瑜伽',
          cardName: null,
          serviceStart: new Date(Date.UTC(2026, 11, 1)),
          serviceEnd: new Date(Date.UTC(2026, 11, 10)),
          orgId: 'ORG',
          orgName: '西岸店',
          account: 'REVENUE',
          eventType: 'RECOGNIZE',
          amountFen: 12000,
        },
        {
          orderId: 'o2',
          orderNo: 'NO2',
          orderType: 'MEMBER_CARD',
          courseName: null,
          cardName: '畅练卡',
          serviceStart: null,
          serviceEnd: null,
          orgId: 'ORG',
          orgName: '西岸店',
          account: 'CASH',
          eventType: 'CASH_IN',
          amountFen: 5000,
        },
      ],
    }
    const service = new PresenceReportService({ presenceFinanceEntry: entry } as any, ledger)
    const result = await service.courseRevenue(admin, {
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      page: 1,
      pageSize: 1,
    })
    expect(result.total).toBe(2)
    expect(result.list).toHaveLength(1)
    expect(result.list[0].orderId).toBe('o1')
    expect(result.list[0].periodCashFen).toBe(30000)
    expect(result.list[0].periodRevenueFen).toBe(10000)
    expect(result.list[0].periodReversalFen).toBe(-2000)
    expect(result.list[0].cumulativeRevenueFen).toBe(40000)
    expect(result.list[0].deferredFen).toBe(60000)
    expect(result.summary).toEqual({
      periodCashFen: 35000,
      periodRevenueFen: 11000,
      periodReversalFen: -2000,
      deferredFen: 64000,
    })
    expect(result.range.mode).toBe('range')
    expect(calls[0].where.entryDate).toEqual({
      gte: new Date(Date.UTC(2026, 11, 1)),
      lte: new Date(Date.UTC(2026, 11, 2)),
    })

    const page2 = await service.courseRevenue(admin, {
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      page: 2,
      pageSize: 1,
    })
    expect(page2.list[0].orderId).toBe('o2')
    expect(page2.list[0].category).toBe('MEMBER_CARD')
    expect(page2.list[0].name).toBe('畅练卡')
  })

  it('导师结算：按 entryDate 区间过滤，同一结算单多笔流水合并并标记补差', async () => {
    const captured: any[] = []
    const entry = {
      findMany: async (args: any) => {
        captured.push(args)
        return [
          {
            id: 'e1',
            settlementId: 's1',
            trainerId: 't1',
            trainerName: '林老师',
            courseName: '晨间瑜伽',
            orgName: '西岸店',
            hours: 1.5,
            rate: 150,
            amountFen: 8000,
            entryDate: new Date(Date.UTC(2026, 11, 2)),
            remark: '导师课时结算',
          },
          {
            id: 'e2',
            settlementId: 's1',
            trainerId: 't1',
            trainerName: '林老师',
            courseName: '晨间瑜伽',
            orgName: '西岸店',
            hours: 1.5,
            rate: 150,
            amountFen: -500,
            entryDate: new Date(Date.UTC(2026, 11, 2)),
            remark: '结算金额调整补差',
          },
        ]
      },
    }
    const service = new PresenceReportService({ presenceFinanceEntry: entry } as any, ledger)
    const result = await service.trainerSettlements(admin, {
      startDate: '2026-12-01',
      endDate: '2026-12-02',
    })
    expect(result.total).toBe(1)
    expect(result.list[0]).toMatchObject({
      settlementId: 's1',
      amountFen: 7500,
      hours: 1.5,
      rate: 150,
      adjusted: true,
    })
    expect(result.summary).toEqual({ costFen: 7500, trainerCount: 1, settlementCount: 1 })
    expect(captured[0].where.entryDate).toEqual({
      gte: new Date(Date.UTC(2026, 11, 1)),
      lte: new Date(Date.UTC(2026, 11, 2)),
    })
    expect(captured[0].where.account).toBe('TRAINER_COST')
  })
})

describe('在场看板按月模式保持原有口径（mock prisma）', () => {
  it('只按 month 过滤，趋势为近半年月份，trendUnit=month', async () => {
    const calls: any[] = []
    const entry = {
      groupBy: async (args: any) => {
        calls.push(args)
        return []
      },
      findMany: async () => [],
    }
    const period = { findUnique: async () => null }
    const service = new PresenceReportService(
      { presenceFinanceEntry: entry, presenceFinancePeriod: period } as any,
      { ensureThrough: async () => {} } as any,
    )
    const result = await service.dashboard({ dataScope: 'ALL', orgId: null }, { month: '2026-11' })
    expect(result.range).toEqual({
      mode: 'month',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      month: '2026-11',
      days: 30,
    })
    expect(result.trendUnit).toBe('month')
    expect(result.trend.map((t) => t.month)).toEqual([
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
    ])
    const rangeCall = calls.find((c) => c.by.includes('teacherFeeKind') && !c.where.month?.lte)
    expect(rangeCall.where).toEqual({ month: '2026-11' })
    const cumCall = calls.find((c) => c.by.includes('teacherFeeKind') && c.where.month?.lte)
    expect(cumCall.where).toEqual({ month: { lte: '2026-11' } })
  })

  it('看板组织下拉按数据范围过滤', async () => {
    const calls: any[] = []
    const prisma = {
      organization: {
        findMany: async (args: any) => {
          calls.push(args)
          return []
        },
      },
    }
    const service = new PresenceReportService(prisma as any, { ensureThrough: async () => {} } as any)
    await service.orgOptions({ dataScope: 'OWN', orgId: 'ORG-A', adminId: 'a1' })
    expect(calls[0].where).toEqual({ status: 'ACTIVE', accounting: true, id: { in: ['ORG-A'] } })
    await service.orgOptions({ dataScope: 'ALL', orgId: null, adminId: 'a2' })
    expect(calls[1].where).toEqual({ status: 'ACTIVE', accounting: true })
  })
})
