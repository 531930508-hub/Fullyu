import {
  DEFAULT_CHANNEL_BPS,
  DEFAULT_SHARE_BPS,
  SETTLEMENT_DAY,
  cstMonth,
  nextMonth,
  previousMonth,
  dueDate,
  monthRange,
  settlementMode,
  integer,
  commissionFen,
  shareFen,
  hourlyFen,
  validateDimensions,
} from '../src/modules/settlement/teacher-fees.rules'
import { PresenceLedgerService } from '../src/modules/finance/presence-ledger.service'

describe('课程结算：按小时/分成与全局出账口径', () => {
  it('结算方式只接受按小时或分成', () => {
    expect(settlementMode('HOURLY')).toBe('HOURLY')
    expect(settlementMode('SHARE')).toBe('SHARE')
    expect(() => settlementMode('FIXED')).toThrow()
    expect(() => settlementMode(undefined)).toThrow()
  })

  it('按小时 = 单节课时 × 总节数 × 时薪', () => {
    expect(hourlyFen(1.5, 2, 20000)).toBe(60000)
    expect(hourlyFen(1, 12, 15000)).toBe(180000)
    expect(() => hourlyFen(0, 2, 20000)).toThrow()
    expect(() => hourlyFen(1.5, 0, 20000)).toThrow()
    expect(() => hourlyFen(1.5, 2, 0)).toThrow()
  })

  it('分成只分配扣直接成本后的正数余额', () => {
    expect(shareFen(100000, 20000, 5000)).toBe(40000)
    expect(shareFen(10000, 20000, 5000)).toBe(0)
    expect(shareFen(100000, 0, 5000)).toBe(50000)
    expect(() => shareFen(100000, -1, 5000)).toThrow()
  })

  it('渠道费按净实收，负金额不产生负佣金', () => {
    expect(commissionFen(100000 - 25000, DEFAULT_CHANNEL_BPS)).toBe(15000)
    expect(commissionFen(0, DEFAULT_CHANNEL_BPS)).toBe(0)
    expect(commissionFen(-10, DEFAULT_CHANNEL_BPS)).toBe(0)
  })

  it('金额保留到分，半分四舍五入', () => {
    expect(commissionFen(3, 5000)).toBe(2)
  })

  it('人民币金额和比例拒绝小数分/溢出/越界', () => {
    expect(() => commissionFen(1.5, 2000)).toThrow()
    expect(() => commissionFen(100, 10001)).toThrow()
    expect(() => commissionFen(Number.MAX_SAFE_INTEGER, 2000)).toThrow()
    expect(() => integer('12.5', '金额')).toThrow()
  })

  it('默认比例为分成 50%、渠道费 20%，出账日固定次月 3 号', () => {
    expect(DEFAULT_SHARE_BPS).toBe(5000)
    expect(DEFAULT_CHANNEL_BPS).toBe(2000)
    expect(SETTLEMENT_DAY).toBe(3)
  })

  it('北京时间跨月与月份推演', () => {
    expect(cstMonth(new Date('2026-11-30T16:00:00Z'))).toBe('2026-12')
    expect(cstMonth(new Date('2026-11-30T15:59:59Z'))).toBe('2026-11')
    expect(nextMonth('2026-12')).toBe('2027-01')
    expect(previousMonth('2027-01')).toBe('2026-12')
    expect(() => nextMonth('2026-13')).toThrow()
  })

  it('业务月账单统一在次月 3 号 00:00（北京时间）出账', () => {
    expect(dueDate('2026-12').toISOString()).toBe('2027-01-02T16:00:00.000Z')
    const { start, end } = monthRange('2026-12')
    expect(start.toISOString()).toBe('2026-11-30T16:00:00.000Z')
    expect(end.toISOString()).toBe('2026-12-31T16:00:00.000Z')
  })

  it('已关账月份直接读取快照，不重算也不重建', async () => {
    const rebuild = jest.fn()
    const reconcileMonth = jest.fn()
    const ledger = new PresenceLedgerService({ presenceFinancePeriod: { findUnique: async () => ({ status: 'CLOSED' }) }, $transaction: rebuild } as any, { reconcileMonth } as any)
    expect(await ledger.ensureMonth('2026-11')).toEqual({ month: '2026-11', status: 'CLOSED', entries: 0 })
    expect(rebuild).not.toHaveBeenCalled()
    expect(reconcileMonth).not.toHaveBeenCalled()
  })

  it('存在挂起费用时禁止关账，且不删除或改写原财务流水', async () => {
    const remove = jest.fn()
    const tx = { $queryRaw: async () => [], presenceFinancePeriod: { findUnique: async () => null }, teacherFeeItem: { count: async () => 1 }, presenceFinanceEntry: { deleteMany: remove } }
    const db = { presenceFinancePeriod: tx.presenceFinancePeriod, $transaction: async (fn: any) => fn(tx) }
    const ledger = new PresenceLedgerService(db as any, { reconcileMonth: async () => ({ errors: [] }) } as any)
    await expect(ledger.ensureMonth('2026-11', 'test')).rejects.toThrow(/不能关账/)
    expect(remove).not.toHaveBeenCalled()
  })

  it('评价维度3至4项，稳定唯一编码，不接受重复或非法值', () => {
    expect(validateDimensions([{ key: 'teaching', label: '教学质量' }, { key: 'content', label: '课程内容' }, { key: 'environment', label: '环境体验' }])).toHaveLength(3)
    expect(() => validateDimensions([{ key: 'x', label: 'x' }])).toThrow()
    expect(() => validateDimensions([{ key: 'x', label: 'x' }, { key: 'x', label: 'y' }, { key: 'z', label: 'z' }])).toThrow()
  })
})