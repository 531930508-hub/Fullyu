export function validateBusinessDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('业务日期必须为 YYYY-MM-DD')
  const date = new Date(`${value}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('业务日期无效')
  return value
}

export function normalizeInstant(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(value)
  if (!match) throw new Error('时间必须是带时区的 ISO 时间戳')
  validateBusinessDate(match[1])
  if (Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4]) > 59) throw new Error('时间无效')
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) throw new Error('时间无效')
  return new Date(timestamp).toISOString()
}

export function businessDate(instant: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(normalizeInstant(instant)))
  const value = (type: string) => parts.find(part => part.type === type)!.value
  return `${value('year')}-${value('month')}-${value('day')}`
}
