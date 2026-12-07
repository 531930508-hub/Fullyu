import ExcelJS from 'exceljs'
import { createHash } from 'crypto'
import {
  cellDate,
  cellNumber,
  cellText,
  headerMap,
  isBlankRow,
  ParseResult,
  ParsedRow,
  requireHeaders,
  round2,
  WorkbookFormatError,
} from './workbook'

export interface MgmtCostLineRow {
  kind: 'COST'
  dedupeKey: string
  period: string
  lineDate: Date | null
  entityCode: string
  storeName: string
  l1Key: string
  l1Name: string
  l2Key: string
  l2Name: string
  party: string | null
  summary: string | null
  amountA: number
  amountB: number
  source: string | null
  invoiceStatus: string | null
  invoiceNo: string | null
  note: string | null
  sourceRef: string | null
  sourceFile: string
  sourceSheet: string
  sourceRow: number
}

export interface MgmtDepreciationRow {
  kind: 'DEPRECIATION'
  dedupeKey: string
  period: string
  entityCode: string
  storeName: string
  assetName: string
  category: string
  l2Key: string
  firstPaymentDate: Date | null
  lastPaymentDate: Date | null
  originalValue: number
  monthlyAmount: number
  currentAmountA: number
  currentAmountB: number
  accumulatedAmount: number
  netValue: number
  note: string | null
  sourceFile: string
  sourceSheet: string
  sourceRow: number
}

export interface MgmtDepreciationMonthRow {
  kind: 'DEPRECIATION_MONTH'
  dedupeKey: string
  period: string
  amountA: number
  amountB: number | null
  note: string | null
  sourceFile: string
  sourceSheet: string
  sourceRow: number
}

export interface MgmtRentRow {
  kind: 'RENT'
  dedupeKey: string
  period: string
  entityCode: string
  storeName: string
  revenueInclTax: number
  guaranteedRent: number
  percentageRent: number
  contractRent: number
  propertyFee: number
  contractTotal: number
  paidRentProperty: number
  difference: number
  statedUtilities: number
  note: string | null
  sourceFile: string
  sourceSheet: string
  sourceRow: number
}

export interface MgmtHqFeeRow {
  kind: 'HQ_FEE'
  dedupeKey: string
  period: string
  entityCode: string
  storeName: string
  revenueInclTax: number
  feeNet: number
  vatAmount: number
  invoiceInclTax: number
  sourceFile: string
  sourceSheet: string
  sourceRow: number
}

export interface MgmtMonthlyPnlRow {
  kind: 'MONTHLY'
  dedupeKey: string
  period: string
  entityCode: string
  storeName: string
  revenue: number
  laborCost: number
  rentProperty: number
  dormitory: number
  meals: number
  laundry: number
  consumables: number
  meituanPromotion: number
  meituanTechFee: number
  teamBuilding: number
  directCostSubtotal: number
  storeContributionExFee: number
  managementFee: number
  storeContributionIncFee: number
  sourceFile: string
  sourceSheet: string
  sourceRow: number
}

export interface MgmtMonthlyRevenueRow {
  kind: 'MONTHLY_REVENUE'
  dedupeKey: string
  period: string
  revenueInclTax: number
  sourceFile: string
  sourceSheet: string
  sourceRow: number
}

export type MgmtPackRow =
  | MgmtCostLineRow
  | MgmtDepreciationRow
  | MgmtDepreciationMonthRow
  | MgmtRentRow
  | MgmtHqFeeRow
  | MgmtMonthlyPnlRow
  | MgmtMonthlyRevenueRow

const ENTITY_CODES = new Set(['FY', 'SJ', 'FU', 'SX', 'YJ', 'XF', 'FM', 'BJ'])
const PERIOD_PATTERN = /^(\d{4}-(0[1-9]|1[0-2])(~\d{2}|~\d{4}-(0[1-9]|1[0-2]))?|全期)$/
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

const SHEET_META = '00-说明'
const SHEET_COST = '01-成本明细'
const SHEET_DEPRECIATION = '02-折旧资产'
const SHEET_DEPRECIATION_MONTH = '03-折旧月度'
const SHEET_RENT = '04-房租分摊'
const SHEET_HQ_FEE = '05-管理费'
const SHEET_MONTHLY = '06-月度损益'
const SHEET_MONTHLY_REVENUE = '07-月度收入'

const COST_HEADERS = [
  '期间',
  '日期',
  '主体码',
  '门店',
  '一级编码',
  '一级名称',
  '二级编码',
  '二级名称',
  '对方/供应商',
  '摘要',
  '金额A',
  '金额B',
  '来源',
  '发票状态',
  '发票号',
  '说明',
  '依据',
]
const DEPRECIATION_HEADERS = [
  '期间',
  '主体码',
  '门店',
  '资产名称',
  '类别',
  '二级编码',
  '首笔付款',
  '末笔付款',
  '原值',
  '月摊额',
  '本期摊销A',
  '本期摊销B',
  '累计摊销',
  '期末净值',
  '说明',
]
const DEPRECIATION_MONTH_HEADERS = ['期间', '折旧摊销A', '折旧摊销B', '说明']
const RENT_HEADERS = [
  '期间',
  '主体码',
  '门店',
  '确认收入含税',
  '保底',
  '12%提成',
  '合同租金取高',
  '物业费',
  '合同合计',
  '实付租金物业',
  '差异',
  '明示水电',
  '说明',
]
const HQ_FEE_HEADERS = ['期间', '主体码', '门店', '确认收入含税', '管理费净额', '增值税', '发票含税']
const MONTHLY_HEADERS = [
  '期间',
  '主体码',
  '门店',
  '确认收入',
  '疗愈师人工',
  '房租物业',
  '宿舍费',
  '员工餐费',
  '洗涤费',
  '耗材',
  '美团推广',
  '美团技术服务费',
  '团建福利',
  '直接成本小计',
  '门店贡献不含管理费',
  '管理费',
  '门店贡献含管理费',
]
const MONTHLY_REVENUE_HEADERS = ['期间', '确认收入合计（含税）']

function dedupeKey(fileHash: string, sheet: string, rowNumber: number): string {
  return createHash('sha256').update(`${fileHash}|${sheet}|${rowNumber}`).digest('hex')
}

function optionalNumber(row: ExcelJS.Row, map: Map<string, number>, key: string): number | null {
  const col = map.get(key)
  return col ? cellNumber(row, col) : null
}

function requiredNumber(
  row: ExcelJS.Row,
  map: Map<string, number>,
  key: string,
  context: string,
  errors: { rowNumber: number; message: string }[],
  rowNumber: number,
): number | null {
  const value = optionalNumber(row, map, key)
  if (value == null) {
    errors.push({ rowNumber, message: `${context} ${key} 为空或无法识别` })
  }
  return value
}

function optionalString(row: ExcelJS.Row, map: Map<string, number>, key: string): string | null {
  const col = map.get(key)
  if (!col) return null
  const value = cellText(row, col)
  return value || null
}

function requirePeriod(
  value: string,
  rowNumber: number,
  errors: { rowNumber: number; message: string }[],
  context: string,
): string | null {
  if (!PERIOD_PATTERN.test(value)) {
    errors.push({ rowNumber, message: `${context}期间应为 YYYY-MM / YYYY-MM~MM / 全期：${value || '空'}` })
    return null
  }
  return value
}

function requireMonth(
  value: string,
  rowNumber: number,
  errors: { rowNumber: number; message: string }[],
  context: string,
): string | null {
  if (!MONTH_PATTERN.test(value)) {
    errors.push({ rowNumber, message: `${context}期间应为 YYYY-MM：${value || '空'}` })
    return null
  }
  return value
}

function requireEntity(
  value: string,
  rowNumber: number,
  errors: { rowNumber: number; message: string }[],
  context: string,
): string | null {
  if (!ENTITY_CODES.has(value)) {
    errors.push({ rowNumber, message: `${context}主体码无法识别：${value || '空'}` })
    return null
  }
  return value
}

function readMeta(wb: ExcelJS.Workbook): Record<string, unknown> {
  const meta: Record<string, unknown> = {}
  const ws = wb.getWorksheet(SHEET_META)
  if (!ws) return meta
  const expected: Record<string, number> = {}
  for (let r = 1; r <= ws.rowCount; r++) {
    const key = cellText(ws.getRow(r), 1)
    const value = cellText(ws.getRow(r), 2)
    if (!key || !value) continue
    if (key === '数据集' || key === '版本' || key === '期间') {
      meta[key] = value
    } else {
      const amount = cellNumber(ws.getRow(r), 2)
      if (amount != null) expected[key] = amount
    }
  }
  if (Object.keys(expected).length) meta.expected = expected
  return meta
}

export function parseMgmtPackWorkbook(
  wb: ExcelJS.Workbook,
  fileName: string,
  fileHash: string,
): ParseResult<MgmtPackRow> {
  const rows: ParsedRow<MgmtPackRow>[] = []
  const errors: { rowNumber: number; message: string }[] = []

  const costWs = wb.getWorksheet(SHEET_COST)
  if (!costWs) throw new WorkbookFormatError(`管理口径数据集缺少「${SHEET_COST}」工作表`)
  const costHeaders = headerMap(costWs, 1)
  requireHeaders(costHeaders, COST_HEADERS, SHEET_COST)
  for (let r = 2; r <= costWs.rowCount; r++) {
    if (isBlankRow(costWs, r, costHeaders)) continue
    const row = costWs.getRow(r)
    const period = requirePeriod(cellText(row, costHeaders.get('期间')!), r, errors, '成本明细')
    const entityCode = requireEntity(cellText(row, costHeaders.get('主体码')!), r, errors, '成本明细')
    const storeName = cellText(row, costHeaders.get('门店')!)
    const l1Key = cellText(row, costHeaders.get('一级编码')!)
    const l2Key = cellText(row, costHeaders.get('二级编码')!)
    const amountA = requiredNumber(row, costHeaders, '金额A', '成本明细', errors, r)
    if (!period || !entityCode) continue
    if (!storeName || !l1Key || !l2Key) {
      errors.push({ rowNumber: r, message: '成本明细门店/一级编码/二级编码不能为空' })
      continue
    }
    if (amountA == null) continue
    const amountB = optionalNumber(row, costHeaders, '金额B') ?? amountA
    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        kind: 'COST',
        dedupeKey: dedupeKey(fileHash, SHEET_COST, r),
        period,
        lineDate: cellDate(row, costHeaders.get('日期')!),
        entityCode,
        storeName,
        l1Key,
        l1Name: cellText(row, costHeaders.get('一级名称')!),
        l2Key,
        l2Name: cellText(row, costHeaders.get('二级名称')!),
        party: optionalString(row, costHeaders, '对方/供应商'),
        summary: optionalString(row, costHeaders, '摘要'),
        amountA,
        amountB,
        source: optionalString(row, costHeaders, '来源'),
        invoiceStatus: optionalString(row, costHeaders, '发票状态'),
        invoiceNo: optionalString(row, costHeaders, '发票号'),
        note: optionalString(row, costHeaders, '说明'),
        sourceRef: optionalString(row, costHeaders, '依据'),
        sourceFile: fileName,
        sourceSheet: SHEET_COST,
        sourceRow: r,
      },
    })
  }

  const depWs = wb.getWorksheet(SHEET_DEPRECIATION)
  if (!depWs) throw new WorkbookFormatError(`管理口径数据集缺少「${SHEET_DEPRECIATION}」工作表`)
  const depHeaders = headerMap(depWs, 1)
  requireHeaders(depHeaders, DEPRECIATION_HEADERS, SHEET_DEPRECIATION)
  for (let r = 2; r <= depWs.rowCount; r++) {
    if (isBlankRow(depWs, r, depHeaders)) continue
    const row = depWs.getRow(r)
    const period = requirePeriod(cellText(row, depHeaders.get('期间')!), r, errors, '折旧资产')
    const entityCode = requireEntity(cellText(row, depHeaders.get('主体码')!), r, errors, '折旧资产')
    const assetName = cellText(row, depHeaders.get('资产名称')!)
    const l2Key = cellText(row, depHeaders.get('二级编码')!)
    const amountA = requiredNumber(row, depHeaders, '本期摊销A', '折旧资产', errors, r)
    if (!period || !entityCode) continue
    if (!assetName || !l2Key) {
      errors.push({ rowNumber: r, message: '折旧资产资产名称/二级编码不能为空' })
      continue
    }
    if (amountA == null) continue
    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        kind: 'DEPRECIATION',
        dedupeKey: dedupeKey(fileHash, SHEET_DEPRECIATION, r),
        period,
        entityCode,
        storeName: cellText(row, depHeaders.get('门店')!) || '总部',
        assetName,
        category: cellText(row, depHeaders.get('类别')!),
        l2Key,
        firstPaymentDate: cellDate(row, depHeaders.get('首笔付款')!),
        lastPaymentDate: cellDate(row, depHeaders.get('末笔付款')!),
        originalValue: optionalNumber(row, depHeaders, '原值') ?? 0,
        monthlyAmount: optionalNumber(row, depHeaders, '月摊额') ?? 0,
        currentAmountA: amountA,
        currentAmountB: optionalNumber(row, depHeaders, '本期摊销B') ?? 0,
        accumulatedAmount: optionalNumber(row, depHeaders, '累计摊销') ?? 0,
        netValue: optionalNumber(row, depHeaders, '期末净值') ?? 0,
        note: optionalString(row, depHeaders, '说明'),
        sourceFile: fileName,
        sourceSheet: SHEET_DEPRECIATION,
        sourceRow: r,
      },
    })
  }

  const depMonthWs = wb.getWorksheet(SHEET_DEPRECIATION_MONTH)
  if (!depMonthWs) throw new WorkbookFormatError(`管理口径数据集缺少「${SHEET_DEPRECIATION_MONTH}」工作表`)
  const depMonthHeaders = headerMap(depMonthWs, 1)
  requireHeaders(depMonthHeaders, DEPRECIATION_MONTH_HEADERS, SHEET_DEPRECIATION_MONTH)
  for (let r = 2; r <= depMonthWs.rowCount; r++) {
    if (isBlankRow(depMonthWs, r, depMonthHeaders)) continue
    const row = depMonthWs.getRow(r)
    const period = requireMonth(cellText(row, depMonthHeaders.get('期间')!), r, errors, '折旧月度')
    const amountA = requiredNumber(row, depMonthHeaders, '折旧摊销A', '折旧月度', errors, r)
    if (!period || amountA == null) continue
    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        kind: 'DEPRECIATION_MONTH',
        dedupeKey: dedupeKey(fileHash, SHEET_DEPRECIATION_MONTH, r),
        period,
        amountA,
        amountB: optionalNumber(row, depMonthHeaders, '折旧摊销B'),
        note: optionalString(row, depMonthHeaders, '说明'),
        sourceFile: fileName,
        sourceSheet: SHEET_DEPRECIATION_MONTH,
        sourceRow: r,
      },
    })
  }

  const rentWs = wb.getWorksheet(SHEET_RENT)
  if (!rentWs) throw new WorkbookFormatError(`管理口径数据集缺少「${SHEET_RENT}」工作表`)
  const rentHeaders = headerMap(rentWs, 1)
  requireHeaders(rentHeaders, RENT_HEADERS, SHEET_RENT)
  for (let r = 2; r <= rentWs.rowCount; r++) {
    if (isBlankRow(rentWs, r, rentHeaders)) continue
    const row = rentWs.getRow(r)
    const period = requireMonth(cellText(row, rentHeaders.get('期间')!), r, errors, '房租分摊')
    const entityCode = requireEntity(cellText(row, rentHeaders.get('主体码')!), r, errors, '房租分摊')
    const storeName = cellText(row, rentHeaders.get('门店')!)
    if (!period || !entityCode) continue
    if (!storeName) {
      errors.push({ rowNumber: r, message: '房租分摊门店不能为空' })
      continue
    }
    const values = {
      revenueInclTax: optionalNumber(row, rentHeaders, '确认收入含税') ?? 0,
      guaranteedRent: optionalNumber(row, rentHeaders, '保底') ?? 0,
      percentageRent: optionalNumber(row, rentHeaders, '12%提成') ?? 0,
      contractRent: optionalNumber(row, rentHeaders, '合同租金取高') ?? 0,
      propertyFee: optionalNumber(row, rentHeaders, '物业费') ?? 0,
      contractTotal: optionalNumber(row, rentHeaders, '合同合计') ?? 0,
      paidRentProperty: optionalNumber(row, rentHeaders, '实付租金物业') ?? 0,
      difference: optionalNumber(row, rentHeaders, '差异') ?? 0,
      statedUtilities: optionalNumber(row, rentHeaders, '明示水电') ?? 0,
    }
    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        kind: 'RENT',
        dedupeKey: dedupeKey(fileHash, SHEET_RENT, r),
        period,
        entityCode,
        storeName,
        ...values,
        note: optionalString(row, rentHeaders, '说明'),
        sourceFile: fileName,
        sourceSheet: SHEET_RENT,
        sourceRow: r,
      },
    })
  }

  const feeWs = wb.getWorksheet(SHEET_HQ_FEE)
  if (!feeWs) throw new WorkbookFormatError(`管理口径数据集缺少「${SHEET_HQ_FEE}」工作表`)
  const feeHeaders = headerMap(feeWs, 1)
  requireHeaders(feeHeaders, HQ_FEE_HEADERS, SHEET_HQ_FEE)
  for (let r = 2; r <= feeWs.rowCount; r++) {
    if (isBlankRow(feeWs, r, feeHeaders)) continue
    const row = feeWs.getRow(r)
    const period = requireMonth(cellText(row, feeHeaders.get('期间')!), r, errors, '管理费')
    const entityCode = requireEntity(cellText(row, feeHeaders.get('主体码')!), r, errors, '管理费')
    const storeName = cellText(row, feeHeaders.get('门店')!)
    const revenue = requiredNumber(row, feeHeaders, '确认收入含税', '管理费', errors, r)
    if (!period || !entityCode) continue
    if (!storeName) {
      errors.push({ rowNumber: r, message: '管理费门店不能为空' })
      continue
    }
    if (revenue == null) continue
    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        kind: 'HQ_FEE',
        dedupeKey: dedupeKey(fileHash, SHEET_HQ_FEE, r),
        period,
        entityCode,
        storeName,
        revenueInclTax: revenue,
        feeNet: optionalNumber(row, feeHeaders, '管理费净额') ?? 0,
        vatAmount: optionalNumber(row, feeHeaders, '增值税') ?? 0,
        invoiceInclTax: optionalNumber(row, feeHeaders, '发票含税') ?? 0,
        sourceFile: fileName,
        sourceSheet: SHEET_HQ_FEE,
        sourceRow: r,
      },
    })
  }

  const monthlyWs = wb.getWorksheet(SHEET_MONTHLY)
  if (!monthlyWs) throw new WorkbookFormatError(`管理口径数据集缺少「${SHEET_MONTHLY}」工作表`)
  const monthlyHeaders = headerMap(monthlyWs, 1)
  requireHeaders(monthlyHeaders, MONTHLY_HEADERS, SHEET_MONTHLY)
  for (let r = 2; r <= monthlyWs.rowCount; r++) {
    if (isBlankRow(monthlyWs, r, monthlyHeaders)) continue
    const row = monthlyWs.getRow(r)
    const period = requireMonth(cellText(row, monthlyHeaders.get('期间')!), r, errors, '月度损益')
    const entityCode = requireEntity(cellText(row, monthlyHeaders.get('主体码')!), r, errors, '月度损益')
    const storeName = cellText(row, monthlyHeaders.get('门店')!)
    const revenue = requiredNumber(row, monthlyHeaders, '确认收入', '月度损益', errors, r)
    if (!period || !entityCode) continue
    if (!storeName) {
      errors.push({ rowNumber: r, message: '月度损益门店不能为空' })
      continue
    }
    if (revenue == null) continue
    const n = (key: string) => optionalNumber(row, monthlyHeaders, key) ?? 0
    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        kind: 'MONTHLY',
        dedupeKey: dedupeKey(fileHash, SHEET_MONTHLY, r),
        period,
        entityCode,
        storeName,
        revenue,
        laborCost: n('疗愈师人工'),
        rentProperty: n('房租物业'),
        dormitory: n('宿舍费'),
        meals: n('员工餐费'),
        laundry: n('洗涤费'),
        consumables: n('耗材'),
        meituanPromotion: n('美团推广'),
        meituanTechFee: n('美团技术服务费'),
        teamBuilding: n('团建福利'),
        directCostSubtotal: n('直接成本小计'),
        storeContributionExFee: n('门店贡献不含管理费'),
        managementFee: n('管理费'),
        storeContributionIncFee: n('门店贡献含管理费'),
        sourceFile: fileName,
        sourceSheet: SHEET_MONTHLY,
        sourceRow: r,
      },
    })
  }

  const revenueWs = wb.getWorksheet(SHEET_MONTHLY_REVENUE)
  if (!revenueWs) throw new WorkbookFormatError(`管理口径数据集缺少「${SHEET_MONTHLY_REVENUE}」工作表`)
  const revenueHeaders = headerMap(revenueWs, 1)
  requireHeaders(revenueHeaders, MONTHLY_REVENUE_HEADERS, SHEET_MONTHLY_REVENUE)
  for (let r = 2; r <= revenueWs.rowCount; r++) {
    if (isBlankRow(revenueWs, r, revenueHeaders)) continue
    const row = revenueWs.getRow(r)
    const period = requireMonth(cellText(row, revenueHeaders.get('期间')!), r, errors, '月度收入')
    const revenueInclTax = requiredNumber(row, revenueHeaders, '确认收入合计（含税）', '月度收入', errors, r)
    if (!period || revenueInclTax == null) continue
    rows.push({
      rowNumber: r,
      warnings: [],
      data: {
        kind: 'MONTHLY_REVENUE',
        dedupeKey: dedupeKey(fileHash, SHEET_MONTHLY_REVENUE, r),
        period,
        revenueInclTax,
        sourceFile: fileName,
        sourceSheet: SHEET_MONTHLY_REVENUE,
        sourceRow: r,
      },
    })
  }

  return { rows, errors, meta: readMeta(wb) }
}

export function summarizeMgmtPackRows(rows: ParsedRow<MgmtPackRow>[]) {
  const summary = {
    costLines: 0,
    costAmountA: 0,
    costAmountB: 0,
    depreciationAssets: 0,
    depreciationAmountA: 0,
    depreciationAmountB: 0,
    depreciationMonths: 0,
    rentRows: 0,
    hqFeeRows: 0,
    monthlyRows: 0,
    monthlyRevenueRows: 0,
    monthlyRevenueTotal: 0,
  }
  for (const row of rows) {
    const data = row.data
    switch (data.kind) {
      case 'COST':
        summary.costLines += 1
        summary.costAmountA = round2(summary.costAmountA + data.amountA)
        summary.costAmountB = round2(summary.costAmountB + data.amountB)
        break
      case 'DEPRECIATION':
        summary.depreciationAssets += 1
        summary.depreciationAmountA = round2(summary.depreciationAmountA + data.currentAmountA)
        summary.depreciationAmountB = round2(summary.depreciationAmountB + data.currentAmountB)
        break
      case 'DEPRECIATION_MONTH':
        summary.depreciationMonths += 1
        break
      case 'RENT':
        summary.rentRows += 1
        break
      case 'HQ_FEE':
        summary.hqFeeRows += 1
        break
      case 'MONTHLY':
        summary.monthlyRows += 1
        break
      case 'MONTHLY_REVENUE':
        summary.monthlyRevenueRows += 1
        summary.monthlyRevenueTotal = round2(summary.monthlyRevenueTotal + data.revenueInclTax)
        break
    }
  }
  return summary
}