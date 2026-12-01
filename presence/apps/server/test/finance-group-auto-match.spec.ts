import {
  dateKey,
  daysBetween,
  findClosestUnderCombination,
  findExactCombinations,
  monthKey,
  nameSimilar,
  normalizeName,
  round2,
  sameMoney,
  sumAmount,
  textContainsName,
} from '../src/modules/finance-group/services/auto-match.util'

describe('auto-match util', () => {
  it('金额按分比较，不受浮点误差影响', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3)
    expect(sameMoney(1000.001, 1000)).toBe(true)
    expect(sameMoney(1000.02, 1000)).toBe(false)
    expect(sumAmount([{ amount: 0.1 }, { amount: 0.2 }])).toBe(0.3)
  })

  it('供应商名称归一化后可判断包含与相似', () => {
    expect(normalizeName('上海泰柏信息技术有限公司')).toBe('上海泰柏信息技术有限公司')
    expect(normalizeName(' 上海 泰柏·信息（技术）有限公司 ')).toBe('上海泰柏信息(技术)有限公司')
    expect(nameSimilar('上海泰柏信息技术有限公司', '上海泰柏信息技术有限公司')).toBe(true)
    expect(nameSimilar('上海泰柏信息技术有限公司', '泰柏信息技术')).toBe(true)
    expect(nameSimilar('上海泰柏信息技术有限公司', '北京泰柏')).toBe(false)
    expect(textContainsName('付款-上海泰柏信息技术有限公司-6月', '上海泰柏信息技术有限公司')).toBe(true)
    expect(textContainsName('付款-泰柏', '上海泰柏信息技术有限公司')).toBe(false)
  })

  it('日期键与间隔按 UTC 计算', () => {
    expect(dateKey('2026-06-30T23:00:00.000Z')).toBe('2026-06-30')
    expect(monthKey('2026-06-30T23:00:00.000Z')).toBe('2026-06')
    expect(daysBetween('2026-06-01T00:00:00.000Z', '2026-06-08T00:00:00.000Z')).toBe(7)
    expect(daysBetween(null, '2026-06-08T00:00:00.000Z')).toBeNull()
  })

  describe('findExactCombinations', () => {
    it('1:1 精确命中', () => {
      const result = findExactCombinations([{ id: 'a', amount: 100 }, { id: 'b', amount: 200 }], 200, 1, 4)
      expect(result).toHaveLength(1)
      expect(result[0].map((item) => item.id)).toEqual(['b'])
    })

    it('1:2 组合精确命中', () => {
      const result = findExactCombinations(
        [{ id: 'a', amount: 600 }, { id: 'b', amount: 400 }, { id: 'c', amount: 999 }],
        1000,
        1,
        4,
      )
      expect(result).toHaveLength(1)
      expect(result[0].map((item) => item.id).sort()).toEqual(['a', 'b'])
    })

    it('存在两组不同组合时返回两组，调用方据此放弃自动确认', () => {
      const result = findExactCombinations(
        [
          { id: 'a', amount: 500 },
          { id: 'b', amount: 500 },
          { id: 'c', amount: 1000 },
        ],
        1000,
        1,
        4,
      )
      expect(result).toHaveLength(2)
    })

    it('超过最大笔数不返回', () => {
      const items = [1, 2, 3, 4, 5].map((n) => ({ id: String(n), amount: 100 }))
      expect(findExactCombinations(items, 500, 1, 4)).toHaveLength(0)
    })

    it('小于最小笔数不返回', () => {
      const items = [{ id: 'a', amount: 300 }, { id: 'b', amount: 700 }]
      expect(findExactCombinations(items, 700, 2, 4)).toEqual([])
    })

    it('分位金额也能精确组合', () => {
      const result = findExactCombinations(
        [{ id: 'a', amount: 37831.52 }, { id: 'b', amount: 15000 }],
        52831.52,
        1,
        4,
      )
      expect(result).toHaveLength(1)
      expect(result[0].map((item) => item.id).sort()).toEqual(['a', 'b'])
    })
  })

  it('findClosestUnderCombination 返回差额最小且不超标的组合', () => {
    const best = findClosestUnderCombination(
      [
        { id: 'a', amount: 3000 },
        { id: 'b', amount: 2000 },
        { id: 'c', amount: 1500 },
      ],
      4600,
      3,
    )
    expect(best).not.toBeNull()
    expect(best!.total).toBe(4500)
    expect(best!.diff).toBe(100)
  })
})