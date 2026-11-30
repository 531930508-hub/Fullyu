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
import { entityCodeFromName, ReimbursementPaymentRow, ReimbursementRow } from './types'

function directionOf(raw: string, amount: number): ReimbursementRow['direction'] {
  const text = raw.trim()
  if (text.includes('支出') || text.includes('付')) return 'EXPENSE'
  if (text.includes('收入') || text.includes('收')) return 'INCOME'
  if (text.includes('打款')) return 'PAYMENT'
  if (amount === 0) return 'ZERO'
  return amount < 0 ? 'EXPENSE' : 'INCOME'
}

function monthOf(date: Date, rawMonth: string): string {
  const text = rawMonth.trim()
  if (/^\d{4}-\d{2}$/.test(text)) return text
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

export function parseReimbursementWorkbook(wb: ExcelJS.Workbook): ParseResult<ReimbursementRow> {
  const ws = wb.getWorksheet('05-报销主表')
  if (!ws) throw new WorkbookFormatError('缺少「05-报销主表」工作表')
  const headers = headerMap(ws, 2)
  requireHeaders(headers, ['序号', '日期', '月份', '事项', '金额(原表)', '方向'], '05-报销主表')

  const rows: ParsedRow<ReimbursementRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()

  for (let r = 3; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const warnings: string[] = []
    const row = ws.getRow(r)
    const date = cellDate(row, headers.get('日期')!)
    const amountOriginal = cellNumber(row, headers.get('金额(原表)')!)
    let sourceNo = cellText(row, headers.get('序号')!)
    if (!date) {
      errors.push({ rowNumber: r, message: '日期为空或无法识别' })
      continue
    }
    if (amountOriginal == null) {
      errors.push({ rowNumber: r, message: '金额(原表)为空或无法识别' })
      continue
    }
    if (!sourceNo) {
      sourceNo = `ROW-${r}`
      warnings.push('序号为空，已用行号生成')
    }
    if (seen.has(sourceNo)) {
      errors.push({ rowNumber: r, message: `序号重复：${sourceNo}` })
      continue
    }
    seen.add(sourceNo)

    const rawDirection = cellText(row, headers.get('方向')!)
    const amountAbs = cellNumber(row, headers.get('金额(绝对值)')!) ?? Math.abs(amountOriginal)

    rows.push({
      rowNumber: r,
      warnings,
      data: {
        sourceTable: '05-报销主表',
        sourceNo,
        date,
        month: monthOf(date, cellText(row, headers.get('月份')!)),
        item: cellText(row, headers.get('事项')!),
        handler: cellText(row, headers.get('经办人')!) || null,
        statusRaw: cellText(row, headers.get('报销状态')!) || '未知',
        payerName: cellText(row, headers.get('付款方')!) || null,
        payerCode: cellText(row, headers.get('付款方码')!) || null,
        expenseEntityName: cellText(row, headers.get('费用主体(发票)')!) || null,
        expenseEntityCode: cellText(row, headers.get('费用主体码')!) || null,
        attributionEntityCode: cellText(row, headers.get('归属主体码')!) || null,
        attributionBasis: cellText(row, headers.get('归属依据')!) || null,
        amountOriginal,
        direction: directionOf(rawDirection, amountOriginal),
        amountAbs,
        invoiceNo: cellText(row, headers.get('发票号')!) || null,
        sellerName: cellText(row, headers.get('销方')!) || null,
        invoiceDate: cellDate(row, headers.get('开票日期')!) || null,
        bankAmount: cellNumber(row, headers.get('流水金额')!),
        bankTime: cellDate(row, headers.get('流水时间')!) || null,
        bankCounterparty: cellText(row, headers.get('流水对方')!) || null,
        remark: cellText(row, headers.get('备注说明')!) || null,
        dataFlag: cellText(row, headers.get('数据标记')!) || null,
      },
    })
  }

  return { rows, errors }
}

export function parseMainLedgerWorkbook(wb: ExcelJS.Workbook): ParseResult<ReimbursementRow> {
  const ws = wb.getWorksheet('07-2025馥愈主账')
  if (!ws) throw new WorkbookFormatError('缺少「07-2025馥愈主账」工作表')
  const headers = headerMap(ws, 2)
  requireHeaders(headers, ['日期', '月份', '事项', '金额', '方向'], '07-2025馥愈主账')

  const rows: ParsedRow<ReimbursementRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []

  for (let r = 3; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const row = ws.getRow(r)
    const date = cellDate(row, headers.get('日期')!)
    const amount = cellNumber(row, headers.get('金额')!)
    if (!date) {
      errors.push({ rowNumber: r, message: '日期为空或无法识别' })
      continue
    }
    if (amount == null) {
      errors.push({ rowNumber: r, message: '金额为空或无法识别' })
      continue
    }
    const rawDirection = cellText(row, headers.get('方向')!)
    const company = cellText(row, headers.get('分摊公司')!)

    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        sourceTable: '07-2025馥愈主账',
        sourceNo: `ML-${r}`,
        date,
        month: monthOf(date, cellText(row, headers.get('月份')!)),
        item: cellText(row, headers.get('事项')!),
        handler: cellText(row, headers.get('经办人')!) || null,
        statusRaw: '历史主账',
        payerName: cellText(row, headers.get('收方/付方')!) || null,
        payerCode: entityCodeFromName(company),
        expenseEntityName: company || null,
        expenseEntityCode: entityCodeFromName(company),
        attributionEntityCode: entityCodeFromName(company),
        attributionBasis: '分摊公司',
        amountOriginal: amount,
        direction: directionOf(rawDirection, amount),
        amountAbs: Math.abs(amount),
        invoiceNo: null,
        sellerName: cellText(row, headers.get('收支客商')!) || null,
        invoiceDate: null,
        bankAmount: cellNumber(row, headers.get('流水金额')!),
        bankTime: null,
        bankCounterparty: cellText(row, headers.get('收方/付方')!) || null,
        remark: cellText(row, headers.get('说明')!) || null,
        dataFlag: cellText(row, headers.get('成本类型')!) || null,
      },
    })
  }

  return { rows, errors }
}

export function parseReimbursementPaymentWorkbook(wb: ExcelJS.Workbook): ParseResult<ReimbursementPaymentRow> {
  const ws = wb.getWorksheet('06-报销打款')
  if (!ws) throw new WorkbookFormatError('缺少「06-报销打款」工作表')
  const headers = headerMap(ws, 2)
  requireHeaders(headers, ['序号', '日期', '金额'], '06-报销打款')

  const rows: ParsedRow<ReimbursementPaymentRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()

  for (let r = 3; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const row = ws.getRow(r)
    const date = cellDate(row, headers.get('日期')!)
    const amount = cellNumber(row, headers.get('金额')!)
    let sourceNo = cellText(row, headers.get('序号')!)
    if (!date) {
      errors.push({ rowNumber: r, message: '日期为空或无法识别' })
      continue
    }
    if (amount == null) {
      errors.push({ rowNumber: r, message: '金额为空或无法识别' })
      continue
    }
    if (!sourceNo) sourceNo = `PAY-${r}`
    if (seen.has(sourceNo)) {
      errors.push({ rowNumber: r, message: `序号重复：${sourceNo}` })
      continue
    }
    seen.add(sourceNo)

    const payerName = cellText(row, headers.get('付款方')!) || null
    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        sourceTable: '06-报销打款',
        sourceNo,
        date,
        month: monthOf(date, ''),
        payerName,
        payerCode: entityCodeFromName(payerName || ''),
        amount: Math.abs(amount),
        bankCounterparty: cellText(row, headers.get('流水对方')!) || null,
        bankTime: cellDate(row, headers.get('流水时间')!) || null,
        remark: [cellText(row, headers.get('事项')!), cellText(row, headers.get('备注')!)]
          .filter(Boolean)
          .join(' · ') || null,
      },
    })
  }

  return { rows, errors }
}
