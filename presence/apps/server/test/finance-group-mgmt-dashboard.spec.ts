import * as fs from 'fs'
import * as path from 'path'
import { parseMgmtPackWorkbook } from '../src/modules/finance-group/parsers/mgmt-pack.parser'
import { loadWorkbookFromFile } from '../src/modules/finance-group/parsers/workbook'
import { buildMgmtDashboard } from '../src/modules/finance-reporting/dashboard/build-mgmt-dashboard'
import { MANAGEMENT_DASHBOARD_UI_SUPPORT } from '../src/modules/finance-reporting/dashboard/management-dashboard.ui-support'
import { LEGACY_MANAGEMENT_DASHBOARD_SNAPSHOT } from './fixtures/management-dashboard.legacy'

const DATA_DIR = process.env.FINANCE_DATA_DIR || '/Users/th/Desktop/Fullyu-Finance'
const PACK_FILE = path.join(
  DATA_DIR,
  '03-数据源与历史账/清洗结果/管理口径/轻疗_管报数据集_202507-202610_v2_20261208.xlsx',
)
const DRILL_FIXTURE = path.join(__dirname, 'fixtures/mgmt-drilldown.expected.json')

function assertClose(actual: unknown, expected: unknown, pathText = '$'): void {
  if (typeof expected === 'number' && typeof actual === 'number') {
    if (Math.abs(actual - expected) > 0.011) {
      throw new Error(`${pathText}: ${actual} != ${expected}`)
    }
    return
  }
  if (expected === null || typeof expected !== 'object') {
    if (actual !== expected) throw new Error(`${pathText}: ${String(actual)} != ${String(expected)}`)
    return
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) throw new Error(`${pathText}: 不是数组`)
    if (actual.length !== expected.length) throw new Error(`${pathText}: 长度 ${actual.length} != ${expected.length}`)
    expected.forEach((item, index) => assertClose(actual[index], item, `${pathText}[${index}]`))
    return
  }
  if (actual === null || typeof actual !== 'object') throw new Error(`${pathText}: 不是对象`)
  const actualKeys = Object.keys(actual as Record<string, unknown>).sort()
  const expectedKeys = Object.keys(expected as Record<string, unknown>).sort()
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    throw new Error(`${pathText}: 键不一致 ${actualKeys.join(',')} != ${expectedKeys.join(',')}`)
  }
  for (const key of expectedKeys) {
    assertClose(
      (actual as Record<string, unknown>)[key],
      (expected as Record<string, unknown>)[key],
      `${pathText}.${key}`,
    )
  }
}

async function loadBuild() {
  const wb = await loadWorkbookFromFile(PACK_FILE)
  const result = parseMgmtPackWorkbook(wb, path.basename(PACK_FILE), 'test-file-hash')
  expect(result.errors).toEqual([])
  const rows = result.rows.map((row) => row.data)
  return buildMgmtDashboard({
    asOf: '2026-12-08',
    costLines: rows.filter((row) => row.kind === 'COST'),
    depreciation: rows.filter((row) => row.kind === 'DEPRECIATION'),
    monthly: rows.filter((row) => row.kind === 'MONTHLY'),
    monthlyRevenue: rows.filter((row) => row.kind === 'MONTHLY_REVENUE'),
  })
}

describe('management dashboard from database rows', () => {
  it('rebuilds every number of the legacy snapshot', async () => {
    const { snapshot } = await loadBuild()
    const actual = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>
    const expected = JSON.parse(JSON.stringify(LEGACY_MANAGEMENT_DASHBOARD_SNAPSHOT)) as Record<string, unknown>
    delete (actual.meta as Record<string, unknown>).asOf
    delete (expected.meta as Record<string, unknown>).asOf
    assertClose(actual, expected)
  })

  it('keeps dashboard UI sections consistent with the database snapshot', async () => {
    const { snapshot } = await loadBuild()
    const summary = (snapshot as Record<string, any>).summary
    const views = (snapshot as Record<string, any>).views
    const ui = JSON.parse(JSON.stringify(MANAGEMENT_DASHBOARD_UI_SUPPORT)) as Record<string, any>

    expect(ui.totals.revenue).toBeCloseTo(summary.revenue.group, 2)
    expect(ui.totals.storeRevenue).toBeCloseTo(summary.revenue.stores, 2)
    expect(ui.totals.storeContribution).toBeCloseTo(summary.contributionBefore.stores, 2)
    expect(ui.totals.pending).toBeCloseTo(summary.pendingCost, 2)
    expect(ui.totalsA.groupCash).toBeCloseTo(views.A.groupContribution, 2)
    expect(ui.totalsB.groupCash).toBeCloseTo(views.B.groupContribution, 2)

    const storeMonths = Object.values(ui.storeMonth as Record<string, Record<string, any>>).flatMap((months) =>
      Object.values(months),
    )
    const sum = (pick: (row: Record<string, any>) => number) => storeMonths.reduce((acc, row) => acc + pick(row), 0)
    expect(sum((row) => row.revenue.total)).toBeCloseTo(summary.revenue.stores, 2)
    expect(sum((row) => row.costTotal)).toBeCloseTo(summary.directCost.stores, 2)
  })

  it('keeps the seven L1 cost tree, A/B caliber and three tiers configurable', async () => {
    const { drilldown } = await loadBuild()
    const built = JSON.parse(JSON.stringify(drilldown)) as Record<string, any>
    const expected = JSON.parse(fs.readFileSync(DRILL_FIXTURE, 'utf-8')) as Record<string, any>
    expect(built.version).toBe('v3-cost-drilldown-db')
    expect(built.period).toBe(expected.period)
    expect(built.base).toEqual(expected.base)
    expect(built.pending).toBe(5991.93)
    expect(built.lowConfidence).toBe(26020.24)
    expect(built.tiers.conservative.A).toBe(5204447.57)
    expect(built.tiers.conservative.B).toBe(5077292.55)
    expect(built.tiers.optimistic.A).toBe(5172435.4)
    expect(built.tiers.optimistic.B).toBe(5045280.38)

    const l1Keys = built.l1.map((item: Record<string, unknown>) => item.key)
    expect(l1Keys).toEqual(['main', 'sales', 'mgmt', 'finance', 'dep', 'opening', 'unclassified'])
    const totalA = built.l1.reduce((sum: number, item: Record<string, number>) => sum + item.amountA, 0)
    const totalB = built.l1.reduce((sum: number, item: Record<string, number>) => sum + item.amountB, 0)
    expect(Math.round(totalA * 100)).toBe(519845564)
    expect(Math.round(totalB * 100)).toBe(507130062)

    const rowCount = built.l1.reduce(
      (sum: number, item: Record<string, any>) =>
        sum + item.l2.reduce((acc: number, l2: Record<string, any>) => acc + l2.rows.length, 0),
      0,
    )
    expect(rowCount).toBe(1794)
    const ids = new Set(
      built.l1.flatMap((item: Record<string, any>) => item.l2.flatMap((l2: Record<string, any>) => l2.rows.map((row: Record<string, unknown>) => row.id))),
    )
    expect(ids.size).toBe(1794)

    const byKey = Object.fromEntries(built.l1.map((item: Record<string, any>) => [item.key, item]))
    expect(byKey.main.countA).toBe(726)
    expect(byKey.sales.countA).toBe(217)
    expect(byKey.mgmt.countA).toBe(510)
    expect(byKey.finance.countA).toBe(51)
    expect(byKey.dep.countA).toBe(26)
    expect(byKey.dep.countB).toBe(20)
    expect(byKey.opening.countA).toBe(12)
    expect(byKey.unclassified.countA).toBe(245)

    const comparable = JSON.parse(JSON.stringify(built))
    delete comparable.version
    comparable.l1.forEach((item: Record<string, any>) => item.l2.forEach((l2: Record<string, any>) => delete l2.rows))
    const expectedComparable = JSON.parse(JSON.stringify(expected))
    delete expectedComparable.version
    assertClose(comparable, expectedComparable)
  })

  it('fails loudly when no monthly revenue is present', async () => {
    const wb = await loadWorkbookFromFile(PACK_FILE)
    const result = parseMgmtPackWorkbook(wb, path.basename(PACK_FILE), 'test-file-hash')
    const rows = result.rows.map((row) => row.data)
    expect(() =>
      buildMgmtDashboard({
        asOf: '2026-12-08',
        costLines: rows.filter((row) => row.kind === 'COST'),
        depreciation: rows.filter((row) => row.kind === 'DEPRECIATION'),
        monthly: rows.filter((row) => row.kind === 'MONTHLY'),
        monthlyRevenue: [],
      }),
    ).toThrow('缺少月度收入')
  })
})