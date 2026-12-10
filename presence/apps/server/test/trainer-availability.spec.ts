import {
  buildHourlySlots,
  localDayRange,
  markSlotAvailability,
  normalizeAvailabilityEntries,
  parseBusinessHours,
  resolveDayWindow,
} from '../src/modules/trainer-portal/availability'
import {
  AVAILABILITY_LIMITS,
  formatAvailabilityEntry,
  groupSlotRanges,
} from '@fullyu/shared'

/**
 * 导师可授课时间：时段生成与录入校验。
 *
 * 这些是纯函数，不连库；数据库层的场地/预约查询由服务单测覆盖不到，
 * 但营业时间、整点切分、预约重叠、当天已过和输入边界都在这里钉死。
 */
describe('导师可授课时间', () => {
  describe('营业时间解析', () => {
    it('工作日用 mon_fri，周末用 sat_sun', () => {
      const raw = '{"mon_fri":"09:00-21:00","sat_sun":"09:00-18:00"}'
      // 2026-12-09 周三，2026-12-12 周六
      expect(resolveDayWindow(raw, '2026-12-09')).toEqual({ start: 540, end: 1260 })
      expect(resolveDayWindow(raw, '2026-12-12')).toEqual({ start: 540, end: 1080 })
    })

    it('缺省或损坏时回退默认营业时间', () => {
      const fallback = parseBusinessHours(null)
      expect(fallback).toEqual({ mon_fri: '09:00-21:00', sat_sun: '09:00-18:00' })
      expect(resolveDayWindow('not-json', '2026-12-09')).toEqual({ start: 540, end: 1260 })
      expect(resolveDayWindow('{"mon_fri":"25:00-26:00"}', '2026-12-09')).toEqual({
        start: 540,
        end: 1260,
      })
    })

    it('支持场地自定义营业时间', () => {
      const raw = '{"mon_fri":"10:00-12:00","sat_sun":"11:00-13:00"}'
      expect(resolveDayWindow(raw, '2026-12-09')).toEqual({ start: 600, end: 720 })
      expect(resolveDayWindow(raw, '2026-12-13')).toEqual({ start: 660, end: 780 })
    })
  })

  describe('整点切分', () => {
    it('按 1 小时切格，末尾不超出营业结束时间', () => {
      const slots = buildHourlySlots({ start: 540, end: 1260 })
      expect(slots).toHaveLength(12)
      expect(slots[0]).toEqual({ start: '09:00', end: '10:00' })
      expect(slots[11]).toEqual({ start: '20:00', end: '21:00' })
    })

    it('半小时起点也能按 1 小时步进且不越界', () => {
      const slots = buildHourlySlots({ start: 570, end: 690 })
      expect(slots).toEqual([
        { start: '09:30', end: '10:30' },
        { start: '10:30', end: '11:30' },
      ])
    })
  })

  describe('可用性标记', () => {
    const slots = buildHourlySlots({ start: 540, end: 780 }) // 09:00-13:00

    it('预约覆盖的时段不可用，首尾相接不算重叠', () => {
      const result = markSlotAvailability(slots, [{ startTime: '10:00', endTime: '12:00' }], null)
      expect(result.filter((s) => !s.available).map((s) => s.start)).toEqual(['10:00', '11:00'])
      // 12:00-13:00 与 10:00-12:00 首尾相接，应可用
      expect(result.find((s) => s.start === '12:00')?.available).toBe(true)
    })

    it('当天已开始的时段不可用，未来时段可用', () => {
      const result = markSlotAvailability(slots, [], 14 * 60 + 30)
      expect(result.find((s) => s.start === '12:00')).toEqual({ start: '12:00', end: '13:00', available: false })
      // 当天 14:30 时 09:00 的格子早已过去；把窗口放大验证未来格子
      const wide = markSlotAvailability(buildHourlySlots({ start: 540, end: 1080 }), [], 14 * 60 + 30)
      expect(wide.find((s) => s.start === '14:00')?.available).toBe(false)
      expect(wide.find((s) => s.start === '15:00')?.available).toBe(true)
    })

    it('不传 now 时不按当前时间过滤（用于非当天日期）', () => {
      const result = markSlotAvailability(slots, [], null)
      expect(result.every((s) => s.available)).toBe(true)
    })
  })

  describe('录入校验', () => {
    const opts = { today: '2026-12-08', daysAhead: AVAILABILITY_LIMITS.daysAhead, maxEntries: AVAILABILITY_LIMITS.maxEntries }

    it('合法输入排序并去重时段', () => {
      const entries = normalizeAvailabilityEntries(
        [
          { venueId: 'v2', date: '2026-12-12', slots: ['10:00', '09:00', '10:00'] },
          { venueId: 'v1', date: '2026-12-09', slots: ['18:00'] },
        ],
        opts,
      )
      expect(entries).toEqual([
        { venueId: 'v1', date: '2026-12-09', slots: ['18:00'] },
        { venueId: 'v2', date: '2026-12-12', slots: ['09:00', '10:00'] },
      ])
    })

    it('不填或空数组视为选填通过', () => {
      expect(normalizeAvailabilityEntries(undefined, opts)).toEqual([])
      expect(normalizeAvailabilityEntries([], opts)).toEqual([])
    })

    it('超过条数上限拒绝', () => {
      const list = Array.from({ length: AVAILABILITY_LIMITS.maxEntries + 1 }, (_, i) => ({
        venueId: 'v1',
        date: `2026-12-${String((i % 20) + 9).padStart(2, '0')}`,
        slots: ['09:00'],
      }))
      expect(() => normalizeAvailabilityEntries(list, opts)).toThrow(/最多/)
    })

    it('同场地同日期重复拒绝', () => {
      expect(() =>
        normalizeAvailabilityEntries(
          [
            { venueId: 'v1', date: '2026-12-09', slots: ['09:00'] },
            { venueId: 'v1', date: '2026-12-09', slots: ['10:00'] },
          ],
          opts,
        ),
      ).toThrow(/重复/)
    })

    it('过去日期与超出 90 天拒绝，边界日期通过', () => {
      expect(() =>
        normalizeAvailabilityEntries([{ venueId: 'v1', date: '2026-12-07', slots: ['09:00'] }], opts),
      ).toThrow(/过去/)
      expect(() =>
        normalizeAvailabilityEntries([{ venueId: 'v1', date: '2027-03-09', slots: ['09:00'] }], opts),
      ).toThrow(/90/)
      expect(
        normalizeAvailabilityEntries([{ venueId: 'v1', date: '2026-12-08', slots: ['09:00'] }], opts),
      ).toHaveLength(1)
      expect(
        normalizeAvailabilityEntries([{ venueId: 'v1', date: '2027-03-08', slots: ['09:00'] }], opts),
      ).toHaveLength(1)
    })

    it('非法时段、空时段拒绝', () => {
      expect(() =>
        normalizeAvailabilityEntries([{ venueId: 'v1', date: '2026-12-09', slots: ['9:00'] }], opts),
      ).toThrow(/时段/)
      expect(() =>
        normalizeAvailabilityEntries([{ venueId: 'v1', date: '2026-12-09', slots: ['09:30'] }], opts),
      ).toThrow(/整点/)
      expect(() =>
        normalizeAvailabilityEntries([{ venueId: 'v1', date: '2026-12-09', slots: [] }], opts),
      ).toThrow(/至少/)
    })

    it('缺场地拒绝', () => {
      expect(() =>
        normalizeAvailabilityEntries([{ venueId: '', date: '2026-12-09', slots: ['09:00'] }], opts),
      ).toThrow(/场地/)
    })
  })

  describe('预约日期查询口径', () => {
    it('本地日区间同时覆盖本地零点与 UTC 零点两种存储', () => {
      const { start, end } = localDayRange('2026-12-28')
      expect(start.getHours()).toBe(0)
      expect(start.getMinutes()).toBe(0)
      expect(end.getTime() - start.getTime()).toBe(24 * 3600 * 1000)
      expect(new Date(2026, 11, 28, 0, 0, 0).getTime()).toBe(start.getTime())
      const utcMidnight = new Date('2026-12-28T00:00:00Z').getTime()
      expect(utcMidnight).toBeGreaterThanOrEqual(start.getTime())
      expect(utcMidnight).toBeLessThan(end.getTime())
    })
  })

  describe('展示格式化', () => {
    it('连续时段合并为区间', () => {
      expect(groupSlotRanges(['09:00', '10:00', '11:00', '14:00'])).toEqual([
        '09:00–12:00',
        '14:00–15:00',
      ])
      expect(groupSlotRanges([])).toEqual([])
    })

    it('中文文案含场地、日期星期与区间', () => {
      const text = formatAvailabilityEntry({
        venueId: 'v1',
        venueName: '露台（云阶店）',
        date: '2026-12-12',
        slots: ['09:00', '10:00', '14:00'],
      })
      expect(text).toBe('露台（云阶店） · 12月12日（周六） 09:00–11:00、14:00–15:00')
    })
  })
})