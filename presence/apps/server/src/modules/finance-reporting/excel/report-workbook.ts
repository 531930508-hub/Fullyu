import ExcelJS from 'exceljs'
import type { CashFlowLine, PnlLine, ReportGap, ReportPayload } from '../types/report.types'

const TITLE_FONT = { name: '宋体', size: 16, bold: true, color: { argb: 'FF1F4E78' } }
const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } } as const
const SECTION_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } } as const
const EBITDA_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } } as const
const MONEY_FORMAT = '#,##0.00'

const REPORT_NAMES: Record<string, { sheet: string; title: string }> = {
  PNL: { sheet: '管理P&L', title: '管理口径损益表（P&L）' },
  CASH_FLOW: { sheet: '现金流', title: '现金流量表' },
  CHANNEL: { sheet: '渠道', title: '渠道收入与成本' },
  LABOR: { sheet: '劳务', title: '劳务成本分摊' },
  INTERCOMPANY: { sheet: '往来', title: '公司间往来与关联交易' },
  DATA_QUALITY: { sheet: '数据质量', title: '数据质量与税务风险' },
}

const STATUS_NAMES: Record<string, string> = {
  ACTUAL: '实际',
  ALLOCATED: '分摊',
  PENDING: '待确认',
  MISSING: '缺失',
}

export interface WorkbookResult {
  workbook: ExcelJS.Workbook
  rowCount: number
}

export function buildReportWorkbook(payload: ReportPayload<any>, fingerprint: string): WorkbookResult {
  const workbook = new ExcelJS.Workbook()
  const meta = REPORT_NAMES[payload.reportType] || { sheet: payload.reportType, title: payload.reportType }
  const stats = { rowCount: 0 }

  const cover = workbook.addWorksheet('说明')
  buildCover(cover, payload, meta.title, fingerprint)

  const report = workbook.addWorksheet(meta.sheet)
  buildReportSheet(report, payload, meta.title, stats)

  const gaps = workbook.addWorksheet('数据缺口')
  buildGaps(gaps, payload.gaps)

  const sources = workbook.addWorksheet('来源索引')
  buildSources(sources, payload)

  return { workbook, rowCount: stats.rowCount }
}

function buildCover(ws: ExcelJS.Worksheet, payload: ReportPayload<any>, title: string, fingerprint: string) {
  ws.columns = [{ width: 24 }, { width: 90 }]
  ws.addRow([title]).font = TITLE_FONT
  ws.mergeCells('A1:B1')
  ws.addRow(['报告名称', title])
  ws.addRow(['期间', payload.period.label])
  ws.addRow(['范围', payload.scopeKey])
  ws.addRow(['生成时间', payload.generatedAt])
  ws.addRow(['口径', '管理口径与法定口径分开；缺失不按 0 处理，写「待补」'])
  ws.addRow([
    '数据缺口',
    `缺失 ${payload.gaps.filter((gap) => gap.status === 'MISSING').length} 项，阻断 ${payload.gaps.filter((gap) => gap.status === 'BLOCKING').length} 项，提醒 ${payload.gaps.filter((gap) => gap.status === 'WARNING').length} 项`,
  ])
  ws.addRow(['来源指纹', fingerprint])
  ws.addRow(['说明', '本工作簿由集团财务中台生成，原始数据未修改；对外发送前请先脱敏'])
  for (let row = 2; row <= ws.rowCount; row++) {
    ws.getCell(`A${row}`).font = { bold: true, color: { argb: 'FF4B3621' } }
    ws.getCell(`B${row}`).alignment = { wrapText: true, vertical: 'top' }
  }
}

function buildReportSheet(ws: ExcelJS.Worksheet, payload: ReportPayload<any>, title: string, stats: { rowCount: number }) {
  ws.addRow([title]).font = TITLE_FONT
  ws.mergeCells(1, 1, 1, 8)
  ws.addRow([`期间：${payload.period.label}　范围：${payload.scopeKey}`]).font = { color: { argb: 'FF8C7A68' } }
  ws.addRow([])

  if (payload.reportType === 'PNL') buildPnl(ws, payload, stats)
  else if (payload.reportType === 'CASH_FLOW') buildCashFlow(ws, payload, stats)
  else if (payload.reportType === 'CHANNEL') buildChannel(ws, payload, stats)
  else if (payload.reportType === 'LABOR') buildLabor(ws, payload, stats)
  else if (payload.reportType === 'INTERCOMPANY') buildIntercompany(ws, payload, stats)
  else if (payload.reportType === 'DATA_QUALITY') buildDataQuality(ws, payload, stats)

  ws.views = [{ state: 'frozen', ySplit: 4 }]
}

function buildPnl(ws: ExcelJS.Worksheet, payload: ReportPayload<any>, stats: { rowCount: number }) {
  headerRow(ws, ['项目', '实际', '管理分摊', '待确认', '状态'])
  const writeLine = (line: PnlLine, depth: number) => {
    const row = ws.addRow([
      `${'　'.repeat(depth)}${line.label}`,
      amountOrPending(line.actual.amount),
      amountOrPending(line.allocated.amount),
      amountOrPending(line.pending.amount),
      statusOf(line.actual.status),
    ])
    moneyCells(row, [2, 3, 4])
    if (line.key === 'EBITDA') row.eachCell((cell) => (cell.fill = EBITDA_FILL))
    if (depth === 0) row.getCell(1).font = { bold: true }
    stats.rowCount += 1
    for (const child of line.children || []) writeLine(child, depth + 1)
  }
  for (const line of payload.data.lines as PnlLine[]) writeLine(line, 0)
}

function buildCashFlow(ws: ExcelJS.Worksheet, payload: ReportPayload<any>, stats: { rowCount: number }) {
  headerRow(ws, ['项目', '金额', '状态', '笔数'])
  for (const line of payload.data.lines as CashFlowLine[]) {
    const row = ws.addRow([line.label, amountOrPending(line.amount), statusOf(line.status), line.count])
    moneyCells(row, [2])
    stats.rowCount += 1
  }
  const reconciliation = payload.data.reconciliation
  sectionRow(ws, '账户勾稽', 6)
  headerRow(ws, ['主体', '账号', '期初', '本期净变动', '期末', '差额'])
  for (const account of reconciliation.accounts as any[]) {
    const row = ws.addRow([
      account.entityCode,
      account.accountNo,
      amountOrPending(account.opening),
      amountOrPending(account.netMovement),
      amountOrPending(account.closing),
      amountOrPending(account.diff),
    ])
    moneyCells(row, [3, 4, 5, 6])
  }
}

function buildChannel(ws: ExcelJS.Worksheet, payload: ReportPayload<any>, stats: { rowCount: number }) {
  sectionRow(ws, '渠道净额', 6)
  headerRow(ws, ['渠道', '单数', '金额', '退款', '净额', '门店数'])
  for (const channel of payload.data.channels as any[]) {
    const row = ws.addRow([
      channel.channel,
      channel.orderCount,
      channel.amount,
      channel.refund,
      channel.netAmount,
      channel.storeCount,
    ])
    moneyCells(row, [3, 4, 5])
    stats.rowCount += 1
  }
  sectionRow(ws, '门店明细', 9)
  headerRow(ws, ['主体', '门店', '类目', '渠道', '单数', '金额', '退款', '净额', '状态'])
  for (const store of payload.data.stores as any[]) {
    const row = ws.addRow([
      store.entityCode || '待补',
      store.storeName || '待补',
      store.category,
      store.channel,
      store.orderCount,
      store.amount,
      store.refund,
      store.netAmount,
      statusOf(store.status),
    ])
    moneyCells(row, [6, 7, 8])
    stats.rowCount += 1
  }
  sectionRow(ws, 'R-09 对照（并列展示，不自动相加）', 2)
  headerRow(ws, ['项目', '金额'])
  ws.addRow(['R-09 平台收入', amountOrPending(payload.data.r09.revenue)])
  ws.addRow(['轻疗实收净额', payload.data.totals.netAmount]).getCell(2).numFmt = MONEY_FORMAT
  ws.addRow(['差异', amountOrPending(payload.data.difference)]).getCell(2).numFmt = MONEY_FORMAT
}

function buildLabor(ws: ExcelJS.Worksheet, payload: ReportPayload<any>, stats: { rowCount: number }) {
  sectionRow(ws, '门店汇总（税前为管理劳务成本）', 9)
  headerRow(ws, ['主体', '门店', '疗愈师数', '时长', '加权系数', '计薪', '其他调整', '税前', '代扣个税', '实发'])
  for (const store of payload.data.stores as any[]) {
    const row = ws.addRow([
      store.entityCode || '待补',
      store.storeName,
      store.therapistCount,
      store.duration,
      store.weightedCoefficient ?? '待补',
      store.payAmount,
      store.otherAdjustment,
      store.pretaxAmount,
      store.taxWithheld,
      store.netPay,
    ])
    moneyCells(row, [6, 7, 8, 9, 10])
    stats.rowCount += 1
  }
  sectionRow(ws, '与管理口径对照', 2)
  headerRow(ws, ['项目', '金额'])
  ws.addRow(['总部正式凭证劳务行', amountOrPending(payload.data.gl.laborAmount)])
  ws.addRow(['管理劳务成本与总部差额', amountOrPending(payload.data.glDifference)])
}

function buildIntercompany(ws: ExcelJS.Worksheet, payload: ReportPayload<any>, stats: { rowCount: number }) {
  sectionRow(ws, '主体对与四件套', 7)
  headerRow(ws, ['转出主体', '转入主体', '期间', '金额', '笔数', '单边笔数', '缺件'])
  for (const pair of payload.data.pairs as any[]) {
    const row = ws.addRow([
      pair.fromEntityCode,
      pair.toEntityCode,
      pair.periods.join('、'),
      pair.amount,
      pair.count,
      pair.singleSidedCount,
      pair.evidence.missing.join('、') || '齐备',
    ])
    moneyCells(row, [4])
    stats.rowCount += 1
  }
  sectionRow(ws, '抵销项目（只列已确认与候选，不自动入账）', 6)
  headerRow(ws, ['状态', '期间', '科目', '转出主体', '转入主体', '金额'])
  for (const item of payload.data.eliminations.confirmed as any[]) {
    const row = ws.addRow(['已确认', item.period, item.lineKey, item.fromEntityCode, item.toEntityCode, item.amount])
    moneyCells(row, [6])
  }
  for (const item of payload.data.eliminations.proposed as any[]) {
    const row = ws.addRow(['候选', item.period, item.lineKey, item.fromEntityCode, item.toEntityCode, item.amount])
    moneyCells(row, [6])
  }
}

function buildDataQuality(ws: ExcelJS.Worksheet, payload: ReportPayload<any>, stats: { rowCount: number }) {
  headerRow(ws, ['检查项', '状态', '数量', '金额', '原因', '下钻'])
  for (const item of payload.data.checks as any[]) {
    const row = ws.addRow([
      item.label,
      item.status === 'OK' ? '通过' : item.status === 'WARNING' ? '提醒' : item.status === 'BLOCKING' ? '阻断' : '缺失',
      item.count,
      amountOrPending(item.amount),
      item.reason,
      item.drillPath || '—',
    ])
    moneyCells(row, [4])
    stats.rowCount += 1
  }
}

function buildGaps(ws: ExcelJS.Worksheet, gaps: ReportGap[]) {
  ws.columns = [{ width: 30 }, { width: 26 }, { width: 10 }, { width: 16 }, { width: 10 }, { width: 70 }]
  ws.addRow(['数据缺口']).font = TITLE_FONT
  headerRow(ws, ['缺口编号', '标题', '级别', '金额', '数量', '原因'])
  for (const gap of gaps) {
    const row = ws.addRow([
      gap.key,
      gap.label,
      gap.status === 'WARNING' ? '提醒' : gap.status === 'BLOCKING' ? '阻断' : gap.status === 'MISSING' ? '缺失' : '通过',
      amountOrPending(gap.amount),
      gap.count ?? '',
      gap.reason,
    ])
    moneyCells(row, [4])
  }
}

function buildSources(ws: ExcelJS.Worksheet, payload: ReportPayload<any>) {
  ws.columns = [{ width: 20 }, { width: 34 }, { width: 70 }]
  ws.addRow(['来源索引']).font = TITLE_FONT
  headerRow(ws, ['来源类型', 'ID', '说明'])
  for (const source of payload.sources) {
    ws.addRow([source.type, source.id, source.label])
  }
}

function headerRow(ws: ExcelJS.Worksheet, headers: string[]) {
  const row = ws.addRow(headers)
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.alignment = { vertical: 'middle', horizontal: 'center' }
  })
}

function sectionRow(ws: ExcelJS.Worksheet, title: string, span: number) {
  ws.addRow([])
  const row = ws.addRow([title])
  ws.mergeCells(row.number, 1, row.number, Math.max(span, 1))
  row.getCell(1).fill = SECTION_FILL
  row.getCell(1).font = { bold: true, color: { argb: 'FF1F4E78' } }
}

function moneyCells(row: ExcelJS.Row, columns: number[]) {
  for (const column of columns) {
    const cell = row.getCell(column)
    if (typeof cell.value === 'number') cell.numFmt = MONEY_FORMAT
  }
}

function amountOrPending(value: number | null | undefined): number | string {
  return value === null || value === undefined ? '待补' : value
}

function statusOf(status: string | undefined): string {
  return status ? STATUS_NAMES[status] || status : '待补'
}