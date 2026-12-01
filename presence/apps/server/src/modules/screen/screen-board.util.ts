/**
 * 门店大屏 · 课程场次与看板状态（纯函数，便于单测）
 *
 * 口径：
 * - 场次 = 某一天 + 课程 startTime/endTime；单次课按日期区间、每周循环课按星期展开
 * - 只算 PUBLISHED 且 ONE_TIME/WEEKLY（预约制不上看板，查询层已过滤）
 * - 状态优先级：ONGOING > STARTING_SOON > JUST_ENDED > IDLE
 */
export interface ScreenCourseRow {
  id: string
  title: string
  coverImage: string | null
  scheduleType: string
  weekdays: unknown
  startDate: Date
  endDate: Date | null
  startTime: string | null
  endTime: string | null
  duration: number | null
  currentEnrolled: number
  maxCapacity: number
  enrollStartAt: Date | null
  enrollEndAt: Date | null
  venueId?: string | null
  venueName?: string | null
  trainerName?: string | null
}

export interface BoardOccurrence {
  courseId: string
  title: string
  coverImage: string | null
  startAt: Date
  endAt: Date
  venueName: string | null
  trainerName: string | null
  enrolled: number
  capacity: number
  enrollDeadline: Date
}

export type BoardStateName = 'ONGOING' | 'STARTING_SOON' | 'JUST_ENDED' | 'IDLE'

export interface BoardStateResult {
  state: BoardStateName
  ongoing: BoardOccurrence[]
  next: BoardOccurrence | null
  justEnded: BoardOccurrence | null
}

export interface UpcomingEntry {
  occurrence: BoardOccurrence
  date: Date
}

export function isoWeekday(date: Date): number {
  const day = date.getDay()
  return day === 0 ? 7 : day
}

export function startOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function parseClock(value: string | null | undefined): { h: number; m: number } | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim())
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (!Number.isFinite(h) || !Number.isFinite(m) || h > 23 || m > 59) return null
  return { h, m }
}

function weekdayList(value: unknown): number[] {
  return Array.isArray(value) ? value.map((d) => Number(d)).filter((n) => n >= 1 && n <= 7) : []
}

/** 课程级报名截止：显式 enrollEndAt 优先，否则到首场开始为止（与 shared 口径一致） */
export function enrollDeadlineOf(course: ScreenCourseRow): Date {
  if (course.enrollEndAt) return new Date(course.enrollEndAt)
  const date = new Date(course.startDate)
  const c = parseClock(course.startTime)
  date.setHours(c?.h ?? 0, c?.m ?? 0, 0, 0)
  return date
}

/** 某课程在指定日期是否有场次；有则返回该场次 */
export function occurrenceOnDate(course: ScreenCourseRow, date: Date): BoardOccurrence | null {
  const type = String(course.scheduleType || '').toUpperCase()
  if (type !== 'ONE_TIME' && type !== 'WEEKLY') return null
  const day = startOfDay(date)
  const first = startOfDay(course.startDate)
  const last = startOfDay(course.endDate ?? course.startDate)
  if (day.getTime() < first.getTime() || day.getTime() > last.getTime()) return null
  if (type === 'WEEKLY' && !weekdayList(course.weekdays).includes(isoWeekday(day))) return null

  const startClock = parseClock(course.startTime)
  const startAt = new Date(day)
  startAt.setHours(startClock?.h ?? 0, startClock?.m ?? 0, 0, 0)

  const endClock = parseClock(course.endTime)
  let endAt: Date
  if (endClock) {
    endAt = new Date(day)
    endAt.setHours(endClock.h, endClock.m, 0, 0)
  } else {
    endAt = new Date(startAt.getTime() + (course.duration ?? 60) * 60_000)
  }
  // endTime 早于等于 startTime（跨零点或录错）：按 duration 兜底
  if (endAt.getTime() <= startAt.getTime()) {
    endAt = new Date(startAt.getTime() + (course.duration ?? 60) * 60_000)
  }

  return {
    courseId: course.id,
    title: course.title,
    coverImage: course.coverImage,
    startAt,
    endAt,
    venueName: course.venueName ?? null,
    trainerName: course.trainerName ?? null,
    enrolled: course.currentEnrolled,
    capacity: course.maxCapacity,
    enrollDeadline: enrollDeadlineOf(course),
  }
}

export function occurrencesOnDate(courses: ScreenCourseRow[], date: Date): BoardOccurrence[] {
  return courses
    .map((course) => occurrenceOnDate(course, date))
    .filter((occ): occ is BoardOccurrence => Boolean(occ))
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
}

/** 明天起 N 天内的场次（含 weekly 展开），按时间升序截取 max 条 */
export function upcomingOccurrences(courses: ScreenCourseRow[], now: Date, days = 7, max = 5): UpcomingEntry[] {
  const result: UpcomingEntry[] = []
  const base = startOfDay(now)
  for (let i = 1; i <= days; i++) {
    const date = new Date(base)
    date.setDate(date.getDate() + i)
    for (const occ of occurrencesOnDate(courses, date)) result.push({ occurrence: occ, date })
  }
  return result
    .sort((a, b) => a.occurrence.startAt.getTime() - b.occurrence.startAt.getTime())
    .slice(0, max)
}

export function computeBoardState(
  todayOccurrences: BoardOccurrence[],
  now: Date,
  leadMinutes: number,
  endedShowMinutes: number,
): BoardStateResult {
  const t = now.getTime()
  const ongoing = todayOccurrences.filter((o) => o.startAt.getTime() <= t && t < o.endAt.getTime())
  const next = todayOccurrences.find((o) => o.startAt.getTime() > t) ?? null
  if (ongoing.length) return { state: 'ONGOING', ongoing, next, justEnded: null }
  if (next && next.startAt.getTime() - t <= leadMinutes * 60_000) {
    return { state: 'STARTING_SOON', ongoing: [], next, justEnded: null }
  }
  const justEnded =
    todayOccurrences
      .filter((o) => o.endAt.getTime() <= t && t < o.endAt.getTime() + endedShowMinutes * 60_000)
      .sort((a, b) => b.endAt.getTime() - a.endAt.getTime())[0] ?? null
  if (justEnded) return { state: 'JUST_ENDED', ongoing: [], next, justEnded }
  return { state: 'IDLE', ongoing: [], next, justEnded: null }
}

export type CourseTag = '进行中' | '已结束' | '已满' | '报名中' | '报名截止'

export function courseTag(occ: BoardOccurrence, now: Date): CourseTag {
  const t = now.getTime()
  if (t >= occ.startAt.getTime() && t < occ.endAt.getTime()) return '进行中'
  if (t >= occ.endAt.getTime()) return '已结束'
  if (occ.enrolled >= occ.capacity) return '已满'
  if (t < occ.enrollDeadline.getTime()) return '报名中'
  return '报名截止'
}