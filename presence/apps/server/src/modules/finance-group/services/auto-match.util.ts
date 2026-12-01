export const MATCH_EPS = 0.01
export const DAY_MS = 86_400_000

export interface AmountItem {
  id: string
  amount: number
}

export function round2(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

export function sameMoney(a: number, b: number): boolean {
  return Math.abs(Number(a) - Number(b)) <= MATCH_EPS
}

export function normalizeName(name?: string | null): string {
  return (name || '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[·.,，。;；:：'"“”‘’]/g, '')
    .toUpperCase()
}

export function nameSimilar(a?: string | null, b?: string | null): boolean {
  const left = normalizeName(a)
  const right = normalizeName(b)
  if (!left || !right) return false
  if (left === right) return true
  if (left.length >= 4 && right.includes(left)) return true
  if (right.length >= 4 && left.includes(right)) return true
  return false
}

export function textContainsName(text: string | null | undefined, name: string | null | undefined): boolean {
  const target = normalizeName(name)
  if (!target || target.length < 2) return false
  return normalizeName(text).includes(target)
}

export function dateKey(value?: Date | string | null): string | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().slice(0, 10)
}

export function daysBetween(a?: Date | string | null, b?: Date | string | null): number | null {
  if (!a || !b) return null
  const left = a instanceof Date ? a.getTime() : new Date(a).getTime()
  const right = b instanceof Date ? b.getTime() : new Date(b).getTime()
  if (Number.isNaN(left) || Number.isNaN(right)) return null
  return Math.abs(left - right) / DAY_MS
}

export function monthKey(value?: Date | string | null): string | null {
  const key = dateKey(value)
  return key ? key.slice(0, 7) : null
}

export function groupBy<T>(rows: T[], key: (row: T) => string | null): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const row of rows) {
    const groupKey = key(row)
    if (!groupKey) continue
    if (!map.has(groupKey)) map.set(groupKey, [])
    map.get(groupKey)!.push(row)
  }
  return map
}

export function sumAmount(rows: Array<{ amount: number }>): number {
  return round2(rows.reduce((sum, row) => sum + Number(row.amount || 0), 0))
}

export function signature(parts: Array<string | number>): string {
  return parts.map((part) => String(part)).join('|')
}

/**
 * 在候选中找出金额合计等于 target 的 1–4 元组合。
 * 只返回至多 maxResults 组；调用方用“是否恰好 1 组”判断能否自动确认。
 */
export function findExactCombinations(
  items: AmountItem[],
  target: number,
  minSize: number,
  maxSize: number,
  maxResults = 2,
): AmountItem[][] {
  const normalizedTarget = round2(target)
  const pool = items
    .map((item) => ({ ...item, amount: round2(item.amount) }))
    .filter((item) => item.amount > MATCH_EPS && item.amount <= normalizedTarget + MATCH_EPS)
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id))

  const results: AmountItem[][] = []
  const seen = new Set<string>()
  const picked: AmountItem[] = []

  const push = () => {
    const key = picked.map((item) => item.id).sort().join(',')
    if (seen.has(key)) return
    seen.add(key)
    results.push([...picked])
  }

  const walk = (start: number, remaining: number, depth: number) => {
    if (results.length >= maxResults) return
    if (depth >= minSize && Math.abs(remaining) <= MATCH_EPS) {
      push()
      return
    }
    if (depth >= maxSize || remaining < -MATCH_EPS) return
    for (let i = start; i < pool.length; i++) {
      const item = pool[i]
      if (item.amount > remaining + MATCH_EPS) continue
      picked.push(item)
      walk(i + 1, round2(remaining - item.amount), depth + 1)
      picked.pop()
      if (results.length >= maxResults) return
    }
  }

  walk(0, normalizedTarget, 0)
  return results
}

/** 找到合计不超过 target、且差额最小的一组（用于泰柏报销↔汇总票建议）。 */
export function findClosestUnderCombination(
  items: AmountItem[],
  target: number,
  maxSize: number,
): { combo: AmountItem[]; total: number; diff: number } | null {
  const normalizedTarget = round2(target)
  const pool = items
    .map((item) => ({ ...item, amount: round2(item.amount) }))
    .filter((item) => item.amount > MATCH_EPS && item.amount <= normalizedTarget + MATCH_EPS)
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id))
  let best: { combo: AmountItem[]; total: number; diff: number } | null = null

  const walk = (start: number, total: number, picked: AmountItem[]) => {
    if (picked.length) {
      const diff = round2(normalizedTarget - total)
      if (diff >= -MATCH_EPS && (!best || diff < best.diff)) {
        best = { combo: [...picked], total: round2(total), diff: round2(Math.max(0, diff)) }
      }
    }
    if (picked.length >= maxSize) return
    for (let i = start; i < pool.length; i++) {
      const next = round2(total + pool[i].amount)
      if (next > normalizedTarget + MATCH_EPS) continue
      picked.push(pool[i])
      walk(i + 1, next, picked)
      picked.pop()
    }
  }

  walk(0, 0, [])
  return best
}
