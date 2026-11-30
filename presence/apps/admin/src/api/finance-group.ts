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
  note?: string | null
  paymentCount?: number
  paymentTotal?: number
  lastPaymentAt?: string | null
  invoiceCount?: number
  invoiceTotal?: number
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
}

export interface ReimbursementDetail extends Reimbursement {
  raw: any
  bankCandidates: BankTxn[]
  invoiceCandidates: FgInvoice[]
  matchItems: MatchItem[]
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
  status: 'OPEN' | 'CLOSED'
  result?: string | null
  closedBy?: string | null
  closedAt?: string | null
  createdAt: string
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
export const DATASET_NAMES: Record<string, string> = {
  BANK: '银行流水',
  REIMBURSEMENT: '报销主表',
  MAIN_LEDGER: '2025 馥愈主账',
  REIMB_PAYMENT: '报销打款',
  INVOICE_INPUT: '进项发票',
  INVOICE_OUTPUT: '销项发票',
  COA: '集团科目表',
  EXCEPTION: '例外台账',
}
export const DATASET_HINTS: Record<string, string> = {
  BANK: '清洗后的银行流水汇总表，sheet「交易明细」',
  REIMBURSEMENT: '报销主表 sheet「05-报销主表」',
  MAIN_LEDGER: '2025 历史主账 sheet「07-2025馥愈主账」',
  REIMB_PAYMENT: '报销打款 sheet「06-报销打款」',
  INVOICE_INPUT: '进项主表 sheet「01-进项主表」',
  INVOICE_OUTPUT: '销项主表 sheet「02-销项主表」',
  COA: '集团统一科目表 sheet「01-统一科目表」',
  EXCEPTION: '例外台账 sheet「11-例外台账」',
}

export const financeGroupApi = {
  overview: (month?: string) => get<OverviewResult>('/finance/group/overview', { month }),
  entities: () => get<FgEntity[]>('/finance/group/meta/entities'),
  stores: () => get<FgStore[]>('/finance/group/meta/stores'),
  accounts: (keyword?: string, limit = 50) => get<FgAccount[]>('/finance/group/meta/accounts', { keyword, limit }),
  metaSuppliers: (keyword?: string, limit = 50) => get<FgSupplier[]>('/finance/group/meta/suppliers', { keyword, limit }),
  datasets: () => get<DatasetStatus[]>('/finance/group/meta/datasets'),
  rules: () => get<any[]>('/finance/group/meta/rules'),

  batches: (params?: { dataset?: string; page?: number; pageSize?: number }) =>
    get<Paged<ImportBatch>>('/finance/group/import/batches', params),
  importExcel: (dataset: string, fileName: string, base64: string) =>
    request<any>({ method: 'POST', url: `/finance/group/import/${dataset}`, data: { fileName, base64 }, timeout: 300000 }),

  bank: (params?: Record<string, any>) => get<BankListResult>('/finance/group/bank', params),
  bankDetail: (id: string) => get<BankTxn & { supplier?: FgSupplier | null; matchItems: MatchItem[] }>(`/finance/group/bank/${id}`),
  updateBank: (id: string, data: { category?: string; supplierId?: string | null }) =>
    request<any>({ method: 'PATCH', url: `/finance/group/bank/${id}`, data }),

  reimbursements: (params?: Record<string, any>) => get<Paged<Reimbursement> & { summary: { amountTotal: number } }>('/finance/group/reimbursements', params),
  reimbursementSummary: (month?: string) =>
    get<{ total: number; expenseAmount: number; paid: number; unpaid: number; toConfirm: number; missingInvoice: number }>('/finance/group/reimbursements/summary', { month }),
  reimbursementDetail: (id: string) => get<ReimbursementDetail>(`/finance/group/reimbursements/${id}`),
  updateReimbursementAccount: (id: string, accountCode: string, note?: string) =>
    request<any>({ method: 'PATCH', url: `/finance/group/reimbursements/${id}/account`, data: { accountCode, note } }),

  suppliers: (params?: Record<string, any>) => get<Paged<FgSupplier>>('/finance/group/suppliers', params),
  supplierDetail: (id: string) =>
    get<{ supplier: FgSupplier; bankTxns: BankTxn[]; invoices: FgInvoice[]; summary: { paymentCount: number; paymentTotal: number; invoiceCount: number; invoiceTotal: number; unmatchedAmount: number } }>(`/finance/group/suppliers/${id}`),
  updateSupplier: (id: string, data: { type?: string; contractStatus?: string; note?: string }) =>
    request<any>({ method: 'PATCH', url: `/finance/group/suppliers/${id}`, data }),

  matches: (params?: Record<string, any>) => get<MatchListResult>('/finance/group/matches', params),
  matchSummary: () => get<Array<{ type: string; status: string; count: number }>>('/finance/group/matches/summary'),
  matchCandidates: (params: { type: string; leftType: string; leftId: string; rightType?: string; days?: number; keyword?: string }) =>
    get<{ anchor: MatchObjectSummary; rightType: string; items: MatchCandidate[] }>('/finance/group/matches/candidates', params),
  autoSuggest: (data?: { type?: string; limit?: number }) =>
    request<any[]>({ method: 'POST', url: '/finance/group/matches/auto-suggest', data: data || {}, timeout: 120000 }),
  createMatch: (data: { type: string; note?: string; items: Array<{ leftType: string; leftId: string; rightType: string; rightId: string; amount: number; note?: string }> }) =>
    post<MatchBatch>('/finance/group/matches', data),
  confirmMatch: (id: string) => post<MatchBatch>(`/finance/group/matches/${id}/confirm`),
  rejectMatch: (id: string) => post<MatchBatch>(`/finance/group/matches/${id}/reject`),
  removeMatch: (id: string) => del(`/finance/group/matches/${id}`),

  exceptions: (params?: Record<string, any>) => get<Paged<FgException>>('/finance/group/exceptions', params),
  exceptionSummary: () => get<{ open: number; openAmount: number; byStatus: any[]; byCategory: any[] }>('/finance/group/exceptions/summary'),
  createException: (data: any) => post<FgException>('/finance/group/exceptions', data),
  updateException: (id: string, data: any) => request<FgException>({ method: 'PATCH', url: `/finance/group/exceptions/${id}`, data }),
}
