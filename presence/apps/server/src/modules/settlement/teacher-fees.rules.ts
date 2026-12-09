import { BadRequestException } from '@nestjs/common'

/** 出账日全局固定：次月 3 号（不再按课程或规则单独配置）。 */
export const SETTLEMENT_DAY = 3
/** 分成默认比例（万分比）：50%。 */
export const DEFAULT_SHARE_BPS = 5000
/** 渠道费默认比例（万分比）：20%。 */
export const DEFAULT_CHANNEL_BPS = 2000

export type SettlementMode = 'HOURLY' | 'SHARE'

export function settlementMode(value: unknown): SettlementMode {
  if (value === 'HOURLY' || value === 'SHARE') return value
  throw new BadRequestException('结算方式仅支持按小时或分成')
}

export function integer(value: unknown, name: string, min = 0, max = 2_000_000_000): number {
  const n = Number(value)
  if (value === null || value === '' || typeof value === 'boolean' || !Number.isSafeInteger(n) || n < min || n > max) throw new BadRequestException(`${name}超出允许范围`)
  return n
}

export function commissionFen(netFen: number, bps: number): number {
  integer(netFen, '净实收', -2_000_000_000)
  integer(bps, '比例', 0, 10000)
  return Number((BigInt(Math.max(0, netFen)) * BigInt(bps) + 5000n) / 10000n)
}

/** 分成金额 = max(0, 实收 − 成功退款 − 直接成本) × 分成比例。 */
export function shareFen(netFen: number, costFen: number, bps: number): number {
  integer(netFen, '净实收', -2_000_000_000)
  integer(costFen, '直接成本')
  return commissionFen(Math.max(0, netFen - costFen), bps)
}

/** 按小时金额（分） = 单节课时（小时）× 总节数 × 时薪（分/小时），四舍五入到分。 */
export function hourlyFen(hoursPerSession: number, sessions: number, rateFen: number): number {
  if (!(hoursPerSession > 0) || !Number.isFinite(hoursPerSession) || hoursPerSession > 1000) throw new BadRequestException('课时无效')
  integer(sessions, '总节数', 1, 1000)
  integer(rateFen, '时薪', 1, 10_000_000)
  return integer(Math.round(hoursPerSession * sessions * rateFen), '课时费')
}

export function cstMonth(date: Date): string {
  return new Date(date.getTime() + 8 * 3600_000).toISOString().slice(0, 7)
}
export function nextMonth(month: string): string {
  assertMonth(month)
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7)
}
export function previousMonth(month: string): string {
  assertMonth(month)
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7)
}
export function assertMonth(month: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('月份格式应为YYYY-MM')
}
/** 业务月 month 的账单统一在次月 3 号出账。 */
export function dueDate(month: string): Date {
  return new Date(`${nextMonth(month)}-${String(SETTLEMENT_DAY).padStart(2, '0')}T00:00:00+08:00`)
}
/** 业务月在上海时区的起止时刻（左闭右开）。 */
export function monthRange(month: string): { start: Date; end: Date } {
  assertMonth(month)
  return {
    start: new Date(`${month}-01T00:00:00+08:00`),
    end: new Date(`${nextMonth(month)}-01T00:00:00+08:00`),
  }
}

export type Dimension = { key: string; label: string }
export function validateDimensions(input: unknown): Dimension[] {
  if (!Array.isArray(input) || input.length < 3 || input.length > 4) throw new BadRequestException('评价维度需为3至4项')
  const dimensions = input.map((d) => {
    if (!d || !/^[a-z][a-z0-9_]{0,29}$/.test(d.key) || typeof d.label !== 'string' || !d.label.trim() || d.label.length > 30) throw new BadRequestException('评价维度编码或名称无效')
    return { key: d.key, label: d.label.trim() }
  })
  if (new Set(dimensions.map(d => d.key)).size !== dimensions.length) throw new BadRequestException('评价维度编码不能重复')
  return dimensions
}