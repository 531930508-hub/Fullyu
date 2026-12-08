/**
 * 导师可授课时间：营业时间解析、1 小时时段生成、占用/过期标记、录入校验。
 *
 * 全部是纯函数（不碰 Prisma），日期一律按 YYYY-MM-DD 字符串处理，
 * 星期几用 Date.UTC 构造，避免服务器时区变化影响“工作日 / 周末”的判断。
 */
import { AVAILABILITY_LIMITS } from '@fullyu/shared'

export interface DayWindow {
  /** 当天营业开始，距 00:00 的分钟数 */
  start: number
  /** 当天营业结束，距 00:00 的分钟数（不含） */
  end: number
}

export interface HourlySlot {
  start: string
  end: string
}

export interface SlotAvailability extends HourlySlot {
  available: boolean
}

export interface ReservationBlock {
  startTime: string
  endTime: string
}

export interface AvailabilityShapeEntry {
  venueId: string
  date: string
  slots: string[]
}

/** 录入校验失败：服务层捕获后转成对外的 4002 */
export class AvailabilityInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AvailabilityInputError'
  }
}

export const DEFAULT_BUSINESS_HOURS = {
  mon_fri: '09:00-21:00',
  sat_sun: '09:00-18:00',
} as const

const RANGE_RE = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/
const SLOT_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
const SLOT_HOUR_RE = /^([01]\d|2[0-3]):00$/
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function parseDateOnly(date: string): Date | null {
  const m = DATE_RE.exec(date || '')
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null
  }
  return d
}

export function addDaysToDate(date: string, days: number): string {
  const d = parseDateOnly(date)
  if (!d) return date
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function timeToMinutes(time: string): number | null {
  const m = SLOT_RE.exec(time || '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

function minutesToTime(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function rangeToWindow(range: string): DayWindow | null {
  const m = RANGE_RE.exec(range || '')
  if (!m) return null
  const start = Number(m[1]) * 60 + Number(m[2])
  const end = Number(m[3]) * 60 + Number(m[4])
  if (end <= start) return null
  return { start, end }
}

/** 场地 businessHours 是 JSON 文本；缺键/损坏时按默认营业时间逐段回退 */
export function parseBusinessHours(raw: string | null | undefined): {
  mon_fri: string
  sat_sun: string
} {
  let parsed: Record<string, unknown> = {}
  try {
    const value = raw ? JSON.parse(raw) : {}
    parsed = value && typeof value === 'object' ? value : {}
  } catch {
    parsed = {}
  }
  const pick = (key: 'mon_fri' | 'sat_sun') => {
    const value = parsed[key]
    return typeof value === 'string' && rangeToWindow(value) ? value : DEFAULT_BUSINESS_HOURS[key]
  }
  return { mon_fri: pick('mon_fri'), sat_sun: pick('sat_sun') }
}

/** 某一天适用的营业窗口；日期非法返回 null */
export function resolveDayWindow(
  businessHours: string | null | undefined,
  date: string,
): DayWindow | null {
  const d = parseDateOnly(date)
  if (!d) return null
  const hours = parseBusinessHours(businessHours)
  const weekday = d.getUTCDay()
  const range = weekday >= 1 && weekday <= 5 ? hours.mon_fri : hours.sat_sun
  return rangeToWindow(range)
}

/** 按 1 小时步进切格，末格必须完整落在营业窗口内 */
export function buildHourlySlots(window: DayWindow): HourlySlot[] {
  const slots: HourlySlot[] = []
  for (let start = window.start; start + 60 <= window.end; start += 60) {
    slots.push({ start: minutesToTime(start), end: minutesToTime(start + 60) })
  }
  return slots
}

/**
 * 标记可用性：
 * - 与已有预约重叠（首尾相接不算）不可用；
 * - 传了 nowMinutes（当天）时，已开始或已过去的格子不可用；
 * - 预约时间格式异常视为无效块，不影响其它格子。
 */
export function markSlotAvailability(
  slots: HourlySlot[],
  reservations: ReservationBlock[],
  nowMinutes: number | null,
): SlotAvailability[] {
  const blocks = reservations
    .map((r) => ({ start: timeToMinutes(r.startTime), end: timeToMinutes(r.endTime) }))
    .filter((r): r is { start: number; end: number } => r.start !== null && r.end !== null && r.end > r.start)
  return slots.map((slot) => {
    const slotStart = timeToMinutes(slot.start)
    const slotEnd = timeToMinutes(slot.end)
    if (slotStart === null || slotEnd === null) return { ...slot, available: false }
    const occupied = blocks.some((b) => b.start < slotEnd && b.end > slotStart)
    const started = nowMinutes !== null && slotStart <= nowMinutes
    return { ...slot, available: !occupied && !started }
  })
}

/** 今天的本地日期（服务部署在 Asia/Shanghai，按本地口径） */
/** 本地日区间 [当天 00:00, 次日 00:00)：预约表存在本地零点与 UTC 零点两种写入口径，按区间查才不漏 */
export function localDayRange(date: string): { start: Date; end: Date } {
  const d = parseDateOnly(date)
  if (!d) return { start: new Date(NaN), end: new Date(NaN) }
  const start = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  const end = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)
  return { start, end }
}

export function localDateString(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** 当前本地时间距 00:00 的分钟数 */
export function localMinutes(now = new Date()): number {
  return now.getHours() * 60 + now.getMinutes()
}

/**
 * 录入结构校验与规范化（不查库）：
 * 场地是否存在/是否启用、时段是否在营业时间内/是否被占用，由服务层再校验。
 * 选填：undefined / null / [] 都返回 []。
 */
export function normalizeAvailabilityEntries(
  raw: unknown,
  opts: {
    today: string
    daysAhead?: number
    maxEntries?: number
    maxSlots?: number
  },
): AvailabilityShapeEntry[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) throw new AvailabilityInputError('可授课时间格式不正确')
  const maxEntries = opts.maxEntries ?? AVAILABILITY_LIMITS.maxEntries
  const daysAhead = opts.daysAhead ?? AVAILABILITY_LIMITS.daysAhead
  const maxSlots = opts.maxSlots ?? AVAILABILITY_LIMITS.maxSlots
  if (raw.length > maxEntries) {
    throw new AvailabilityInputError(`最多登记 ${maxEntries} 个意向日期`)
  }
  const latest = addDaysToDate(opts.today, daysAhead)
  const seen = new Set<string>()
  const entries: AvailabilityShapeEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      throw new AvailabilityInputError('可授课时间格式不正确')
    }
    const row = item as Record<string, unknown>
    const venueId = typeof row.venueId === 'string' ? row.venueId.trim() : ''
    if (!venueId) throw new AvailabilityInputError('请选择场地')
    const date = typeof row.date === 'string' ? row.date.trim() : ''
    if (!parseDateOnly(date)) throw new AvailabilityInputError('日期格式不正确')
    if (date < opts.today) throw new AvailabilityInputError('不能选择过去的日期')
    if (date > latest) throw new AvailabilityInputError(`最多只能登记 ${daysAhead} 天内的日期`)
    if (!Array.isArray(row.slots) || row.slots.length === 0) {
      throw new AvailabilityInputError('每个日期至少选择 1 个时段')
    }
    if (row.slots.length > maxSlots) {
      throw new AvailabilityInputError(`每个日期最多选择 ${maxSlots} 个时段`)
    }
    const slots = new Set<string>()
    for (const value of row.slots) {
      const slot = typeof value === 'string' ? value.trim() : ''
      if (!SLOT_RE.test(slot)) throw new AvailabilityInputError('时段格式不正确')
      if (!SLOT_HOUR_RE.test(slot)) throw new AvailabilityInputError('时段需按整点选择')
      slots.add(slot)
    }
    const key = `${venueId}|${date}`
    if (seen.has(key)) throw new AvailabilityInputError('同一场地同一天不能重复登记')
    seen.add(key)
    entries.push({ venueId, date, slots: Array.from(slots).sort() })
  }
  return entries.sort((a, b) => (a.date === b.date ? a.venueId.localeCompare(b.venueId) : a.date.localeCompare(b.date)))
}