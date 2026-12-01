export interface BankRow {
  serialNo: string
  entityCode: string
  entityName: string
  storeName: string | null
  accountNo: string
  txnDate: Date
  txnTime: string | null
  direction: 'IN' | 'OUT'
  amount: number
  balance: number | null
  counterpartyName: string
  counterpartyAccount: string | null
  counterpartyBank: string | null
  txnType: string | null
  memo: string | null
  sourceFile: string
  sourceRow: number
}

export interface ReimbursementRow {
  sourceTable: string
  sourceNo: string
  date: Date
  month: string
  item: string
  handler: string | null
  statusRaw: string
  payerName: string | null
  payerCode: string | null
  expenseEntityName: string | null
  expenseEntityCode: string | null
  attributionEntityCode: string | null
  attributionBasis: string | null
  amountOriginal: number
  direction: 'EXPENSE' | 'INCOME' | 'PAYMENT' | 'ZERO'
  amountAbs: number
  invoiceNo: string | null
  sellerName: string | null
  invoiceDate: Date | null
  bankAmount: number | null
  bankTime: Date | null
  bankCounterparty: string | null
  remark: string | null
  dataFlag: string | null
}

export interface ReimbursementPaymentRow {
  sourceTable: string
  sourceNo: string
  date: Date
  month: string
  payerName: string | null
  payerCode: string | null
  amount: number
  bankCounterparty: string | null
  bankTime: Date | null
  remark: string | null
}

export interface InvoiceRow {
  kind: 'INPUT' | 'OUTPUT'
  dedupeKey: string
  entityCode: string
  entityName: string
  yearMonth: string
  invoiceDate: Date
  invoiceNo: string
  sellerTaxNo: string | null
  sellerName: string
  buyerTaxNo: string | null
  buyerName: string
  amount: number
  tax: number
  total: number
  taxRate: number | null
  status: string | null
  isPositive: boolean
  invoiceType: string | null
  riskLevel: string | null
  relatedParty: boolean
  checkStatus: string | null
  evidence: string | null
}

export interface MonthlyDetailRow {
  dedupeKey: string
  supplierId: string | null
  supplierName: string
  entityCode: string | null
  period: string
  businessLine: string | null
  detailNo: string
  detailDate: Date
  amount: number
  taxAmount: number | null
  category: string | null
  userRef: string | null
  storeName: string | null
  remark: string | null
  rawJson: Record<string, string>
  sourceFile: string
  sourceRow: number
}

export interface InternalTransferRow {
  dedupeKey: string
  period: string
  txnDate: Date
  fromEntityCode: string
  toEntityCode: string
  amount: number
  payerSerialNo: string | null
  payeeSerialNo: string | null
  bothSides: boolean
  memo: string | null
  sourceFile: string
  sourceRow: number
}

export interface R09VoucherRow {
  dedupeKey: string
  batchNo: string
  lineNo: number
  period: string
  entityCode: string
  voucherDate: Date
  accountCode: string
  accountName: string
  auxText: string | null
  summary: string
  debit: number
  credit: number
  sourceSheet: string
  sourceRow: number
}

export interface AccountRow {
  code: string
  name: string
  level: number
  isDetail: boolean
  direction: string
  category: string
  presetAux: string | null
  suggestedAux: string | null
  requiredNote: string | null
  usageNote: string | null
  applicableEntity: string | null
  fsItem: string | null
}

export interface ExceptionRow {
  code: string
  category: string
  objectType: string | null
  objectId: string | null
  count: number | null
  amount: number | null
  fact: string
  suggestion: string | null
  owner: string | null
  dueDate: Date | null
  status: 'OPEN' | 'CLOSED'
}

export const ENTITY_NAMES: Record<string, string> = {
  FY: '上海馥愈企业发展有限公司',
  SJ: '上海世纪福愈健康管理有限公司',
  FU: '上海富愈健康管理有限公司',
  SX: '时叙',
  YJ: '云阶',
  XF: '香复',
  FM: '赋愈之盟',
  BJ: '北京公司',
}

export function entityCodeFromName(name: string): string | null {
  const text = (name || '').trim()
  if (!text) return null
  if (text.includes('世纪福愈')) return 'SJ'
  if (text.includes('富愈')) return 'FU'
  if (text.includes('馥愈')) return 'FY'
  if (text.includes('时叙')) return 'SX'
  if (text.includes('云阶')) return 'YJ'
  if (text.includes('香复')) return 'XF'
  if (text.includes('赋愈之盟')) return 'FM'
  if (text.includes('北京')) return 'BJ'
  return null
}

export function invoiceDedupeKey(input: {
  kind: 'INPUT' | 'OUTPUT'
  invoiceNo: string
  entityCode: string
  total: number
  invoiceDate: Date
}): string {
  const date = `${input.invoiceDate.getUTCFullYear()}-${String(input.invoiceDate.getUTCMonth() + 1).padStart(2, '0')}-${String(input.invoiceDate.getUTCDate()).padStart(2, '0')}`
  return `${input.kind}|${input.invoiceNo}|${input.entityCode}|${input.total.toFixed(2)}|${date}`
}
