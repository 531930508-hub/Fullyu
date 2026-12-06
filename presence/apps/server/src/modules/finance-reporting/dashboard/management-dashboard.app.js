(() => {
  'use strict';

  const D = window.DEMO_DATA;
  if (!D) return;

  const MONTHS = D.months;
  const isQuarterPeriod = m => m === '2025Q3';
  const MONTH_LABEL = Object.fromEntries(MONTHS.map(m => [m, isQuarterPeriod(m) ? '25Q3' : m.slice(2)]));
  const MONTH_FULL = Object.fromEntries(MONTHS.map(m => [m, isQuarterPeriod(m) ? '2025年7–9月（合并）' : `${m.slice(0, 4)}年${Number(m.slice(5))}月`]));
  const STORE = D.stores;
  const PERIOD_MONTHS = MONTHS.length === 14 ? 16 : MONTHS.length;

  const C = {
    teal: '#2f6b5e',
    tealDeep: '#1f4d43',
    tealMid: '#6f9a8c',
    tealSoft: '#a9c4b8',
    gold: '#bf8d4b',
    goldSoft: '#d8bb8c',
    sand: '#d9c9a9',
    sandSoft: '#e9dfcd',
    red: '#ad523d',
    redSoft: '#d79a87',
    blue: '#6c8490',
    blueSoft: '#a8bbc1',
    ink: '#1f2a24',
    muted: '#7d857c',
    line: '#e7dfd2',
    panel: '#fffdf8'
  };

  const HQ_BASE = [
    { key: 'hqSalary', field: 'salary', label: '管理岗人工', color: C.blue, note: '15,000/月×16，含社保个税' },
    { key: 'hqOther', field: 'other', label: '其他公共支出', color: C.blueSoft, note: '差旅 / IT / 办公 / 团建 / 营销' },
    { key: 'hqDep', field: 'dep', label: '折旧摊销', color: '#8fa3ad', note: '资本性支出按36个月直线' },
    { key: 'hqRent', field: 'rentDorm', label: '总部 / 宿舍房租', color: '#b8c6cb', note: '总部 58.62 万 + 宿舍 12.00 万' }
  ];

  const state = {
    month: 'ALL',
    view: 'GROUP',
    pendingFilter: 'ALL'
  };

  const nf0 = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const sum = arr => arr.reduce((a, b) => a + b, 0);
  const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const money2 = v => `${v < 0 ? '−' : ''}¥${nf2.format(Math.abs(v))}`;
  const signedMoney = v => `${v >= 0 ? '+' : '−'}¥${nf2.format(Math.abs(v))}`;
  const wan2 = v => `${v < 0 ? '−' : ''}${nf2.format(Math.abs(v) / 10000)} 万`;
  const wan1 = v => `${v < 0 ? '−' : ''}${nf1.format(Math.abs(v) / 10000)} 万`;
  const signedWan = v => `${v >= 0 ? '+' : '−'}${nf2.format(Math.abs(v) / 10000)} 万`;
  const pct1 = v => `${v < 0 ? '−' : ''}${nf1.format(Math.abs(v) * 100)}%`;
  const shortNum = (v, signed = false) => {
    const abs = Math.abs(v);
    const body = abs >= 10000 ? `${nf1.format(abs / 10000)}万` : nf0.format(abs);
    return `${signed ? (v >= 0 ? '+' : '−') : (v < 0 ? '−' : '')}${body}`;
  };
  const valueHtml = v => {
    const abs = Math.abs(v);
    if (abs >= 10000) return `${v < 0 ? '−' : ''}${nf2.format(abs / 10000)}<span class="unit">万</span>`;
    return `${v < 0 ? '−' : ''}${nf2.format(abs)}<span class="unit">元</span>`;
  };
  const monthList = (month = state.month) => month === 'ALL' ? MONTHS.slice() : [month];
  const periodText = (month = state.month) => month === 'ALL' ? '2025-07—2026-10' : MONTH_FULL[month];
  const periodShort = (month = state.month) => month === 'ALL' ? `${PERIOD_MONTHS}个月` : (isQuarterPeriod(month) ? '25Q3' : month);
  const periodFooter = month => month === 'ALL' ? `${PERIOD_MONTHS}个月合计` : (isQuarterPeriod(month) ? '2025Q3 合计' : `${month} 合计`);
  const periodMonthCount = (month = state.month) => month === 'ALL' ? PERIOD_MONTHS : (isQuarterPeriod(month) ? 3 : 1);
  const viewLabel = () => state.view === 'GROUP' ? '集团' : state.view === 'HQ' ? '总部' : STORE[state.view].name;

  function storeAgg(code, month = state.month) {
    const rows = monthList(month).map(m => D.storeMonth[code][m]);
    const revenue = {
      orders: sum(rows.map(r => r.revenue.orders)),
      wx: sum(rows.map(r => r.revenue.wx)),
      qr: sum(rows.map(r => r.revenue.qr)),
      cash: sum(rows.map(r => r.revenue.cash)),
      directGross: sum(rows.map(r => r.revenue.directGross)),
      refund: sum(rows.map(r => r.revenue.refund)),
      directNet: sum(rows.map(r => r.revenue.directNet)),
      couponPrepaid: sum(rows.map(r => r.revenue.couponPrepaid)),
      couponGift: sum(rows.map(r => r.revenue.couponGift)),
      couponMarketing: sum(rows.map(r => r.revenue.couponMarketing)),
      coupon: sum(rows.map(r => r.revenue.coupon)),
      couponCount: sum(rows.map(r => r.revenue.couponCount)),
      meituan: sum(rows.map(r => r.revenue.meituan)),
      total: sum(rows.map(r => r.revenue.total))
    };
    const refundChannels = {
      wx: sum(rows.map(r => r.refundChannels.wx)),
      qr: sum(rows.map(r => r.refundChannels.qr)),
      cash: sum(rows.map(r => r.refundChannels.cash))
    };
    const meituan = {
      gross: sum(rows.map(r => r.meituan.gross)),
      commission: sum(rows.map(r => r.meituan.commission)),
      marketing: sum(rows.map(r => r.meituan.marketing)),
      rebate: sum(rows.map(r => r.meituan.rebate)),
      promo: sum(rows.map(r => r.meituan.promo)),
      settle: sum(rows.map(r => r.meituan.settle)),
      revenue: sum(rows.map(r => r.meituan.revenue))
    };
    const platform = {
      commission: sum(rows.map(r => r.platform.commission)),
      promo: sum(rows.map(r => r.platform.promo)),
      total: sum(rows.map(r => r.platform.total))
    };
    const directCosts = {
      labor: sum(rows.map(r => r.directCosts.labor)),
      rent: sum(rows.map(r => r.directCosts.rent)),
      meal: sum(rows.map(r => r.directCosts.meal)),
      laundry: sum(rows.map(r => r.directCosts.laundry)),
      consumables: sum(rows.map(r => r.directCosts.consumables)),
      other: sum(rows.map(r => r.directCosts.other)),
      total: sum(rows.map(r => r.directCosts.total))
    };
    const allocCosts = {
      labor: sum(rows.map(r => r.allocCosts.labor)),
      rent: sum(rows.map(r => r.allocCosts.rent)),
      meal: sum(rows.map(r => r.allocCosts.meal)),
      laundry: sum(rows.map(r => r.allocCosts.laundry)),
      consumables: sum(rows.map(r => r.allocCosts.consumables)),
      promo: sum(rows.map(r => r.allocCosts.promo)),
      total: sum(rows.map(r => r.allocCosts.total))
    };
    const costs = {
      labor: sum(rows.map(r => r.costs.labor)),
      rent: sum(rows.map(r => r.costs.rent)),
      meal: sum(rows.map(r => r.costs.meal)),
      laundry: sum(rows.map(r => r.costs.laundry)),
      consumables: sum(rows.map(r => r.costs.consumables)),
      other: sum(rows.map(r => r.costs.other)),
      total: sum(rows.map(r => r.costs.total))
    };
    const contribution = sum(rows.map(r => r.contribution));
    const directContribution = sum(rows.map(r => r.directContribution));
    return {
      code,
      revenue,
      refundChannels,
      meituan,
      platform,
      directCosts,
      allocCosts,
      costs,
      contribution: r2(contribution),
      directContribution: r2(directContribution),
      margin: revenue.total ? contribution / revenue.total : 0,
      directMargin: revenue.total ? directContribution / revenue.total : 0,
      costTotal: platform.total + costs.total,
      couponCount: revenue.couponCount,
      revenueShare: rows.length ? sum(rows.map(r => r.memo.revenueShare)) / rows.length : 0
    };
  }

  function hqAgg(month = state.month) {
    const rows = monthList(month).map(m => D.hq[m]);
    const baseParts = {};
    for (const item of HQ_BASE) baseParts[item.field] = sum(rows.map(r => r.base[item.field]));
    const base = sum(rows.map(r => r.base.total));
    const capexParts = {
      bank: sum(rows.map(r => r.capex.bank)),
      reimb: sum(rows.map(r => r.capex.reimb))
    };
    const capex = sum(rows.map(r => r.capex.total));
    const pendingParts = {
      bank: sum(rows.map(r => r.pending.bank)),
      reimb: sum(rows.map(r => r.pending.reimb))
    };
    const pending = sum(rows.map(r => r.pending.total));
    return {
      base,
      baseParts,
      capex,
      capexParts,
      pending,
      pendingParts,
      unmarked: pending,
      unmarkedParts: pendingParts,
      ownBaseProfit: -base,
      ownInclCapex: -base - capex,
      ownInclUnmarked: -base - capex - pending,
      ownInclPending: -base - capex - pending
    };
  }

  function groupAgg(month = state.month) {
    const ms = monthList(month);
    const stores = ['FU', 'SJ'].map(code => storeAgg(code, month));
    const storeRevenue = sum(stores.map(s => s.revenue.total));
    const accountRevenue = sum(ms.map(m => D.group[m].accountRevenue));
    const accountCommission = sum(ms.map(m => D.group[m].accountCommission));
    const accountNet = sum(ms.map(m => D.group[m].accountNet));
    const revenue = storeRevenue + accountRevenue;
    const storeContribution = sum(stores.map(s => s.contribution));
    const contribution = storeContribution + accountNet;
    const hq = hqAgg(month);
    return {
      revenue,
      storeRevenue,
      accountRevenue,
      accountCommission,
      accountNet,
      coupon: sum(stores.map(s => s.revenue.coupon)),
      refund: sum(stores.map(s => s.revenue.refund)),
      meituan: sum(stores.map(s => s.revenue.meituan)),
      storeContribution: r2(storeContribution),
      contribution: r2(contribution),
      hqBase: hq.base,
      capex: hq.capex,
      pending: hq.pending,
      unmarked: hq.pending,
      groupBase: r2(contribution - hq.base),
      groupInclCapex: r2(contribution - hq.base - hq.capex),
      groupAll: r2(contribution - hq.base - hq.capex - hq.pending),
      groupCash: r2(contribution - hq.base - hq.capex),
      conservative: r2(contribution - hq.base - hq.capex - hq.pending),
      margin: revenue ? (contribution - hq.base) / revenue : 0,
      stores,
      hq,
      months: ms
    };
  }

  function meituanAgg(code, month = state.month) {
    const rows = monthList(month).map(m => D.storeMonth[code][m].meituan);
    return {
      gross: sum(rows.map(r => r.gross)),
      commission: sum(rows.map(r => r.commission)),
      marketing: sum(rows.map(r => r.marketing)),
      rebate: sum(rows.map(r => r.rebate)),
      promo: sum(rows.map(r => r.promo)),
      settle: sum(rows.map(r => r.settle)),
      revenue: sum(rows.map(r => r.revenue))
    };
  }

  function revenueItemsForStore(code, month = state.month) {
    const s = storeAgg(code, month);
    return [
      { key: 'wx', name: '微信（净退款）', value: s.revenue.wx, color: C.teal },
      { key: 'qr', name: '二维码（净退款）', value: s.revenue.qr, color: '#7c9aa3' },
      { key: 'cash', name: '现金（净退款）', value: s.revenue.cash, color: C.sand },
      { key: 'meituan', name: '美团（R-09）', value: s.revenue.meituan, color: C.gold },
      { key: 'coupon', name: '卡券耗卡', value: s.revenue.coupon, color: C.redSoft }
    ].filter(i => i.value > 0.005);
  }

  function revenueItemsForGroup(month = state.month) {
    const f = storeAgg('FU', month);
    const s = storeAgg('SJ', month);
    const g = groupAgg(month);
    return [
      { key: 'wx', name: '微信（净退款）', value: f.revenue.wx + s.revenue.wx, color: C.teal },
      { key: 'qr', name: '二维码（净退款）', value: f.revenue.qr + s.revenue.qr, color: '#7c9aa3' },
      { key: 'cash', name: '现金（净退款）', value: f.revenue.cash + s.revenue.cash, color: C.sand },
      { key: 'meituan', name: '美团（R-09）', value: f.revenue.meituan + s.revenue.meituan, color: C.gold },
      { key: 'coupon', name: '卡券耗卡', value: f.revenue.coupon + s.revenue.coupon, color: C.redSoft },
      { key: 'account', name: '账户级美团', value: g.accountRevenue, color: '#a98b6b' }
    ].filter(i => i.value > 0.005);
  }

  function costItems() {
    const month = state.month;
    if (state.view === 'HQ') {
      const h = hqAgg(month);
      return HQ_BASE.map(i => ({ key: i.key, name: i.label, value: h.baseParts[i.field], color: i.color, note: i.note }));
    }
    if (state.view === 'GROUP') {
      const f = storeAgg('FU', month);
      const s = storeAgg('SJ', month);
      const h = hqAgg(month);
      const g = groupAgg(month);
      return [
        { key: 'storeLabor', name: '门店疗愈师劳务', value: f.costs.labor + s.costs.labor, color: C.teal, note: '直接 + 2025Q3未拆劳务分摊' },
        { key: 'storeRent', name: '门店房租物业', value: f.costs.rent + s.costs.rent, color: C.tealMid, note: '仅门店直接租金；总部/宿舍留总部' },
        { key: 'storeMeal', name: '员工餐费', value: f.costs.meal + s.costs.meal, color: '#8fa3ad', note: '门店直接 + 总部代采分摊' },
        { key: 'storeConsumables', name: '耗材', value: f.costs.consumables + s.costs.consumables, color: '#a98b6b', note: '门店直接 + 总部统采分摊' },
        { key: 'storeLaundry', name: '洗涤', value: f.costs.laundry + s.costs.laundry, color: C.tealSoft, note: '按实付，不预提' },
        { key: 'platformCommission', name: '美团技术服务费', value: f.platform.commission + s.platform.commission, color: C.gold, note: '平台账单金额，收入抵减' },
        { key: 'accountCommission', name: '账户级美团佣金', value: g.accountCommission, color: '#a98b6b', note: '未归店收入的平台佣金' },
        { key: 'platformPromo', name: '美团推广费', value: f.platform.promo + s.platform.promo, color: C.goldSoft, note: '账户级投放，按门店收入分摊' },
        ...HQ_BASE.map(i => ({ key: i.key, name: i.label, value: h.baseParts[i.field], color: i.color, note: i.note }))
      ].filter(i => i.value > 0.005);
    }
    const s = storeAgg(state.view, month);
    return [
      { key: 'storeLabor', name: '疗愈师劳务', value: s.costs.labor, color: C.teal, note: '直接 + 2025Q3未拆劳务分摊' },
      { key: 'storeRent', name: '房租、物业及水电', value: s.costs.rent, color: C.tealMid, note: '门店直接租金；总部/宿舍未摊' },
      { key: 'storeMeal', name: '员工餐费', value: s.costs.meal, color: '#8fa3ad', note: '门店直接 + 总部代采分摊' },
      { key: 'storeConsumables', name: '耗材', value: s.costs.consumables, color: '#a98b6b', note: '门店直接 + 总部统采分摊' },
      { key: 'storeLaundry', name: '洗涤', value: s.costs.laundry, color: C.tealSoft, note: '按实付，不预提' },
      { key: 'platformCommission', name: '美团技术服务费', value: s.platform.commission, color: C.gold, note: '平台账单金额，收入抵减' },
      { key: 'platformPromo', name: '美团推广费（分摊）', value: s.platform.promo, color: C.goldSoft, note: '账户级投放，按收入占比分摊' }
    ].filter(i => i.value > 0.005);
  }

  function costValueFor(key, code, month) {
    return sum(monthList(month).map(m => {
      if (key === 'storeLabor') return D.storeMonth[code][m].costs.labor;
      if (key === 'storeRent') return D.storeMonth[code][m].costs.rent;
      if (key === 'storeMeal') return D.storeMonth[code][m].costs.meal;
      if (key === 'storeLaundry') return D.storeMonth[code][m].costs.laundry;
      if (key === 'storeConsumables') return D.storeMonth[code][m].costs.consumables;
      if (key === 'platformCommission') return D.storeMonth[code][m].platform.commission;
      if (key === 'accountCommission') return D.group[m].accountCommission;
      if (key === 'platformPromo') return D.storeMonth[code][m].platform.promo;
      if (key === 'hqSalary') return D.hq[m].base.salary;
      if (key === 'hqOther') return D.hq[m].base.other;
      if (key === 'hqDep') return D.hq[m].base.dep;
      if (key === 'hqRent') return D.hq[m].base.rentDorm;
      if (key === 'capex') return D.hq[m].capex.total;
      if (key === 'pending' || key === 'unmarked') return D.hq[m].pending.total;
      return 0;
    }));
  }

  function revenueValueFor(key, code, month) {
    return sum(monthList(month).map(m => {
      if (key === 'account') return D.group[m].accountRevenue;
      const r = D.storeMonth[code][m].revenue;
      return r[key] || 0;
    }));
  }

  const charts = new Map();
  function chartOf(id) {
    if (!window.echarts) return null;
    const el = document.getElementById(id);
    if (!el) return null;
    if (!charts.has(id)) charts.set(id, echarts.init(el, null, { renderer: 'canvas' }));
    return charts.get(id);
  }
  function setChart(id, option, onClick) {
    const chart = chartOf(id);
    if (!chart) return;
    chart.off('click');
    if (onClick) chart.on('click', onClick);
    chart.setOption(option, true);
  }

  const FONT = '-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  const tooltipBase = {
    backgroundColor: 'rgba(255,253,248,.98)',
    borderColor: C.line,
    borderWidth: 1,
    padding: [10, 12],
    textStyle: { color: C.ink, fontSize: 11, fontFamily: FONT, letterSpacing: 0.04 },
    extraCssText: 'box-shadow:0 14px 36px rgba(55,45,32,.14);border-radius:10px;'
  };
  const tipTitle = text => `<div style="font-size:10px;color:#9ba198;letter-spacing:.08em;margin-bottom:7px">${esc(text)}</div>`;
  const tipRow = (label, value, color = C.ink) => `<div style="display:flex;align-items:center;gap:14px;justify-content:space-between;line-height:1.8;font-size:11px"><span style="color:#7d857c">${esc(label)}</span><b style="font-family:var(--mono);font-weight:600;color:${color}">${value}</b></div>`;
  const tipHint = text => `<div style="margin-top:7px;padding-top:6px;border-top:1px dashed #e7dfd2;font-size:9px;color:#9ba198">${esc(text)}</div>`;

  function renderChips() {
    const monthChips = $('#monthChips');
    const viewChips = $('#viewChips');
    if (!monthChips || !viewChips) return;
    monthChips.innerHTML = [
      `<button class="chip ${state.month === 'ALL' ? 'active' : ''}" type="button" data-month="ALL" title="2025-07—2026-10">全部</button>`,
      ...MONTHS.map(m => `<button class="chip ${state.month === m ? 'active' : ''}" type="button" data-month="${m}" title="${MONTH_FULL[m]}">${MONTH_LABEL[m]}</button>`)
    ].join('');
    viewChips.innerHTML = [
      ['GROUP', '集团'],
      ['FU', STORE.FU.name],
      ['SJ', STORE.SJ.name],
      ['HQ', '总部']
    ].map(([value, label]) => `<button class="chip ${state.view === value ? 'active' : ''}" type="button" data-view="${value}">${esc(label)}</button>`).join('');
  }

  function kpiCard(key, label, value, opts = {}) {
    const tone = opts.tone ? ` ${opts.tone}` : '';
    const display = opts.display || valueHtml(value);
    const badge = opts.badge || (state.month === 'ALL' ? `${PERIOD_MONTHS}个月` : (isQuarterPeriod(state.month) ? '3个月' : '当月'));
    return `<button class="kpi${tone}" type="button" data-kpi="${key}">
      <div class="kpi-head"><span>${esc(label)}</span><span class="kpi-badge">${esc(badge)}</span></div>
      <div class="kpi-value">${display}</div>
      <div class="kpi-sub">${opts.sub || ''}</div>
    </button>`;
  }

  function renderKpis() {
    const wrap = $('#kpis');
    if (!wrap) return;
    if (state.view === 'GROUP') {
      const g = groupAgg();
      wrap.innerHTML = [
        kpiCard('revenue', '营业收入', g.revenue, {
          sub: `${periodShort()} · 门店 ${wan2(g.storeRevenue)} + 账户 ${wan2(g.accountRevenue)}`,
          tone: g.revenue >= 0 ? 'pos' : ''
        }),
        kpiCard('contribution', '贡献毛利（未摊总部）', g.contribution, {
          sub: `门店 ${wan2(g.storeContribution)} + 账户净 ${wan2(g.accountNet)}`,
          tone: g.contribution >= 0 ? 'pos' : 'neg'
        }),
        kpiCard('hqBase', '总部基础费用', g.hqBase, {
          sub: `管理岗 / 公共 / 折旧 / 房租 · 月均 ${wan2(g.hqBase / periodMonthCount())}`,
          tone: 'warm'
        }),
        kpiCard('groupBase', '集团基础利润', g.groupBase, {
          sub: `资本性 ${wan2(g.capex)} · 待确认 ${wan2(g.pending)} 另列`,
          tone: g.groupBase >= 0 ? 'pos' : 'neg'
        })
      ].join('');
      return;
    }
    if (state.view === 'HQ') {
      const h = hqAgg();
      wrap.innerHTML = [
        kpiCard('hqBase', '总部基础费用', h.base, {
          sub: `月均 ${wan2(h.base / periodMonthCount())} · 管理岗/公共/折旧/房租`,
          tone: 'warm'
        }),
        kpiCard('hqProfit', '总部基础利润', h.ownBaseProfit, {
          sub: '仅作为费用中心 · 不含门店贡献',
          tone: 'neg'
        }),
        kpiCard('capex', '资本性支出', h.capex, {
          sub: '软装设备 + 软件 + 装修设计 · 资产化',
          tone: 'warm'
        }),
        kpiCard('pending', '待确认 / 未归类', h.pending, {
          sub: `银行 ${wan2(h.pendingParts.bank)} · 报销 ${wan2(h.pendingParts.reimb)} · 点击看清单`,
          tone: 'warm'
        })
      ].join('');
      return;
    }
    const s = storeAgg(state.view);
    wrap.innerHTML = [
      kpiCard('revenue', '营业收入', s.revenue.total, {
        sub: `${periodShort()} · 卡券耗卡 ${wan2(s.revenue.coupon)}`,
        tone: 'pos'
      }),
      kpiCard('costs', '门店成本费用', s.costTotal, {
        sub: `平台 ${wan2(s.platform.total)} · 直接+分摊 ${wan2(s.costs.total)}`,
        tone: 'warm'
      }),
      kpiCard('contribution', '门店贡献毛利', s.contribution, {
        sub: '收入 − 平台费 − 直接/分摊成本',
        tone: s.contribution >= 0 ? 'pos' : 'neg'
      }),
      kpiCard('margin', '贡献率', s.margin, {
        display: `${s.margin < 0 ? '−' : ''}${nf1.format(Math.abs(s.margin) * 100)}<span class="unit">%</span>`,
        sub: '总部基础费用未分摊 · 只看店端',
        tone: s.margin >= 0 ? 'pos' : 'neg'
      })
    ].join('');
  }

  function updateCardTexts() {
    const p = periodText();
    const pShort = periodShort();
    if (state.view === 'GROUP') {
      $('#trendSub').textContent = '收入柱 · 门店贡献线 · 集团基础利润线';
      $('#donutTitle').textContent = '收入构成';
      $('#donutSub').textContent = `${pShort} · 净退款 · R-09 美团 · 点击扇区看组成`;
      $('#allocTitle').textContent = '门店盈利对比';
      $('#allocSub').textContent = '收入柱 · 贡献线 · 点击门店下钻';
      $('#costTitle').textContent = '成本费用构成';
      $('#costSub').textContent = '成本管理口径 v2.2 · 含总部基础费用 · 点击科目看归属';
      $('#costFoot').textContent = '含平台技术服务费 166,222.64；成本管理口径 5,002,504.76 → 本图 5,168,727.40。资本性/待确认另列。';
      $('#heatTitle').textContent = '门店 × 月 贡献热力图';
      $('#heatSub').textContent = '颜色越深盈利越强；点击格子切换月份与门店';
      $('#waterTitle').textContent = '集团利润桥';
      $('#waterSub').textContent = `${pShort} · 门店贡献 + 账户净 → 总部费用 → 经营结果`;
      $('#tableTitle').textContent = '门店月度损益表';
      $('#tableSub').textContent = '点击任意月份查看收入、成本与总部费用组成';
    } else if (state.view === 'HQ') {
      $('#trendSub').textContent = '基础费用柱 · 总部利润线 · 集团利润线';
      $('#donutTitle').textContent = '总部基础费用构成';
      $('#donutSub').textContent = `${pShort} · 4项经常性费用 · 点击看明细`;
      $('#allocTitle').textContent = '总部支出分层';
      $('#allocSub').textContent = '基础费用 / 资本性 / 待确认 · 点击下钻';
      $('#costTitle').textContent = '总部费用构成';
      $('#costSub').textContent = '管理岗人工 / 其他公共 / 折旧 / 总部与宿舍房租';
      $('#costFoot').textContent = `资本性 ${wan2(hqAgg().capex)}、待确认 ${wan2(hqAgg().pending)} 单列，见利润桥与待确认清单。`;
      $('#heatTitle').textContent = '门店 × 月 贡献热力图';
      $('#heatSub').textContent = '总部视角下保留门店参照；点击格子查看门店';
      $('#waterTitle').textContent = '总部利润桥';
      $('#waterSub').textContent = `${pShort} · 基础费用 → 资本性 → 待确认`;
      $('#tableTitle').textContent = '总部月度支出表';
      $('#tableSub').textContent = '点击任意月份查看基础费用、资本性与待确认';
    } else {
      const name = STORE[state.view].name;
      $('#trendSub').textContent = `${name} · 收入柱 · 门店贡献线`;
      $('#donutTitle').textContent = `${name} · 收入构成`;
      $('#donutSub').textContent = `${pShort} · 净退款 · R-09 美团 · 点击扇区看组成`;
      $('#allocTitle').textContent = `${name} · 盈利对比`;
      $('#allocSub').textContent = '收入柱 · 贡献线 · 点击门店下钻';
      $('#costTitle').textContent = '门店成本费用构成';
      $('#costSub').textContent = '平台费 + 直接成本 + 总部代采分摊 · 点击科目看归属';
      $('#costFoot').textContent = '总部行政/工资/折旧/房租未分摊；总部代付门店房租与劳务已计入。';
      $('#heatTitle').textContent = '门店 × 月 贡献热力图';
      $('#heatSub').textContent = '当前门店高亮；点击格子切换月份与门店';
      $('#waterTitle').textContent = `${name} · 利润桥`;
      $('#waterSub').textContent = `${pShort} · 收入 → 平台费 → 门店成本 → 贡献`;
      $('#tableTitle').textContent = `${name} · 月度损益表`;
      $('#tableSub').textContent = '点击任意月份查看收入、美团桥与成本组成';
    }
    $('#tableNote').textContent = state.view === 'HQ'
      ? '管理岗人工为计提数；折旧按资本性支出 36 个月直线；资本性与待确认单列。分项四舍五入，尾差 ±0.01。'
      : '分项四舍五入，合计按未舍入原值计算，尾差 ±0.01。';
    $('#tableNote').title = p;
  }

  function renderTrend() {
    const labels = MONTHS.map(m => MONTH_LABEL[m]);
    const isHq = state.view === 'HQ';
    const isGroup = state.view === 'GROUP';
    const isStore = !isHq && !isGroup;
    let barName, barData, lineOne, lineTwo;
    if (isGroup) {
      barName = '营业收入';
      barData = MONTHS.map(m => D.group[m].revenue);
      lineOne = { name: '贡献毛利', data: MONTHS.map(m => D.group[m].contribution), color: C.teal };
      lineTwo = { name: '基础利润', data: MONTHS.map(m => D.group[m].groupBase), color: C.gold };
    } else if (isStore) {
      barName = '营业收入';
      barData = MONTHS.map(m => D.storeMonth[state.view][m].revenue.total);
      lineOne = { name: '门店贡献', data: MONTHS.map(m => D.storeMonth[state.view][m].contribution), color: C.teal };
      lineTwo = null;
    } else {
      barName = '总部基础费用';
      barData = MONTHS.map(m => D.hq[m].base.total);
      lineOne = { name: '总部利润', data: MONTHS.map(m => -D.hq[m].base.total), color: C.red };
      lineTwo = { name: '集团利润', data: MONTHS.map(m => D.group[m].groupBase), color: C.gold };
    }
    const selectedIndex = state.month === 'ALL' ? -1 : MONTHS.indexOf(state.month);
    const series = [{
      name: barName,
      type: 'bar',
      color: isHq ? '#c5d3d7' : C.sandSoft,
      data: barData.map((v, i) => ({
        value: v,
        itemStyle: {
          color: i === selectedIndex ? (isHq ? '#9fb8bd' : C.goldSoft) : (isHq ? '#c5d3d7' : C.sandSoft),
          borderRadius: [7, 7, 0, 0]
        }
      })),
      barWidth: 18,
      emphasis: { itemStyle: { color: isHq ? '#8fa9a0' : C.sand } }
    }, {
      name: lineOne.name,
      type: 'line',
      yAxisIndex: 1,
      data: lineOne.data,
      smooth: true,
      symbol: 'circle',
      symbolSize: 7,
      lineStyle: { width: 2.4, color: lineOne.color },
      itemStyle: { color: lineOne.color, borderColor: C.panel, borderWidth: 2 },
      areaStyle: isGroup || isStore ? { color: 'rgba(47,107,94,.06)' } : undefined,
      markLine: { silent: true, symbol: 'none', lineStyle: { color: '#cfc6b5', type: 'dashed', width: 1 }, label: { show: false }, data: [{ yAxis: 0 }] }
    }];
    if (lineTwo) {
      series.push({
        name: lineTwo.name,
        type: 'line',
        yAxisIndex: 1,
        data: lineTwo.data,
        smooth: true,
        symbol: 'none',
        lineStyle: { width: 1.8, color: lineTwo.color, type: 'dashed' },
        itemStyle: { color: lineTwo.color }
      });
    }
    const option = {
      animationDuration: 650,
      textStyle: { fontFamily: FONT },
      grid: { left: 54, right: 54, top: 46, bottom: 30 },
      legend: { top: 0, right: 0, icon: 'circle', itemWidth: 7, itemHeight: 7, itemGap: 14, textStyle: { color: C.muted, fontSize: 10 } },
      tooltip: {
        ...tooltipBase,
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(191,141,75,.06)' } },
        formatter(params) {
          if (!params.length) return '';
          const m = MONTHS[params[0].dataIndex];
          let rows = '';
          if (isGroup) {
            const g = D.group[m];
            rows += tipRow('营业收入', money2(g.revenue));
            rows += tipRow('门店贡献', money2(g.storeContribution), C.teal);
            rows += tipRow('账户净收入', signedMoney(g.accountNet), C.gold);
            rows += tipRow('总部基础费用', money2(-g.hqBase), C.blue);
            rows += tipRow('集团基础利润', signedMoney(g.groupBase), g.groupBase >= 0 ? C.teal : C.red);
            rows += tipRow('集团基础利润率', pct1(g.margin), g.margin >= 0 ? C.teal : C.red);
          } else if (isStore) {
            const r = D.storeMonth[state.view][m];
            rows += tipRow('营业收入', money2(r.revenue.total));
            rows += tipRow('门店贡献', signedMoney(r.contribution), r.contribution >= 0 ? C.teal : C.red);
            rows += tipRow('贡献率', pct1(r.margin), r.margin >= 0 ? C.teal : C.red);
            rows += tipRow('平台费用', money2(r.platform.total), C.gold);
            rows += tipRow('门店成本', money2(r.costs.total), C.blue);
          } else {
            const h = D.hq[m];
            const g = D.group[m];
            rows += tipRow('总部基础费用', money2(h.base.total), C.blue);
            rows += tipRow('总部基础利润', signedMoney(-h.base.total), C.red);
            rows += tipRow('集团基础利润', signedMoney(g.groupBase), g.groupBase >= 0 ? C.teal : C.red);
            rows += tipRow('资本性支出', money2(h.capex.total), C.gold);
          }
          return tipTitle(`${m} · ${MONTH_FULL[m]}`) + rows + tipHint('点击查看该月明细');
        }
      },
      xAxis: {
        type: 'category',
        data: labels,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: C.line } },
        axisLabel: {
          color: value => MONTH_LABEL[state.month] === value ? C.ink : C.muted,
          fontWeight: value => MONTH_LABEL[state.month] === value ? 600 : 400,
          fontSize: 10.5,
          margin: 12
        }
      },
      yAxis: [{
        type: 'value',
        name: isHq ? '费用' : '收入',
        nameTextStyle: { color: C.muted, fontSize: 9.5, padding: [0, 0, 0, 4] },
        axisLabel: { color: C.muted, fontSize: 9.5, formatter: v => `${nf0.format(v / 10000)}万` },
        splitLine: { lineStyle: { color: '#f0ebe2' } },
        axisLine: { show: false },
        axisTick: { show: false }
      }, {
        type: 'value',
        nameTextStyle: { color: C.muted, fontSize: 9.5, padding: [0, 4, 0, 0] },
        axisLabel: { color: C.muted, fontSize: 9.5, formatter: v => `${nf0.format(v / 10000)}万` },
        splitLine: { show: false },
        axisLine: { show: false },
        axisTick: { show: false }
      }],
      series
    };
    setChart('trendChart', option, p => {
      if (p.componentType !== 'series') return;
      const m = MONTHS[p.dataIndex];
      if (!m) return;
      state.month = m;
      renderChips();
      renderKpis();
      updateCardTexts();
      renderTrend();
      renderDonut();
      renderAlloc();
      renderCost();
      renderHeat();
      renderWater();
      renderTable();
      if (state.view === 'HQ') openHqMonth(m);
      else if (state.view === 'GROUP') openGroupMonth(m);
      else openStoreMonth(state.view, m);
    });
  }

  function renderDonut() {
    const isHq = state.view === 'HQ';
    const items = isHq
      ? HQ_BASE.map(i => ({ key: i.key, name: i.label, value: hqAgg().baseParts[i.field], color: i.color })).filter(i => i.value > 0.005)
      : state.view === 'GROUP' ? revenueItemsForGroup() : revenueItemsForStore(state.view);
    const total = sum(items.map(i => i.value));
    const sub = isHq ? `${periodShort()} · 经常性费用` : `${periodShort()} · 已扣退款`;
    const totalEl = document.getElementById('donutTotal');
    const noteEl = document.getElementById('donutNote');
    if (totalEl) totalEl.textContent = wan2(total);
    if (noteEl) noteEl.textContent = sub;
    const option = {
      animationDuration: 650,
      textStyle: { fontFamily: FONT },
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: p => tipTitle(p.name) + tipRow('金额', money2(p.value)) + tipRow('占比', `${nf1.format(p.percent)}%`) + tipHint('点击查看组成')
      },
      legend: {
        bottom: 0,
        left: 'center',
        icon: 'circle',
        itemWidth: 7,
        itemHeight: 7,
        itemGap: 11,
        textStyle: { color: C.muted, fontSize: 9.5 }
      },
      series: [{
        type: 'pie',
        radius: ['55%', '76%'],
        center: ['50%', '43%'],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: C.panel, borderWidth: 3, borderRadius: 5 },
        label: { show: false },
        labelLine: { show: false },
        emphasis: { scale: true, scaleSize: 5, label: { show: true, formatter: '{b}\n{d}%', fontSize: 10, color: C.ink, lineHeight: 15 } },
        data: items.map(i => ({ name: i.name, value: i.value, key: i.key, itemStyle: { color: i.color } }))
      }]
    };
    setChart('donutChart', option, p => {
      if (p.componentType !== 'series') return;
      if (isHq) openCostDetail(p.data.key);
      else openRevenueComponent(p.data.key);
    });
  }

  function renderAlloc() {
    if (state.view === 'HQ') {
      const h = hqAgg();
      const items = [
        { key: 'hqBase', name: '基础费用', value: h.base, color: C.blue },
        { key: 'capex', name: '资本性支出', value: h.capex, color: C.gold },
        { key: 'pending', name: '待确认 / 未归类', value: h.pending, color: C.redSoft }
      ];
      const option = {
        animationDuration: 600,
        textStyle: { fontFamily: FONT },
        grid: { left: 88, right: 92, top: 18, bottom: 18 },
        tooltip: { ...tooltipBase, trigger: 'item', formatter: p => tipTitle(p.name) + tipRow('金额', money2(p.value)) + tipHint('点击下钻') },
        xAxis: { type: 'value', axisLabel: { show: false }, splitLine: { lineStyle: { color: '#f0ebe2' } }, axisLine: { show: false }, axisTick: { show: false } },
        yAxis: { type: 'category', data: items.map(i => i.name), axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: C.ink, fontSize: 11, margin: 12 } },
        series: [{
          type: 'bar',
          barWidth: 25,
          data: items.map(i => ({ value: i.value, itemStyle: { color: i.color, borderRadius: [0, 7, 7, 0] } })),
          label: { show: true, position: 'right', color: C.ink, fontSize: 10, formatter: p => wan2(p.value) }
        }]
      };
      setChart('allocChart', option, p => {
        if (p.name === '基础费用') openHqMonth(state.month);
        else if (p.name === '资本性支出') openCapexDetail();
        else openPendingPanel('ALL');
      });
      return;
    }
    const codes = state.view === 'GROUP' ? ['FU', 'SJ'] : [state.view];
    const rows = codes.map(code => storeAgg(code));
    const contribMax = Math.max(...rows.map(s => Math.abs(s.contribution)), 1);
    const rightMax = Math.ceil(contribMax * 1.35 / 10000) * 10000;
    const option = {
      animationDuration: 600,
      textStyle: { fontFamily: FONT },
      grid: { left: 54, right: 58, top: 44, bottom: 30 },
      legend: { top: 0, right: 0, icon: 'circle', itemWidth: 7, itemHeight: 7, itemGap: 14, textStyle: { color: C.muted, fontSize: 10 } },
      tooltip: {
        ...tooltipBase,
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(191,141,75,.06)' } },
        formatter: params => {
          const code = codes[params[0].dataIndex];
          const s = rows[params[0].dataIndex];
          return tipTitle(`${STORE[code].name} · ${periodShort()}`) +
            tipRow('营业收入', money2(s.revenue.total)) +
            tipRow('门店贡献', signedMoney(s.contribution), s.contribution >= 0 ? C.teal : C.red) +
            tipRow('贡献率', pct1(s.margin), s.margin >= 0 ? C.teal : C.red) +
            tipRow('平台费用', money2(s.platform.total), C.gold) +
            tipRow('门店成本', money2(s.costs.total), C.blue) +
            tipHint('点击查看门店明细');
        }
      },
      xAxis: {
        type: 'category',
        data: codes.map(code => STORE[code].name),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: C.line } },
        axisLabel: { color: C.ink, fontSize: 11, margin: 12 }
      },
      yAxis: [{
        type: 'value',
        name: '收入',
        nameTextStyle: { color: C.muted, fontSize: 9.5 },
        axisLabel: { color: C.muted, fontSize: 9.5, formatter: v => `${nf0.format(v / 10000)}万` },
        splitLine: { lineStyle: { color: '#f0ebe2' } },
        axisLine: { show: false },
        axisTick: { show: false }
      }, {
        type: 'value',
        name: '贡献',
        max: rightMax,
        nameTextStyle: { color: C.muted, fontSize: 9.5 },
        axisLabel: { color: C.muted, fontSize: 9.5, formatter: v => `${nf0.format(v / 10000)}万` },
        splitLine: { show: false },
        axisLine: { show: false },
        axisTick: { show: false }
      }],
      series: [{
        name: '营业收入',
        type: 'bar',
        color: C.sandSoft,
        barWidth: codes.length > 1 ? 52 : 42,
        data: rows.map(s => s.revenue.total),
        itemStyle: { color: C.sandSoft, borderRadius: [8, 8, 0, 0] },
        emphasis: { itemStyle: { color: C.sand } },
        label: { show: true, position: 'top', color: C.muted, fontSize: 9.5, formatter: p => wan1(p.value) }
      }, {
        name: '门店贡献',
        type: 'line',
        yAxisIndex: 1,
        data: rows.map(s => s.contribution),
        symbol: 'circle',
        symbolSize: 9,
        lineStyle: { width: 2.6, color: C.teal },
        itemStyle: { color: C.teal, borderColor: C.panel, borderWidth: 2 },
        label: { show: true, position: 'top', color: C.teal, fontSize: 9.5, formatter: p => shortNum(p.value, true) }
      }]
    };
    setChart('allocChart', option, p => {
      if (p.componentType !== 'series') return;
      const code = codes[p.dataIndex];
      if (code) openStoreMonth(code, state.month);
    });
  }

  function renderCost() {
    const items = costItems().sort((a, b) => a.value - b.value);
    const total = sum(items.map(i => i.value));
    const option = {
      animationDuration: 600,
      textStyle: { fontFamily: FONT },
      grid: { left: 148, right: 80, top: 12, bottom: 12 },
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: p => tipTitle(p.name) + tipRow('金额', money2(p.value)) + tipRow('占比', pct1(p.value / total)) + tipHint('点击查看归属')
      },
      xAxis: {
        type: 'value',
        axisLabel: { show: false },
        splitLine: { lineStyle: { color: '#f1ece3' } },
        axisLine: { show: false },
        axisTick: { show: false }
      },
      yAxis: {
        type: 'category',
        data: items.map(i => i.name),
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: { color: C.ink, fontSize: 10.5, margin: 12, width: 126, overflow: 'truncate' }
      },
      series: [{
        type: 'bar',
        barWidth: 18,
        data: items.map(i => ({ value: i.value, itemStyle: { color: i.color, borderRadius: [0, 6, 6, 0] } })),
        label: { show: true, position: 'right', color: C.ink, fontSize: 9.5, formatter: p => wan2(p.value) }
      }]
    };
    setChart('costChart', option, p => {
      const item = items.find(i => i.name === p.name);
      if (item) openCostDetail(item.key);
    });
  }

  function renderHeat() {
    const rows = [
      { code: 'FU', label: STORE.FU.name },
      { code: 'SJ', label: STORE.SJ.name },
      { code: 'GROUP', label: '集团基础' }
    ];
    const activeCode = state.view === 'HQ' ? 'GROUP' : state.view;
    const data = [];
    MONTHS.forEach((m, x) => {
      rows.forEach((row, y) => {
        const value = row.code === 'GROUP' ? D.group[m].groupBase : D.storeMonth[row.code][m].contribution;
        const revenue = row.code === 'GROUP' ? D.group[m].revenue : D.storeMonth[row.code][m].revenue.total;
        const margin = row.code === 'GROUP' ? D.group[m].margin : D.storeMonth[row.code][m].margin;
        data.push({
          value: [x, y, value],
          code: row.code,
          month: m,
          revenue,
          margin,
          label: { color: value >= 80000 || value <= -60000 ? '#fffdf8' : C.ink }
        });
      });
    });
    const heatVals = data.map(d => d.value[2]);
    const heatMin = Math.min(...heatVals);
    const heatMax = Math.max(...heatVals);
    data.forEach(d => { d.label.color = (d.value[2] >= heatMax * 0.65 || d.value[2] <= heatMin * 0.65) ? '#fffdf8' : C.ink; });
    const heatEl = document.getElementById('heatChart');
    const heatCompact = (heatEl ? heatEl.clientWidth : 600) < 500;
    const option = {
      animationDuration: 600,
      textStyle: { fontFamily: FONT },
      grid: { left: 72, right: 18, top: 16, bottom: heatCompact ? 54 : 34 },
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: p => {
          const item = p.data;
          const name = item.code === 'GROUP' ? '集团基础利润' : `${STORE[item.code].name} · 门店贡献`;
          return tipTitle(`${MONTH_FULL[item.month]} · ${name}`) +
            tipRow('贡献', signedMoney(item.value[2]), item.value[2] >= 0 ? C.teal : C.red) +
            tipRow('收入', money2(item.revenue)) +
            tipRow('贡献率', pct1(item.margin), item.margin >= 0 ? C.teal : C.red) +
            tipHint(item.code === 'GROUP' ? '点击查看集团该月' : '点击切换门店 + 月份');
        }
      },
      xAxis: {
        type: 'category',
        data: MONTHS.map(m => MONTH_LABEL[m]),
        splitArea: { show: false },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: C.line } },
        axisLabel: { color: C.muted, fontSize: heatCompact ? 8.5 : 9.5, interval: 0, margin: 10, rotate: heatCompact ? 38 : 0 }
      },
      yAxis: {
        type: 'category',
        data: rows.map(r => r.label),
        splitArea: { show: false },
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: {
          fontSize: 10.5,
          margin: 12,
          color: value => {
            const row = rows.find(r => r.label === value);
            return row && row.code === activeCode ? C.teal : C.ink;
          },
          fontWeight: value => {
            const row = rows.find(r => r.label === value);
            return row && row.code === activeCode ? 700 : 400;
          }
        }
      },
      visualMap: {
        min: heatMin,
        max: heatMax,
        show: false,
        inRange: { color: ['#a94f3b', '#d8a58f', '#f2e2d0', '#fdfbf6', '#d6e3da', '#9dc0ae', '#2f6b5e'] }
      },
      series: [{
        type: 'heatmap',
        data,
        label: {
          show: true,
          color: C.ink,
          fontSize: 9.5,
          formatter: p => shortNum(p.value[2])
        },
        itemStyle: { borderColor: C.panel, borderWidth: 3, borderRadius: 6 },
        emphasis: { itemStyle: { borderColor: C.ink, borderWidth: 1.5, shadowBlur: 10, shadowColor: 'rgba(31,42,36,.16)' } }
      }]
    };
    setChart('heatChart', option, p => {
      const item = p.data;
      if (!item) return;
      state.month = item.month;
      if (item.code === 'GROUP') {
        state.view = 'GROUP';
        renderAll();
        openGroupMonth(item.month);
      } else {
        state.view = item.code;
        renderAll();
        openStoreMonth(item.code, item.month);
      }
    });
  }

  function waterfallItems() {
    if (state.view === 'GROUP') {
      const g = groupAgg();
      const items = [];
      let cur = 0;
      items.push({ key: 'storeContrib', name: '门店贡献', start: 0, end: g.storeContribution, value: g.storeContribution, type: 'total', color: C.teal });
      cur = g.storeContribution;
      if (Math.abs(g.accountNet) > 0.005) {
        items.push({ key: 'account', name: '账户净收入', start: cur, end: cur + g.accountNet, value: g.accountNet, type: 'delta', color: C.gold });
        cur += g.accountNet;
      }
      const b = cur - g.hqBase;
      const c = b - g.capex;
      const d = c - g.pending;
      items.push(
        { key: 'hq', name: '总部费用', start: cur, end: b, value: -g.hqBase, type: 'delta', color: C.blue },
        { key: 'gbase', name: '集团基础', start: 0, end: b, value: b, type: 'total', color: b >= 0 ? C.teal : C.red },
        { key: 'capex', name: '资本性', start: b, end: c, value: -g.capex, type: 'delta', color: C.gold },
        { key: 'ginc', name: '含资本性', start: 0, end: c, value: c, type: 'total', color: c >= 0 ? C.teal : C.red },
        { key: 'pending', name: '待确认', start: c, end: d, value: -g.pending, type: 'delta', color: C.redSoft },
        { key: 'all', name: '全可见', start: 0, end: d, value: d, type: 'total', color: d >= 0 ? C.teal : C.red }
      );
      return items;
    }
    if (state.view === 'HQ') {
      const h = hqAgg();
      const a = -h.base;
      const b = a - h.capex;
      const c = b - h.pending;
      return [
        { key: 'hqBase', name: '基础费用', start: 0, end: a, value: a, type: 'delta', color: C.blue },
        { key: 'capex', name: '资本性', start: a, end: b, value: -h.capex, type: 'delta', color: C.gold },
        { key: 'pending', name: '待确认', start: b, end: c, value: -h.pending, type: 'delta', color: C.redSoft },
        { key: 'all', name: '全可见', start: 0, end: c, value: c, type: 'total', color: c >= 0 ? C.teal : C.red }
      ];
    }
    const s = storeAgg(state.view);
    const a = s.revenue.total;
    const b = a - s.platform.total;
    const c = b - s.costs.total;
    return [
      { key: 'revenue', name: '营业收入', start: 0, end: a, value: a, type: 'total', color: C.sand },
      { key: 'platform', name: '平台费用', start: a, end: b, value: -s.platform.total, type: 'delta', color: C.gold },
      { key: 'costs', name: '门店成本', start: b, end: c, value: -s.costs.total, type: 'delta', color: C.blue },
      { key: 'contrib', name: '贡献毛利', start: 0, end: c, value: c, type: 'total', color: c >= 0 ? C.teal : C.red }
    ];
  }

  function renderWater() {
    const items = waterfallItems();
    const values = items.flatMap(it => [it.start, it.end]);
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const span = Math.max(rawMax - rawMin, 1);
    const yMin = rawMin < 0 ? Math.floor((rawMin - span * 0.16) / 10000) * 10000 : -Math.ceil(span * 0.10 / 10000) * 10000;
    const yMax = Math.ceil((rawMax + span * 0.06) / 10000) * 10000;
    const labelText = (it) => {
      const v = it.value;
      const abs = Math.abs(v);
      if (abs >= 1000) return `${v < 0 ? '−' : (it.type === 'delta' ? '+' : '')}${nf1.format(abs / 10000)}万`;
      return v === 0 ? '0' : `${v < 0 ? '−' : '+'}${nf0.format(abs)}元`;
    };
    const waterEl = document.getElementById('waterChart');
    const compact = (waterEl ? waterEl.clientWidth : 600) < 460;
    const option = {
      animationDuration: 500,
      textStyle: { fontFamily: FONT },
      grid: { left: 52, right: 20, top: 28, bottom: compact ? 66 : 48 },
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: p => {
          const it = p.data.it;
          return tipTitle(it.name) + tipRow('变动 / 结果', signedMoney(it.value), it.value >= 0 ? C.teal : C.red) + tipHint('点击查看明细');
        }
      },
      xAxis: {
        type: 'category',
        data: items.map(i => i.name),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: C.line } },
        axisLabel: { color: C.muted, fontSize: 9.5, interval: 0, margin: compact ? 8 : 12, rotate: compact ? 32 : 0 }
      },
      yAxis: {
        type: 'value',
        min: yMin,
        max: yMax,
        axisLabel: { color: C.muted, fontSize: 9.5, formatter: v => `${nf0.format(v / 10000)}万` },
        splitLine: { lineStyle: { color: '#f0ebe2' } },
        axisLine: { show: false },
        axisTick: { show: false }
      },
      series: [{
        type: 'custom',
        renderItem(params, api) {
          const idx = api.value(0);
          const start = api.value(1);
          const end = api.value(2);
          const p0 = api.coord([idx, start]);
          const p1 = api.coord([idx, end]);
          const band = api.size([1, 0])[0];
          const width = Math.min(42, band * 0.46);
          const rect = echarts.graphic.clipRectByRect({
            x: p0[0] - width / 2,
            y: Math.min(p0[1], p1[1]),
            width,
            height: Math.max(1.5, Math.abs(p0[1] - p1[1]))
          }, {
            x: params.coordSys.x,
            y: params.coordSys.y,
            width: params.coordSys.width,
            height: params.coordSys.height
          });
          if (!rect) return;
          const it = items[idx];
          const isNeg = it.value < 0;
          const labelY = isNeg ? Math.max(p0[1], p1[1]) + (idx % 2 === 0 ? 26 : 14) : Math.min(p0[1], p1[1]) - 8;
          return {
            type: 'group',
            children: [{
              type: 'rect',
              shape: rect,
              style: { fill: it.color, opacity: 0.95 }
            }, {
              type: 'text',
              style: {
                text: labelText(it),
                x: p0[0],
                y: labelY,
                textAlign: 'center',
                textVerticalAlign: 'middle',
                fill: isNeg ? C.red : C.ink,
                font: '600 9px ' + FONT
              }
            }]
          };
        },
        encode: { x: 0, y: [1, 2] },
        data: items.map((it, idx) => ({ value: [idx, it.start, it.end], it }))
      }]
    };
    setChart('waterChart', option, p => {
      const it = p.data && p.data.it;
      if (!it) return;
      if (it.key === 'hq' || it.key === 'hqBase') openHqMonth(state.month);
      else if (it.key === 'capex') openCapexDetail();
      else if (it.key === 'unmarked') openPendingPanel('ALL');
      else if (it.key === 'all' || it.key === 'gbase' || it.key === 'ginc') openGroupBridge(state.month);
      else if (it.key === 'contrib' || it.key === 'revenue') state.view === 'GROUP' ? openGroupMonth(state.month) : openStoreMonth(state.view, state.month);
      else if (it.key === 'platform' || it.key === 'costs') openCostDetail(it.key === 'platform' ? 'platformCommission' : null);
    });
  }

  function cell(v, tone = true) {
    const cls = tone ? (v < 0 ? ' neg' : ' pos') : '';
    return `<td class="${cls.trim()}">${money2(v)}</td>`;
  }

  function renderTable() {
    const wrap = $('#tableWrap');
    if (!wrap) return;
    let html = '';
    if (state.view === 'GROUP') {
      html = `<table class="data-table"><thead><tr>
        <th>月份</th><th>营业收入</th><th>门店贡献</th><th>账户净收入</th><th>总部基础费用</th><th>集团基础利润</th>
        <th>资本性支出</th><th>含资本性</th><th>待确认</th><th>全可见</th><th>基础利润率</th>
      </tr></thead><tbody>`;
      MONTHS.forEach(m => {
        const g = D.group[m];
        const inclCapex = g.groupBase - g.capex;
        const allVisible = inclCapex - g.pending;
        html += `<tr data-month="${m}" class="${state.month === m ? 'selected' : ''}">
          <td>${m}<span class="row-arrow">↗</span></td>
          ${cell(g.revenue)}${cell(g.storeContribution)}${cell(g.accountNet)}${cell(-g.hqBase)}${cell(g.groupBase)}
          ${cell(-g.capex)}${cell(inclCapex)}${cell(-g.pending)}${cell(allVisible)}
          <td class="${g.margin >= 0 ? 'pos' : 'neg'}">${pct1(g.margin)}</td>
        </tr>`;
      });
      const t = D.totals;
      html += `</tbody><tfoot><tr>
        <td>${PERIOD_MONTHS}个月合计</td>${cell(t.revenue)}${cell(t.storeContribution)}${cell(t.accountNet)}${cell(-t.hqBase)}${cell(t.groupBase)}
        ${cell(-t.capex)}${cell(t.groupCash)}${cell(-t.pending)}${cell(t.conservative)}
        <td class="${t.margin >= 0 ? 'pos' : 'neg'}">${pct1(t.margin)}</td>
      </tr></tfoot></table>`;
    } else if (state.view === 'HQ') {
      html = `<table class="data-table"><thead><tr>
        <th>月份</th><th>基础费用</th><th>资本性支出</th><th>待确认</th>
        <th>基础利润</th><th>含资本性</th><th>全可见</th><th>待确认占支出</th>
      </tr></thead><tbody>`;
      MONTHS.forEach(m => {
        const h = D.hq[m];
        const baseProfit = -h.base.total;
        const inclCapex = baseProfit - h.capex.total;
        const allVisible = inclCapex - h.pending.total;
        const pendingShare = (h.base.total + h.capex.total + h.pending.total) ? h.pending.total / (h.base.total + h.capex.total + h.pending.total) : 0;
        html += `<tr data-month="${m}" class="${state.month === m ? 'selected' : ''}">
          <td>${m}<span class="row-arrow">↗</span></td>
          ${cell(h.base.total)}${cell(-h.capex.total)}${cell(-h.pending.total)}
          ${cell(baseProfit)}${cell(inclCapex)}${cell(allVisible)}
          <td class="${pendingShare > 0.1 ? 'warm' : ''}">${pct1(pendingShare)}</td>
        </tr>`;
      });
      const h = hqAgg('ALL');
      const pendingShare = (h.base + h.capex + h.pending) ? h.pending / (h.base + h.capex + h.pending) : 0;
      html += `</tbody><tfoot><tr>
        <td>${PERIOD_MONTHS}个月合计</td>${cell(h.base)}${cell(-h.capex)}${cell(-h.pending)}
        ${cell(h.ownBaseProfit)}${cell(h.ownInclCapex)}${cell(h.ownInclUnmarked)}
        <td>${pct1(pendingShare)}</td>
      </tr></tfoot></table>`;
    } else {
      const code = state.view;
      const name = STORE[code].name;
      html = `<table class="data-table"><thead><tr>
        <th>月份</th><th>营业收入</th><th>平台费用</th><th>直接成本</th><th>分摊成本</th><th>贡献毛利</th>
        <th>贡献率</th><th>直接贡献</th><th>直接贡献率</th>
      </tr></thead><tbody>`;
      MONTHS.forEach(m => {
        const r = D.storeMonth[code][m];
        html += `<tr data-month="${m}" class="${state.month === m ? 'selected' : ''}">
          <td>${m}<span class="row-arrow">↗</span></td>
          ${cell(r.revenue.total)}${cell(-r.platform.total)}${cell(-r.directCosts.total)}${cell(-(r.allocCosts.total - r.allocCosts.promo))}${cell(r.contribution)}
          <td class="${r.margin >= 0 ? 'pos' : 'neg'}">${pct1(r.margin)}</td>
          ${cell(r.directContribution)}
          <td class="${r.directMargin >= 0 ? 'pos' : 'neg'}">${pct1(r.directMargin)}</td>
        </tr>`;
      });
      const s = storeAgg(code, 'ALL');
      html += `</tbody><tfoot><tr>
        <td>${name} · ${PERIOD_MONTHS}个月</td>${cell(s.revenue.total)}${cell(-s.platform.total)}${cell(-s.directCosts.total)}${cell(-(s.allocCosts.total - s.allocCosts.promo))}${cell(s.contribution)}
        <td class="${s.margin >= 0 ? 'pos' : 'neg'}">${pct1(s.margin)}</td>
        ${cell(s.directContribution)}
        <td class="${s.directMargin >= 0 ? 'pos' : 'neg'}">${pct1(s.directMargin)}</td>
      </tr></tfoot></table>`;
    }
    wrap.innerHTML = html;
  }

  function statGrid(items) {
    return `<div class="stat-grid">${items.map(i => `<div class="stat ${i.tone || ''}">
      <div class="stat-label">${esc(i.label)}</div>
      <div class="stat-value">${i.html || valueHtml(i.value)}</div>
      <div class="stat-sub">${i.sub || esc(money2(i.value))}</div>
    </div>`).join('')}</div>`;
  }

  function detailList(items, opts = {}) {
    const max = opts.max || Math.max(...items.map(i => Math.abs(i.value)), 1);
    const total = opts.total || sum(items.map(i => i.value));
    return `<div class="detail-list">${items.map(i => {
      const share = opts.showShare && total ? Math.abs(i.value) / total : null;
      return `<div class="detail-row ${i.total ? 'total' : ''}">
        <div class="detail-label"><span class="swatch" style="background:${i.color || C.tealSoft}"></span><span>${esc(i.name)}</span>${i.note ? `<em>${esc(i.note)}</em>` : ''}</div>
        <div class="detail-amount ${i.value < 0 ? 'neg' : ''}" style="${i.value < 0 ? 'color:#ad523d' : ''}">${money2(i.value)}${share !== null ? `<small>${pct1(share)}</small>` : ''}</div>
        <div class="detail-bar"><i style="width:${Math.max(1.5, Math.abs(i.value) / max * 100)}%;background:${i.color || C.tealSoft}"></i></div>
      </div>`;
    }).join('')}</div>`;
  }

  function miniTable(headers, rows) {
    return `<div class="table-wrap" style="margin-top:0"><table class="mini-table"><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(c => typeof c === 'object' ? `<td class="${c.cls || ''}">${c.html}</td>` : `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  let drawerState = null;

  function openDrawer(opts) {
    drawerState = opts;
    const drawer = $('#drawer');
    const overlay = $('#drawerOverlay');
    drawer.classList.toggle('wide', !!opts.wide);
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    overlay.classList.add('open');
    document.body.classList.add('drawer-open');
    renderDrawer();
  }

  function closeDrawer() {
    const drawer = $('#drawer');
    const overlay = $('#drawerOverlay');
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    overlay.classList.remove('open');
    document.body.classList.remove('drawer-open');
    drawerState = null;
  }

  function renderDrawer() {
    if (!drawerState) return;
    $('#drawerKicker').textContent = drawerState.kicker || 'DRILL DOWN';
    $('#drawerTitle').textContent = drawerState.title;
    $('#drawerPath').innerHTML = (drawerState.path || []).map((p, i) => `${i ? '<i>›</i>' : ''}<b>${esc(p)}</b>`).join('');
    const back = drawerState.back ? `<div class="drawer-back"><button class="back-btn" type="button" data-action="back">← 返回上一级</button></div>` : '';
    $('#drawerBody').innerHTML = back + drawerState.html;
    $('#drawerBody').scrollTop = 0;
    bindDrawerActions();
  }

  function bindDrawerActions() {
    $$('[data-action]', $('#drawerBody')).forEach(el => {
      el.addEventListener('click', () => {
        const action = el.dataset.action;
        if (action === 'back' && drawerState && drawerState.back) {
          drawerState.back();
          return;
        }
        if (action === 'store-month') {
          const code = el.dataset.store;
          const month = el.dataset.month;
          state.view = code;
          state.month = month;
          renderAll();
          openStoreMonth(code, month);
          return;
        }
        if (action === 'group-month') {
          const month = el.dataset.month;
          state.view = 'GROUP';
          state.month = month;
          renderAll();
          openGroupMonth(month);
          return;
        }
        if (action === 'pending-filter') {
          openPendingPanel(el.dataset.filter);
          return;
        }
        if (action === 'pending') openPendingPanel('ALL');
        if (action === 'questions') openQuestionsPanel();
        if (action === 'notes') openNotesPanel();
        if (action === 'capex') openCapexDetail();
        if (action === 'cost-all') openCostDetail(null);
        if (action === 'hq') openHqMonth(state.month);
        if (action === 'group-bridge') openGroupBridge(state.month);
        if (action === 'store-bridge') openStoreBridge(state.view, state.month);
      });
    });
  }

  function openGroupMonth(month) {
    const g = groupAgg(month);
    const f = storeAgg('FU', month);
    const s = storeAgg('SJ', month);
    const h = hqAgg(month);
    const baseItems = HQ_BASE.map(i => ({ name: i.label, value: h.baseParts[i.field], color: i.color, note: i.note }));
    const html = `
      ${statGrid([
        { label: '营业收入', value: g.revenue, tone: 'pos', sub: `门店 ${wan2(g.storeRevenue)} + 账户 ${wan2(g.accountRevenue)}` },
        { label: '贡献毛利（未摊总部）', value: g.contribution, tone: g.contribution >= 0 ? 'pos' : 'neg', sub: `门店 ${wan2(g.storeContribution)} + 账户净 ${wan2(g.accountNet)} · ${pct1(g.contribution / g.revenue)}` },
        { label: '总部基础费用', value: g.hqBase, tone: 'warm', sub: `管理岗/公共/折旧/房租` },
        { label: '集团基础利润', value: g.groupBase, tone: g.groupBase >= 0 ? 'pos' : 'neg', sub: `资本性 ${wan2(g.capex)} · 待确认 ${wan2(g.pending)} 另列` }
      ])}
      <section class="drawer-section">
        <h3>门店明细</h3>
        ${miniTable(['主体', '营业收入', '贡献毛利', '贡献率'], [
          [{ html: `${esc(STORE.FU.name)} <button class="text-link" type="button" data-action="store-month" data-store="FU" data-month="${month}">明细</button>` }, money2(f.revenue.total), { html: money2(f.contribution), cls: f.contribution < 0 ? 'neg' : 'pos' }, pct1(f.margin)],
          [{ html: `${esc(STORE.SJ.name)} <button class="text-link" type="button" data-action="store-month" data-store="SJ" data-month="${month}">明细</button>` }, money2(s.revenue.total), { html: money2(s.contribution), cls: s.contribution < 0 ? 'neg' : 'pos' }, pct1(s.margin)],
          [{ html: `账户级美团（未标注门店）` }, money2(g.accountRevenue), { html: money2(g.accountNet), cls: g.accountNet < 0 ? 'neg' : 'pos' }, pct1(g.accountRevenue ? g.accountNet / g.accountRevenue : 0)]
        ])}
        <div class="note-box">账户级美团 ${money2(g.accountRevenue)} 为未归店的平台收入，扣技术服务费 ${money2(g.accountCommission)} 后净额 ${money2(g.accountNet)}；待门店标注后归店。</div>
      </section>
      <section class="drawer-section">
        <h3>总部基础费用</h3>
        ${detailList(baseItems, { showShare: true })}
      </section>
      <section class="drawer-section">
        <h3>利润桥</h3>
        ${detailList([
          { name: '门店贡献', value: g.storeContribution, color: C.teal },
          { name: '账户净收入', value: g.accountNet, color: C.gold },
          { name: '总部基础费用', value: -g.hqBase, color: C.blue },
          { name: '集团基础利润', value: g.groupBase, color: g.groupBase >= 0 ? C.teal : C.red, total: true },
          { name: '资本性支出', value: -g.capex, color: C.gold },
          { name: '含资本性', value: g.groupInclCapex, color: g.groupInclCapex >= 0 ? C.teal : C.red, total: true },
          { name: '待确认 / 未归类', value: -g.pending, color: C.redSoft },
          { name: '全可见', value: g.groupAll, color: g.groupAll >= 0 ? C.teal : C.red, total: true }
        ])}
      </section>
      <div class="action-row">
        <button class="text-link" type="button" data-action="hq">查看总部当月</button>
        <button class="text-link" type="button" data-action="group-bridge">查看完整利润桥</button>
        <button class="text-link" type="button" data-action="pending">查看待确认清单</button>
      </div>
      <div class="note-box"><b>口径：</b>收入按 R-09 美团结算价 + 汇付/系统净收入；成本按「成本管理口径 v2.2」，已含餐费、耗材、洗涤、折旧；2025Q3 劳务无门店明细，整笔 181,773.41 按唯一门店 FU 归属；账户级推广按门店收入占比分摊。资本性支出与待确认事项单列，不进入基础利润。</div>
    `;
    openDrawer({
      title: `${month === 'ALL' ? `${PERIOD_MONTHS}个月` : MONTH_FULL[month]} · 集团经营结果`,
      kicker: 'MONTH VIEW',
      path: ['集团', month === 'ALL' ? `${PERIOD_MONTHS}个月合计` : MONTH_FULL[month]],
      html
    });
  }

  function revenueComponentsForStore(code, month) {
    const s = storeAgg(code, month);
    return [
      { name: '微信（净退款）', value: s.revenue.wx, color: C.teal },
      { name: '二维码（净退款）', value: s.revenue.qr, color: '#7c9aa3' },
      { name: '现金（净退款）', value: s.revenue.cash, color: C.sand },
      { name: '美团（R-09）', value: s.revenue.meituan, color: C.gold },
      { name: '卡券耗卡', value: s.revenue.coupon, color: C.redSoft }
    ].filter(i => i.value > 0.005);
  }

  function openStoreMonth(code, month) {
    const s = storeAgg(code, month);
    const name = STORE[code].name;
    const revItems = revenueComponentsForStore(code, month);
    const platformItems = [
      { name: '美团技术服务费', value: s.platform.commission, color: C.gold, note: '平台账单金额，约 5–6%' },
      { name: '美团推广费', value: s.platform.promo, color: C.goldSoft, note: '账户级投放，按门店收入占比分摊' }
    ];
    const directItems = [
      { name: '疗愈师劳务', value: s.directCosts.labor, color: C.teal, note: '门店月度劳务（税前×1.045）' },
      { name: '房租、物业及水电', value: s.directCosts.rent, color: C.tealMid, note: '门店直接租金，按付款月' },
      { name: '员工餐费', value: s.directCosts.meal, color: '#8fa3ad', note: '门店直接报销/付款' },
      { name: '耗材', value: s.directCosts.consumables, color: '#a98b6b', note: '门店直接采购' },
      { name: '洗涤', value: s.directCosts.laundry, color: C.tealSoft, note: '按实付，不预提' },
      { name: '其他', value: s.directCosts.other, color: '#c68e79', note: '其他直接支出' }
    ].filter(i => i.value > 0.005);
    const allocItems = [
      { name: '疗愈师劳务（2025Q3）', value: s.allocCosts.labor, color: C.teal, note: 'Q3 无门店明细，整笔归唯一门店' },
      { name: '员工餐费（总部代采）', value: s.allocCosts.meal, color: '#8fa3ad', note: '按门店收入占比' },
      { name: '耗材（总部统采）', value: s.allocCosts.consumables, color: '#a98b6b', note: '按门店收入占比' },
      { name: '洗涤（总部代付）', value: s.allocCosts.laundry, color: C.tealSoft, note: '按门店收入占比' }
    ].filter(i => i.value > 0.005);
    const allocTotal = s.allocCosts.total - s.allocCosts.promo;
    const html = `
      ${statGrid([
        { label: '营业收入', value: s.revenue.total, tone: 'pos', sub: `订单 ${nf0.format(s.revenue.orders)} · 卡券 ${nf0.format(s.revenue.couponCount)} 次` },
        { label: '平台费用', value: s.platform.total, tone: 'warm', sub: `佣金 ${wan2(s.platform.commission)} + 推广 ${wan2(s.platform.promo)}` },
        { label: '门店成本', value: s.costs.total, tone: 'warm', sub: `直接 ${wan2(s.directCosts.total)} + 分摊 ${wan2(allocTotal)}` },
        { label: '贡献毛利', value: s.contribution, tone: s.contribution >= 0 ? 'pos' : 'neg', sub: `贡献率 ${pct1(s.margin)} · 未分摊总部` }
      ])}
      <section class="drawer-section">
        <h3>收入组成</h3>
        ${detailList(revItems, { showShare: true, total: s.revenue.total })}
        <div class="note-box">微信/二维码/现金已扣本渠道实际退款 ${money2(s.revenue.refund)}（微信 ${money2(s.refundChannels.wx)}、二维码 ${money2(s.refundChannels.qr)}、现金 ${money2(s.refundChannels.cash)}）；美团按 R-09 账单收入 + 商家营销费（负数），未再重复扣退款。</div>
      </section>
      <section class="drawer-section">
        <h3>平台费用</h3>
        ${detailList(platformItems, { showShare: true })}
        <div class="note-box">技术服务费按平台账单实际金额，不用固定 6% 估算；推广费为账户级投放，银行充值只是资金流，实际消耗按门店收入占比分摊。</div>
      </section>
      <section class="drawer-section">
        <h3>门店直接成本</h3>
        ${directItems.length ? detailList(directItems, { showShare: true }) : '<div class="note-box">本期无直接成本。</div>'}
      </section>
      <section class="drawer-section">
        <h3>总部代采 / 分摊成本</h3>
        ${allocItems.length ? detailList(allocItems, { showShare: true }) : '<div class="note-box">本期无分摊成本。</div>'}
      </section>
      <section class="drawer-section">
        <h3>美团桥（账单 → 结算）</h3>
        ${miniTable(['项目', '金额 / 说明'], [
          ['美团账单总收入', money2(s.meituan.gross)],
          ['商家营销费', { html: money2(s.meituan.marketing), cls: 'neg' }],
          ['R-09 营业收入', money2(s.meituan.revenue)],
          ['技术服务费', { html: money2(-s.platform.commission), cls: 'neg' }],
          ['平台结算价', money2(s.meituan.settle)],
          ['推广费（经营口径另计）', { html: money2(-s.platform.promo), cls: 'neg' }]
        ])}
        <div class="note-box"><b>说明：</b>结算价 = R-09 营业收入 − 技术服务费；推广费从美团账户余额/结算中扣，银行充值 167,373.14 是资金流而非成本。平台全期提现比结算多 27,503.89，Q-R15 待查。</div>
      </section>
      <section class="drawer-section">
        <h3>利润桥</h3>
        ${detailList([
          { name: '营业收入', value: s.revenue.total, color: C.sand },
          { name: '减：平台费用', value: -s.platform.total, color: C.gold },
          { name: '减：直接成本', value: -s.directCosts.total, color: C.blue },
          { name: '减：分摊成本', value: -allocTotal, color: C.blueSoft || '#b8c6cb' },
          { name: '贡献毛利', value: s.contribution, color: s.contribution >= 0 ? C.teal : C.red, total: true }
        ])}
      </section>
      <div class="action-row">
        <button class="text-link" type="button" data-action="group-month" data-month="${month}">查看集团该月</button>
        <button class="text-link" type="button" data-action="cost-all">查看成本构成</button>
        <button class="text-link" type="button" data-action="pending">查看待确认清单</button>
      </div>
      <div class="note-box">总部管理岗、公共支出、折旧、总部/宿舍房租未分摊到门店；不能直接用门店贡献做奖金或关店决策。直接贡献 ${money2(s.directContribution)}（不分摊总部代采）。</div>
    `;
    openDrawer({
      title: `${name} · ${month === 'ALL' ? `${PERIOD_MONTHS}个月` : MONTH_FULL[month]}`,
      kicker: 'STORE P&L',
      path: ['集团', month === 'ALL' ? `${PERIOD_MONTHS}个月` : MONTH_FULL[month], name],
      html,
      back: month !== 'ALL' ? () => openGroupMonth(month) : null
    });
  }

  function openRevenueDetail(scope) {
    if (scope === 'HQ') return openHqMonth(state.month);
    if (scope !== 'GROUP') return openStoreMonth(scope, state.month);
    const g = groupAgg();
    const f = storeAgg('FU');
    const s = storeAgg('SJ');
    const items = revenueItemsForGroup();
    const html = `
      ${statGrid([
        { label: '营业收入', value: g.revenue, tone: 'pos', sub: `门店 ${wan2(g.storeRevenue)} + 账户 ${wan2(g.accountRevenue)}` },
        { label: '卡券耗卡', value: g.coupon, tone: 'warm', sub: `核销 ${nf0.format(f.revenue.couponCount + s.revenue.couponCount)} 次` },
        { label: '直接渠道退款', value: g.refund, tone: 'warm', sub: '已从微信/二维码/现金扣减' },
        { label: '美团收入', value: g.meituan + g.accountRevenue, sub: `门店 ${wan2(g.meituan)} + 账户 ${wan2(g.accountRevenue)}` }
      ])}
      <section class="drawer-section">
        <h3>收入构成</h3>
        ${detailList(items, { showShare: true, total: g.revenue })}
      </section>
      <section class="drawer-section">
        <h3>门店拆分</h3>
        ${miniTable(['主体', '营业收入', '卡券耗卡', '美团收入', '贡献毛利'], [
          [{ html: `${esc(STORE.FU.name)} <button class="text-link" type="button" data-action="store-month" data-store="FU" data-month="${state.month}">明细</button>` }, money2(f.revenue.total), money2(f.revenue.coupon), money2(f.revenue.meituan), { html: money2(f.contribution), cls: f.contribution < 0 ? 'neg' : 'pos' }],
          [{ html: `${esc(STORE.SJ.name)} <button class="text-link" type="button" data-action="store-month" data-store="SJ" data-month="${state.month}">明细</button>` }, money2(s.revenue.total), money2(s.revenue.coupon), money2(s.revenue.meituan), { html: money2(s.contribution), cls: s.contribution < 0 ? 'neg' : 'pos' }],
          ['账户级美团', money2(g.accountRevenue), '—', money2(g.accountRevenue), money2(g.accountNet)]
        ])}
      </section>
      <div class="note-box"><b>口径：</b>微信/二维码/现金来自收入清洗 v1.1 并扣本渠道退款；美团采用 R-09 账单结算价，已含商家营销费（负数），未再重复扣退款；卡券耗卡按券核销明细实际金额，不再用 198.10 元/次估算。美团技术服务费与推广费在成本侧单列。</div>
    `;
    openDrawer({
      title: `营业收入 · ${periodShort()}`,
      kicker: 'REVENUE MIX',
      path: ['集团', '营业收入'],
      html
    });
  }

  function openRevenueComponent(key) {
    const meta = {
      wx: { name: '微信（净退款）', color: C.teal, note: '轻疗系统实收 − 微信退款' },
      qr: { name: '二维码（净退款）', color: '#7c9aa3', note: '轻疗系统实收 − 二维码退款' },
      cash: { name: '现金（净退款）', color: C.sand, note: '轻疗系统实收 − 现金退款' },
      meituan: { name: '美团（R-09）', color: C.gold, note: '账单收入 + 商家营销费（负数）' },
      coupon: { name: '卡券耗卡', color: C.redSoft, note: '券核销明细实际金额' },
      account: { name: '账户级美团', color: '#a98b6b', note: '未标注门店的平台收入' }
    }[key];
    if (!meta) return;
    const isGroup = state.view === 'GROUP';
    const total = isGroup
      ? (key === 'account' ? revenueValueFor('account', 'FU', state.month) : sum(['FU', 'SJ'].map(c => revenueValueFor(key, c, state.month))))
      : sum(monthList().map(m => revenueValueFor(key, state.view, m)));
    const revenue = isGroup ? groupAgg().revenue : storeAgg(state.view).revenue.total;
    let rows;
    let table;
    if (isGroup) {
      if (key === 'account') {
        rows = [{ name: '账户级美团', value: total, color: '#a98b6b', code: null }];
        table = miniTable(['项目', '金额', '占该科目'], [
          ['账户级美团收入', money2(total), '100.0%'],
          ['技术服务费', { html: money2(-groupAgg().accountCommission), cls: 'neg' }, pct1(total ? groupAgg().accountCommission / total : 0)],
          ['净收入', { html: money2(groupAgg().accountNet), cls: groupAgg().accountNet < 0 ? 'neg' : 'pos' }, pct1(total ? groupAgg().accountNet / total : 0)]
        ]);
      } else {
        rows = ['FU', 'SJ'].map(code => {
          const v = revenueValueFor(key, code, state.month);
          return { name: STORE[code].name, value: v, color: code === 'FU' ? C.teal : C.blue, code };
        });
        table = miniTable(['门店', '金额', '占集团该科目'], rows.map(r => [
          { html: `${esc(r.name)} <button class="text-link" type="button" data-action="store-month" data-store="${r.code}" data-month="${state.month}">明细</button>` },
          money2(r.value),
          pct1(total ? r.value / total : 0)
        ]));
      }
    } else {
      rows = monthList().map(m => ({ name: m, value: revenueValueFor(key, state.view, m), color: C.teal }));
      table = miniTable(['月份', '金额', '占门店该科目'], rows.map(r => [r.name, money2(r.value), pct1(total ? r.value / total : 0)]));
    }
    const couponCount = isGroup ? storeAgg('FU').couponCount + storeAgg('SJ').couponCount : storeAgg(state.view).couponCount;
    const extra = key === 'coupon'
      ? `<div class="note-box">累计核销 ${nf0.format(couponCount)} 次，金额按券核销明细实际值汇总；预付卡购券款先进入总部合同负债，按门店实际核销确认门店收入，内部往来在合并层抵销。</div>`
      : key === 'meituan'
        ? `<div class="note-box">美团 R-09 营业收入 = 账单总收入 + 商家营销费（负数）；技术服务费与推广费在成本侧单列。全期门店美团收入 ${money2(sum(['FU', 'SJ'].map(c => storeAgg(c).revenue.meituan)))}，另有账户级 ${money2(groupAgg().accountRevenue)} 未归店。</div>`
        : key === 'account'
          ? `<div class="note-box">账户级美团是平台账单中“未标注门店”部分，扣除技术服务费后净额 ${money2(groupAgg().accountNet)}；Q-R10 待确认归属门店。</div>`
          : '';
    const html = `
      ${statGrid([
        { label: meta.name, value: total, tone: 'pos' },
        { label: '占营业收入', html: `${pct1(revenue ? total / revenue : 0)}`, value: 0, sub: money2(revenue) },
        { label: '统计口径', html: `<span style="font-family:var(--sans);font-size:12px">${esc(meta.note)}</span>`, value: 0, sub: periodText() }
      ])}
      <section class="drawer-section"><h3>${isGroup ? '门店拆分' : '月份拆分'}</h3>${table}</section>
      ${extra}
    `;
    openDrawer({
      title: meta.name,
      kicker: 'REVENUE DETAIL',
      path: ['集团', '营业收入', meta.name],
      html,
      back: () => openRevenueDetail(isGroup ? 'GROUP' : state.view)
    });
  }

  function openCostDetail(key) {
    const items = costItems();
    if (!key) {
      const total = sum(items.map(i => i.value));
      const revenueBase = state.view === 'HQ' ? 0 : state.view === 'GROUP' ? groupAgg().revenue : storeAgg(state.view).revenue.total;
      const html = `
        ${statGrid([
          { label: '成本费用合计', value: total, tone: 'warm' },
          { label: state.view === 'HQ' ? '总部基础费用' : '占营业收入', html: state.view === 'HQ' ? valueHtml(total) : `${pct1(revenueBase ? total / revenueBase : 0)}`, value: 0, sub: state.view === 'HQ' ? '4项经常性费用（含总部/宿舍房租）' : money2(revenueBase) }
        ])}
        <section class="drawer-section"><h3>科目构成</h3>${detailList(items, { showShare: true, total })}</section>
        <div class="note-box">${state.view === 'HQ'
          ? `本页 4 项合计 ${money2(total)}；全期 1,603,007.95，已包含折旧 209,675.28 与总部/宿舍房租 706,168.41；成本管理口径 v2.2 原表把该房租归在门店房租，本看板按管理归属移至总部，全期总额 5,002,504.76 不变。资本性与待确认未计入本页。`
          : `本页合计 ${money2(total)}：含美团技术服务费与账户级佣金（收入抵减项）及推广费。全期成本管理口径 v2.2 为 5,002,504.76；加平台技术服务费 166,222.64（门店 165,530.40 + 账户 692.24）后为 5,168,727.40。资本性支出与待确认未计入。`}</div>
      `;
      openDrawer({ title: state.view === 'HQ' ? '总部费用构成' : '成本费用构成', kicker: 'COST MIX', path: [viewLabel(), '成本费用'], html });
      return;
    }
    const item = items.find(i => i.key === key);
    if (!item) return;
    const isGroup = state.view === 'GROUP';
    const isHqKey = key.startsWith('hq') || key === 'capex' || key === 'pending' || key === 'unmarked';
    const isAccountKey = key === 'accountCommission';
    let rows;
    let table;
    if (isGroup && !isHqKey && !isAccountKey) {
      rows = ['FU', 'SJ'].map(code => ({ label: STORE[code].name, value: costValueFor(key, code, state.month), code }));
      table = miniTable(['门店', '金额', '占比'], rows.map(r => [
        { html: `${esc(r.label)} <button class="text-link" type="button" data-action="store-month" data-store="${r.code}" data-month="${state.month}">明细</button>` },
        money2(r.value),
        pct1(item.value ? r.value / item.value : 0)
      ]));
    } else {
      rows = monthList().map(m => ({ label: MONTH_FULL[m], value: costValueFor(key, isAccountKey ? 'FU' : (isGroup ? 'FU' : state.view), m) }));
      if (isHqKey) rows = monthList().map(m => ({ label: MONTH_FULL[m], value: costValueFor(key, 'FU', m) }));
      table = miniTable(['月份', '金额', '占比'], rows.map(r => [r.label, money2(r.value), pct1(item.value ? r.value / item.value : 0)]));
    }
    const html = `
      ${statGrid([
        { label: item.name, value: item.value, tone: 'warm' },
        { label: '统计口径', html: `<span style="font-family:var(--sans);font-size:12px">${esc(item.note || '—')}</span>`, value: 0, sub: periodText() }
      ])}
      <section class="drawer-section"><h3>${isGroup && !isHqKey ? '门店拆分' : '月份拆分'}</h3>${table}</section>
      <div class="note-box">${isHqKey ? '总部费用按成本管理口径 v2.2；总部/宿舍房租 706,168.41 已从门店房租移至总部，总额不变。' : '门店劳务含平台服务费；房租按付款月归属；总部代采餐费/耗材按门店收入占比分摊；推广费为账户级投放，不是门店直接充值。跨期差异见成本工作簿 04/05 表。'}</div>
      <div class="action-row"><button class="text-link" type="button" data-action="cost-all">返回成本构成</button>${isHqKey ? '<button class="text-link" type="button" data-action="pending">查看待确认</button>' : ''}</div>
    `;
    openDrawer({
      title: item.name,
      kicker: 'COST DETAIL',
      path: [viewLabel(), '成本费用', item.name],
      html,
      back: () => openCostDetail(null)
    });
  }

  function openGroupBridge(month = state.month) {
    const g = groupAgg(month);
    const html = `
      ${statGrid([
        { label: '门店贡献', value: g.storeContribution, tone: 'pos', sub: '已扣平台费与门店成本' },
        { label: '账户净收入', value: g.accountNet, tone: g.accountNet >= 0 ? 'pos' : 'neg', sub: `账户美团 ${wan2(g.accountRevenue)} − 佣金 ${wan2(g.accountCommission)}` },
        { label: '集团基础利润', value: g.groupBase, tone: g.groupBase >= 0 ? 'pos' : 'neg', sub: `已扣总部费用 ${wan2(g.hqBase)}` },
        { label: '全可见利润', value: g.groupAll, tone: g.groupAll >= 0 ? 'pos' : 'neg', sub: `含资本性 ${wan2(g.capex)} 与待确认 ${wan2(g.pending)}` }
      ])}
      <section class="drawer-section"><h3>利润桥</h3>
      ${detailList([
        { name: '门店贡献毛利', value: g.storeContribution, color: C.teal },
        { name: '加：账户级美团净收入', value: g.accountNet, color: C.gold },
        { name: '减：总部基础费用', value: -g.hqBase, color: C.blue },
        { name: '集团基础利润', value: g.groupBase, color: g.groupBase >= 0 ? C.teal : C.red, total: true },
        { name: '减：资本性支出（资产化）', value: -g.capex, color: C.gold },
        { name: '含资本性后', value: g.groupInclCapex, color: g.groupInclCapex >= 0 ? C.teal : C.red, total: true },
        { name: '减：待确认 / 未归类', value: -g.pending, color: C.redSoft },
        { name: '全可见口径', value: g.groupAll, color: g.groupAll >= 0 ? C.teal : C.red, total: true }
      ])}</section>
      <section class="drawer-section"><h3>备忘（不进入上表）</h3>
      ${miniTable(['项目', '金额'], [
        ['资本性支出（资产）', money2(g.capex)],
        ['押金（资产）', money2(332897.89)],
        ['非经营性 / 筹资流出', money2(6544944.48)],
        ['内部管理费发票（合并抵销）', money2(677480.89)],
        ['内部划拨（合并抵销）', money2(1920210.00)]
      ])}
      <div class="note-box">资本性支出不是当期费用，折旧 209,675.28 已进入总部基础费用；押金是资产；非经营性/筹资流出不是经营成本；内部管理费与划拨在集团层抵销。成本管理口径 v2.2 合计 5,002,504.76。</div></section>
      <div class="action-row">
        <button class="text-link" type="button" data-action="group-month" data-month="${month}">查看该月明细</button>
        <button class="text-link" type="button" data-action="capex">查看资本性支出</button>
        <button class="text-link" type="button" data-action="pending">查看待确认清单</button>
      </div>
    `;
    openDrawer({
      title: `集团利润桥 · ${month === 'ALL' ? `${PERIOD_MONTHS}个月` : MONTH_FULL[month]}`,
      kicker: 'PROFIT BRIDGE',
      path: ['集团', '利润桥', month === 'ALL' ? `${PERIOD_MONTHS}个月` : MONTH_FULL[month]],
      html,
      back: month !== 'ALL' ? () => openGroupMonth(month) : null
    });
  }

  function openStoreBridge(code, month = state.month) {
    const s = storeAgg(code, month);
    const allocTotal = s.allocCosts.total - s.allocCosts.promo;
    const html = `
      ${statGrid([
        { label: '营业收入', value: s.revenue.total, tone: 'pos' },
        { label: '平台费用', value: s.platform.total, tone: 'warm', sub: `佣金 ${wan2(s.platform.commission)} + 推广 ${wan2(s.platform.promo)}` },
        { label: '门店成本', value: s.costs.total, tone: 'warm', sub: `直接 ${wan2(s.directCosts.total)} + 分摊 ${wan2(allocTotal)}` },
        { label: '贡献毛利', value: s.contribution, tone: s.contribution >= 0 ? 'pos' : 'neg', sub: `贡献率 ${pct1(s.margin)}` }
      ])}
      <section class="drawer-section"><h3>单店利润桥</h3>
      ${detailList([
        { name: '营业收入', value: s.revenue.total, color: C.sand },
        { name: '减：平台费用', value: -s.platform.total, color: C.gold },
        { name: '减：直接成本', value: -s.directCosts.total, color: C.blue },
        { name: '减：分摊成本', value: -allocTotal, color: C.blueSoft || '#b8c6cb' },
        { name: '贡献毛利', value: s.contribution, color: s.contribution >= 0 ? C.teal : C.red, total: true }
      ])}</section>
      <div class="note-box">门店贡献未分摊总部管理岗、公共支出、折旧与总部/宿舍房租，不能直接用于门店奖金或关店决策。直接贡献（不含总部代采分摊）为 ${money2(s.directContribution)}。</div>
      <div class="action-row"><button class="text-link" type="button" data-action="store-month" data-store="${code}" data-month="${month}">查看门店明细</button><button class="text-link" type="button" data-action="pending">查看待确认</button></div>
    `;
    openDrawer({
      title: `${STORE[code].name} · 利润桥`,
      kicker: 'STORE BRIDGE',
      path: ['集团', STORE[code].name, '利润桥'],
      html,
      back: () => openStoreMonth(code, month)
    });
  }

  function openHqMonth(month = state.month) {
    const h = hqAgg(month);
    const baseItems = HQ_BASE.map(i => ({ name: i.label, value: h.baseParts[i.field], color: i.color, note: i.note }));
    const html = `
      ${statGrid([
        { label: '总部基础费用', value: h.base, tone: 'warm', sub: '管理岗/公共/折旧/房租' },
        { label: '总部基础利润', value: h.ownBaseProfit, tone: 'neg', sub: '仅作费用中心' },
        { label: '资本性支出', value: h.capex, tone: 'warm', sub: `银行 ${wan2(h.capexParts.bank)} + 报销 ${wan2(h.capexParts.reimb)}` },
        { label: '待确认 / 未归类', value: h.pending, tone: 'warm', sub: `银行 ${wan2(h.pendingParts.bank)} + 报销 ${wan2(h.pendingParts.reimb)}` }
      ])}
      <section class="drawer-section"><h3>基础费用构成</h3>${detailList(baseItems, { showShare: true })}</section>
      <section class="drawer-section"><h3>资本性支出（资产，不进入利润）</h3>
        ${detailList([
          { name: '银行付款资本性', value: h.capexParts.bank, color: C.gold, note: '软装设备 45.06 万 / 软件 21.24 万 / 装修设计 45.51 万' },
          { name: '报销资本性', value: h.capexParts.reimb, color: C.redSoft, note: '报销中归入资产的部分' }
        ])}
        <div class="note-box">全期资本性 1,178,046.46；按 36 个月直线折旧，全期折旧 209,675.28 已计入“折旧摊销”。押金 332,897.89 也是资产，不进入费用。</div>
      </section>
      <section class="drawer-section"><h3>待确认 / 未归类</h3>
        ${detailList([
          { name: '银行付款待确认', value: h.pendingParts.bank, color: C.redSoft, note: '未报销/未支付、用途待定' },
          { name: '报销待确认', value: h.pendingParts.reimb, color: '#c68e79', note: '科目/归属待确认' }
        ])}
        <div class="note-box">全期 53,573.75 未入账，主表不含；确认后按归属进入门店或总部费用。见待确认清单。</div>
      </section>
      <section class="drawer-section"><h3>集团内部与资金流（不重复计入费用）</h3>
        ${miniTable(['项目', '金额'], [
          ['内部管理费发票（合并抵销）', money2(677480.89)],
          ['内部划拨（合并抵销）', money2(1920210.00)],
          ['劳务平台充值（资金流）', money2(1665317.93)],
          ['美团推广充值（资金流）', money2(167373.14)]
        ])}
        <div class="note-box">劳务平台充值、美团推广充值只是资金流，不是当期成本；内部管理费与划拨在合并层抵销。</div>
      </section>
      <div class="action-row">
        <button class="text-link" type="button" data-action="capex">查看资本性支出</button>
        <button class="text-link" type="button" data-action="pending">查看待确认清单</button>
        ${month !== 'ALL' ? `<button class="text-link" type="button" data-action="group-month" data-month="${month}">查看集团该月</button>` : ''}
      </div>
      <div class="note-box"><b>口径：</b>成本管理口径 v2.2 原表将总部/宿舍房租 706,168.41 归在门店房租；本看板按管理归属移至总部，总额 5,002,504.76 不变。管理岗人工 240,000 为计提数（15,000/月×16），实际付款是结算不重复计成本。</div>
    `;
    openDrawer({
      title: `总部 · ${month === 'ALL' ? `${PERIOD_MONTHS}个月` : MONTH_FULL[month]}`,
      kicker: 'HQ P&L',
      path: ['集团', '总部', month === 'ALL' ? `${PERIOD_MONTHS}个月` : MONTH_FULL[month]],
      html,
      back: month !== 'ALL' ? () => openGroupMonth(month) : null
    });
  }

  function openHqBridge(month = state.month) {
    const h = hqAgg(month);
    const html = `
      ${statGrid([
        { label: '基础费用', value: h.base, tone: 'warm' },
        { label: '资本性支出', value: h.capex, tone: 'warm' },
        { label: '待确认 / 未归类', value: h.pending, tone: 'warm' },
        { label: '全可见利润', value: h.ownInclUnmarked, tone: h.ownInclUnmarked >= 0 ? 'pos' : 'neg' }
      ])}
      <section class="drawer-section"><h3>总部利润桥</h3>
      ${detailList([
        { name: '基础费用', value: -h.base, color: C.blue },
        { name: '资本性支出（资产化）', value: -h.capex, color: C.gold },
        { name: '待确认 / 未归类', value: -h.pending, color: C.redSoft },
        { name: '全可见', value: h.ownInclUnmarked, color: h.ownInclUnmarked >= 0 ? C.teal : C.red, total: true }
      ])}</section>
      <div class="note-box">基础费用已含管理岗人工、其他公共支出、折旧和总部/宿舍房租；资本性支出不是当期费用。总部作为费用中心，本身没有对外收入。</div>
    `;
    openDrawer({ title: `总部利润桥 · ${month === 'ALL' ? `${PERIOD_MONTHS}个月` : MONTH_FULL[month]}`, kicker: 'HQ BRIDGE', path: ['集团', '总部', '利润桥'], html, back: () => openHqMonth(month) });
  }

  function openCapexDetail() {
    const h = hqAgg('ALL');
    const html = `
      ${statGrid([
        { label: '银行付款资本性', value: h.capexParts.bank, tone: 'warm', sub: '软装设备 / 软件 / 装修设计' },
        { label: '报销资本性', value: h.capexParts.reimb, tone: 'warm', sub: '报销中归入资产' },
        { label: '合计', value: h.capex, tone: 'warm', sub: `${PERIOD_MONTHS}个月 · 资产化` },
        { label: '全期折旧', value: 209675.28, tone: 'warm', sub: '按 36 个月直线，已进总部费用' }
      ])}
      <section class="drawer-section"><h3>按月</h3>
        ${miniTable(['月份', '银行付款', '报销', '合计'], MONTHS.map(m => {
          const c = D.hq[m].capex;
          return [m, money2(c.bank), money2(c.reimb), money2(c.total)];
        }))}
      </section>
      <div class="note-box"><b>口径：</b>资本性支出 1,178,046.46 是资产，不直接进入利润；银行付款部分含软装/设备 450,550.45、软件/无形资产 212,400.00、装修设计 455,100.00，另报销资本性 59,996.01。按 36 个月直线折旧，全期折旧 209,675.28。押金 332,897.89 单独作为资产，不在本表。</div>
      <div class="action-row"><button class="text-link" type="button" data-action="pending">查看待确认清单</button><button class="text-link" type="button" data-action="hq">返回总部</button></div>
    `;
    openDrawer({ title: '资本性支出', kicker: 'CAPEX', path: ['集团', '总部', '资本性支出'], html, back: () => openHqMonth(state.month) });
  }

  function openPendingPanel(filter = 'ALL') {
    state.pendingFilter = filter || 'ALL';
    const all = D.pending;
    const counts = { P1: all.filter(x => x.priority === 'P1').length, P2: all.filter(x => x.priority === 'P2').length, P3: all.filter(x => x.priority === 'P3').length };
    const items = state.pendingFilter === 'ALL' ? all : all.filter(x => x.priority === state.pendingFilter);
    const html = `
      <div class="panel-summary">
        <div class="stat"><div class="stat-label">全部事项</div><div class="stat-value">${all.length}</div><div class="stat-sub">项</div></div>
        <div class="stat neg"><div class="stat-label">P1</div><div class="stat-value">${counts.P1}</div><div class="stat-sub">先确认</div></div>
        <div class="stat warm"><div class="stat-label">P2</div><div class="stat-value">${counts.P2}</div><div class="stat-sub">归属可控</div></div>
        <div class="stat"><div class="stat-label">P3</div><div class="stat-value">${counts.P3}</div><div class="stat-sub">金额小 / 备案</div></div>
      </div>
      <div class="filter-row">
        ${['ALL', 'P1', 'P2', 'P3'].map(f => `<button class="chip ${state.pendingFilter === f ? 'active gold' : ''}" type="button" data-action="pending-filter" data-filter="${f}">${f === 'ALL' ? '全部' : f}</button>`).join('')}
      </div>
      <div>${items.map(x => `<div class="issue-card">
        <div class="issue-top"><span class="prio ${String(x.priority).toLowerCase()}">${esc(x.priority)}</span><span class="mini-tag">${esc(x.category)}</span><span class="issue-no">#${esc(x.no)}</span></div>
        <h4>${esc(x.object)}</h4>
        <div class="issue-amount">${esc(x.amount)}</div>
        <p class="issue-q">${esc(x.question)}</p>
        <div class="issue-grid">
          <div><span>当前处理</span>${esc(x.current)}</div>
          <div><span>可选归属</span>${esc(x.options)}</div>
          <div><span>若调整</span>${esc(x.impact)}</div>
        </div>
      </div>`).join('')}</div>
      <div class="note-box">P1 直接影响利润或合规；P2 影响归属但金额可控；P3 金额小或备案。本清单列 14 项本期影响归属/金额的事项，不等于主表“待确认 53,573.75”（该数仅指未入账银行/报销款）；C-19/C-22/C-23/C-24 已按默认处理或属期后，不重复列。详见成本工作簿 12-待办与待确认。</div>
    `;
    openDrawer({ title: '待确认清单', kicker: 'TAGGING QUEUE', path: ['待确认清单'], html, wide: true });
  }

  function openQuestionsPanel() {
    const html = `
      <div class="panel-summary">
        <div class="stat"><div class="stat-label">待确认</div><div class="stat-value">${D.questions.length}</div><div class="stat-sub">项</div></div>
        <div class="stat warm"><div class="stat-label">覆盖范围</div><div class="stat-value" style="font-family:var(--sans);font-size:14px">收入 / 券 / 退款</div><div class="stat-sub">美团 · 礼品卡 · 现金</div></div>
        <div class="stat neg"><div class="stat-label">未确认前</div><div class="stat-value" style="font-family:var(--sans);font-size:14px">不改凭证</div><div class="stat-sub">不申报 · 不关账</div></div>
      </div>
      <div>${D.questions.map(q => `<div class="q-card">
        <div class="q-top"><span class="q-no">${esc(q.no)}</span><span class="q-status">待确认</span></div>
        <h4>${esc(q.question)}</h4>
        <div class="q-row"><span>为什么问</span><p>${esc(q.why)}</p></div>
        <div class="q-row"><span>不问会怎样</span><p>${esc(q.risk)}</p></div>
        <div class="q-row default"><span>当前草稿默认</span><p>${esc(q.default)}</p></div>
        <div class="q-row needed"><span>需要您给什么</span><p>${esc(q.needed)}</p></div>
      </div>`).join('')}</div>
      <div class="note-box">确认方式：聊天里逐条回复编号 + 选择即可；确认后改表并记录到「08-决策与记忆」。未确认前不改凭证、不申报、不关账。</div>
    `;
    openDrawer({ title: '待确认问题', kicker: 'OPEN QUESTIONS', path: ['待确认问题'], html, wide: true });
  }

  function openNotesPanel() {
    const html = `
      <section class="drawer-section">
        <h3>关键口径（全部取真实数）</h3>
        ${miniTable(['项目', '口径', '依据'], [
          ['卡券耗卡', '653,805.64 元 / 9,098 次', '券核销明细实际金额；其中预收来源 607,769.51、礼品卡/手工 44,369.63、营销赠券 1,666.50'],
          ['美团技术服务费', '166,222.64 元', '含门店 165,530.40 + 账户级 692.24；平台账单实际金额，不再按 6% 估算'],
          ['美团推广费', '886,208.42 元', '平台实际消耗；账户级投放，按门店收入占比分摊'],
          ['洗涤费', '32,500.00 元', '实际付款，不再按 1,500 元/店/月暂估'],
          ['2025Q3 劳务', '181,773.41 元', '仅有平台发票，无月度/门店明细；Q3 合并，归唯一门店 FU'],
          ['总部/宿舍房租', '706,168.41 元', '总部 586,168.41 + 宿舍 120,000；留在总部，不摊门店'],
          ['资本性支出', '1,178,046.46 元', '资产化；全期折旧 209,675.28 按 36 个月直线'],
          ['待确认', '53,573.75 元', '未入账；银行 29,847.94 + 报销 23,725.81']
        ])}
      </section>
      <section class="drawer-section">
        <h3>数据边界</h3>
        <div class="detail-list">${D.notes.map(n => `<div class="detail-row"><div class="detail-label"><span class="swatch" style="background:${C.gold}"></span><span>${esc(n)}</span></div></div>`).join('')}</div>
      </section>
      <section class="drawer-section">
        <h3>口径优先级</h3>
        <div class="note-box">书面税法/税局认定 &gt; 已生效合同 &gt; 已确认场景卡 &gt; 总方案默认 &gt; 推断。前两级冲突时停下来问税务顾问；拿不到书面依据就挂“待确认口径”，不进入申报。</div>
      </section>
      <section class="drawer-section">
        <h3>看板边界</h3>
        <div class="note-box">数据来自收入清洗 v1.1（2025-07—2026-10）、成本管理口径 v2.2（2025-07—2026-10）、劳务服务费 v1（2025-10—2026-10）。本看板是管理口径快照，不替代金蝶法定账；不用于申报、缴款、关账。缺失数据不按 0，统一列为“待确认/待补”。</div>
      </section>
      <div class="action-row"><button class="text-link" type="button" data-action="questions">查看 ${D.questions.length} 条待确认问题</button><button class="text-link" type="button" data-action="pending">查看 ${D.pending.length} 条待确认事项</button></div>
    `;
    openDrawer({ title: '口径与数据边界', kicker: 'METHODOLOGY', path: ['口径说明'], html, wide: true });
  }

  function handleKpi(key) {
    if (state.view === 'GROUP') {
      if (key === 'revenue') openRevenueDetail('GROUP');
      else if (key === 'hqBase') openHqMonth(state.month);
      else openGroupBridge(state.month);
      return;
    }
    if (state.view === 'HQ') {
      if (key === 'hqBase' || key === 'hqProfit') openHqMonth(state.month);
      else if (key === 'capex') openCapexDetail();
      else openPendingPanel('ALL');
      return;
    }
    if (key === 'revenue') openRevenueDetail(state.view);
    else if (key === 'costs') openCostDetail(null);
    else openStoreBridge(state.view, state.month);
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1500);
  }

  function renderAll() {
    const pc = $('#pendingCount');
    const qc = $('#questionCount');
    if (pc) pc.textContent = D.pending.length;
    if (qc) qc.textContent = D.questions.length;
    renderChips();
    renderKpis();
    updateCardTexts();
    renderTrend();
    renderDonut();
    renderAlloc();
    renderCost();
    renderHeat();
    renderWater();
    renderTable();
    requestAnimationFrame(() => charts.forEach(c => c.resize()));
  }

  function setMonth(month, silent = false) {
    state.month = month;
    renderAll();
    if (!silent) toast(month === 'ALL' ? '已切换：全部月份' : `已切换：${MONTH_FULL[month]}`);
  }

  function setView(view, silent = false) {
    state.view = view;
    renderAll();
    if (!silent) toast(`已切换：${view === 'GROUP' ? '集团' : view === 'HQ' ? '总部' : STORE[view].name}视角`);
  }

  function bindEvents() {
    $('#monthChips').addEventListener('click', e => {
      const btn = e.target.closest('[data-month]');
      if (btn) setMonth(btn.dataset.month);
    });
    $('#viewChips').addEventListener('click', e => {
      const btn = e.target.closest('[data-view]');
      if (btn) setView(btn.dataset.view);
    });
    $('#resetBtn').addEventListener('click', () => {
      state.month = 'ALL';
      state.view = 'GROUP';
      renderAll();
      toast('已重置');
    });
    $('#kpis').addEventListener('click', e => {
      const btn = e.target.closest('[data-kpi]');
      if (btn) handleKpi(btn.dataset.kpi);
    });
    $('#tableWrap').addEventListener('click', e => {
      const row = e.target.closest('tr[data-month]');
      if (!row) return;
      const m = row.dataset.month;
      if (state.view === 'HQ') openHqMonth(m);
      else if (state.view === 'GROUP') openGroupMonth(m);
      else openStoreMonth(state.view, m);
    });
    $('#drawerClose').addEventListener('click', closeDrawer);
    $('#drawerOverlay').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeDrawer();
    });
    $$('[data-panel]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.panel === 'notes') openNotesPanel();
        if (btn.dataset.panel === 'questions') openQuestionsPanel();
        if (btn.dataset.panel === 'pending') openPendingPanel('ALL');
      });
    });
    window.addEventListener('resize', () => {
      charts.forEach(c => c.resize());
    });
  }

  function initFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');
    const month = params.get('month');
    if (['GROUP', 'FU', 'SJ', 'HQ'].includes(view)) state.view = view;
    if (month === 'ALL' || MONTHS.includes(month)) state.month = month;
    const drawer = params.get('drawer');
    if (!drawer) return;
    setTimeout(() => {
      if (drawer === 'questions') openQuestionsPanel();
      else if (drawer === 'pending') openPendingPanel(params.get('filter') || 'ALL');
      else if (drawer === 'notes') openNotesPanel();
      else if (drawer === 'capex') openCapexDetail();
      else if (drawer === 'revenue') openRevenueDetail(state.view === 'HQ' ? 'HQ' : state.view);
      else if (drawer === 'cost') openCostDetail(null);
      else if (drawer === 'group') openGroupMonth(state.month);
      else if (drawer === 'store') openStoreMonth(state.view === 'HQ' || state.view === 'GROUP' ? 'FU' : state.view, state.month);
    }, 120);
  }

  if (!window.echarts) {
    $$('.chart').forEach(el => { el.innerHTML = '<div style="display:grid;place-items:center;height:100%;color:#ad523d;font-size:12px">ECharts 未加载，请确认 echarts.min.js 与 index.html 同目录。</div>'; });
  }

  bindEvents();
  initFromUrl();
  renderAll();
})();