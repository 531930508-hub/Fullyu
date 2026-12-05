import type { BankTxnFact } from '../../types/report.types'

export type CashFlowCategory = 'OPERATING' | 'INVESTING' | 'FINANCING' | 'INTERCOMPANY' | 'UNCLASSIFIED'

export interface CashFlowSuggestion {
  category: CashFlowCategory
  subcategory: string | null
  ruleCode: string
}

const KEYWORDS: Array<{
  category: CashFlowCategory
  subcategory: string | null
  ruleCode: string
  pattern: RegExp
}> = [
  {
    category: 'OPERATING',
    subcategory: 'PAYROLL',
    ruleCode: 'PAYROLL',
    pattern: /工资|劳务|社保|公积金/,
  },
  { category: 'OPERATING', subcategory: 'TAX', ruleCode: 'TAX', pattern: /税|税费/ },
  {
    category: 'OPERATING',
    subcategory: 'RENT_PROPERTY',
    ruleCode: 'RENT_PROPERTY',
    pattern: /房租|租金|物业/,
  },
  {
    category: 'INVESTING',
    subcategory: 'CAPEX',
    ruleCode: 'CAPEX',
    pattern: /装修|设备|固定资产|采购/,
  },
  { category: 'FINANCING', subcategory: null, ruleCode: 'FINANCING', pattern: /借款|还款|股东|投资/ },
]

export function classifyBankTxn(
  txn: Pick<BankTxnFact, 'serialNo' | 'direction' | 'counterpartyName' | 'memo'>,
  internalSerials: Set<string>,
): CashFlowSuggestion {
  if (internalSerials.has(txn.serialNo)) {
    return { category: 'INTERCOMPANY', subcategory: null, ruleCode: 'INTERNAL_TRANSFER' }
  }
  if (txn.direction === 'IN' && /美团|抖音|支付宝|微信/.test(txn.counterpartyName)) {
    return { category: 'OPERATING', subcategory: 'PLATFORM_SETTLEMENT', ruleCode: 'PLATFORM_IN' }
  }
  const text = `${txn.memo || ''} ${txn.counterpartyName || ''}`
  for (const rule of KEYWORDS) {
    if (rule.pattern.test(text)) {
      return { category: rule.category, subcategory: rule.subcategory, ruleCode: rule.ruleCode }
    }
  }
  return { category: 'UNCLASSIFIED', subcategory: null, ruleCode: 'UNCLASSIFIED' }
}