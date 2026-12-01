import ExcelJS from 'exceljs'
import {
  cellDate,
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
import { InternalTransferRow } from './types'

const REQUIRED = ['日期', '付款主体', '收款主体', '金额（元）', '双边齐备']

export function parseInternalTransferWorkbook(wb: ExcelJS.Workbook, fileName: string): ParseResult<InternalTransferRow> {
  const ws = wb.getWorksheet('内部往来')
  if (!ws) throw new WorkbookFormatError('银行流水缺少「内部往来」工作表')
  const headers = headerMap(ws, 1)
  requireHeaders(headers, REQUIRED, '内部往来')

  const rows: ParsedRow<InternalTransferRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()

  for (let r = 2; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const row = ws.getRow(r)
    const txnDate = cellDate(row, headers.get('日期')!)
    const amount = cellNumber(row, headers.get('金额（元）')!)
    const fromEntityCode = cellText(row, headers.get('付款主体')!).toUpperCase()
    const toEntityCode = cellText(row, headers.get('收款主体')!).toUpperCase()

    if (!txnDate) {
      errors.push({ rowNumber: r, message: '日期为空或无法识别' })
      continue
    }
    if (amount == null || amount <= 0) {
      errors.push({ rowNumber: r, message: '金额为空或必须大于 0' })
      continue
    }
    if (!/^[A-Z]{2,10}$/.test(fromEntityCode) || !/^[A-Z]{2,10}$/.test(toEntityCode)) {
      errors.push({ rowNumber: r, message: `主体码无效：${fromEntityCode || '空'} → ${toEntityCode || '空'}` })
      continue
    }
    if (fromEntityCode === toEntityCode) {
      errors.push({ rowNumber: r, message: `付款主体与收款主体相同：${fromEntityCode}` })
      continue
    }

    const payerSerialNo = optionalText(row, headers, '付款方流水号') || null
    const payeeSerialNo = optionalText(row, headers, '收款方流水号') || null
    const bothSides = ['是', '齐', 'TRUE', 'true'].some((token) => cellText(row, headers.get('双边齐备')!).includes(token))
    const dateText = formatDate(txnDate)
    const dedupeKey = [
      fromEntityCode,
      toEntityCode,
      dateText,
      amount.toFixed(2),
      payerSerialNo || '',
      payeeSerialNo || '',
    ].join('|')
    if (seen.has(dedupeKey)) {
      errors.push({ rowNumber: r, message: `内部往来重复：${fromEntityCode} → ${toEntityCode} ${amount.toFixed(2)}` })
      continue
    }
    seen.add(dedupeKey)

    rows.push({
      rowNumber: r,
      warnings: bothSides ? [] : ['双边流水未齐备，需人工核对'],
      data: {
        dedupeKey,
        period: dateText.slice(0, 7),
        txnDate,
        fromEntityCode,
        toEntityCode,
        amount,
        payerSerialNo,
        payeeSerialNo,
        bothSides,
        memo: optionalText(row, headers, '说明') || null,
        sourceFile: fileName,
        sourceRow: r,
      },
    })
  }

  return { rows, errors }
}