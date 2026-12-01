/**
 * 门店大屏 · 场次展开与看板状态机单测（纯函数，不连库）
 * 固定日期：2026-12-01 是周二（isoWeekday=2）
 */
import {
  courseTag,
  computeBoardState,
  isoWeekday,
  occurrenceOnDate,
  occurrencesOnDate,
  upcomingOccurrences,
  type ScreenCourseRow,
} from '../src/modules/screen/screen-board.util'

function row(over: Partial<ScreenCourseRow> = {}): ScreenCourseRow {
  return {
    id: 'C1',
    title: '正念呼吸课',
    coverImage: null,
    scheduleType: 'ONE_TIME',
    weekdays: [],
    startDate: new Date(2026, 11, 1),
    endDate: new Date(2026, 11, 1),
    startTime: '14:00',
    endTime: '15:00',
    duration: 60,
    currentEnrolled: 5,
    maxCapacity: 12,
    enrollStartAt: null,
    enrollEndAt: null,
    venueName: '全场区',
    trainerName: '小满',
    ...over,
  }
}

const at = (h: number, m = 0) => new Date(2026, 11, 1, h, m)

describe('isoWeekday', () => {
  it('周日返回 7', () => {
    expect(isoWeekday(new Date(2026, 11, 6))).toBe(7)
  })
  it('周二返回 2', () => {
    expect(isoWeekday(new Date(2026, 11, 1))).toBe(2)
  })
})

describe('occurrenceOnDate', () => {
  it('单次课当天展开，时间正确', () => {
    const occ = occurrenceOnDate(row(), at(9))
    expect(occ).not.toBeNull()
    expect(occ!.startAt.getHours()).toBe(14)
    expect(occ!.endAt.getHours()).toBe(15)
  })
  it('单次课不在当天不展开', () => {
    expect(occurrenceOnDate(row(), new Date(2026, 11, 2))).toBeNull()
  })
  it('每周循环课命中星期', () => {
    const weekly = row({ scheduleType: 'WEEKLY', weekdays: [2], startDate: new Date(2026, 10, 24), endDate: new Date(2026, 11, 31) })
    expect(occurrenceOnDate(weekly, at(9))).not.toBeNull()
  })
  it('每周循环课不命中星期不展开', () => {
    const weekly = row({ scheduleType: 'WEEKLY', weekdays: [3], startDate: new Date(2026, 10, 24), endDate: new Date(2026, 11, 31) })
    expect(occurrenceOnDate(weekly, at(9))).toBeNull()
  })
  it('预约制课程不上看板', () => {
    expect(occurrenceOnDate(row({ scheduleType: 'APPOINTMENT' }), at(9))).toBeNull()
  })
  it('缺 endTime 时用 duration 兜底', () => {
    const occ = occurrenceOnDate(row({ endTime: null, duration: 90 }), at(9))
    expect(occ!.endAt.getTime() - occ!.startAt.getTime()).toBe(90 * 60_000)
  })
})

describe('occurrencesOnDate', () => {
  it('按开始时间排序', () => {
    const late = row({ id: 'B', startTime: '16:00', endTime: '17:00' })
    const early = row({ id: 'A', startTime: '10:00', endTime: '11:00' })
    const list = occurrencesOnDate([late, early], at(9))
    expect(list.map((o) => o.courseId)).toEqual(['A', 'B'])
  })
})

describe('upcomingOccurrences', () => {
  it('从明天起展开 weekly 并截断到 max', () => {
    const weekly = row({ scheduleType: 'WEEKLY', weekdays: [3, 4, 5], startDate: new Date(2026, 10, 24), endDate: new Date(2026, 11, 31) })
    const list = upcomingOccurrences([weekly], at(9), 7, 2)
    expect(list).toHaveLength(2)
    expect(list[0].occurrence.startAt.getTime()).toBeLessThan(list[1].occurrence.startAt.getTime())
    expect(list[0].occurrence.startAt.getDate()).toBe(2) // 12-02 周三
  })
})

describe('computeBoardState', () => {
  const course14 = occurrenceOnDate(row(), at(9))!

  it('进行中优先', () => {
    const state = computeBoardState([course14], at(14, 30), 60, 10)
    expect(state.state).toBe('ONGOING')
    expect(state.ongoing).toHaveLength(1)
  })
  it('提前阈值内是即将开始', () => {
    const state = computeBoardState([course14], at(13, 30), 60, 10)
    expect(state.state).toBe('STARTING_SOON')
    expect(state.next!.startAt.getHours()).toBe(14)
  })
  it('阈值外是日常态', () => {
    const state = computeBoardState([course14], at(12, 0), 60, 10)
    expect(state.state).toBe('IDLE')
  })
  it('结束后窗口内是刚结束', () => {
    const state = computeBoardState([course14], at(15, 5), 60, 10)
    expect(state.state).toBe('JUST_ENDED')
    expect(state.justEnded!.title).toBe('正念呼吸课')
  })
  it('结束窗口外回到日常态', () => {
    const state = computeBoardState([course14], at(15, 30), 60, 10)
    expect(state.state).toBe('IDLE')
  })
  it('刚结束且下一节进入阈值时，即将开始优先', () => {
    const next = occurrenceOnDate(row({ id: 'C2', startTime: '16:00', endTime: '17:00' }), at(9))!
    const state = computeBoardState([course14, next], at(15, 10), 60, 10)
    expect(state.state).toBe('STARTING_SOON')
  })
})

describe('courseTag', () => {
  const occ = occurrenceOnDate(row(), at(9))!
  it('报名中', () => expect(courseTag(occ, at(9))).toBe('报名中'))
  it('已满', () => expect(courseTag({ ...occ, enrolled: 12 }, at(9))).toBe('已满'))
  it('进行中', () => expect(courseTag(occ, at(14, 10))).toBe('进行中'))
  it('已结束', () => expect(courseTag(occ, at(16))).toBe('已结束'))
  it('过报名截止未开始', () => expect(courseTag({ ...occ, enrollDeadline: at(8) }, at(9))).toBe('报名截止'))
})