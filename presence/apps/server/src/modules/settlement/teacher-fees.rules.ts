import { BadRequestException } from '@nestjs/common'

export interface FeePolicy {
  feeMode: 'FIXED' | 'SHARE'
  fixedFen: number
  shareBps: number
  channelBps: number
  settlementDay: number
}

export function integer(value: unknown, name: string, min = 0, max = 2_000_000_000): number {
  const n = Number(value)
  if (value === null || value === '' || typeof value === 'boolean' || !Number.isSafeInteger(n) || n < min || n > max) throw new BadRequestException(`${name}超出允许范围`)
  return n
}

export function policy(input: unknown): FeePolicy {
  const p = input as FeePolicy
  if (!p || !['FIXED', 'SHARE'].includes(p.feeMode)) throw new BadRequestException('请选择固定课费或联合招生分成')
  return {
    feeMode: p.feeMode,
    fixedFen: integer(p.fixedFen, '按课单价'),
    shareBps: integer(p.shareBps, '招生分成比例', 0, 10000),
    channelBps: integer(p.channelBps, '渠道费比例', 0, 10000),
    settlementDay: integer(p.settlementDay, '结算日', 1, 28),
  }
}

export function commissionFen(netFen: number, bps: number): number {
  integer(netFen, '净实收', -2_000_000_000)
  integer(bps, '比例', 0, 10000)
  return Number((BigInt(Math.max(0, netFen)) * BigInt(bps) + 5000n) / 10000n)
}

export function calculateTeachingFee(p: FeePolicy, netFen: number, costFen: number, confirmed: boolean, pending: boolean) {
  policy(p)
  integer(netFen, '净实收', -2_000_000_000)
  integer(costFen, '直接成本')
  const heldReason = p.feeMode === 'SHARE' ? (pending ? 'REFUND_PENDING' : !confirmed ? 'COST_UNCONFIRMED' : null) : null
  return {
    kind: p.feeMode,
    amountFen: heldReason ? 0 : p.feeMode === 'FIXED' ? p.fixedFen : commissionFen(netFen - costFen, p.shareBps),
    heldReason,
  }
}

export function allocateFen(amountFen: number, count: number): number[] {
  integer(amountFen, '分配金额')
  integer(count, '课次数', 1, 1000)
  const base = Math.floor(amountFen / count)
  return Array.from({ length: count }, (_, i) => i === count - 1 ? amountFen - base * (count - 1) : base)
}

export function cstMonth(date: Date): string {
  return new Date(date.getTime() + 8 * 3600_000).toISOString().slice(0, 7)
}
export function nextMonth(month: string): string {
  assertMonth(month)
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7)
}
export function assertMonth(month: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('月份格式应为YYYY-MM')
}
export function dueDate(month: string, day: number): Date {
  const next = nextMonth(month)
  integer(day, '结算日', 1, 28)
  return new Date(`${next}-${String(day).padStart(2, '0')}T00:00:00+08:00`)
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
