import ExcelJS from 'exceljs'
import { createHash } from 'crypto'
import {
  cellNumber,
  cellText,
  headerMap,
  isBlankRow,
  optionalText,
  ParseResult,
  ParsedRow,
  requireHeaders,
  WorkbookFormatError,
} from './workbook'
import { entityCodeFromName } from './types'

export interface QingliaoLaborRow {
  dedupeKey: string
  period: string
  entityCode: string | null
  storeName: string | null
  therapist: string
  duration: number
  coefficient: number
  payAmount: number
  adjustment: number
  pretaxAmount: number
  taxWithheld: number
  netPay: number
  sourceFile: string
  sourceSheet: string
  sourceRow: number
}

const SHEET = '明细'
const REQUIRED = ['月份', '主体码', '门店', '疗愈师', '时长', '系数', '计薪', '其他调整', '税前', '代扣个税', '实发']
const AMOUNT_FIELDS: Array<[string, keyof QingliaoLaborRow]> = [
  ['计薪', 'payAmount'],
  ['税前', 'pretaxAmount'],
  ['代扣个税', 'taxWithheld'],
  ['实发', 'netPay'],
]

export function parseQingliaoLaborWorkbook(
  wb: ExcelJS.Workbook,
  fileName: string,
  fileHash: string,
): ParseResult<QingliaoLaborRow> {
  const ws = wb.getWorksheet(SHEET)
  if (!ws) throw new WorkbookFormatError(`轻疗劳务服务费缺少「${SHEET}」工作表`)
  const headers = headerMap(ws, 1)
  requireHeaders(headers, REQUIRED, SHEET)

  const rows: ParsedRow<QingliaoLaborRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []

  for (let r = 2; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const row = ws.getRow(r)
    const period = cellText(row, headers.get('月份')!)
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
      errors.push({ rowNumber: r, message: `月份格式应为 YYYY-MM：${period || '空'}` })
      continue
    }

    const entityText = cellText(row, headers.get('主体码')!)
    const entityCode =
      entityText && entityText !== '未归属'
        ? /^[A-Z]{2,10}$/.test(entityText)
          ? entityText
          : entityCodeFromName(entityText)
        : null
    if (entityText && entityText !== '未归属' && !entityCode) {
      errors.push({ rowNumber: r, message: `主体无法识别：${entityText}` })
      continue
    }

    const therapist = cellText(row, headers.get('疗愈师')!)
    if (!therapist) {
      errors.push({ rowNumber: r, message: '疗愈师为空' })
      continue
    }

    const duration = cellNumber(row, headers.get('时长')!)
    const coefficient = cellNumber(row, headers.get('系数')!)
    if (duration == null || duration < 0) {
      errors.push({ rowNumber: r, message: '时长必须为非负数字' })
      continue
    }
    if (coefficient == null || coefficient <= 0) {
      errors.push({ rowNumber: r, message: '系数必须为大于 0 的数字' })
      continue
    }

    let invalidAmount = false
    const amounts: Record<string, number> = {}
    for (const [header, key] of AMOUNT_FIELDS) {
      const value = cellNumber(row, headers.get(header)!)
      if (value == null) {
        errors.push({ rowNumber: r, message: `${header}必须为数字` })
        invalidAmount = true
        break
      }
      amounts[key as string] = value
    }
    if (invalidAmount) continue

    const adjustmentText = cellText(row, headers.get('其他调整')!)
    const adjustmentValue = cellNumber(row, headers.get('其他调整')!)
    if (adjustmentText && adjustmentValue == null) {
      errors.push({ rowNumber: r, message: '其他调整必须为数字' })
      continue
    }
    const adjustment = adjustmentValue ?? 0
    const storeName = optionalText(row, headers, '门店') || null
    const warnings: string[] = []
    if (!entityCode) warnings.push('主体未归属，需别名规则或人工确认后归属')
    if (!storeName) warnings.push('门店为空，无法按门店归集')

    rows.push({
      rowNumber: r,
      warnings,
      data: {
        dedupeKey: createHash('sha256').update(`${fileHash}|${ws.name}|${r}`).digest('hex'),
        period,
        entityCode,
        storeName,
        therapist,
        duration,
        coefficient,
        payAmount: amounts.payAmount,
        adjustment,
        pretaxAmount: amounts.pretaxAmount,
        taxWithheld: amounts.taxWithheld,
        netPay: amounts.netPay,
        sourceFile: fileName,
        sourceSheet: ws.name,
        sourceRow: r,
      },
    })
  }

  return { rows, errors }
}