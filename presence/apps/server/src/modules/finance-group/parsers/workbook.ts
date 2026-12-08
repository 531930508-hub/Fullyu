import ExcelJS from 'exceljs'
import * as fs from 'fs'

export class WorkbookFormatError extends Error {}

export interface ParsedRow<T> {
  rowNumber: number
  data: T
  warnings: string[]
}

export interface ParseResult<T> {
  rows: ParsedRow<T>[]
  errors: { rowNumber: number; message: string }[]
  meta?: Record<string, unknown>
}

export async function loadWorkbookFromBase64(base64: string): Promise<ExcelJS.Workbook> {
  const buffer = Buffer.from(base64, 'base64')
  if (!buffer.length) throw new WorkbookFormatError('文件内容为空')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer)
  return wb
}

export async function loadWorkbookFromFile(filePath: string): Promise<ExcelJS.Workbook> {
  if (!fs.existsSync(filePath)) throw new WorkbookFormatError(`文件不存在：${filePath}`)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(filePath)
  return wb
}

function unwrapCellValue(value: unknown): unknown {
  if (value == null) return null
  if (value instanceof Date) return value
  if (typeof value !== 'object') return value
  const obj = value as Record<string, unknown>
  if ('result' in obj) return obj.result
  if ('richText' in obj && Array.isArray(obj.richText)) {
    return (obj.richText as { text?: string }[]).map((r) => r.text || '').join('')
  }
  if ('text' in obj) return obj.text
  if ('hyperlink' in obj) return obj.text ?? obj.hyperlink
  return value
}

export function cellValue(row: ExcelJS.Row, col: number): unknown {
  return unwrapCellValue(row.getCell(col).value)
}

export function cellText(row: ExcelJS.Row, col: number): string {
  const v = cellValue(row, col)
  if (v == null) return ''
  if (v instanceof Date) return formatDate(v)
  return String(v).trim()
}

export function cellNumber(row: ExcelJS.Row, col: number): number | null {
  return normalizeAmount(cellValue(row, col))
}

export function cellDate(row: ExcelJS.Row, col: number): Date | null {
  return normalizeDate(cellValue(row, col))
}

export function formatDate(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export function excelSerialToDate(n: number): Date | null {
  if (!Number.isFinite(n) || n <= 0) return null
  const ms = Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000
  return new Date(ms)
}

export function normalizeDate(value: unknown): Date | null {
  if (value == null || value === '') return null
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    const year = value.getUTCFullYear()
    if (year < 1900) return null
    return new Date(Date.UTC(year, value.getUTCMonth(), value.getUTCDate()))
  }
  if (typeof value === 'number') return excelSerialToDate(value)
  const text = String(value).trim()
  if (!text) return null
  const match = text.match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/)
  if (!match) return null
  const year = Number(match[1])
  if (year < 1900) return null
  return new Date(Date.UTC(year, Number(match[2]) - 1, Number(match[3])))
}

export function normalizeTime(value: unknown): string | null {
  if (value == null || value === '') return null
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime()) || value.getUTCFullYear() < 1900) return null
    return `${String(value.getUTCHours()).padStart(2, '0')}:${String(value.getUTCMinutes()).padStart(2, '0')}:${String(value.getUTCSeconds()).padStart(2, '0')}`
  }
  const text = String(value).trim()
  const match = text.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/)
  if (match) {
    return `${match[1].padStart(2, '0')}:${match[2]}:${match[3] || '00'}`
  }
  return null
}

export function normalizeAmount(value: unknown): number | null {
  if (value == null || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? round2(value) : null
  let text = String(value).trim()
  if (!text) return null
  const negative = /^\(.*\)$/.test(text) || text.startsWith('-')
  text = text.replace(/[,\s¥￥元]/g, '').replace(/[()]/g, '')
  if (!text || text === '-') return null
  const n = Number(text)
  if (!Number.isFinite(n)) return null
  return round2(negative ? -Math.abs(n) : n)
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function headerMap(ws: ExcelJS.Worksheet, headerRow: number): Map<string, number> {
  const row = ws.getRow(headerRow)
  const map = new Map<string, number>()
  for (let c = 1; c <= ws.columnCount; c++) {
    const key = cellText(row, c).replace(/\s+/g, '')
    if (key && !map.has(key)) map.set(key, c)
  }
  return map
}

export function requireHeaders(map: Map<string, number>, required: string[], sheetName: string): void {
  const missing = required.filter((h) => !map.has(h.replace(/\s+/g, '')))
  if (missing.length) {
    throw new WorkbookFormatError(`工作表「${sheetName}」缺少表头：${missing.join('、')}`)
  }
}

export function rowObject(ws: ExcelJS.Worksheet, rowNumber: number, map: Map<string, number>): Record<string, string> {
  const row = ws.getRow(rowNumber)
  const obj: Record<string, string> = {}
  for (const [key, col] of map.entries()) {
    obj[key] = cellText(row, col)
  }
  return obj
}

export function isBlankRow(ws: ExcelJS.Worksheet, rowNumber: number, map: Map<string, number>): boolean {
  const row = ws.getRow(rowNumber)
  for (const col of map.values()) {
    if (cellText(row, col) !== '') return false
  }
  return true
}


export function optionalText(row: ExcelJS.Row, map: Map<string, number>, key: string): string {
  const col = map.get(key)
  return col ? cellText(row, col) : ''
}

export function optionalNumber(row: ExcelJS.Row, map: Map<string, number>, key: string): number | null {
  const col = map.get(key)
  return col ? cellNumber(row, col) : null
}

export function optionalDate(row: ExcelJS.Row, map: Map<string, number>, key: string): Date | null {
  const col = map.get(key)
  return col ? cellDate(row, col) : null
}

export function getSheet(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const ws = wb.getWorksheet(name)
  if (!ws) throw new WorkbookFormatError(`工作簿缺少工作表「${name}」`)
  return ws
}

export function sheetNames(wb: ExcelJS.Workbook): string[] {
  return wb.worksheets.map((ws) => ws.name)
}
