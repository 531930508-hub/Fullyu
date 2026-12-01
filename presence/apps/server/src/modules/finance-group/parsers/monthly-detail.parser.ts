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
  WorkbookFormatError,
} from './workbook'
import { MonthlyDetailRow } from './types'

export interface MonthlyDetailMeta {
  supplierId: string | null
  supplierName: string
  period: string
  businessLine: string | null
  entityCode: string | null
}

const HEADER_ALIASES: Record<string, string[]> = {
  detailNo: ['明细单号', '订单号', '交易单号', '账单编号', '运单号', '流水号', '单号', '编号'],
  detailDate: ['日期', '交易日期', '下单日期', '消费日期', '发生日期', '账单日期', '日期时间'],
  amount: ['金额', '订单金额', '消费金额', '含税金额', '应付金额', '实付金额', '交易金额', '合计金额', '运费', '费用'],
  taxAmount: ['税额', '增值税额', '税金', '税额（元）'],
  category: ['费用类型', '消费类型', '业务类型', '品类', '类别', '项目', '费用科目'],
  userRef: ['员工', '使用人', '乘客', '用户', '下单人', '申请人', '手机号', '账号', '乘车人'],
  storeName: ['门店', '门店名称', '商户', '商户名称', '餐厅', '收货门店', '寄件人', '出发地'],
  remark: ['备注', '说明', '商品', '摘要', '详情', '商品名称'],
}

const SHEET_NAMES = ['明细', '账单明细', '对账单', '账单', 'Sheet1']

function pickHeader(map: Map<string, number>, aliases: string[]): string | null {
  for (const alias of aliases) {
    if (map.has(alias)) return alias
  }
  return null
}

function headerScore(map: Map<string, number>): number {
  let score = 0
  for (const aliases of Object.values(HEADER_ALIASES)) {
    if (pickHeader(map, aliases)) score++
  }
  return score
}

function detectSheet(wb: ExcelJS.Workbook): { ws: ExcelJS.Worksheet; headerRow: number; headers: Map<string, number> } {
  for (const name of SHEET_NAMES) {
    const ws = wb.getWorksheet(name)
    if (ws) {
      const detected = detectHeader(ws)
      if (detected) return detected
    }
  }
  let best: { ws: ExcelJS.Worksheet; headerRow: number; headers: Map<string, number> } | null = null
  let bestScore = 0
  for (const ws of wb.worksheets) {
    const detected = detectHeader(ws)
    if (!detected) continue
    const score = headerScore(detected.headers)
    if (score > bestScore) {
      best = detected
      bestScore = score
    }
  }
  if (!best) throw new WorkbookFormatError('未找到账单明细表头，请确认表格包含日期、金额等列')
  return best
}

function detectHeader(ws: ExcelJS.Worksheet): { ws: ExcelJS.Worksheet; headerRow: number; headers: Map<string, number> } | null {
  const limit = Math.min(ws.rowCount, 20)
  for (let r = 1; r <= limit; r++) {
    const map = headerMap(ws, r)
    if (!pickHeader(map, HEADER_ALIASES.amount)) continue
    if (!pickHeader(map, HEADER_ALIASES.detailDate) && !pickHeader(map, HEADER_ALIASES.detailNo)) continue
    if (headerScore(map) < 2) continue
    return { ws, headerRow: r, headers: map }
  }
  return null
}

function isSummaryRow(ws: ExcelJS.Worksheet, rowNumber: number, headers: Map<string, number>): boolean {
  for (const col of headers.values()) {
    const text = cellText(ws.getRow(rowNumber), col)
    if (/^(合计|总计|小计|汇总)/.test(text)) return true
  }
  return false
}

function optionalColumnText(
  ws: ExcelJS.Worksheet,
  rowNumber: number,
  headers: Map<string, number>,
  aliasKey: string,
): string | null {
  const header = pickHeader(headers, HEADER_ALIASES[aliasKey])
  if (!header) return null
  return optionalText(ws.getRow(rowNumber), headers, header) || null
}

export function parseMonthlyDetailWorkbook(
  wb: ExcelJS.Workbook,
  meta: MonthlyDetailMeta,
  fileName: string,
): ParseResult<MonthlyDetailRow> {
  if (!meta.supplierName) throw new WorkbookFormatError('缺少供应商，无法导入月结明细')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(meta.period)) {
    throw new WorkbookFormatError(`账期格式应为 YYYY-MM：${meta.period}`)
  }

  const { ws, headerRow, headers } = detectSheet(wb)
  const amountHeader = pickHeader(headers, HEADER_ALIASES.amount)!
  const dateHeader = pickHeader(headers, HEADER_ALIASES.detailDate)
  const noHeader = pickHeader(headers, HEADER_ALIASES.detailNo)
  const rows: ParsedRow<MonthlyDetailRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []
  const seen = new Set<string>()
  const fallbackDate = new Date(Date.UTC(Number(meta.period.slice(0, 4)), Number(meta.period.slice(5, 7)) - 1, 1))

  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    if (isBlankRow(ws, r, headers)) continue
    if (isSummaryRow(ws, r, headers)) continue

    const row = ws.getRow(r)
    const warnings: string[] = []
    const amount = cellNumber(row, headers.get(amountHeader)!)
    if (amount == null) {
      const text = cellText(row, headers.get(amountHeader)!)
      errors.push({ rowNumber: r, message: text ? `金额无法识别：${text}` : '金额为空' })
      continue
    }
    if (amount === 0) continue

    let detailDate = dateHeader ? cellDate(row, headers.get(dateHeader)!) : null
    if (!detailDate) {
      detailDate = fallbackDate
      warnings.push(`缺少日期，按账期首日 ${formatDate(fallbackDate)} 记`)
    }
    const periodOfRow = `${detailDate.getUTCFullYear()}-${String(detailDate.getUTCMonth() + 1).padStart(2, '0')}`
    if (periodOfRow !== meta.period) {
      warnings.push(`日期 ${formatDate(detailDate)} 不属于账期 ${meta.period}`)
    }

    let detailNo = noHeader ? cellText(row, headers.get(noHeader)!) : ''
    if (!detailNo) {
      detailNo = `${meta.businessLine || 'MD'}-${r}`
      warnings.push('缺少单号，按行号生成内部单号')
    }

    const taxAmount = pickHeader(headers, HEADER_ALIASES.taxAmount)
      ? cellNumber(row, headers.get(pickHeader(headers, HEADER_ALIASES.taxAmount)!)!)
      : null
    const category = optionalColumnText(ws, r, headers, 'category')
    const userRef = optionalColumnText(ws, r, headers, 'userRef')
    const storeName = optionalColumnText(ws, r, headers, 'storeName')
    const remark = optionalColumnText(ws, r, headers, 'remark')

    const supplierKey = meta.supplierId || meta.supplierName.slice(0, 50)
    const dedupeKey = noHeader && cellText(row, headers.get(noHeader)!)
      ? `${supplierKey}|${meta.period}|${meta.businessLine || ''}|${detailNo}|${amount.toFixed(2)}`
      : `${supplierKey}|${meta.period}|${meta.businessLine || ''}|${fileName}#${r}|${amount.toFixed(2)}`
    if (seen.has(dedupeKey)) {
      errors.push({ rowNumber: r, message: `账单明细重复：${detailNo}` })
      continue
    }
    seen.add(dedupeKey)

    const rawJson: Record<string, string> = {}
    for (const [key, col] of headers.entries()) {
      rawJson[key] = cellText(row, col)
    }

    rows.push({
      rowNumber: r,
      warnings,
      data: {
        dedupeKey: dedupeKey.slice(0, 191),
        supplierId: meta.supplierId,
        supplierName: meta.supplierName,
        entityCode: meta.entityCode,
        period: meta.period,
        businessLine: meta.businessLine,
        detailNo,
        detailDate,
        amount,
        taxAmount,
        category,
        userRef,
        storeName,
        remark,
        rawJson,
        sourceFile: fileName,
        sourceRow: r,
      },
    })
  }

  return { rows, errors }
}