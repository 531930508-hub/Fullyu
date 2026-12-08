import * as path from 'path'
import { parseMgmtPackWorkbook, summarizeMgmtPackRows } from '../src/modules/finance-group/parsers/mgmt-pack.parser'
import { loadWorkbookFromFile } from '../src/modules/finance-group/parsers/workbook'

const DATA_DIR = process.env.FINANCE_DATA_DIR || '/Users/th/Desktop/Fullyu-Finance'
const PACK_FILE = path.join(
  DATA_DIR,
  '03-数据源与历史账/清洗结果/管理口径/轻疗_管报数据集_202507-202610_v2_20261208.xlsx',
)

describe('finance group management pack parser', () => {
  it('parses seven sheets with dual-caliber totals', async () => {
    const wb = await loadWorkbookFromFile(PACK_FILE)
    const result = parseMgmtPackWorkbook(wb, path.basename(PACK_FILE), 'test-file-hash')
    expect(result.errors).toEqual([])

    const summary = summarizeMgmtPackRows(result.rows)
    expect(summary).toEqual({
      costLines: 1764,
      costAmountA: 4988780.36,
      costAmountB: 4988780.36,
      depreciationAssets: 30,
      depreciationAmountA: 209675.28,
      depreciationAmountB: 82520.26,
      depreciationMonths: 16,
      rentRows: 28,
      hqFeeRows: 26,
      monthlyRows: 37,
      monthlyRevenueRows: 16,
      monthlyRevenueTotal: 4272805.36,
    })

    const totalA = Math.round((summary.costAmountA + summary.depreciationAmountA) * 100) / 100
    const totalB = Math.round((summary.costAmountB + summary.depreciationAmountB) * 100) / 100
    expect(totalA).toBe(5198455.64)
    expect(totalB).toBe(5071300.62)

    const expected = (result.meta?.expected || {}) as Record<string, number>
    expect(expected['成本A合计']).toBe(5198455.64)
    expect(expected['成本B合计']).toBe(5071300.62)
    expect(expected['折旧A合计']).toBe(209675.28)
    expect(expected['折旧B合计']).toBe(82520.26)
    expect(expected['房租合同合计']).toBe(831143.26)
    expect(expected['房租实付合计']).toBe(936066.19)
    expect(expected['管理费净额合计']).toBe(639132.91)
    expect(expected['管理费发票合计']).toBe(677480.89)
    expect(expected['月度收入合计']).toBe(4260886.08)
    expect(expected['收入清洗合计']).toBe(4272805.36)
  })

  it('recomputes rent, fee and monthly totals from parsed rows', async () => {
    const wb = await loadWorkbookFromFile(PACK_FILE)
    const result = parseMgmtPackWorkbook(wb, path.basename(PACK_FILE), 'test-file-hash')
    const sum = (kind: string, key: string) =>
      Math.round(
        result.rows
          .filter((row) => row.data.kind === kind)
          .reduce((acc, row) => acc + Number((row.data as unknown as Record<string, number>)[key] || 0), 0) * 100,
      ) / 100

    expect(sum('RENT', 'contractTotal')).toBe(831143.26)
    expect(sum('RENT', 'paidRentProperty')).toBe(936066.19)
    expect(sum('HQ_FEE', 'feeNet')).toBe(639132.91)
    expect(sum('HQ_FEE', 'invoiceInclTax')).toBe(677480.89)
    expect(sum('MONTHLY', 'revenue')).toBe(4260886.08)
    expect(sum('MONTHLY_REVENUE', 'revenueInclTax')).toBe(4272805.36)
  })
})