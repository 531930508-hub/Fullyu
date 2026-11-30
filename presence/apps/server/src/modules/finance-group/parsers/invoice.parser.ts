import ExcelJS from 'exceljs'
import {
  cellDate,
  cellNumber,
  cellText,
  headerMap,
  optionalNumber,
  optionalText,
  isBlankRow,
  ParseResult,
  ParsedRow,
  requireHeaders,
  WorkbookFormatError,
} from './workbook'
import { ENTITY_NAMES, entityCodeFromName, InvoiceRow, invoiceDedupeKey } from './types'

type InvoiceKind = 'INPUT' | 'OUTPUT'

function truthyFlag(text: string): boolean {
  return text.trim() === '是' || text.trim() === 'Y' || text.trim() === '1'
}

function parseNumericText(value: string): number | null {
  if (!value.trim()) return null
  const n = Number(value.replace(/[,\s%]/g, ''))
  return Number.isFinite(n) ? n : null
}

export function parseInvoiceWorkbook(wb: ExcelJS.Workbook, kind: InvoiceKind): ParseResult<InvoiceRow> {
  const sheetName = kind === 'INPUT' ? '01-进项主表' : '02-销项主表'
  const ws = wb.getWorksheet(sheetName)
  if (!ws) throw new WorkbookFormatError(`缺少「${sheetName}」工作表`)
  const headers = headerMap(ws, 1)
  requireHeaders(
    headers,
    kind === 'INPUT'
      ? ['主体', '开票日期', '发票号码', '销方名称', '购买方名称', '金额', '税额', '价税合计']
      : ['主体', '开票日期', '发票号码', '购方名称', '金额', '税额', '价税合计'],
    sheetName,
  )

  const rows: ParsedRow<InvoiceRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()

  for (let r = 2; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    const row = ws.getRow(r)
    const subject = cellText(row, headers.get('主体')!)
    const invoiceDate = cellDate(row, headers.get('开票日期')!)
    const invoiceNo = cellText(row, headers.get('发票号码')!)
    const amount = cellNumber(row, headers.get('金额')!)
    const tax = cellNumber(row, headers.get('税额')!) ?? 0
    const total = cellNumber(row, headers.get('价税合计')!)

    if (!subject) {
      errors.push({ rowNumber: r, message: '主体为空' })
      continue
    }
    const entityCode = entityCodeFromName(subject)
    if (!entityCode) {
      errors.push({ rowNumber: r, message: `主体无法映射为编码：${subject}` })
      continue
    }
    if (!invoiceDate) {
      errors.push({ rowNumber: r, message: '开票日期为空或无法识别' })
      continue
    }
    if (!invoiceNo) {
      errors.push({ rowNumber: r, message: '发票号码为空' })
      continue
    }
    if (amount == null || total == null) {
      errors.push({ rowNumber: r, message: '金额或价税合计为空' })
      continue
    }

    const buyerName = cellText(row, headers.get(kind === 'INPUT' ? '购买方名称' : '购方名称')!)
    const dedupeKey = invoiceDedupeKey({ kind, invoiceNo, entityCode, total, invoiceDate })
    if (seen.has(dedupeKey)) {
      errors.push({ rowNumber: r, message: `发票重复：${invoiceNo}` })
      continue
    }
    seen.add(dedupeKey)

    const sellerName = kind === 'INPUT' ? cellText(row, headers.get('销方名称')!) : ENTITY_NAMES[entityCode]
    const evidenceParts =
      kind === 'INPUT'
        ? [
            optionalText(row, headers, '勾对依据'),
            optionalText(row, headers, '流水日期'),
            optionalText(row, headers, '流水对方'),
            optionalText(row, headers, '流水金额'),
            optionalText(row, headers, '流水号'),
            optionalText(row, headers, '报销行数'),
          ]
        : [optionalText(row, headers, '备注')]

    const taxRateRaw = parseNumericText(optionalText(row, headers, '隐含税率'))
    const taxRate = taxRateRaw ?? (amount !== 0 ? tax / amount : null)

    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        kind,
        dedupeKey,
        entityCode,
        entityName: kind === 'INPUT' ? buyerName || ENTITY_NAMES[entityCode] : ENTITY_NAMES[entityCode],
        yearMonth: optionalText(row, headers, '年月') || `${invoiceDate.getUTCFullYear()}-${String(invoiceDate.getUTCMonth() + 1).padStart(2, '0')}`,
        invoiceDate,
        invoiceNo,
        sellerTaxNo: optionalText(row, headers, '销方税号') || null,
        sellerName: sellerName || '未知销方',
        buyerTaxNo: optionalText(row, headers, '购方税号') || null,
        buyerName: buyerName || '',
        amount,
        tax,
        total,
        taxRate,
        status: optionalText(row, headers, '发票状态') || null,
        isPositive: optionalText(row, headers, '正数票').trim() !== '否',
        invoiceType: optionalText(row, headers, '发票票种') || null,
        riskLevel: optionalText(row, headers, '风险等级') || null,
        relatedParty: truthyFlag(optionalText(row, headers, '关联方')),
        checkStatus: optionalText(row, headers, '勾对状态') || null,
        evidence: evidenceParts.filter(Boolean).join(' · ') || null,
      },
    })
  }

  return { rows, errors }
}
