export const ENTITIES = [
  { code: 'FU', name: '富愈' },
  { code: 'SJ', name: '世纪福愈' },
]

export const STORES = [
  { name: '来福士店', entityCode: 'FU' },
  { name: '世纪汇店', entityCode: 'SJ' },
]

export function revenueVoucher(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v-r09',
    voucherNo: 'FU-202601-R09-001',
    entityCode: 'FU',
    period: '2026-01',
    voucherDate: new Date('2026-01-31T00:00:00.000Z'),
    sourceType: 'R09',
    status: 'CONFIRMED',
    entries: [
      {
        id: 'e-r09-rev',
        lineNo: 1,
        summary: '美团平台结算',
        accountCode: '6001.01',
        accountName: '主营业务收入',
        debit: 0,
        credit: 1000,
        auxJson: { storeName: '来福士店' },
      },
      {
        id: 'e-r09-fee',
        lineNo: 2,
        summary: '平台佣金',
        accountCode: '6601.10',
        accountName: '平台佣金',
        debit: 100,
        credit: 0,
        auxJson: { storeName: '来福士店' },
      },
    ],
    ...overrides,
  }
}

export function expenseVoucher(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v-manual',
    voucherNo: 'FU-202601-001',
    entityCode: 'FU',
    period: '2026-01',
    voucherDate: new Date('2026-01-15T00:00:00.000Z'),
    sourceType: 'MANUAL',
    status: 'CONFIRMED',
    entries: [
      {
        id: 'e-admin',
        lineNo: 1,
        summary: '办公费用',
        accountCode: '6602.01',
        accountName: '管理费用',
        debit: 300,
        credit: 0,
        auxJson: null,
      },
    ],
    ...overrides,
  }
}

export function reimbursements() {
  return [
    {
      id: 'r-linked',
      sourceTable: '05-报销主表',
      sourceNo: 'BX-001',
      item: '已关联凭证的报销',
      date: new Date('2026-01-08T00:00:00.000Z'),
      amountAbs: 100,
      voucherStatus: 'MATCHED',
      attributionEntityCode: 'FU',
      payerCode: 'FU',
      accountSuggested: '6602.01',
      accountSuggestedName: '管理费用',
      accountOverride: null,
    },
    {
      id: 'r-unlinked',
      sourceTable: '05-报销主表',
      sourceNo: 'BX-002',
      item: '未关联凭证的报销',
      date: new Date('2026-01-20T00:00:00.000Z'),
      amountAbs: 200,
      voucherStatus: 'NONE',
      attributionEntityCode: 'FU',
      payerCode: 'FU',
      accountSuggested: '6602.01',
      accountSuggestedName: '管理费用',
      accountOverride: null,
    },
  ]
}

export function bankTxns() {
  return [
    {
      id: 'b1',
      entityCode: 'FU',
      storeName: '来福士店',
      accountNo: '6222',
      txnDate: new Date('2026-01-05T00:00:00.000Z'),
      direction: 'IN',
      amount: 500,
      balance: 1500,
      counterpartyName: '美团',
      memo: '平台结算',
      serialNo: 'S1',
      category: null,
      classification: null,
    },
    {
      id: 'b2',
      entityCode: 'FU',
      storeName: '来福士店',
      accountNo: '6222',
      txnDate: new Date('2026-01-15T00:00:00.000Z'),
      direction: 'OUT',
      amount: 200,
      balance: 1300,
      counterpartyName: '供应商',
      memo: '采购',
      serialNo: 'S2',
      category: null,
      classification: null,
    },
    {
      id: 'b3',
      entityCode: 'FU',
      storeName: '来福士店',
      accountNo: '6222',
      txnDate: new Date('2026-01-20T00:00:00.000Z'),
      direction: 'IN',
      amount: 100,
      balance: 1400,
      counterpartyName: '客户',
      memo: '门店收款',
      serialNo: 'S3',
      category: null,
      classification: null,
    },
  ]
}

export function internalTransfers() {
  return [
    {
      id: 'it1',
      period: '2026-01',
      fromEntityCode: 'FU',
      toEntityCode: 'SJ',
      amount: 500,
      bothSides: true,
      payerSerialNo: 'S1',
      payeeSerialNo: 'SJ-1',
      importBatchId: 'batch-it',
    },
  ]
}

export function operatingFacts() {
  return [
    {
      id: 'o1',
      period: '2026-01',
      entityCode: 'FU',
      storeName: '来福士店',
      category: '疗愈服务',
      channel: '美团',
      orderCount: 10,
      amount: 1010,
      refund: 10,
      netAmount: 1000,
      sourceFile: '轻疗经营.xlsx',
      sourceSheet: '渠道明细',
      sourceRow: 2,
      importBatchId: 'batch-op',
    },
    {
      id: 'o2',
      period: '2026-01',
      entityCode: 'FU',
      storeName: '来福士店',
      category: '疗愈服务',
      channel: '自营',
      orderCount: 5,
      amount: 500,
      refund: 0,
      netAmount: 500,
      sourceFile: '轻疗经营.xlsx',
      sourceSheet: '渠道明细',
      sourceRow: 3,
      importBatchId: 'batch-op',
    },
  ]
}

export function laborFacts() {
  return [
    {
      id: 'l1',
      period: '2026-01',
      entityCode: 'FU',
      storeName: '来福士店',
      therapist: '疗愈师A',
      duration: 8,
      coefficient: 1.2,
      payAmount: 1200,
      otherAdjustment: 0,
      pretaxAmount: 1200,
      taxWithheld: 0,
      netPay: 1200,
      importBatchId: 'batch-labor',
    },
    {
      id: 'l2',
      period: '2026-01',
      entityCode: 'FU',
      storeName: '来福士店',
      therapist: '疗愈师B',
      duration: 6,
      coefficient: 1,
      payAmount: 800,
      otherAdjustment: 0,
      pretaxAmount: 800,
      taxWithheld: 0,
      netPay: 800,
      importBatchId: 'batch-labor',
    },
  ]
}

export function pnlLineMaps() {
  const lineKeys: Record<string, string> = {
    '6001': 'REVENUE',
    '6401': 'COST',
    '6601.01': 'LABOR',
    '6601.17': 'RENT',
  }
  return Object.entries(lineKeys).map(([accountPrefix, lineKey]) => ({
    accountPrefix,
    lineKey,
    scope: 'ALL',
    active: true,
  }))
}

export function cashPrismaMock() {
  return {
    fgBankTxn: {
      findMany: jest
        .fn()
        .mockResolvedValueOnce([{ entityCode: 'FU', accountNo: '6222' }])
        .mockResolvedValueOnce([{ importBatchId: 'batch-bank' }]),
      findFirst: jest
        .fn()
        .mockResolvedValueOnce({ balance: 1000, direction: 'IN', amount: 0 })
        .mockResolvedValueOnce(bankTxns()[0])
        .mockResolvedValueOnce(bankTxns()[2]),
    },
    fgInternalTransfer: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  } as any
}