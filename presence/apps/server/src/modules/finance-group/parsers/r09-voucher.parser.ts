import ExcelJS from 'exceljs'
import {
  cellNumber,
  cellText,
  formatDate,
  headerMap,
  isBlankRow,
  optionalText,
  ParseResult,
  ParsedRow,
  requireHeaders,
  WorkbookFormatError,
} from './workbook'
import { R09VoucherRow } from './types'

const SHEETS = ['凭证-门店', '凭证-总部']
const REQUIRED = ['批次号', '行号', '期间', '主体', '科目', '借方', '贷方', '摘要']

function findHeaderRow(ws: ExcelJS.Worksheet): number {
  const limit = Math.min(ws.rowCount, 10)
  for (let r = 1; r <= limit; r++) {
    const headers = headerMap(ws, r)
    if (headers.has('批次号') && headers.has('行号') && headers.has('科目')) return r
  }
  throw new WorkbookFormatError(`工作表「${ws.name}」找不到 R-09 表头`)
}

function periodEndDate(period: string): Date | null {
  const match = /^(\d{4})-(\d{2})$/.exec(period)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) return null
  return new Date(Date.UTC(year, month, 0))
}

export function parseR09VoucherWorkbook(wb: ExcelJS.Workbook): ParseResult<R09VoucherRow> {
  const sheets = SHEETS.map((name) => wb.getWorksheet(name)).filter((ws): ws is ExcelJS.Worksheet => Boolean(ws))
  if (!sheets.length) throw new WorkbookFormatError('R-09 凭证缺少「凭证-门店」或「凭证-总部」工作表')

  const rows: ParsedRow<R09VoucherRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()

  for (const ws of sheets) {
    const headerRow = findHeaderRow(ws)
    const headers = headerMap(ws, headerRow)
    requireHeaders(headers, REQUIRED, ws.name)

    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      if (isBlankRow(ws, r, headers)) continue
      const row = ws.getRow(r)
      const batchNo = cellText(row, headers.get('批次号')!)
      const lineNoRaw = cellNumber(row, headers.get('行号')!)
      const period = cellText(row, headers.get('期间')!)
      const entityCode = cellText(row, headers.get('主体')!).toUpperCase()
      const accountText = cellText(row, headers.get('科目')!)
      const summary = cellText(row, headers.get('摘要')!)
      const debit = cellNumber(row, headers.get('借方')!) ?? 0
      const credit = cellNumber(row, headers.get('贷方')!) ?? 0

      if (!batchNo || !period || !entityCode || !accountText) {
        errors.push({ rowNumber: r, message: '批次号、期间、主体、科目不能为空' })
        continue
      }
      if (!/^\d{4}-\d{2}$/.test(period)) {
        errors.push({ rowNumber: r, message: `期间格式应为 YYYY-MM：${period}` })
        continue
      }
      const voucherDate = periodEndDate(period)
      if (!voucherDate) {
        errors.push({ rowNumber: r, message: `期间无效：${period}` })
        continue
      }
      const lineNo = lineNoRaw == null ? null : Math.round(lineNoRaw)
      if (lineNo == null || lineNo <= 0) {
        errors.push({ rowNumber: r, message: `行号无效：${cellText(row, headers.get('行号')!)}` })
        continue
      }
      const accountMatch = /^(\d{4}(?:\.\d+)*)\s*(.*)$/.exec(accountText)
      if (!accountMatch) {
        errors.push({ rowNumber: r, message: `科目格式应为「编码 名称」：${accountText}` })
        continue
      }
      if (!summary) {
        errors.push({ rowNumber: r, message: '摘要不能为空' })
        continue
      }
      if (debit < 0 || credit < 0 || (debit > 0 && credit > 0)) {
        errors.push({ rowNumber: r, message: `借贷金额无效：借 ${debit} / 贷 ${credit}` })
        continue
      }
      const warnings = debit === 0 && credit === 0 ? ['借贷金额均为 0，保留为说明行'] : []
      const dedupeKey = `${batchNo}|${lineNo}`
      if (seen.has(dedupeKey)) {
        errors.push({ rowNumber: r, message: `凭证批次行号重复：${dedupeKey}` })
        continue
      }
      seen.add(dedupeKey)

      rows.push({
        rowNumber: r,
        warnings,
        data: {
          dedupeKey,
          batchNo,
          lineNo,
          period,
          entityCode,
          voucherDate,
          accountCode: accountMatch[1],
          accountName: accountMatch[2].trim(),
          auxText: optionalText(row, headers, '辅助核算') || null,
          summary,
          debit,
          credit,
          sourceSheet: ws.name,
          sourceRow: r,
        },
      })
    }
  }

  return { rows, errors }
}

export function r09VoucherDate(period: string): string | null {
  const date = periodEndDate(period)
  return date ? formatDate(date) : null
}