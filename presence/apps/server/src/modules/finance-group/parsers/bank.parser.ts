import ExcelJS from 'exceljs'
import {
  cellDate,
  cellNumber,
  cellText,
  headerMap,
  isBlankRow,
  optionalNumber,
  optionalText,
  ParseResult,
  ParsedRow,
  requireHeaders,
  WorkbookFormatError,
} from './workbook'
import { BankRow } from './types'

const REQUIRED = ['序号', '交易日期', '主体码', '主体名称', '收支方向', '交易金额（元）', '对方户名', '交易流水号']

export function parseBankWorkbook(wb: ExcelJS.Workbook, fileName: string): ParseResult<BankRow> {
  const ws = wb.getWorksheet('交易明细')
  if (!ws) throw new WorkbookFormatError('银行流水缺少「交易明细」工作表')
  const headers = headerMap(ws, 1)
  requireHeaders(headers, REQUIRED, '交易明细')

  const rows: ParsedRow<BankRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()

  for (let r = 2; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const warnings: string[] = []
    const txnDate = cellDate(ws.getRow(r), headers.get('交易日期')!)
    const amount = cellNumber(ws.getRow(r), headers.get('交易金额（元）')!)
    const directionRaw = cellText(ws.getRow(r), headers.get('收支方向')!)
    const entityCode = cellText(ws.getRow(r), headers.get('主体码')!)
    const counterpartyName = cellText(ws.getRow(r), headers.get('对方户名')!)
    let serialNo = cellText(ws.getRow(r), headers.get('交易流水号')!)

    if (!txnDate) {
      errors.push({ rowNumber: r, message: '交易日期为空或无法识别' })
      continue
    }
    if (amount == null) {
      errors.push({ rowNumber: r, message: '交易金额为空或无法识别' })
      continue
    }
    if (!entityCode) {
      errors.push({ rowNumber: r, message: '主体码为空' })
      continue
    }
    if (!serialNo) {
      serialNo = `AUTO-${fileName}-${r}`
      warnings.push('交易流水号为空，已用文件与行号生成')
    }
    if (seen.has(serialNo)) {
      errors.push({ rowNumber: r, message: `交易流水号重复：${serialNo}` })
      continue
    }
    seen.add(serialNo)

    const direction = directionRaw.includes('收') ? 'IN' : directionRaw.includes('支') || directionRaw.includes('付') ? 'OUT' : null
    if (!direction) {
      errors.push({ rowNumber: r, message: `收支方向无法识别：${directionRaw}` })
      continue
    }

    const txnTimeRaw = optionalText(ws.getRow(r), headers, '交易时间')
    const txnTime = txnTimeRaw && !txnTimeRaw.startsWith('1899-12-30') ? txnTimeRaw : null

    rows.push({
      rowNumber: r,
      warnings,
      data: {
        serialNo,
        entityCode,
        entityName: cellText(ws.getRow(r), headers.get('主体名称')!),
        storeName: optionalText(ws.getRow(r), headers, '门店') || null,
        accountNo: optionalText(ws.getRow(r), headers, '我方账号'),
        txnDate,
        txnTime,
        direction,
        amount: Math.abs(amount),
        balance: optionalNumber(ws.getRow(r), headers, '账户余额（元）'),
        counterpartyName: counterpartyName || '未知对方',
        counterpartyAccount: optionalText(ws.getRow(r), headers, '对方账号') || null,
        counterpartyBank: optionalText(ws.getRow(r), headers, '对方开户行') || null,
        txnType: optionalText(ws.getRow(r), headers, '交易类型') || null,
        memo: optionalText(ws.getRow(r), headers, '摘要') || null,
        sourceFile: fileName,
        sourceRow: r,
      },
    })
  }

  return { rows, errors }
}
