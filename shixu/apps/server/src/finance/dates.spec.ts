import { monthRange, parseDateOnly, resolveRange, startOfToday, toDateString } from '@teahour/shared'

/**
 * 财务「今天/本月」按上海自然日计算，不能被服务器时区带偏。
 * 2026-12-08T16:30:00Z = 上海 2026-12-09 00:30，UTC 服务器上仍是 12-08。
 */
describe('业务日期按 Asia/Shanghai 计算', () => {
  const afterShanghaiMidnight = Date.parse('2026-12-08T16:30:00Z')

  it('toDateString 使用上海日期', () => {
    expect(toDateString(afterShanghaiMidnight)).toBe('2026-12-09')
  })

  it('startOfToday 返回上海当天零点', () => {
    expect(startOfToday(afterShanghaiMidnight)).toBe(Date.parse('2026-12-09T00:00:00+08:00'))
  })

  it('resolveRange today 覆盖上海自然日', () => {
    expect(resolveRange({ range: 'today', now: afterShanghaiMidnight })).toEqual({
      from: Date.parse('2026-12-09T00:00:00+08:00'),
      to: Date.parse('2026-12-10T00:00:00+08:00'),
      fromDate: '2026-12-09',
      toDate: '2026-12-09',
    })
  })

  it('resolveRange yesterday 覆盖上海前一天', () => {
    expect(resolveRange({ range: 'yesterday', now: afterShanghaiMidnight })).toEqual({
      from: Date.parse('2026-12-08T00:00:00+08:00'),
      to: Date.parse('2026-12-09T00:00:00+08:00'),
      fromDate: '2026-12-08',
      toDate: '2026-12-08',
    })
  })

  it('custom 日期按上海零点解析', () => {
    const range = resolveRange({
      range: 'custom',
      from: '2026-12-01',
      to: '2026-12-02',
      now: afterShanghaiMidnight,
    })
    expect(range.from).toBe(Date.parse('2026-12-01T00:00:00+08:00'))
    expect(range.to).toBe(Date.parse('2026-12-03T00:00:00+08:00'))
    expect(range.fromDate).toBe('2026-12-01')
    expect(range.toDate).toBe('2026-12-02')
  })

  it('monthRange 使用上海自然月', () => {
    const range = monthRange(afterShanghaiMidnight)
    expect(range.from).toBe(Date.parse('2026-12-01T00:00:00+08:00'))
    expect(range.to).toBe(Date.parse('2027-01-01T00:00:00+08:00'))
    expect(range.fromDate).toBe('2026-12-01')
    expect(range.toDate).toBe('2026-12-31')
  })

  it('parseDateOnly 返回上海零点并拒绝不存在的日期', () => {
    expect(parseDateOnly('2026-02-28')).toEqual({
      date: '2026-02-28',
      ms: Date.parse('2026-02-28T00:00:00+08:00'),
    })
    expect(() => parseDateOnly('2026-02-30')).toThrow('不存在')
  })
})