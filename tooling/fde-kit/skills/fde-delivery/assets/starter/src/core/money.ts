export function yuanToFen(value: unknown): number {
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(value) || value.length > 18) {
    throw new Error('金额须为非负十进制字符串，最多两位小数')
  }
  const [whole, fraction = ''] = value.split('.')
  const fen = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  if (fen > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('金额超出安全范围')
  return Number(fen)
}

export function fenToYuan(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('金额必须是安全的非负整数分')
  const fen = BigInt(value)
  return `${fen / 100n}.${String(fen % 100n).padStart(2, '0')}`
}
