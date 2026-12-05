import type { ResolvedReportPeriod } from '../services/report-period.service'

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
  type:
    | 'VOUCHER'
    | 'REIMBURSEMENT'
    | 'BANK'
    | 'INVOICE'
    | 'QINGLIAO_OPERATING'
    | 'QINGLIAO_LABOR'
    | 'IMPORT_BATCH'
  id: string
  label: string
}

export interface PnlLine {
  key: string
  label: string
  actual: ReportValue
  allocated: ReportValue
  pending: ReportValue
  children?: PnlLine[]
}

export interface CashFlowLine {
  key: string
  label: string
  amount: number | null
  status: ReportValueStatus
  count: number
}

export interface ReportPayload<T> {
  reportType: string
  period: ResolvedReportPeriod
  scopeKey: string
  generatedAt: string
  data: T
  gaps: ReportGap[]
  sources: ReportSourceRef[]
}

export interface OperatingFact {
  id: string
  period: string
  entityCode: string | null
  storeName: string | null
  category: string
  channel: string
  orderCount: number
  amount: number
  refund: number
  netAmount: number
  sourceFile: string
  sourceSheet: string
  sourceRow: number
  importBatchId: string
}

export interface LaborFact {
  id: string
  period: string
  entityCode: string | null
  storeName: string | null
  therapist: string
  duration: number
  coefficient: number
  payAmount: number
  pretaxAmount: number
  taxWithheld: number
  netPay: number
  importBatchId: string
}

export interface VoucherEntryFact {
  id: string
  lineNo: number
  summary: string
  accountCode: string
  accountName: string
  debit: number
  credit: number
  auxJson: unknown
}

export interface VoucherFact {
  id: string
  voucherNo: string
  entityCode: string
  period: string
  voucherDate: Date
  sourceType: string
  status: string
  entries: VoucherEntryFact[]
}

export interface ReimbursementLinkFact {
  voucherId: string
  amount: number
  linkType: string
}

export interface ReimbursementFact {
  id: string
  date: Date
  month: string
  sourceTable: string
  sourceNo: string
  item: string
  payerCode: string | null
  attributionEntityCode: string | null
  amountAbs: number
  accountOverride: string | null
  accountSuggested: string | null
  accountSuggestedName: string | null
  sellerName: string | null
  voucherStatus: string
  links: ReimbursementLinkFact[]
}

export interface CashFlowTag {
  category: string
  subcategory: string | null
  source: string
  ruleCode: string | null
  confirmedBy: string | null
  confirmedAt: Date | null
}

export interface BankTxnFact {
  id: string
  entityCode: string
  storeName: string | null
  accountNo: string
  txnDate: Date
  direction: string
  amount: number
  balance: number | null
  counterpartyName: string
  memo: string | null
  serialNo: string
  category: string | null
  classification: CashFlowTag | null
}