import { SCENARIO_CATALOG } from '../src/modules/finance-group/scenario/scenario-catalog'
import { SCENARIO_TEMPLATES } from '../src/modules/finance-group/scenario/scenario-templates'
import {
  buildScenarioVoucher,
  listScenarioCatalog,
  ScenarioVoucherError,
} from '../src/modules/finance-group/scenario/scenario-voucher.builder'

const S02_DIMS = {
  org: 'FU',
  bankAccount: '9760',
  customer: 'MEITUAN',
  department: 'FU-STORE',
  businessLine: 'THERAPY',
  taxType: 'SIMPLIFIED_3',
}

const S16_DIMS = {
  org: 'SJ',
  department: 'HQ-FIN',
  customer: 'SJ',
  taxType: 'VAT_6',
}

describe('scenario voucher builder', () => {
  it('builds a balanced S-02 settlement preview as READY', () => {
    const result = buildScenarioVoucher({
      templateCode: 'S02-PLATFORM-SETTLE',
      amounts: {
        settlement: 501.02,
        commission: 31.98,
        revenueNet: 527.72,
        vat: 5.28,
      },
      dimensions: S02_DIMS,
    })

    expect(result.status).toBe('READY')
    expect(result.scenario.code).toBe('S-02')
    expect(result.scenario.formalAllowed).toBe(true)
    expect(result.gates).toEqual([])
    expect(result.entries).toHaveLength(4)
    expect(result.entries.map((entry) => entry.accountCode)).toEqual([
      '1012',
      '6601.10',
      '6001',
      '2221.02',
    ])
    expect(result.totalDebit).toBe(533)
    expect(result.totalCredit).toBe(533)
    expect(result.entries[0].summary).toContain('[S-02]')
    expect(result.entries[0].aux).toMatchObject(S02_DIMS)
  })

  it('blocks preview when required dimensions are missing', () => {
    const result = buildScenarioVoucher({
      templateCode: 'S02-PLATFORM-SETTLE',
      amounts: { settlement: 100, commission: 5, revenueNet: 105, vat: 0 },
    })

    expect(result.status).toBe('BLOCKED')
    expect(result.gates.some((gate) => gate.code === 'MISSING_DIMENSION')).toBe(true)
  })

  it('blocks unbalanced entries', () => {
    const result = buildScenarioVoucher({
      templateCode: 'S02-PLATFORM-SETTLE',
      amounts: { settlement: 500, commission: 30, revenueNet: 527.72, vat: 5.28 },
      dimensions: S02_DIMS,
    })

    expect(result.status).toBe('BLOCKED')
    expect(result.gates).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'UNBALANCED', severity: 'BLOCK' })]),
    )
  })

  it('only suggests for an unconfirmed scenario', () => {
    const result = buildScenarioVoucher({
      templateCode: 'S01-STORE-SALE',
      amounts: { gross: 106, net: 100, vat: 6 },
      dimensions: S02_DIMS,
    })

    expect(result.status).toBe('SUGGESTED')
    expect(result.gates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'SCENARIO_NOT_CONFIRMED', severity: 'WARN' }),
      ]),
    )
  })

  it('requires an event type when a scenario has multiple templates', () => {
    expect(() =>
      buildScenarioVoucher({
        scenarioCode: 'S-02',
        amounts: { settlement: 100, commission: 5, revenueNet: 100, vat: 0 },
        dimensions: S02_DIMS,
      }),
    ).toThrow(ScenarioVoucherError)
    try {
      buildScenarioVoucher({
        scenarioCode: 'S-02',
        amounts: { settlement: 100, commission: 5, revenueNet: 100, vat: 0 },
        dimensions: S02_DIMS,
      })
    } catch (error) {
      expect((error as ScenarioVoucherError).code).toBe('TEMPLATE_AMBIGUOUS')
    }
  })

  it('rejects a template used under the wrong scenario', () => {
    expect(() =>
      buildScenarioVoucher({
        templateCode: 'S02-PROMOTION',
        scenarioCode: 'S-16',
        amounts: { amount: 100 },
        dimensions: S02_DIMS,
      }),
    ).toThrow(ScenarioVoucherError)
    try {
      buildScenarioVoucher({
        templateCode: 'S02-PROMOTION',
        scenarioCode: 'S-16',
        amounts: { amount: 100 },
        dimensions: S02_DIMS,
      })
    } catch (error) {
      expect((error as ScenarioVoucherError).code).toBe('SCENARIO_MISMATCH')
    }
  })

  it('builds balanced S-16 parent revenue and elimination entries', () => {
    const revenue = buildScenarioVoucher({
      scenarioCode: 'S-16',
      eventType: 'PARENT_REVENUE',
      amounts: { feeGross: 106, feeNet: 100, vat: 6 },
      dimensions: S16_DIMS,
    })
    expect(revenue.status).toBe('SUGGESTED')
    expect(revenue.totalDebit).toBe(106)
    expect(revenue.totalCredit).toBe(106)

    const elimination = buildScenarioVoucher({
      templateCode: 'S16-ELIMINATION',
      amounts: { feeGross: 106, feeNet: 100, vat: 6 },
      dimensions: S16_DIMS,
    })
    expect(elimination.totalDebit).toBe(106)
    expect(elimination.totalCredit).toBe(106)
  })

  it('builds a balanced S-02 refund reversal as READY with sourceId', () => {
    const result = buildScenarioVoucher({
      templateCode: 'S02-REFUND',
      entityCode: 'FU',
      sourceId: 'REFUND-FU-202611-001',
      amounts: {
        refundSettlement: 97,
        refundCommission: 6,
        revenueNetRefund: 100,
        vatRefund: 3,
      },
      dimensions: S02_DIMS,
    })

    expect(result.status).toBe('READY')
    expect(result.gates).toEqual([])
    expect(result.entries.map((entry) => [entry.accountCode, entry.debit, entry.credit])).toEqual([
      ['6001', 100, 0],
      ['2221.02', 3, 0],
      ['6601.10', 0, 6],
      ['1012', 0, 97],
    ])
    expect(result.totalDebit).toBe(103)
    expect(result.totalCredit).toBe(103)
  })

  it('blocks a source-bound template without sourceId', () => {
    const result = buildScenarioVoucher({
      templateCode: 'S02-REFUND',
      entityCode: 'FU',
      amounts: { refundSettlement: 97, refundCommission: 0, revenueNetRefund: 100, vatRefund: 3 },
      dimensions: S02_DIMS,
    })

    expect(result.status).toBe('BLOCKED')
    expect(result.gates).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'MISSING_SOURCE_ID', severity: 'BLOCK' })]),
    )
  })

  it('blocks a template used on a disallowed entity', () => {
    const wrongEntity = buildScenarioVoucher({
      templateCode: 'S02-REFUND',
      entityCode: 'FY',
      sourceId: 'REFUND-FY-202611-001',
      amounts: { refundSettlement: 97, refundCommission: 0, revenueNetRefund: 100, vatRefund: 3 },
      dimensions: S02_DIMS,
    })
    expect(wrongEntity.status).toBe('BLOCKED')
    expect(wrongEntity.gates.some((gate) => gate.code === 'ENTITY_NOT_ALLOWED')).toBe(true)
  })

  it('builds store and HQ month-end 1012 zeroing mirror entries', () => {
    const storeDr = buildScenarioVoucher({
      templateCode: 'S02-1012-ZERO-STORE-DR',
      entityCode: 'FU',
      sourceId: 'ZERO-1012-FU-202611',
      amounts: { amount: 120 },
      dimensions: S02_DIMS,
    })
    expect(storeDr.status).toBe('READY')
    expect(storeDr.entries.map((entry) => [entry.accountCode, entry.debit, entry.credit])).toEqual([
      ['1221.05', 120, 0],
      ['1012', 0, 120],
    ])

    const hqDr = buildScenarioVoucher({
      templateCode: 'S02-1012-ZERO-HQ-DR',
      entityCode: 'FY',
      sourceId: 'ZERO-1012-FY-202611',
      amounts: { amount: 120 },
      dimensions: S02_DIMS,
    })
    expect(hqDr.status).toBe('READY')
    expect(hqDr.entries.map((entry) => [entry.accountCode, entry.debit, entry.credit])).toEqual([
      ['1012', 120, 0],
      ['2241.05', 0, 120],
    ])

    const storeCr = buildScenarioVoucher({
      templateCode: 'S02-1012-ZERO-STORE-CR',
      entityCode: 'SJ',
      sourceId: 'ZERO-1012-SJ-202611',
      amounts: { amount: 88 },
      dimensions: S02_DIMS,
    })
    expect(storeCr.status).toBe('READY')
    expect(storeCr.entries.map((entry) => entry.accountCode)).toEqual(['1012', '2241.05'])

    const hqCr = buildScenarioVoucher({
      templateCode: 'S02-1012-ZERO-HQ-CR',
      entityCode: 'FY',
      sourceId: 'ZERO-1012-FY-202611-CR',
      amounts: { amount: 88 },
      dimensions: S02_DIMS,
    })
    expect(hqCr.status).toBe('READY')
    expect(hqCr.entries.map((entry) => entry.accountCode)).toEqual(['1221.05', '1012'])

    const hqOnStore = buildScenarioVoucher({
      templateCode: 'S02-1012-ZERO-HQ-DR',
      entityCode: 'FU',
      sourceId: 'ZERO-1012-FU-202611-BAD',
      amounts: { amount: 120 },
      dimensions: S02_DIMS,
    })
    expect(hqOnStore.status).toBe('BLOCKED')
    expect(hqOnStore.gates.some((gate) => gate.code === 'ENTITY_NOT_ALLOWED')).toBe(true)
  })

  it('keeps S-07 and S-16 on existing detail accounts', () => {
    const fee = buildScenarioVoucher({
      templateCode: 'S07-BANK-FEE',
      amounts: { amount: 10 },
      dimensions: { bankAccount: '9760' },
    })
    expect(fee.entries[0].accountCode).toBe('6603.04')

    const receivable = buildScenarioVoucher({
      scenarioCode: 'S-16',
      eventType: 'PARENT_REVENUE',
      amounts: { feeGross: 106, feeNet: 100, vat: 6 },
      dimensions: S16_DIMS,
    })
    expect(receivable.entries[0].accountCode).toBe('1122.01')
  })

  it('keeps the catalog aligned with the scenario master list', () => {
    const catalog = listScenarioCatalog()
    expect(SCENARIO_CATALOG).toHaveLength(21)
    expect(SCENARIO_TEMPLATES).toHaveLength(19)
    expect(catalog.summary).toEqual({
      total: 21,
      confirmed: 1,
      pending: 4,
      draft: 15,
      waitingData: 1,
    })
    const s02 = catalog.items.find((item) => item.code === 'S-02')
    expect(s02?.templates.map((template) => template.code)).toEqual([
      'S02-PLATFORM-SETTLE',
      'S02-PROMOTION',
      'S02-WITHDRAWAL',
      'S02-REFUND',
      'S02-1012-ZERO-STORE-DR',
      'S02-1012-ZERO-STORE-CR',
      'S02-1012-ZERO-HQ-DR',
      'S02-1012-ZERO-HQ-CR',
    ])
    expect(s02?.templates.every((template) => !('missing' in template))).toBe(true)
  })
})