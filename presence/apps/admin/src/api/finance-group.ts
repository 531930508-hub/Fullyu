import { get, post, del, request } from './request'

export interface Paged<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface FgEntity {
  code: string
  name: string
  taxNo?: string | null
  type?: string | null
  active: boolean
}

export interface FgStore {
  id: string
  entityCode: string
  name: string
}

export interface FgAccount {
  code: string
  name: string
  level: number
  isDetail: boolean
  direction: string
  category: string
}

export interface FgSupplier {
  id: string
  name: string
  normalizedName: string
  type: string
  isRelatedParty: boolean
  contractStatus: string
  settlementMode?: 'OTHER' | 'PER_ORDER' | 'MONTHLY'
  settlementDay?: number | null
  billingCycle?: string | null
  defaultExpenseNature?: 'UNKNOWN' | 'EXPENSE' | 'COST' | null
  note?: string | null
  paymentCount?: number
  paymentTotal?: number
  lastPaymentAt?: string | null
  invoiceCount?: number
  invoiceTotal?: number
}

export interface FgEmployee {
  id: string
  name: string
  username: string
  phoneMasked?: string | null
}

export interface MonthlySupplierRow {
  supplierId: string
  supplierName: string
  settlementMode: string
  settlementDay?: number | null
  billingCycle?: string | null
  detailCount: number
  detailTotal: number
  invoiceCount: number
  invoiceTotal: number
  bankPaidCount: number
  bankPaid: number
  payeeCount: number
  payeeTotal: number
  detailDiff: number
  invoiceDiff: number
  lastDetailDate?: string | null
}

export interface MonthlyOverview {
  period: string
  items: MonthlySupplierRow[]
  summary: {
    detailTotal: number
    invoiceTotal: number
    bankPaid: number
    payeeTotal: number
    detailDiff: number
    invoiceDiff: number
  }
}

export interface FgMonthlyDetail {
  id: string
  supplierId?: string | null
  supplierName: string
  entityCode?: string | null
  period: string
  businessLine?: string | null
  detailNo: string
  detailDate: string
  amount: number
  taxAmount?: number | null
  category?: string | null
  userRef?: string | null
  storeName?: string | null
  remark?: string | null
  sourceFile: string
  sourceRow: number
}

export interface BankTxn {
  id: string
  entityCode: string
  entityName: string
  storeName?: string | null
  accountNo: string
  txnDate: string
  txnTime?: string | null
  direction: 'IN' | 'OUT'
  amount: number
  balance?: number | null
  counterpartyName: string
  counterpartyAccount?: string | null
  counterpartyBank?: string | null
  txnType?: string | null
  memo?: string | null
  serialNo: string
  matchStatus: string
  matchedAmount: number
  supplierId?: string | null
  supplier?: { id: string; name: string; type: string } | null
  category?: string | null
}

export interface BankListResult extends Paged<BankTxn> {
  summary: { inflow: number; outflow: number; balance: number }
}

export interface Reimbursement {
  id: string
  sourceTable: string
  sourceNo: string
  date: string
  month: string
  item: string
  handler?: string | null
  statusRaw: string
  payerName?: string | null
  payerCode?: string | null
  expenseEntityName?: string | null
  expenseEntityCode?: string | null
  attributionEntityCode?: string | null
  attributionBasis?: string | null
  amountOriginal: number
  amountAbs: number
  direction: string
  invoiceNo?: string | null
  sellerName?: string | null
  invoiceDate?: string | null
  bankAmount?: number | null
  bankTime?: string | null
  bankCounterparty?: string | null
  remark?: string | null
  dataFlag?: string | null
  account: { code: string; name: string; keyword?: string | null; confidence?: number | null; overridden: boolean }
  paymentStatus: string
  invoiceStatus: string
  matchStatus: string
  matchedAmount: number
  voucherStatus: string
  origin: 'IMPORT' | 'MANUAL'
  payeeType: 'UNKNOWN' | 'EMPLOYEE' | 'SUPPLIER'
  payeeUserId?: string | null
  payeeName?: string | null
  payeeSupplierId?: string | null
  expenseNature: 'UNKNOWN' | 'EXPENSE' | 'COST'
  advanceName: string
}

export interface ReimbursementDetail extends Reimbursement {
  raw: any
  bankCandidates: BankTxn[]
  invoiceCandidates: FgInvoice[]
  matchItems: MatchItem[]
  settlement?: { id: string; date: string; amount: number; bankSerialNo?: string | null } | null
}

export interface ReimbursementEmployeeGroup {
  name: string
  count: number
  amount: number
  missingInvoice: number
  payerCodes: string[]
  payerNames: string[]
  oldestDate: string | null
  latestDate: string | null
}

export interface ReimbursementEmployeeSummary {
  totalCount: number
  totalAmount: number
  missingInvoice: number
  employeeCount: number
  employees: ReimbursementEmployeeGroup[]
}

export interface ReimbursementSettleCandidate {
  id: string
  sourceTable: string
  sourceNo: string
  date: string
  month: string
  item: string
  advanceName: string
  attributionEntityCode?: string | null
  payerCode?: string | null
  payerName?: string | null
  amountAbs: number
  paymentStatus: string
  invoiceStatus: string
  invoiceNo?: string | null
}

export interface ReimbursementSettlementBatch {
  id: string
  date: string
  month: string
  payerCode?: string | null
  payerName?: string | null
  payeeUserId?: string | null
  payeeName: string
  amount: number
  bankSerialNo?: string | null
  remark?: string | null
  createdBy: string
  createdAt: string
  items: Array<{
    id: string
    reimbursementId: string
    amount: number
    reimbursement: {
      id: string
      sourceTable: string
      sourceNo: string
      date: string
      month: string
      item: string
      amountAbs: number
      invoiceStatus: string
    } | null
  }>
}

export interface FgInvoice {
  id: string
  kind: 'INPUT' | 'OUTPUT'
  entityCode: string
  entityName: string
  yearMonth: string
  invoiceDate: string
  invoiceNo: string
  sellerName: string
  buyerName: string
  amount: number
  tax: number
  total: number
  taxRate?: number | null
  isPositive: boolean
  relatedParty: boolean
  matchStatus: string
  matchedAmount: number
}

export interface MatchObjectSummary {
  type: string
  id: string
  date: string | null
  amount: number
  remaining: number
  title: string
  subtitle: string
  meta: Record<string, any>
}

export interface MatchItem {
  id: string
  batchId: string
  leftType: string
  leftId: string
  rightType: string
  rightId: string
  amount: number
  note?: string | null
  left?: MatchObjectSummary | null
  right?: MatchObjectSummary | null
}

export interface MatchBatch {
  id: string
  type: string
  status: string
  confidence?: number | null
  note?: string | null
  createdBy: string
  confirmedBy?: string | null
  confirmedAt?: string | null
  createdAt: string
  items: MatchItem[]
}

export interface MatchCandidate extends MatchObjectSummary {
  score: number
  reasons: string[]
  suggestedAmount: number
}

export interface MatchListResult extends Paged<MatchBatch> {
  summary: Array<{ type: string; status: string; count: number }>
}

export interface AutoMatchRuleStat {
  code: string
  name: string
  auto: number
  suggested: number
  autoItems: number
  suggestedItems: number
  skipped: number
  samples: Array<Record<string, any>>
}

export interface AutoMatchResult {
  dryRun: boolean
  durationMs: number
  cleanedSuggestions: number
  totals: {
    autoBatches: number
    autoItems: number
    suggestedBatches: number
    suggestedItems: number
    skipped: number
  }
  rules: AutoMatchRuleStat[]
  notes: string[]
}

export interface FgException {
  id: string
  code: string
  category: string
  objectType?: string | null
  objectId?: string | null
  count?: number | null
  amount?: number | null
  fact: string
  suggestion?: string | null
  owner?: string | null
  dueDate?: string | null
  status: 'OPEN' | 'IN_PROGRESS' | 'CLOSED'
  result?: string | null
  closedBy?: string | null
  closedAt?: string | null
  createdAt: string
  period?: string | null
  detail?: string | null
  evidenceJson?: any
  suggestionJson?: any
  handlingMethod?: string
  voucherId?: string | null
  templateTitle?: string | null
  defaultHandling?: string | null
}

export interface ExceptionTemplate {
  code: string
  category: string
  title: string
  detailTemplate?: string | null
  suggestionJson?: any
  defaultHandling: string
  ownerRole?: string | null
  sortOrder: number
}

export interface GlVoucherEntry {
  id?: string
  lineNo?: number
  summary: string
  accountCode: string
  accountName?: string
  debit: number
  credit: number
  auxJson?: any
}

export interface GlVoucher {
  id: string
  voucherNo: string
  voucherWord: string
  bookCode: string
  entityCode: string
  period: string
  voucherDate: string
  currency: string
  exchangeRate: number
  status: 'DRAFT' | 'CONFIRMED' | 'EXPORTED' | 'FAILED'
  sourceType: 'MANUAL' | 'EXCEPTION' | 'R09'
  sourceId?: string | null
  remark?: string | null
  totalDebit: number
  totalCredit: number
  kingdeeVoucherNo?: string | null
  exportError?: string | null
  createdBy: string
  confirmedBy?: string | null
  confirmedAt?: string | null
  createdAt: string
  entries: GlVoucherEntry[]
}

export interface VoucherSuggestion {
  entityCode: string
  accountCode: string
  accountName: string
  count: number
  amount: number
  confidence: number
  samples: Array<{ id: string; sourceNo: string; item: string; date: string; amount: number }>
}

export interface VoucherSuggestionResult {
  period: string | null
  items: VoucherSuggestion[]
  total: number
  amount: number
  note?: string
}

export interface IntercompanyCell {
  toCode: string
  toName: string
  amount: number
  net: number
  count: number
}

export interface IntercompanyMatrix {
  total: number
  rows: Array<{ fromCode: string; fromName: string; cells: IntercompanyCell[] }>
}

export interface IntercompanyDetail {
  id: string
  date: string
  fromCode: string
  toCode: string
  amount: number
  refNo?: string | null
  memo?: string | null
  aux?: string | null
  source: 'BANK' | 'R09' | 'INVOICE'
}

export interface IntercompanyOverview {
  month: string
  coverage: Record<'bank' | 'r09' | 'invoice', string | null>
  entities: Array<{ code: string; name: string }>
  summaries: Record<'bank' | 'r09' | 'invoice', { count: number; amount: number; pairs: number; detailCount: number }>
  matrices: Record<'bank' | 'r09' | 'invoice', IntercompanyMatrix>
  details: Record<'bank' | 'r09' | 'invoice', IntercompanyDetail[]>
  notes: string[]
}

export interface PnlRow {
  code: string
  name: string
  management: {
    revenue: number
    commission: number
    promotion: number
    reimbExpense: number
    reimbAd: number
    assetSpend: number
    contribution: number
    margin: number | null
    breakdown: Array<{ category: string; amount: number; count: number }>
  }
  cash: {
    inflow: number
    outflow: number
    net: number
    count: number
    balance: number
    balanceDate: string | null
  }
  sources: { r09Vouchers: number; reimbursements: number; unclassifiedReimbursements: number }
  status: string
}

export interface PnlBoard {
  period: string
  months: string[]
  label: string
  rows: PnlRow[]
  totals: {
    revenue: number
    commission: number
    promotion: number
    reimbExpense: number
    reimbAd: number
    assetSpend: number
    contribution: number
    cashIn: number
    cashOut: number
    cashNet: number
    margin: number | null
  }
  gaps: Array<{
    key: string
    label: string
    status: string
    amount?: number
    count?: number
    reason: string
  }>
  notes: string[]
}

export interface PnlDetail {
  period: string
  months: string[]
  label: string
  entityCode: string | null
  category: string
  total: number
  amount: number
  items: Array<{
    id: string
    date: string
    period: string
    source: 'R09' | 'REIMBURSEMENT'
    entityCode: string
    refNo: string
    summary: string
    accountCode: string
    accountName: string
    amount: number
    debit: number
    credit: number
    aux?: string | null
  }>
}

export interface ImportBatch {
  id: string
  dataset: string
  fileName: string
  rowsTotal: number
  rowsImported: number
  rowsSkipped: number
  rowsError: number
  amountTotal: number
  status: string
  importedBy: string
  importedAt: string
  errorJson?: any
  meta?: any
}

export interface DatasetStatus {
  dataset: string
  latest: ImportBatch | null
}

export interface OverviewResult {
  month: string
  cards: {
    bankBalance: number
    bankInflow: number
    bankOutflow: number
    reimbExpense: number
    reimbUnpaid: number
    reimbMissingInvoice: number
    bankUnmatched: number
    bankSuggested: number
    supplierCount: number
    exceptionOpen: number
  }
  trend: Array<{ month: string; bankIn: number; bankOut: number; reimbExpense: number }>
  entities: Array<{
    code: string
    name: string
    balance: number
    balanceDate: string | null
    bankIn: number
    bankOut: number
    reimbExpense: number
    invoiceInput: number
    invoiceOutput: number
    unmatchedBank: number
  }>
  datasets: DatasetStatus[]
}

export const DIRECTION_NAMES: Record<string, string> = { IN: '收入', OUT: '支出' }
export const REIMB_DIRECTION_NAMES: Record<string, string> = {
  EXPENSE: '支出',
  INCOME: '收入',
  PAYMENT: '打款',
  ZERO: '零金额',
}
export const PAYMENT_STATUS_NAMES: Record<string, string> = {
  PAID: '已支付',
  PARTIAL: '部分支付',
  UNPAID: '未支付',
  NO_PAYMENT: '无需支付',
  TO_CONFIRM: '待确认',
}
export const INVOICE_STATUS_NAMES: Record<string, string> = {
  MATCHED: '已匹配',
  MISSING: '缺票',
  PENDING: '待确认',
}
export const MATCH_STATUS_NAMES: Record<string, string> = {
  UNMATCHED: '未勾稽',
  SUGGESTED: '有建议',
  CONFIRMED: '已勾稽',
  SETTLED: '已结清',
  DIFF: '有差异',
}
export const MATCH_BATCH_STATUS_NAMES: Record<string, string> = {
  SUGGESTED: '建议中',
  CONFIRMED: '已确认',
  REJECTED: '已驳回',
}
export const MATCH_TYPE_NAMES: Record<string, string> = {
  REIMB_BANK: '报销 ↔ 银行流水',
  INVOICE_REIMB: '发票 ↔ 报销',
  INVOICE_BANK: '发票 ↔ 银行流水',
  SUPPLIER_INVOICE: '供应商 ↔ 发票',
  INTERNAL: '内部往来（银行 ↔ 银行）',
}
export const SUPPLIER_TYPE_NAMES: Record<string, string> = {
  RENT: '房租',
  PROPERTY: '物业',
  LABOR_PLATFORM: '灵活用工',
  PLATFORM: '平台',
  PROCUREMENT: '采购',
  SERVICE: '服务',
  LOGISTICS: '物流',
  TAX: '税费社保',
  SOCIAL: '社保',
  INTERNAL: '内部往来',
  OTHER: '其他',
}
export const CONTRACT_STATUS_NAMES: Record<string, string> = {
  UNKNOWN: '未知',
  MISSING: '缺合同',
  SIGNED: '已签',
}
export const PAYEE_TYPE_NAMES: Record<string, string> = {
  UNKNOWN: '待指定',
  EMPLOYEE: '垫资员工',
  SUPPLIER: '对公供应商',
}
export const EXPENSE_NATURE_NAMES: Record<string, string> = {
  UNKNOWN: '未定',
  EXPENSE: '费用化',
  COST: '进成本',
}
export const ORIGIN_NAMES: Record<string, string> = {
  IMPORT: '导入',
  MANUAL: '手工',
}
export const HANDLING_NAMES: Record<string, string> = {
  UNSET: '未选择',
  MANUAL_VOUCHER: '手工凭证',
  NO_ACCOUNTING: '不做账',
  DATA_FIX: '修数据',
  WAIT_EVIDENCE: '等证据',
}
export const VOUCHER_SOURCE_NAMES: Record<string, string> = {
  MANUAL: '手工',
  EXCEPTION: '异常生成',
  R09: 'R-09 平台凭证',
}
export const VOUCHER_STATUS_NAMES: Record<string, string> = {
  DRAFT: '暂存',
  CONFIRMED: '已确认',
  EXPORTED: '已推送金蝶',
  FAILED: '推送失败',
}
export const EXCEPTION_STATUS_NAMES: Record<string, string> = {
  OPEN: '待处理',
  IN_PROGRESS: '处理中',
  CLOSED: '已关闭',
}
export const SETTLEMENT_MODE_NAMES: Record<string, string> = {
  OTHER: '其他',
  PER_ORDER: '逐单结算',
  MONTHLY: '月结',
}
export const MONTHLY_BUSINESS_LINES = ['美团打车', '美团用餐', '美团外卖', '京东京采', '顺丰快递', '跨越速运']
export const DATASET_NAMES: Record<string, string> = {
  BANK: '银行流水',
  REIMBURSEMENT: '报销主表',
  MAIN_LEDGER: '2025 馥愈主账',
  REIMB_PAYMENT: '报销打款',
  INVOICE_INPUT: '进项发票',
  INVOICE_OUTPUT: '销项发票',
  COA: '集团科目表',
  EXCEPTION: '例外台账',
  MONTHLY_DETAIL: '月结账单明细',
  INTERNAL_TRANSFER: '内部往来',
  R09_VOUCHER: 'R-09 平台凭证',
  QINGLIAO_OPERATING: '轻疗经营数据',
  QINGLIAO_LABOR: '轻疗劳务数据',
  MGMT_PACK: '管理口径数据集',
}
export const DATASET_HINTS: Record<string, string> = {
  BANK: '招商银行收支记录导出原件或清洗后的流水汇总表；工作表名称不限，自动识别表头',
  REIMBURSEMENT: '报销主表 sheet「05-报销主表」',
  MAIN_LEDGER: '2025 历史主账 sheet「07-2025馥愈主账」',
  REIMB_PAYMENT: '报销打款 sheet「06-报销打款」',
  INVOICE_INPUT: '进项主表 sheet「01-进项主表」',
  INVOICE_OUTPUT: '销项主表 sheet「02-销项主表」',
  COA: '集团统一科目表 sheet「01-统一科目表」',
  EXCEPTION: '例外台账 sheet「11-例外台账」',
  MONTHLY_DETAIL: '美团/京东/顺丰/跨越等月结账单，需先选供应商与账期；日期、金额列必填',
  INTERNAL_TRANSFER: '银行流水文件 sheet「内部往来」，用于 7×7 公司间往来矩阵',
  R09_VOUCHER: '美团平台 R-09 正式凭证，sheet「凭证-门店」「凭证-总部」，按批次入总账',
  QINGLIAO_OPERATING: '读取「渠道明细」，实收单独列示，不自动确认收入',
  QINGLIAO_LABOR: '按疗愈师工时×系数归集门店，法定账仍在总部',
  MGMT_PACK: '成本 v3.1 L3、折旧、房租、管理费、月度损益六表整包；重复导入按整包替换',
}

export const financeGroupApi = {
  overview: (month?: string) => get<OverviewResult>('/finance/group/overview', { month }),
  entities: () => get<FgEntity[]>('/finance/group/meta/entities'),
  stores: () => get<FgStore[]>('/finance/group/meta/stores'),
  accounts: (keyword?: string, limit = 50) => get<FgAccount[]>('/finance/group/meta/accounts', { keyword, limit }),
  metaSuppliers: (keyword?: string, limit = 50) => get<FgSupplier[]>('/finance/group/meta/suppliers', { keyword, limit }),
  employees: (keyword?: string, limit = 50) => get<FgEmployee[]>('/finance/group/meta/employees', { keyword, limit }),
  datasets: () => get<DatasetStatus[]>('/finance/group/meta/datasets'),
  rules: () => get<any[]>('/finance/group/meta/rules'),

  batches: (params?: { dataset?: string; page?: number; pageSize?: number }) =>
    get<Paged<ImportBatch>>('/finance/group/import/batches', params),
  importExcel: (
    dataset: string,
    fileName: string,
    base64: string,
    meta?: { supplierId?: string; period?: string; businessLine?: string; entityCode?: string },
  ) =>
    request<any>({
      method: 'POST',
      url: `/finance/group/import/${dataset}`,
      data: { fileName, base64, ...(meta || {}) },
      timeout: 300000,
    }),

  bank: (params?: Record<string, any>) => get<BankListResult>('/finance/group/bank', params),
  bankDetail: (id: string) => get<BankTxn & { supplier?: FgSupplier | null; matchItems: MatchItem[] }>(`/finance/group/bank/${id}`),
  updateBank: (id: string, data: { category?: string; supplierId?: string | null }) =>
    request<any>({ method: 'PATCH', url: `/finance/group/bank/${id}`, data }),

  reimbursements: (params?: Record<string, any>) => get<Paged<Reimbursement> & { summary: { amountTotal: number } }>('/finance/group/reimbursements', params),
  reimbursementSummary: (month?: string, scope?: string) =>
    get<{ total: number; expenseAmount: number; paid: number; unpaid: number; toConfirm: number; missingInvoice: number }>('/finance/group/reimbursements/summary', { month, scope }),
  reimbursementEmployeeSummary: () =>
    get<ReimbursementEmployeeSummary>('/finance/group/reimbursements/employee-summary'),
  reimbursementSettleCandidates: (params: { payeeName: string; payerCode?: string; month?: string }) =>
    get<{ payeeName: string; count: number; totalAmount: number; items: ReimbursementSettleCandidate[] }>(
      '/finance/group/reimbursements/settle-candidates',
      params,
    ),
  reimbursementSettlements: (params?: Record<string, any>) =>
    get<Paged<ReimbursementSettlementBatch>>('/finance/group/reimbursements/settlements', params),
  settleReimbursements: (data: {
    date: string
    payerCode: string
    payeeName: string
    reimbursementIds: string[]
    amount: number
    bankSerialNo?: string
    remark?: string
  }) => post<{ id: string; count: number; amount: number }>('/finance/group/reimbursements/settle', data),
  voidReimbursementSettlement: (id: string) => del(`/finance/group/reimbursements/settlements/${id}`),
  reimbursementDetail: (id: string) => get<ReimbursementDetail>(`/finance/group/reimbursements/${id}`),
  updateReimbursementAccount: (id: string, accountCode: string, note?: string) =>
    request<any>({ method: 'PATCH', url: `/finance/group/reimbursements/${id}/account`, data: { accountCode, note } }),
  createReimbursement: (data: any) => post<Reimbursement>('/finance/group/reimbursements', data),
  updateReimbursement: (id: string, data: any) =>
    request<Reimbursement>({ method: 'PATCH', url: `/finance/group/reimbursements/${id}`, data }),
  deleteReimbursement: (id: string) => del(`/finance/group/reimbursements/${id}`),
  updateReimbursementPayee: (id: string, data: any) =>
    request<Reimbursement>({ method: 'PATCH', url: `/finance/group/reimbursements/${id}/payee`, data }),

  suppliers: (params?: Record<string, any>) => get<Paged<FgSupplier>>('/finance/group/suppliers', params),
  supplierDetail: (id: string) =>
    get<{ supplier: FgSupplier; bankTxns: BankTxn[]; invoices: FgInvoice[]; summary: { paymentCount: number; paymentTotal: number; invoiceCount: number; invoiceTotal: number; unmatchedAmount: number } }>(`/finance/group/suppliers/${id}`),
  updateSupplier: (id: string, data: Record<string, any>) =>
    request<any>({ method: 'PATCH', url: `/finance/group/suppliers/${id}`, data }),
  supplierMonthly: (period: string) => get<MonthlyOverview>('/finance/group/suppliers/monthly', { period }),
  supplierMonthlyDetail: (id: string, period: string) =>
    get<{
      period: string
      supplier: FgSupplier
      details: FgMonthlyDetail[]
      invoices: FgInvoice[]
      bankTxns: BankTxn[]
      payees: Reimbursement[]
      lineSummary: Array<{ businessLine: string; count: number; amount: number }>
      summary: Record<string, number>
    }>(`/finance/group/suppliers/${id}/monthly`, { period }),
  directPayments: (params?: Record<string, any>) =>
    get<Paged<any> & { summary: { amountTotal: number } }>('/finance/group/suppliers/direct-payments', params),

  matches: (params?: Record<string, any>) => get<MatchListResult>('/finance/group/matches', params),
  matchSummary: () => get<Array<{ type: string; status: string; count: number }>>('/finance/group/matches/summary'),
  matchCandidates: (params: { type: string; leftType: string; leftId: string; rightType?: string; days?: number; keyword?: string }) =>
    get<{ anchor: MatchObjectSummary; rightType: string; items: MatchCandidate[] }>('/finance/group/matches/candidates', params),
  autoSuggest: (data?: { type?: string; limit?: number }) =>
    request<any[]>({ method: 'POST', url: '/finance/group/matches/auto-suggest', data: data || {}, timeout: 120000 }),
  autoRun: (data?: { dryRun?: boolean; replaceSuggestions?: boolean }) =>
    request<AutoMatchResult>({ method: 'POST', url: '/finance/group/matches/auto-run', data: data || {}, timeout: 300000 }),
  undoMatch: (id: string, reason?: string) => post<MatchBatch>(`/finance/group/matches/${id}/undo`, { reason }),
  bulkConfirmMatch: (ids: string[]) => post<{ confirmed: number }>('/finance/group/matches/bulk-confirm', { ids }),
  createMatch: (data: { type: string; note?: string; items: Array<{ leftType: string; leftId: string; rightType: string; rightId: string; amount: number; note?: string }> }) =>
    post<MatchBatch>('/finance/group/matches', data),
  confirmMatch: (id: string) => post<MatchBatch>(`/finance/group/matches/${id}/confirm`),
  rejectMatch: (id: string) => post<MatchBatch>(`/finance/group/matches/${id}/reject`),
  removeMatch: (id: string) => del(`/finance/group/matches/${id}`),

  exceptions: (params?: Record<string, any>) => get<Paged<FgException>>('/finance/group/exceptions', params),
  exceptionSummary: () => get<{ open: number; openAmount: number; byStatus: any[]; byCategory: any[] }>('/finance/group/exceptions/summary'),
  createException: (data: any) => post<FgException>('/finance/group/exceptions', data),
  updateException: (id: string, data: any) => request<FgException>({ method: 'PATCH', url: `/finance/group/exceptions/${id}`, data }),
  exceptionTemplates: () => get<ExceptionTemplate[]>('/finance/group/exceptions/templates'),
  exceptionDetail: (id: string) => get<FgException & { template: ExceptionTemplate | null; voucher: GlVoucher | null; logs: any[] }>(`/finance/group/exceptions/${id}`),
  createExceptionVoucher: (id: string, data: any) =>
    post<GlVoucher>(`/finance/group/exceptions/${id}/voucher`, data),

  glVouchers: (params?: Record<string, any>) => get<Paged<GlVoucher>>('/finance/group/gl/vouchers', params),
  glVoucherDetail: (id: string) => get<GlVoucher>(`/finance/group/gl/vouchers/${id}`),
  createGlVoucher: (data: any) => post<GlVoucher>('/finance/group/gl/vouchers', data),
  updateGlVoucher: (id: string, data: any) =>
    request<GlVoucher>({ method: 'PATCH', url: `/finance/group/gl/vouchers/${id}`, data }),
  deleteGlVoucher: (id: string) => del(`/finance/group/gl/vouchers/${id}`),
  confirmGlVoucher: (id: string) => post<GlVoucher>(`/finance/group/gl/vouchers/${id}/confirm`),
  exportGlVoucher: (id: string) => post<GlVoucher>(`/finance/group/gl/vouchers/${id}/export`),
  glSummary: () =>
    get<{ total: number; totalDebit: number; bySource: Record<string, { count: number; amount: number }>; byStatus: Record<string, number> }>(
      '/finance/group/gl/vouchers/summary',
    ),
  glSuggestions: (params: { period?: string; entityCode?: string }) =>
    get<VoucherSuggestionResult>('/finance/group/gl/vouchers/suggestions', params),
  exportGlVouchers: (params?: { period?: string; entityCode?: string; sourceType?: string; status?: string }) =>
    get<{ fileName: string; count: number; base64: string }>('/finance/group/gl/vouchers/export', params),

  intercompany: (month?: string) => get<IntercompanyOverview>('/finance/group/intercompany', { month }),
  pnl: (period?: string) => get<PnlBoard>('/finance/group/pnl', { period }),
  pnlDetail: (params: { period?: string; entityCode?: string; category?: string }) =>
    get<PnlDetail>('/finance/group/pnl/detail', params),
}
