import { calculateTeachingFee, commissionFen, allocateFen, cstMonth, dueDate, validateDimensions } from '../src/modules/settlement/teacher-fees.rules'
import { PresenceLedgerService } from '../src/modules/finance/presence-ledger.service'

describe('老师合作费用：已确认业务口径', () => {
  const fixed = { feeMode: 'FIXED' as const, fixedFen: 25000, shareBps: 5000, channelBps: 2000, settlementDay: 15 }
  it('按课固定费，不乘课时时长且不叠加分成', () => {
    expect(calculateTeachingFee(fixed, 100000, 10000, true, false)).toEqual({ amountFen: 25000, kind: 'FIXED', heldReason: null })
  })
  it('联合招生仅分配扣直接成本后的正数余额', () => {
    expect(calculateTeachingFee({ ...fixed, feeMode: 'SHARE' }, 100000, 20000, true, false).amountFen).toBe(40000)
    expect(calculateTeachingFee({ ...fixed, feeMode: 'SHARE' }, 10000, 20000, true, false).amountFen).toBe(0)
  })
  it('未确认成本不能当作零；已明确零成本可以结算', () => {
    expect(calculateTeachingFee({ ...fixed, feeMode: 'SHARE' }, 100000, 0, false, false).heldReason).toBe('COST_UNCONFIRMED')
    expect(calculateTeachingFee({ ...fixed, feeMode: 'SHARE' }, 100000, 0, true, false).amountFen).toBe(50000)
  })
  it('未决退款挂起分成但不改变固定授课费', () => {
    expect(calculateTeachingFee({ ...fixed, feeMode: 'SHARE' }, 100000, 0, true, true).heldReason).toBe('REFUND_PENDING')
    expect(calculateTeachingFee(fixed, 100000, 0, true, true).amountFen).toBe(25000)
  })
  it('渠道费按净实收，负金额不可产生负佣金目标', () => {
    expect(commissionFen(100000 - 25000, 2000)).toBe(15000)
    expect(commissionFen(0, 2000)).toBe(0)
    expect(commissionFen(-10, 2000)).toBe(0)
  })
  it('金额保留到分，半分四舍五入', () => {
    expect(commissionFen(3, 5000)).toBe(2)
  })
  it('分摊尾差只落最后一课，合计等于订单实收', () => {
    expect(allocateFen(100, 3)).toEqual([33, 33, 34])
    expect(() => allocateFen(100, 0)).toThrow()
  })
  it('人民币金额和比例拒绝小数分/溢出/越界', () => {
    expect(() => commissionFen(1.5, 2000)).toThrow()
    expect(() => commissionFen(100, 10001)).toThrow()
    expect(() => commissionFen(Number.MAX_SAFE_INTEGER, 2000)).toThrow()
  })
  it('北京时间跨月与次月15日', () => {
    expect(cstMonth(new Date('2026-11-30T16:00:00Z'))).toBe('2026-12')
    expect(dueDate('2026-12', 15).toISOString()).toBe('2027-01-14T16:00:00.000Z')
  })
  it('已关账月份直接读取快照，不重算也不重建', async () => {
    const rebuild = jest.fn()
    const reconcileAll = jest.fn()
    const ledger = new PresenceLedgerService({ presenceFinancePeriod: { findUnique: async () => ({ status: 'CLOSED' }) }, $transaction: rebuild } as any, { reconcileAll } as any)
    expect(await ledger.ensureMonth('2026-11')).toEqual({ month: '2026-11', status: 'CLOSED', entries: 0 })
    expect(rebuild).not.toHaveBeenCalled()
    expect(reconcileAll).not.toHaveBeenCalled()
  })
  it('存在挂起费用时禁止关账，且不删除或改写原财务流水', async () => {
    const remove = jest.fn()
    const tx = { $queryRaw: async () => [], presenceFinancePeriod: { findUnique: async () => null }, teacherFeeItem: { count: async () => 1 }, presenceFinanceEntry: { deleteMany: remove } }
    const db = { presenceFinancePeriod: tx.presenceFinancePeriod, $transaction: async (fn: any) => fn(tx) }
    const ledger = new PresenceLedgerService(db as any, { reconcileAll: async () => ({ errors: [] }) } as any)
    await expect(ledger.ensureMonth('2026-11', 'test')).rejects.toThrow(/不能关账/)
    expect(remove).not.toHaveBeenCalled()
  })
  it('评价维度3至4项，稳定唯一编码，不接受重复或非法值', () => {
    expect(validateDimensions([{ key: 'teaching', label: '教学质量' }, { key: 'content', label: '课程内容' }, { key: 'environment', label: '环境体验' }])).toHaveLength(3)
    expect(() => validateDimensions([{ key: 'x', label: 'x' }])).toThrow()
    expect(() => validateDimensions([{ key: 'x', label: 'x' }, { key: 'x', label: 'y' }, { key: 'z', label: 'z' }])).toThrow()
  })
})
