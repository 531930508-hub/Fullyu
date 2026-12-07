// 管报快照纯函数构建器：输入 fg_mgmt_* 行，输出与静态快照同构的数据。
// 口径差异只应通过 mgmt-dashboard.config.ts 调整，这里只做取数与勾稽。

import {
  MGMT_CAVEATS,
  MGMT_HELP,
  MGMT_META_TEXT,
  MGMT_SOURCES,
} from './mgmt-dashboard.text'
import {
  MGMT_COST_STRUCTURE,
  MGMT_DEP_B_EXCLUDED_L2,
  MGMT_DRILL_META,
  MGMT_DRILL_NOTES,
  MGMT_HQ_BREAKDOWN,
  MGMT_L1_DEFS,
  MGMT_L1_ORDER,
  MGMT_L2_HELP,
  MGMT_L2_ORDER,
  MGMT_LOW_CONFIDENCE,
  MGMT_OUT_OF_TABLE,
  MGMT_PENDING_COST,
  MGMT_STORES,
  MGMT_UNSPLIT,
  MGMT_VIEW_DEFS,
} from './mgmt-dashboard.config'

export interface MgmtDashboardCostLine {
  period: string
  lineDate: Date | null
  entityCode: string
  storeName: string
  l1Key: string
  l1Name: string
  l2Key: string
  l2Name: string
  party: string | null
  summary: string | null
  amountA: number
  amountB: number
  source: string | null
  invoiceStatus: string | null
  invoiceNo: string | null
  note: string | null
  sourceRef: string | null
  sourceRow: number
}

export interface MgmtDashboardDepreciation {
  storeName: string
  assetName: string
  category: string
  l2Key: string
  originalValue: number
  currentAmountA: number
  currentAmountB: number
  note: string | null
  sourceRow: number
}

export interface MgmtDashboardMonthly {
  period: string
  entityCode: string
  storeName: string
  revenue: number
  directCostSubtotal: number
  managementFee: number
}

export interface MgmtDashboardMonthlyRevenue {
  period: string
  revenueInclTax: number
}

export interface MgmtDashboardInput {
  asOf: string
  costLines: MgmtDashboardCostLine[]
  depreciation: MgmtDashboardDepreciation[]
  monthly: MgmtDashboardMonthly[]
  monthlyRevenue: MgmtDashboardMonthlyRevenue[]
}

type MonthBucket = {
  revenue: number
  directCost: number
  directContribution: number
  managementFee: number
  afterFeeContribution: number
}

type OpeningMonth = {
  sjLabor: number
  sjRent: number
  sjTotal: number
  yjRent: number
  total: number
  revenue: number
  directCost: number
  directContribution: number
  managementFee: number
  afterFeeContribution: number
}

type StructureDef = {
  key: string
  name: string
  kind: string
  l1?: string
  l2?: string
  opening?: string
}

type HqDef = {
  key: string
  name: string
  nameB?: string
  l2?: string
  residual?: boolean
  dep?: boolean
  note?: string
}

const cents = (value: number): number => Math.round((value + Number.EPSILON) * 100)
const r2 = (value: number): number => cents(value) / 100

function sumCents<T>(items: T[], pick: (item: T) => number): number {
  return items.reduce((acc, item) => acc + cents(pick(item)), 0)
}

function money(centsValue: number): string {
  let value = centsValue / 100
  if (Math.abs(value) < 0.005) value = 0
  const decimals = Number.isInteger(value) ? 0 : 2
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: 2,
  })
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function emptyMonth(): MonthBucket {
  return {
    revenue: 0,
    directCost: 0,
    directContribution: 0,
    managementFee: 0,
    afterFeeContribution: 0,
  }
}

function emptyOpeningMonth(): OpeningMonth {
  return {
    sjLabor: 0,
    sjRent: 0,
    sjTotal: 0,
    yjRent: 0,
    total: 0,
    revenue: 0,
    directCost: 0,
    directContribution: 0,
    managementFee: 0,
    afterFeeContribution: 0,
  }
}

export function buildMgmtDashboard(input: MgmtDashboardInput): {
  snapshot: Record<string, unknown>
  drilldown: Record<string, unknown>
} {
  const months = Array.from(new Set(input.monthlyRevenue.map((row) => row.period))).sort()
  if (!months.length) throw new Error('管理口径数据集缺少月度收入，无法生成快照')

  const costA = sumCents(input.costLines, (row) => row.amountA)
  const costB = sumCents(input.costLines, (row) => row.amountB)
  const depA = sumCents(input.depreciation, (row) => row.currentAmountA)
  const depB = sumCents(input.depreciation, (row) => row.currentAmountB)
  const costTotalA = costA + depA
  const costTotalB = costB + depB

  const l2Cents = (l1: string, l2: string, view: 'A' | 'B'): number =>
    sumCents(
      input.costLines.filter((row) => row.l1Key === l1 && row.l2Key === l2),
      (row) => (view === 'A' ? row.amountA : row.amountB),
    )

  const depL2Cents = (l2: string): number =>
    sumCents(
      input.depreciation.filter((row) => row.l2Key === l2),
      (row) => row.currentAmountA,
    )

  const renovationA = depL2Cents('renovation')
  const softwareA = depL2Cents('software')
  const equipmentA = depL2Cents('equipment')
  const excludedB = MGMT_DEP_B_EXCLUDED_L2.reduce((acc, l2) => acc + depL2Cents(l2), 0)
  const originalTotal = sumCents(input.depreciation, (row) => row.originalValue)
  const salary = l2Cents('mgmt', 'salary', 'A')
  const warehouse = l2Cents('mgmt', 'warehouse', 'A')

  const openingLines = input.costLines.filter((row) => row.l1Key === 'opening')
  const opening = {
    sjLabor: sumCents(openingLines.filter((row) => row.l2Key === 'sj_labor'), (row) => row.amountA),
    sjRent: sumCents(openingLines.filter((row) => row.l2Key === 'sj_rent'), (row) => row.amountA),
    yjRent: sumCents(openingLines.filter((row) => row.l2Key === 'yj_rent'), (row) => row.amountA),
  }
  const openingSjTotal = opening.sjLabor + opening.sjRent
  const openingTotal = openingSjTotal + opening.yjRent

  const monthly: Record<string, Record<string, MonthBucket | OpeningMonth>> = {
    FU: {},
    SJ: {},
    YJ: {},
    OPEN: {},
    ALL: {},
  }
  for (const month of months) {
    monthly.FU[month] = emptyMonth()
    monthly.SJ[month] = emptyMonth()
    monthly.YJ[month] = emptyMonth()
    monthly.OPEN[month] = emptyOpeningMonth()
    monthly.ALL[month] = emptyMonth()
  }

  const storeRows = input.monthly.filter(
    (row) =>
      (row.entityCode === 'FU' && row.storeName === '富愈') ||
      (row.entityCode === 'SJ' && row.storeName === '世纪汇'),
  )
  for (const row of storeRows) {
    const bucket = row.entityCode === 'FU' ? 'FU' : 'SJ'
    if (!months.includes(row.period)) continue
    const target = monthly[bucket][row.period] as MonthBucket
    const revenue = cents(row.revenue)
    const directCost = cents(row.directCostSubtotal)
    const fee = cents(row.managementFee)
    target.revenue = revenue / 100
    target.directCost = directCost / 100
    target.directContribution = (revenue - directCost) / 100
    target.managementFee = fee / 100
    target.afterFeeContribution = (revenue - directCost - fee) / 100
  }

  for (const line of openingLines) {
    if (!months.includes(line.period)) continue
    const target = monthly.OPEN[line.period] as OpeningMonth
    const yj = monthly.YJ[line.period] as MonthBucket
    if (line.l2Key === 'sj_labor') target.sjLabor = (cents(target.sjLabor) + cents(line.amountA)) / 100
    if (line.l2Key === 'sj_rent') target.sjRent = (cents(target.sjRent) + cents(line.amountA)) / 100
    if (line.l2Key === 'yj_rent') {
      target.yjRent = (cents(target.yjRent) + cents(line.amountA)) / 100
      yj.directCost = (cents(yj.directCost) + cents(line.amountA)) / 100
      yj.directContribution = cents(-yj.directCost) / 100
      yj.afterFeeContribution = cents(-yj.directCost) / 100
    }
  }
  for (const month of months) {
    const target = monthly.OPEN[month] as OpeningMonth
    target.sjTotal = (cents(target.sjLabor) + cents(target.sjRent)) / 100
    target.total = (cents(target.sjTotal) + cents(target.yjRent)) / 100
    target.directCost = target.total
    target.directContribution = -target.total
    target.afterFeeContribution = -target.total

    const fu = monthly.FU[month] as MonthBucket
    const sj = monthly.SJ[month] as MonthBucket
    const all = monthly.ALL[month] as MonthBucket
    const revenue = cents(fu.revenue) + cents(sj.revenue)
    const directCost = cents(fu.directCost) + cents(sj.directCost)
    const fee = cents(fu.managementFee) + cents(sj.managementFee)
    all.revenue = revenue / 100
    all.directCost = directCost / 100
    all.directContribution = (revenue - directCost) / 100
    all.managementFee = fee / 100
    all.afterFeeContribution = (revenue - directCost - fee) / 100
  }

  const fuRevenue = sumCents(storeRows.filter((row) => row.entityCode === 'FU'), (row) => row.revenue)
  const sjRevenue = sumCents(storeRows.filter((row) => row.entityCode === 'SJ'), (row) => row.revenue)
  const storesRevenue = fuRevenue + sjRevenue
  const groupRevenue = sumCents(input.monthlyRevenue, (row) => row.revenueInclTax)
  const unallocatedRevenue = groupRevenue - storesRevenue

  const fuDirectCost = sumCents(
    storeRows.filter((row) => row.entityCode === 'FU'),
    (row) => row.directCostSubtotal,
  )
  const sjDirectCost = sumCents(
    storeRows.filter((row) => row.entityCode === 'SJ'),
    (row) => row.directCostSubtotal,
  )
  const storesDirectCost = fuDirectCost + sjDirectCost
  const directCostGroup = storesDirectCost + openingTotal

  const hqCostA = costTotalA - directCostGroup
  const hqCostB = costTotalB - directCostGroup

  const feeFu = sumCents(storeRows.filter((row) => row.entityCode === 'FU'), (row) => row.managementFee)
  const feeSj = sumCents(storeRows.filter((row) => row.entityCode === 'SJ'), (row) => row.managementFee)
  const storesFee = feeFu + feeSj

  const beforeFu = fuRevenue - fuDirectCost
  const beforeSj = sjRevenue - sjDirectCost
  const contributionBefore = {
    FU: beforeFu / 100,
    SJ: beforeSj / 100,
    stores: (beforeFu + beforeSj) / 100,
    sjOpening: -openingSjTotal / 100,
    yj: -opening.yjRent / 100,
    hq: -hqCostA / 100,
    unallocated: unallocatedRevenue / 100,
    group: (groupRevenue - costTotalA) / 100,
  }

  const contributionAfter = {
    FU: (beforeFu - feeFu) / 100,
    SJ: (beforeSj - feeSj) / 100,
    stores: (beforeFu + beforeSj - storesFee) / 100,
    sjOpening: -openingSjTotal / 100,
    yj: -opening.yjRent / 100,
    hq: (-hqCostA + storesFee) / 100,
    unallocated: unallocatedRevenue / 100,
    group: (groupRevenue - costTotalA) / 100,
  }

  const revenueSummary = {
    FU: fuRevenue / 100,
    SJ: sjRevenue / 100,
    stores: storesRevenue / 100,
    sjOpening: 0,
    yj: 0,
    hq: 0,
    unallocated: unallocatedRevenue / 100,
    group: groupRevenue / 100,
  }

  const directCostSummary = {
    FU: fuDirectCost / 100,
    SJ: sjDirectCost / 100,
    stores: storesDirectCost / 100,
    sjOpening: openingSjTotal / 100,
    yj: opening.yjRent / 100,
    hq: 0,
    unallocated: 0,
    group: directCostGroup / 100,
  }

  const managementFeeSummary = {
    FU: -feeFu / 100,
    SJ: -feeSj / 100,
    stores: -storesFee / 100,
    sjOpening: 0,
    yj: 0,
    hq: storesFee / 100,
    unallocated: 0,
    group: 0,
  }

  const hqCostSummary = {
    FU: 0,
    SJ: 0,
    stores: 0,
    sjOpening: 0,
    yj: 0,
    hq: hqCostA / 100,
    unallocated: 0,
    group: hqCostA / 100,
  }

  const openingSummary = {
    sjLabor: opening.sjLabor / 100,
    sjRent: opening.sjRent / 100,
    sjTotal: openingSjTotal / 100,
    yjRent: opening.yjRent / 100,
    yjTotal: opening.yjRent / 100,
    total: openingTotal / 100,
  }

  const storeContribution = storesRevenue - storesDirectCost
  const groupContributionA = groupRevenue - costTotalA
  const groupContributionB = groupRevenue - costTotalB
  const pendingCost = cents(MGMT_PENDING_COST)
  const lowConfidence = cents(MGMT_LOW_CONFIDENCE)

  const buildCostStructure = (view: 'A' | 'B') =>
    (MGMT_COST_STRUCTURE as readonly StructureDef[]).map((def) => {
      let value: number
      if (def.kind === '门店') value = l2Cents(def.l1!, def.l2!, view)
      else if (def.kind === '开办') value = def.opening === '世纪汇' ? openingSjTotal : opening.yjRent
      else value = view === 'A' ? hqCostA : hqCostB
      const item: Record<string, unknown> = {
        name: def.name,
        value: value / 100,
        kind: def.kind,
      }
      if (def.key === 'sjOpening') item.note = `人工 ${money(opening.sjLabor)} + 租金物业 ${money(opening.sjRent)}；不进经营损益`
      if (def.key === 'yjOpening') item.note = `传希房租 ${money(opening.yjRent)}；新店未开业，无收入`
      if (def.key === 'hq' && view === 'B') item.note = `已剔除装修/软件摊销 ${money(excludedB)}`
      return item
    })

  const buildHqBreakdown = (view: 'A' | 'B') => {
    const viewHqCost = view === 'A' ? hqCostA : hqCostB
    const viewDep = view === 'A' ? depA : depB
    const other = viewHqCost - salary - warehouse - viewDep
    return (MGMT_HQ_BREAKDOWN as readonly HqDef[]).map((def) => {
      let value: number
      if (def.l2) value = l2Cents('mgmt', def.l2, 'A')
      else if (def.dep) value = viewDep
      else value = other
      const item: Record<string, unknown> = {
        name: view === 'B' && def.nameB ? def.nameB : def.name,
        value: value / 100,
      }
      if (def.dep) {
        item.note =
          view === 'A'
            ? `资本性支出 ${money(originalTotal)} 按 36 个月直线；装修 ${money(renovationA)} + 软件 ${money(softwareA)} + 设备/其他 ${money(equipmentA)}`
            : `已剔除装修摊销 ${money(renovationA)} 与软件摊销 ${money(softwareA)}；保留设备/软装等其他折旧 ${money(equipmentA)}`
      } else if (def.note) {
        item.note = def.note
      }
      return item
    })
  }

  const buildGroupBridge = (view: 'A' | 'B') => {
    const viewHqCost = view === 'A' ? hqCostA : hqCostB
    const viewDep = view === 'A' ? depA : depB
    const viewHqNet = -viewHqCost + storesFee
    const other = viewHqCost - salary - warehouse - viewDep
    const hqNote =
      view === 'A'
        ? `管理岗 ${money(salary)} + 其他公共 ${money(other)} + 折旧 ${money(viewDep)} + 仓储 ${money(warehouse)}`
        : `管理岗 ${money(salary)} + 其他公共 ${money(other)} + 设备/其他折旧 ${money(viewDep)} + 仓储 ${money(warehouse)}；已剔除装修/软件摊销 ${money(excludedB)}`
    const totalNote =
      view === 'A'
        ? `${money(groupRevenue)} − ${money(costTotalA)}`
        : `${money(groupRevenue)} − ${money(costTotalB)}（已剔除装修/软件摊销 ${money(excludedB)}）`
    return [
      {
        name: '两店经营期直接贡献',
        delta: storeContribution / 100,
        kind: 'start',
        note: `富愈 ${money(beforeFu)} + 世纪福愈 ${money(beforeSj)}；不含开办费、总部、未分摊`,
      },
      {
        name: '世纪汇开办费',
        delta: -openingSjTotal / 100,
        kind: 'neg',
        note: `2025-07～12 人工 ${money(opening.sjLabor)} + 租金物业 ${money(opening.sjRent)}；不进经营损益`,
      },
      {
        name: '云阶开办费',
        delta: -opening.yjRent / 100,
        kind: 'neg',
        note: `传希房租 ${money(opening.yjRent)}；新店未开业，无收入`,
      },
      {
        name: '总部费用',
        delta: -viewHqCost / 100,
        kind: 'neg',
        note: hqNote,
      },
      {
        name: '未分摊美团收入',
        delta: unallocatedRevenue / 100,
        kind: 'pos',
        note: `账户级 ${money(unallocatedRevenue)}，不硬分到门店`,
      },
      {
        name: '集团经营贡献',
        delta: (view === 'A' ? groupContributionA : groupContributionB) / 100,
        kind: 'total',
        note: totalNote,
      },
    ]
  }

  const buildView = (view: 'A' | 'B') => {
    const def = MGMT_VIEW_DEFS[view]
    const viewHqCost = view === 'A' ? hqCostA : hqCostB
    const groupContribution = view === 'A' ? groupContributionA : groupContributionB
    return {
      key: view,
      label: def.label,
      short: def.short,
      note: def.note,
      costTotal: (view === 'A' ? costTotalA : costTotalB) / 100,
      hqCost: viewHqCost / 100,
      hqNet: (-viewHqCost + storesFee) / 100,
      groupContribution: groupContribution / 100,
      depreciation: {
        total: (view === 'A' ? depA : depB) / 100,
        renovation: view === 'A' ? renovationA / 100 : 0,
        software: view === 'A' ? softwareA / 100 : 0,
        equipmentOther: equipmentA / 100,
        excluded: view === 'A' ? 0 : excludedB / 100,
      },
      pendingCost: 0,
      pendingIncluded: false,
      pendingImpact: (groupContribution - pendingCost) / 100,
      costStructure: buildCostStructure(view),
      hqBreakdown: buildHqBreakdown(view),
      groupBridge: buildGroupBridge(view),
    }
  }

  const meta = {
    title: MGMT_META_TEXT.title,
    subtitle: MGMT_META_TEXT.subtitle,
    period: `${months[0]} 至 ${months[months.length - 1]}`,
    periodLabel: `${months.length} 个月`,
    currency: MGMT_META_TEXT.currency,
    asOf: input.asOf,
    status: MGMT_META_TEXT.status,
    source: MGMT_META_TEXT.source,
    basis: MGMT_META_TEXT.basis,
  }

  const snapshot = {
    meta,
    months,
    stores: MGMT_STORES,
    monthly,
    opening: openingSummary,
    summary: {
      revenue: revenueSummary,
      directCost: directCostSummary,
      hqCost: hqCostSummary,
      managementFee: managementFeeSummary,
      contributionBefore,
      contributionAfter,
      opening: openingSummary,
      costTotal: costTotalA / 100,
      costTotalB: costTotalB / 100,
      costStructure: buildCostStructure('A'),
      costStructureB: buildCostStructure('B'),
      hqBreakdown: buildHqBreakdown('A'),
      hqBreakdownB: buildHqBreakdown('B'),
      groupBridge: buildGroupBridge('A'),
      groupBridgeB: buildGroupBridge('B'),
      managementBridge: [
        { name: '富愈管理费', value: feeFu / 100, side: '门店成本' },
        { name: '世纪福愈管理费', value: feeSj / 100, side: '门店成本' },
        { name: '门店合计', value: storesFee / 100, side: '门店成本' },
        { name: '总部管理费收入', value: storesFee / 100, side: '总部收入' },
        { name: '集团抵销', value: 0, side: '合并' },
      ],
      pendingCost: pendingCost / 100,
      pendingIncluded: false,
      depreciation: {
        total: depA / 100,
        renovation: renovationA / 100,
        software: softwareA / 100,
        equipmentOther: equipmentA / 100,
        excludedB: excludedB / 100,
      },
    },
    views: {
      A: buildView('A'),
      B: buildView('B'),
    },
    help: MGMT_HELP,
    caveats: MGMT_CAVEATS,
    sources: MGMT_SOURCES,
  }

  const drilldown = buildDrilldown(input, {
    months,
    costTotalA,
    costTotalB,
  })

  return { snapshot, drilldown }
}

function buildDrilldown(
  input: MgmtDashboardInput,
  ctx: {
    months: string[]
    costTotalA: number
    costTotalB: number
  },
): Record<string, unknown> {
  const groups = new Map<string, Array<{ row: Record<string, unknown>; sourceRow: number }>>()

  const push = (key: string, row: Record<string, unknown>, sourceRow: number) => {
    const list = groups.get(key) || []
    list.push({ row, sourceRow })
    groups.set(key, list)
  }

  for (const line of input.costLines) {
    push(
      `${line.l1Key}.${line.l2Key}`,
      {
        l1: line.l1Key,
        l2: line.l2Key,
        date: line.lineDate ? isoDate(line.lineDate) : '',
        month: line.period,
        store: line.storeName,
        party: line.party || '',
        summary: line.summary || '',
        amountA: r2(line.amountA),
        amountB: r2(line.amountB),
        source: line.source || '',
        inv: line.invoiceStatus || '',
        invNo: line.invoiceNo || '',
        note: line.note || '',
        ref: line.sourceRef || '',
      },
      line.sourceRow,
    )
  }
  for (const line of input.depreciation) {
    push(
      `dep.${line.l2Key}`,
      {
        l1: 'dep',
        l2: line.l2Key,
        date: '',
        month: '全期',
        store: line.storeName,
        party: line.assetName,
        summary: `资本性支出-${line.category} · 36个月直线摊销`,
        amountA: r2(line.currentAmountA),
        amountB: r2(line.currentAmountB),
        source: '折旧计提',
        inv: '非发票类',
        invNo: '',
        note: line.note || '',
        ref: `15表#${line.sourceRow}`,
      },
      line.sourceRow,
    )
  }

  const l2Rows = new Map<string, Array<Record<string, unknown>>>()
  const l2Meta = new Map<string, { name: string; zero: boolean; status: string }>()
  let nextId = 1
  for (const l1 of MGMT_L1_ORDER) {
    for (const l2 of MGMT_L2_ORDER[l1] || []) {
      const key = `${l1}.${l2}`
      const entries = (groups.get(key) || []).slice().sort((a, b) => {
        const monthA = String(a.row.month)
        const monthB = String(b.row.month)
        if (monthA !== monthB) return monthA === '全期' ? 1 : monthB === '全期' ? -1 : monthA.localeCompare(monthB)
        const dateA = String(a.row.date)
        const dateB = String(b.row.date)
        if (dateA !== dateB) return dateA.localeCompare(dateB)
        return a.sourceRow - b.sourceRow
      })
      const rows: Array<Record<string, unknown>> = entries.map((entry) => ({ id: nextId++, ...entry.row }))
      l2Rows.set(key, rows)
      const help = MGMT_L2_HELP[key]
      l2Meta.set(key, {
        name: help?.name || l2,
        zero: help?.zero ?? rows.every((row) => Number(row.amountA) === 0 && Number(row.amountB) === 0),
        status: help?.status || '已归类',
      })
    }
  }

  const l1 = MGMT_L1_ORDER.map((l1Key) => {
    const l2Keys = MGMT_L2_ORDER[l1Key] || []
    const l2 = l2Keys.map((l2Key) => {
      const key = `${l1Key}.${l2Key}`
      const rows = l2Rows.get(key) || []
      const amountA = sumCents(rows, (row) => Number(row.amountA))
      const amountB = sumCents(rows, (row) => Number(row.amountB))
      const countA = rows.filter((row) => cents(Number(row.amountA)) !== 0).length
      const countB = rows.filter((row) => cents(Number(row.amountB)) !== 0).length
      const meta = l2Meta.get(key)!
      return {
        key: l2Key,
        name: meta.name,
        amountA: amountA / 100,
        amountB: amountB / 100,
        countA,
        countB,
        zero: meta.zero,
        status: meta.status,
        help: MGMT_L2_HELP[key]?.help || null,
        rows,
      }
    })
    const def = MGMT_L1_DEFS[l1Key]
    return {
      key: l1Key,
      name: def?.name || l1Key,
      amountA: sumCents(l2, (item) => item.amountA) / 100,
      amountB: sumCents(l2, (item) => item.amountB) / 100,
      countA: l2.reduce((acc, item) => acc + item.countA, 0),
      countB: l2.reduce((acc, item) => acc + item.countB, 0),
      help: def?.help || null,
      l2,
    }
  })

  const pending = cents(MGMT_PENDING_COST)
  const lowConfidence = cents(MGMT_LOW_CONFIDENCE)
  const baseA = ctx.costTotalA
  const baseB = ctx.costTotalB

  return {
    ...MGMT_DRILL_META,
    period: `${ctx.months[0]}—${ctx.months[ctx.months.length - 1]}`,
    base: { A: baseA / 100, B: baseB / 100 },
    pending: pending / 100,
    lowConfidence: lowConfidence / 100,
    tiers: {
      base: {
        key: 'base',
        label: '基准',
        A: baseA / 100,
        B: baseB / 100,
        deltaA: 0,
        note: '当前科目树与勾稽条使用的口径；与 v3 总表一致。',
      },
      conservative: {
        key: 'conservative',
        label: '保守',
        A: (baseA + pending) / 100,
        B: (baseB + pending) / 100,
        deltaA: pending / 100,
        note: '把待确认支出 5,991.93 加回；科目树不随之改动。',
      },
      optimistic: {
        key: 'optimistic',
        label: '乐观',
        A: (baseA - lowConfidence) / 100,
        B: (baseB - lowConfidence) / 100,
        deltaA: -lowConfidence / 100,
        note: '剔除低置信 26,020.24（未归类 21,368.82 + 洗涤补提 3,500 + 美团技术费差额 1,151.42）；科目树不随之改动。',
      },
    },
    l1,
    outOfTable: MGMT_OUT_OF_TABLE,
    unsplit: MGMT_UNSPLIT,
    notes: MGMT_DRILL_NOTES,
  }
}