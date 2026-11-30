import ExcelJS from 'exceljs'
import {
  cellDate,
  cellNumber,
  cellText,
  headerMap,
  isBlankRow,
  ParseResult,
  ParsedRow,
  requireHeaders,
  WorkbookFormatError,
} from './workbook'
import { ExceptionRow } from './types'

export function parseExceptionWorkbook(wb: ExcelJS.Workbook): ParseResult<ExceptionRow> {
  const ws = wb.getWorksheet('11-例外台账')
  if (!ws) throw new WorkbookFormatError('缺少「11-例外台账」工作表')
  const headers = headerMap(ws, 2)
  requireHeaders(headers, ['编号', '事实'], '11-例外台账')

  const rows: ParsedRow<ExceptionRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()

  for (let r = 3; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const row = ws.getRow(r)
    let code = cellText(row, headers.get('编号')!)
    const fact = cellText(row, headers.get('事实')!)
    if (!fact) {
      errors.push({ rowNumber: r, message: '事实为空' })
      continue
    }
    if (!code) code = `EX-${r}`
    if (seen.has(code)) {
      errors.push({ rowNumber: r, message: `例外编号重复：${code}` })
      continue
    }
    seen.add(code)

    const statusRaw = cellText(row, headers.get('状态')!)
    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        code,
        category: cellText(row, headers.get('例外码')!) || cellText(row, headers.get('类别')!) || '未分类',
        objectType: cellText(row, headers.get('类别')!) || null,
        objectId: cellText(row, headers.get('范围/对象')!) || null,
        count: cellNumber(row, headers.get('数量')!),
        amount: cellNumber(row, headers.get('金额')!),
        fact,
        suggestion: cellText(row, headers.get('处理建议')!) || null,
        owner: cellText(row, headers.get('责任人')!) || null,
        dueDate: cellDate(row, headers.get('期限')!) || null,
        status: statusRaw.includes('已') || statusRaw.includes('关闭') ? 'CLOSED' : 'OPEN',
      },
    })
  }

  return { rows, errors }
}
