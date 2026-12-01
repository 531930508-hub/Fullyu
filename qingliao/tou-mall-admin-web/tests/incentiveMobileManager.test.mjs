import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const money = (value, digits = 2) => Number(value).toLocaleString('zh-CN', {
  minimumFractionDigits: digits, maximumFractionDigits: digits
});
const percent = (value, digits = 1) => Number(value).toFixed(digits) + '%';
const source = await readFile(new URL('../src/views/incentive/mobile/index.vue', import.meta.url), 'utf8');
const shop = (overrides = {}) => ({shopId: 5, shopName: '人广来福士', metricType: 1, achieved: false,
  targetRevenue: '70000', actualRevenue: '41858.40', commissionRate: '2', ...overrides});
function setup() {
  const ctx = vm.createContext({
    money, percent, decimal: money, numberValue: Number,
    incentiveApi: {board: async () => ({data: {}})}
  });
  vm.runInContext(source.match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace(/\bimport\s+[^;\n]*(?:;|\n)/g, '').replace('export default', 'this.options='), ctx);
  return Object.assign(ctx.options.data(), ctx.options.methods, {moneyHidden: false});
}
test('manager gap and achievement come from target minus actual', () => {
  const state = setup();
  assert.ok(Math.abs(state.managerGap(shop()) - 28141.6) < 0.000001);
  assert.ok(Math.abs(state.managerAchievement(shop()) - 59.797705) < 0.0001);
  assert.equal(state.managerGap(shop({actualRevenue: '80000', achieved: true})), 0);
});
test('unachieved shop explains gap, progress and repeat metric', () => {
  const state = setup();
  const text = state.managerGapText(shop());
  assert.match(text, /还差 ¥28,141\.60/);
  assert.match(text, /59\.8%/);
  assert.match(text, /复购/);
  assert.match(text, /当前奖励为零/);
});
test('achieved shop has no gap note and summary says achieved', () => {
  const state = setup();
  const achieved = shop({actualRevenue: '80000', achieved: true});
  assert.equal(state.managerGapText(achieved), '');
  assert.equal(state.managerGapSummary(achieved), '已达成');
  assert.equal(state.managerGapSummary(shop({targetRevenue: 0})), '目标未设置');
  assert.match(state.managerGapText(shop({targetRevenue: 0})), /目标未设置/);
});
test('settlement detail and manager card both show gap summary', () => {
  assert.match(source, /managerGapSummary\(shop\)/);
  assert.match(source, /managerGapText\(shop\)/);
});