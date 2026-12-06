import { get, post } from './request'

export interface ReportQuery {
  period?: string
  entityCode?: string
  storeName?: string
  lineKey?: string
  page?: number
  pageSize?: number
}

export interface ReportPeriod {
  value: string
  months: string[]
  label: string
  from: string
  to: string
}

export type ReportValueStatus = 'ACTUAL' | 'ALLOCATED' | 'PENDING' | 'MISSING'

export interface ReportValue {
  amount: number | null
  status: ReportValueStatus
  source?: string
}

export interface ReportGap {
  key: string
  label: string
  status: 'OK' | 'WARNING' | 'BLOCKING' | 'MISSING'
  amount?: number
  count?: number
  reason: string
}

export interface ReportSourceRef {
  type: string
  id: string
  label: string
}

export interface ReportPayload<T> {
  reportType: string
  period: ReportPeriod
  scopeKey: string
  generatedAt: string
  data: T
  gaps: ReportGap[]
  sources: ReportSourceRef[]
  restricted?: boolean
}

export interface PnlLine {
  key: string
  label: string
  actual: ReportValue
  allocated: ReportValue
  pending: ReportValue
  children?: PnlLine[]
}

export interface PnlDetailItem {
  sourceType: 'VOUCHER' | 'REIMBURSEMENT' | 'QINGLIAO_LABOR'
  documentNo: string
  date: string
  entityCode: string | null
  storeName: string | null
  accountCode?: string
  accountName?: string
  summary: string
  debit?: number
  credit?: number
  reportAmount?: number
  sourceFile: string | null
  importBatchId: string | null
}

export interface PnlDetailResponse {
  lineKey: string
  label: string
  total: number
  page: number
  pageSize: number
  items: PnlDetailItem[]
  restricted?: boolean
}

export interface OverviewKpi {
  key: string
  label: string
  amount: number | null
  status: ReportValueStatus
  unit?: 'PERCENT' | 'COUNT'
}

export interface OverviewData {
  reportType: string
  period: ReportPeriod
  generatedAt: string
  kpis: OverviewKpi[]
  cash: { opening: number | null; netMovement: number | null; closing: number | null; diff: number | null }
  labor: { pretaxAmount: number; glDifference: number | null } | null
  quality: {
    summary: { ok: number; warning: number; blocking: number; missing: number }
    gaps: ReportGap[]
  }
  gaps: ReportGap[]
  restricted?: boolean
}

export interface CashFlowLine {
  key: string
  label: string
  amount: number | null
  status: ReportValueStatus
  count: number
}

export interface CashFlowAccount {
  entityCode: string
  accountNo: string
  opening: number | null
  inflow: number
  outflow: number
  closing: number | null
  netMovement: number
  diff: number | null
}

export interface CashFlowPendingTxn {
  id: string
  entityCode: string
  storeName: string | null
  accountNo: string
  txnDate: string
  direction: string
  amount: number
  counterpartyName: string
  memo: string | null
  serialNo: string
  suggestedCategory: string
  suggestedSubcategory: string | null
  ruleCode: string
}

export interface CashFlowData {
  lines: CashFlowLine[]
  reconciliation: {
    opening: number | null
    netMovement: number | null
    closing: number | null
    diff: number | null
    accounts: CashFlowAccount[]
  }
  bySubcategory: Array<{ category: string; subcategory: string; amount: number; count: number }>
  pendingClassifications: CashFlowPendingTxn[]
}

export interface ChannelData {
  channels: Array<{
    channel: string
    orderCount: number
    amount: number
    refund: number
    netAmount: number
    storeCount: number
    status: ReportValueStatus
  }>
  stores: Array<{
    entityCode: string | null
    storeName: string | null
    category: string
    channel: string
    orderCount: number
    amount: number
    refund: number
    netAmount: number
    status: ReportValueStatus
  }>
  totals: { orderCount: number; amount: number; refund: number; netAmount: number }
  r09: { revenue: number | null; voucherCount: number; status: ReportValueStatus }
  difference: number | null
}

export interface LaborData {
  stores: Array<{
    entityCode: string | null
    storeName: string
    therapistCount: number
    duration: number
    weightedCoefficient: number | null
    payAmount?: number
    otherAdjustment?: number
    pretaxAmount?: number
    taxWithheld?: number
    netPay?: number
  }>
  therapists: Array<{
    storeName: string
    therapist: string
    duration: number
    coefficient: number
    payAmount?: number
    pretaxAmount?: number
    taxWithheld?: number
    netPay?: number
    importBatchId: string
  }>
  totals: {
    duration: number
    payAmount?: number
    otherAdjustment?: number
    pretaxAmount?: number
    taxWithheld?: number
    netPay?: number
  }
  gl: { laborAmount: number | null; voucherCount: number } | null
  glDifference: number | null
}

export interface IntercompanyData {
  pairs: Array<{
    fromEntityCode: string
    toEntityCode: string
    periods: string[]
    amount: number
    count: number
    singleSidedCount: number
    evidence: {
      contract: boolean | null
      pricing: boolean | null
      service: boolean | null
      invoice: boolean | null
      missing: string[]
    }
  }>
  eliminations: {
    confirmed: Array<{
      id: string
      period: string
      lineKey: string
      fromEntityCode: string
      toEntityCode: string
      amount: number
      note: string | null
    }>
    proposed: Array<{
      id: string
      period: string
      lineKey: string
      fromEntityCode: string
      toEntityCode: string
      amount: number
      note: string | null
    }>
  }
  relatedInvoices: Array<{
    id: string
    yearMonth: string
    invoiceNo: string
    sellerName: string
    buyerName: string
    total: number
    isPositive: boolean
  }>
  candidates: Array<{
    voucherId: string
    voucherNo: string
    entityCode: string
    period: string
    lineNo: number
    accountCode: string
    accountName: string
    amount: number
  }>
}

export interface DataQualityData {
  checks: Array<{
    key: string
    label: string
    status: 'OK' | 'WARNING' | 'BLOCKING' | 'MISSING'
    count: number
    amount: number | null
    reason: string
    drillPath: string | null
  }>
  summary: { ok: number; warning: number; blocking: number; missing: number }
}

export type ManagementDashboardSnapshot = Record<string, unknown>

export interface ExportResult {
  fileName: string
  fileHash: string
  base64: string
  rowCount: number
  snapshotId: string
  exportId: string
}

export interface ExportRecord {
  id: string
  snapshotId: string | null
  reportType: string
  period: string
  scopeKey: string
  fileName: string
  fileHash: string
  rowCount: number
  exportedBy: string
  exportedAt: string
  snapshot: {
    id: string
    status: string
    sourceFingerprint: string
    createdAt: string
  } | null
}

export const financeReportingApi = {
  overview: (query: ReportQuery) => get<OverviewData>('/finance/reports/overview', query),
  managementDashboard: () => get<ManagementDashboardSnapshot>('/finance/reports/management-dashboard'),
  managementDashboardScript: () => get<string>('/finance/reports/management-dashboard/app.js'),
  pnl: (query: ReportQuery) => get<ReportPayload<{
    entityCode: string | null
    lines: PnlLine[]
    pending: { receipts: number; orders: number; byChannel: Array<{ channel: string; netAmount: number; orderCount: number }> }
    effectiveLabor?: number
    laborGlDiff?: number
    bridges?: Record<string, unknown>
  }>>('/finance/reports/pnl', query),
  pnlDetail: (query: ReportQuery) => get<PnlDetailResponse>('/finance/reports/pnl/detail', query),
  cashFlow: (query: ReportQuery) => get<ReportPayload<CashFlowData>>('/finance/reports/cash-flow', query),
  channel: (query: ReportQuery) => get<ReportPayload<ChannelData>>('/finance/reports/channel', query),
  labor: (query: ReportQuery) => get<ReportPayload<LaborData>>('/finance/reports/labor', query),
  intercompany: (query: ReportQuery) => get<ReportPayload<IntercompanyData>>('/finance/reports/intercompany', query),
  dataQuality: (query: ReportQuery) => get<ReportPayload<DataQualityData>>('/finance/reports/data-quality', query),
  classifyCashFlow: (data: { bankTxnId: string; category: string; subcategory?: string; note?: string }) =>
    post('/finance/reports/cash-flow/classify', data),
  confirmIntercompany: (data: { id: string; action: 'CONFIRM' | 'REJECT'; note?: string }) =>
    post('/finance/reports/intercompany/confirm', data),
  export: (data: { reportType: string; period: string; scopeKey: string; entityCode?: string }) =>
    post<ExportResult>('/finance/reports/export', data),
  exports: (query: { page?: number; pageSize?: number }) =>
    get<{ total: number; page: number; pageSize: number; items: ExportRecord[] }>('/finance/reports/exports', query),
  reDownload: (id: string) =>
    get<ExportResult & { hashMatches: boolean; snapshotStatus: string }>(`/finance/reports/exports/${id}/download`),
}