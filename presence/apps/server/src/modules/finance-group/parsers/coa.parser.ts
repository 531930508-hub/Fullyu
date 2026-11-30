import ExcelJS from 'exceljs'
import {
  cellNumber,
  cellText,
  headerMap,
  isBlankRow,
  ParseResult,
  ParsedRow,
  requireHeaders,
  WorkbookFormatError,
} from './workbook'
import { AccountRow } from './types'

export function parseCoaWorkbook(wb: ExcelJS.Workbook): ParseResult<AccountRow> {
  const ws = wb.getWorksheet('01-统一科目表')
  if (!ws) throw new WorkbookFormatError('缺少「01-统一科目表」工作表')
  const headers = headerMap(ws, 1)
  requireHeaders(headers, ['科目编码', '科目名称', '级次', '明细', '余额方向', '类别'], '01-统一科目表')

  const rows: ParsedRow<AccountRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()

  for (let r = 2; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const row = ws.getRow(r)
    const code = cellText(row, headers.get('科目编码')!)
    const name = cellText(row, headers.get('科目名称')!)
    const level = cellNumber(row, headers.get('级次')!)
    if (!code || !/^[0-9.]+$/.test(code)) {
      errors.push({ rowNumber: r, message: `科目编码无效：${code}` })
      continue
    }
    if (!name) {
      errors.push({ rowNumber: r, message: '科目名称为空' })
      continue
    }
    if (seen.has(code)) {
      errors.push({ rowNumber: r, message: `科目编码重复：${code}` })
      continue
    }
    seen.add(code)

    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        code,
        name,
        level: level ?? code.split('.').length,
        isDetail: cellText(row, headers.get('明细')!).trim() !== '否',
        direction: cellText(row, headers.get('余额方向')!) || '借',
        category: cellText(row, headers.get('类别')!) || '',
        presetAux: cellText(row, headers.get('预置辅助核算')!) || null,
        suggestedAux: cellText(row, headers.get('建议辅助核算')!) || null,
        requiredNote: cellText(row, headers.get('必填要求')!) || null,
        usageNote: cellText(row, headers.get('核算内容/使用说明')!) || null,
        applicableEntity: cellText(row, headers.get('适用主体')!) || null,
        fsItem: cellText(row, headers.get('财务报表项目')!) || null,
      },
    })
  }

  return { rows, errors }
}
