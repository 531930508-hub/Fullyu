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
  round2,
  WorkbookFormatError,
} from './workbook'
import { entityCodeFromName } from './types'

export interface QingliaoOperatingRow {
  dedupeKey: string
  period: string
  entityCode: string | null
  storeName: string | null
  category: string
  channel: string
  orderCount: number
  amount: number
  refund: number
  netAmount: number
  sourceFile: string
  sourceSheet: string
  sourceRow: number
}

const SHEET = '渠道明细'
const REQUIRED = ['月份', '主体码', '门店', '类目', '渠道', '单数', '金额', '退款']

export function parseQingliaoOperatingWorkbook(
  wb: ExcelJS.Workbook,
  fileName: string,
  fileHash: string,
): ParseResult<QingliaoOperatingRow> {
  const ws = wb.getWorksheet(SHEET)
  if (!ws) throw new WorkbookFormatError(`轻疗经营数据缺少「${SHEET}」工作表`)
  const headers = headerMap(ws, 1)
  requireHeaders(headers, REQUIRED, SHEET)

  const rows: ParsedRow<QingliaoOperatingRow>[] = []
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
    const entityCode = entityText && entityText !== '未归属' ? entityCodeFromName(entityText) : null
    if (entityText && entityText !== '未归属' && !entityCode) {
      errors.push({ rowNumber: r, message: `主体无法识别：${entityText}` })
      continue
    }

    const category = cellText(row, headers.get('类目')!)
    const channel = cellText(row, headers.get('渠道')!)
    if (!category || !channel) {
      errors.push({ rowNumber: r, message: '类目或渠道为空' })
      continue
    }

    const orderCount = cellNumber(row, headers.get('单数')!)
    const amount = cellNumber(row, headers.get('金额')!)
    const refund = cellNumber(row, headers.get('退款')!)
    if (orderCount == null || orderCount < 0 || !Number.isInteger(orderCount)) {
      errors.push({ rowNumber: r, message: '单数必须为非负整数' })
      continue
    }
    if (amount == null) {
      errors.push({ rowNumber: r, message: '金额为空或无法识别' })
      continue
    }
    if (refund == null) {
      errors.push({ rowNumber: r, message: '退款为空或无法识别' })
      continue
    }

    const storeName = optionalText(row, headers, '门店') || null
    const warnings: string[] = []
    if (!entityCode) warnings.push('主体未归属，需别名规则或人工确认后归属')
    if (storeName === '（订单无门店）') warnings.push('订单无门店，保留原文待归属')

    rows.push({
      rowNumber: r,
      warnings,
      data: {
        dedupeKey: createHash('sha256').update(`${fileHash}|${ws.name}|${r}`).digest('hex'),
        period,
        entityCode,
        storeName,
        category,
        channel,
        orderCount,
        amount,
        refund,
        netAmount: round2(amount - refund),
        sourceFile: fileName,
        sourceSheet: ws.name,
        sourceRow: r,
      },
    })
  }

  return { rows, errors }
}