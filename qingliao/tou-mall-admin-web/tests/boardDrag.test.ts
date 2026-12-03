import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const dayjs = require('dayjs');
dayjs.extend(require('dayjs/plugin/customParseFormat'));
const source = readFileSync(new URL('../src/views/home/Board.vue', import.meta.url), 'utf8');
const script = source.match(/<script>([\s\S]*?)<\/script>/)![1];
const projects = [{id: 1, type: 1, category: 1, title: '头部水疗'}, {id: 2, type: 2, category: 1, title: '全感舒筋'}];

function setup() {
  const saves: any[] = [];
  const confirmations: any[] = [];
  const warnings: string[] = [];
  const context: any = {
    console: {log() {}}, window: {innerHeight: 800, innerWidth: 1600},
    mapGetters: () => ({}), dayjs, setTimeout,
    dateUtil: {format: (value: string, format: string) => dayjs(value).format(format)},
    projectApi: {list: async () => ({data: projects})},
    orderDetailApi: {schedulingMap: async () => ({data: []}), updateOrderDetail: async (p: any) => saves.push(p)},
    document: {querySelectorAll: () => [], elementFromPoint: () => null}
  };
  for (const [, name] of script.matchAll(/import\s+(\w+)\s+from/g)) if (!(name in context)) context[name] = {};
  vm.createContext(context);
  vm.runInContext(script.replace(/\bimport\s+[^;\n]*(?:;|\n)/g, '').replace('export default', 'this.options ='), context);
  const state = Object.assign(context.options.data(), context.options.methods);
  state.isMassagist = false;
  state.searchForm = {date: '2026-11-21', shopId: 1, type: 1, massagistId: ''};
  state.timeList = ['14:00', '14:15', '14:30', '14:45', '15:00', '15:15', '15:30', '15:45'];
  state.fetchShopTimeList = async () => {};
  state.$nextTick = (fn: any) => fn();
  state.$message = {warning: (s: string) => warnings.push(s), error: (s: string) => warnings.push(s), success() {}};
  state.$createElement = (_tag: any, _props: any, text: any) => text;
  state.$confirm = async (message: any) => { confirmations.push(message); };
  state.$alert = async (message: any) => { warnings.push(message); };
  context.orderDetailApi.info = async (id: any) => ({data: state.unresolvedMove.expected.find((detail: any) => detail.id == id)});
  state.$refs = {refMainWrapper: {getBoundingClientRect: () => ({top: 100}), scrollTop: 0}};
  return {state, context, saves, confirmations, warnings};
}

function editFixture() {
  const editSource = readFileSync(new URL('../src/views/home/UpdOrderForm.vue', import.meta.url), 'utf8');
  const context: any = {mapGetters: () => ({}), console: {log() {}},
    dateUtil: {format: (value: string, format: string) => dayjs(value).format(format)},
    orderApi: {}};
  vm.createContext(context);
  vm.runInContext(editSource.match(/<script>([\s\S]*?)<\/script>/)![1]
    .replace(/\bimport\s+[^;\n]*(?:;|\n)/g, '').replace('export default', 'this.options ='), context);
  const state = Object.assign(context.options.data(), context.options.methods);
  state.form = {orderId: 100, date: '2026-11-21', time: '14:00', personCount: 1,
    bedIdList: [5], massagistIdList: [11], payType: 1};
  state.originalDetails = [{id: 101, state: 0, bedId: 5, massagistId: 11,
    startTime: '2026-11-21 14:00:00', duration: 60, projectId: 1}];
  state.dialogVisible = true;
  state.$refs = {refForm: {validate: async () => true}};
  state.$alert = async () => {};
  state.notifyConfirm = async () => {};
  state.notifySuccess = () => {};
  state.$emit = () => {};
  return {state, context};
}

test('改单日期和时间变化均正常刷新疗愈师与座位', async () => {
  for (const method of ['clearTime', 'fetchMassagistAndBedNew']) {
    const {state} = editFixture();
    let resources = 0;
    state.fetchMassagistAndBed = async () => resources++;
    state.fetchTimeList = async () => {};
    await state[method]();
    assert.equal(resources, 1);
  }
});

test('改单保存期间拦截重复提交与关闭', async () => {
  const {state, context} = editFixture();
  let saves = 0;
  context.orderApi.updateOrder = async () => saves++;
  state.loading = true;
  await state.onSubmit();
  state.handleClose();
  assert.equal(saves, 0);
  assert.equal(state.dialogVisible, true);
});

test('改单失败保留表单并明确弹出不可用原因', async () => {
  const {state, context} = editFixture();
  const alerts: string[] = [];
  state.$alert = async (message: string) => alerts.push(message);
  context.orderApi.updateOrder = async () => {
    throw Object.assign(new Error('疗愈师甲 14:00~15:00 不可用'), {serverRejected: true});
  };
  await state.onSubmit();
  assert.match(alerts.join(''), /疗愈师甲/);
  assert.equal(state.dialogVisible, true);
  assert.equal(state.form.massagistIdList[0], 11);
  assert.equal(state.loading, false);
});

test('多人改单保留原明细绑定，不因未分配人或数组顺序而换人', async () => {
  const {state, context} = editFixture();
  state.form.personCount = 2;
  state.form.massagistIdList = [11];
  state.form.bedIdList = [5, 7];
  state.originalDetails = [
    {id: 101, state: 0, bedId: 5, massagistId: null, startTime: '2026-11-21 14:00:00', duration: 60},
    {id: 102, state: 0, bedId: 7, massagistId: 11, startTime: '2026-11-21 14:00:00', duration: 60}
  ];
  let saved: any;
  context.orderApi.updateOrder = async (data: any) => {saved = data;};
  context.orderApi.info = async () => ({data: {payType: 1, orderDetailList: state.originalDetails}});
  await state.onSubmit();
  assert.deepEqual(Array.from(saved.massagistIdList), [null, 11]);
});

test('可用列表为空时仍显示已选的原疗愈师', () => {
  const {state} = editFixture();
  state.originalDetails[0].massagist = {name: '疗愈师甲'};
  const options = state.resourceOptions('massagistId', []);
  assert.equal(options[0].id, 11);
  assert.match(options[0].name, /疗愈师甲/);
});

test('改单超时后核实只读结果，不重新提交', async () => {
  const {state, context} = editFixture();
  let saves = 0;
  context.orderApi.updateOrder = async () => {saves++; throw new Error('timeout');};
  context.orderApi.info = async () => {throw new Error('offline');};
  await state.onSubmit();
  assert.ok(state.unresolvedEdit);
  state.handleClose();
  assert.equal(state.dialogVisible, true);
  context.orderApi.info = async () => ({data: {payType: 1, orderDetailList: state.unresolvedEdit.expected}});
  await state.verifyEditResult();
  assert.equal(saves, 1);
  assert.equal(state.dialogVisible, false);
});

test('拖拽响应丢失后核实双方结果，不重复互换', async () => {
  const {state, context, end} = dragFixture();
  let saves = 0;
  state.updateData = async () => {};
  context.orderDetailApi.updateOrderDetail = async () => {saves++; throw new Error('timeout');};
  context.orderDetailApi.info = async () => {throw new Error('offline');};
  await state.onDragEnd(end);
  assert.equal(state.pendingMove, true);
  context.orderDetailApi.info = async (id: any) => ({data: state.unresolvedMove.expected.find((detail: any) => detail.id == id)});
  await state.verifyMoveResult();
  assert.equal(state.pendingMove, false);
  assert.equal(saves, 1);
  assert.equal(state.dataList[1].orderDetailList[0].id, 101);
});

test('改单可用列表的迟到响应不能覆盖新时段', async () => {
  const {state, context} = editFixture();
  state.form.shopId = 1;
  let resolve: any;
  context.orderApi.bedList = () => new Promise(r => {resolve = r;});
  state.bedList = [{id: 7, name: '新时段座位'}];
  const pending = state.fetchBedList();
  state.form.time = '15:00';
  resolve({data: [{id: 5, name: '旧时段座位'}]});
  await pending;
  assert.equal(state.bedList[0].id, 7);
});

test('关闭失败弹窗不会产生未处理异常', async () => {
  const {state, context, end} = dragFixture();
  context.orderDetailApi.updateOrderDetail = async () => {throw Object.assign(new Error('座位不可用'), {serverRejected: true});};
  state.$alert = async () => {throw 'close';};
  state.updateData = async () => {};
  await state.onDragEnd(end);
  assert.equal(state.pendingMove, false);
});

test('局部错误处理保留服务端原因，包括带字符集的 JSON', async () => {
  const requestSource = readFileSync(new URL('../src/utils/request.js', import.meta.url), 'utf8');
  let responseHandler: any;
  const context: any = {process: {env: {}}, Message() {}, MessageBox: {},
    store: {getters: {}}, Bus: {$emit() {}}, getToken() {},
    axios: {create: () => ({interceptors: {request: {use() {}}, response: {use(fn: any) {responseHandler = fn;}}}})}};
  vm.createContext(context);
  vm.runInContext(requestSource.replace(/\bimport\s+[^;\n]*(?:;|\n)/g, '').replace('export default service', ''), context);
  await assert.rejects(() => Promise.resolve(responseHandler({
    data: {code: 500, message: '湿1 14:00~15:00 不可用'},
    headers: {'content-type': 'application/json;charset=UTF-8'}, config: {localError: true}
  })), (error: any) => error.message.includes('湿1') && error.serverRejected === true);
});

function dragFixture() {
  const fixture = setup();
  const {state, context} = fixture;
  const detail = {id: 101, bedId: 5, bedType: 1, bedName: '湿1', projectId: 1, projectTitle: '头部水疗',
    massagistId: 11, massagist: {name: '疗愈师甲'}, startTime: '2026-11-21 14:00:00', duration: 60, state: 0};
  state.dataList = [{id: 5, name: '湿1', type: 1, orderDetailList: [detail]}, {id: 7, name: '干1', type: 2, orderDetailList: []}];
  const column = {dataset: {itemId: '7'}, getBoundingClientRect: () => ({top: 110}), closest() {return this;}};
  context.document.elementFromPoint = () => column;
  const item = {dataset: {detailId: '101'}, getBoundingClientRect: () => ({left: 76, top: 118})};
  const from = {dataset: {itemId: '5'}};
  const to = {dataset: {itemId: '7'}};
  state.onDragStart({item, from, oldIndex: 0, originalEvent: {clientX: 110, clientY: 148}});
  state.lastMouseX = 280;
  state.lastMouseY = 148;
  return {...fixture, detail, item, from, to, end: {item, from, to, newIndex: 0}};
}

test('鼠标不长按，只有触摸使用启动延迟', () => {
  assert.match(source, /:delayOnTouchOnly="true"/);
  assert.doesNotMatch(source, /delayOnTouchStart/);
});

test('拖动或确认期间不请求刷新看板', async () => {
  for (const key of ['isDragging', 'pendingMove']) {
    const {state, context} = setup();
    let requests = 0;
    context.orderDetailApi.schedulingMap = async () => {requests++; return {data: []};};
    state[key] = true;
    await state.updateData();
    assert.equal(requests, 0, key);
  }
});

test('拖动前发出的迟到响应不能覆盖拖动中的数据', async () => {
  const {state, context} = setup();
  let resolve: any;
  context.orderDetailApi.schedulingMap = () => new Promise(r => {resolve = r;});
  const data = [{id: 5}];
  state.dataList = data;
  const pending = state.updateData();
  state.isDragging = true;
  resolve({data: [{id: 99}]});
  await pending;
  assert.equal(state.dataList, data);
});

test('营业时间的迟到响应不能在拖动时改变时间轴', async () => {
  const {state, context} = setup();
  let resolve: any;
  context.shopApi.timeShopEnd = async () => ({data: '22:00'});
  context.shopApi.timeList = () => new Promise(r => {resolve = r;});
  context.shopApi.timeListNew = async () => ({data: {}});
  const original = state.timeList;
  const pending = context.options.methods.fetchShopTimeList.call(state);
  for (let i = 0; i < 5 && !resolve; i++) await Promise.resolve();
  state.isDragging = true;
  resolve({data: ['10:00']});
  await pending;
  assert.equal(state.timeList, original);
});

test('查询项在项目预览加载期间改变时不保存旧操作', async () => {
  const {state, context, saves, warnings, end} = dragFixture();
  state.updateData = async () => {};
  context.projectApi.list = async () => {
    state.searchForm.date = '2026-11-22';
    return {data: projects};
  };
  await state.onDragEnd(end);
  assert.equal(saves.length, 0);
  assert.match(warnings.join(''), /已变化/);
});

test('定时更新时间不抢用户滚动位置', () => {
  const {state} = setup();
  let located = 0;
  state.scrollToCurrentTime = () => located++;
  state.updateTime();
  assert.equal(located, 0);
});

test('非整刻跨小时的位置按完整分钟差计算', () => {
  const {state} = setup();
  state.timeList = ['13:30', '13:45', '14:00'];
  state.calculateOverlapOffset = () => ({leftOffset: 16, width: 128, zIndex: 1});
  const style = state.getStyle({startTime: '2026-11-21 13:50:00', duration: 60}, 1);
  assert.ok(Math.abs(parseFloat(style.top) - (20 / 15 * 80 + 8)) < 0.01);
});

test('按拖起时的订单ID保存，不依赖拖拽库的目标数组索引', async () => {
  const {state, saves, confirmations, end} = dragFixture();
  state.updateData = async () => {};
  await state.onDragEnd(end);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].id, 101);
  assert.equal(saves[0].bedId, '7');
  assert.equal(saves[0].startTime, '2026-11-21 14:00:00');
  assert.match(String(confirmations[0]), /头部水疗/);
  assert.match(String(confirmations[0]), /全感舒筋/);
  assert.match(String(confirmations[0]), /疗愈师甲/);
  assert.match(String(confirmations[0]), /湿1/);
  assert.match(String(confirmations[0]), /干1/);
});

test('确认尚未完成时保持操作锁，取消后不保存并恢复数据', async () => {
  const {state, saves, end} = dragFixture();
  let reject: any;
  let refreshed = 0;
  state.$confirm = () => new Promise((_resolve, r) => {reject = r;});
  state.updateData = async () => {refreshed++;};
  const pending = state.onDragEnd(end);
  for (let i = 0; i < 5 && !reject; i++) await Promise.resolve();
  assert.equal(state.pendingMove, true);
  reject('cancel');
  await pending;
  assert.equal(saves.length, 0);
  assert.equal(refreshed, 1);
  assert.equal(state.pendingMove, false);
  assert.equal(state.isDragging, false);
});

test('落在看板外明确提示且不保存', async () => {
  const {state, context, saves, warnings, end} = dragFixture();
  context.document.elementFromPoint = () => null;
  state.updateData = async () => {};
  await state.onDragEnd(end);
  assert.equal(saves.length, 0);
  assert.equal(warnings.length, 1);
});

test('服务端拒绝换位后刷新恢复，解除操作锁', async () => {
  const {state, context, saves, end} = dragFixture();
  let refreshed = 0;
  state.updateData = async () => {refreshed++;};
  context.orderDetailApi.updateOrderDetail = async () => {throw 'error';};
  await state.onDragEnd(end);
  assert.equal(saves.length, 0);
  assert.equal(refreshed, 1);
  assert.equal(state.pendingMove, false);
});

test('失败回退不依赖刷新成功，且错误保留在弹窗', async () => {
  const {state, context, end, warnings} = dragFixture();
  state.dataList[1].orderDetailList.push(state.dataList[0].orderDetailList.pop());
  context.orderDetailApi.updateOrderDetail = async () => {
    throw Object.assign(new Error('床位「湿1」14:00~15:00 已被占用'), {serverRejected: true});
  };
  state.$alert = async (message: string) => warnings.push(message);
  state.updateData = async () => {throw new Error('offline');};
  await state.onDragEnd(end);
  assert.equal(state.dataList[0].orderDetailList[0].id, 101);
  assert.equal(state.dataList[1].orderDetailList.length, 0);
  assert.match(warnings.join(''), /湿1/);
  assert.equal(state.pendingMove, false);
});

test('取消后即使离线也恢复原卡片位置', async () => {
  const {state, end} = dragFixture();
  state.dataList[1].orderDetailList.push(state.dataList[0].orderDetailList.pop());
  state.$confirm = async () => {throw 'cancel';};
  state.updateData = async () => {throw new Error('offline');};
  await state.onDragEnd(end);
  assert.equal(state.dataList[0].orderDetailList[0].id, 101);
  assert.equal(state.dataList[1].orderDetailList.length, 0);
});

test('疗愈师视图明确保留床位，不承诺自动换床', () => {
  const {state, detail} = dragFixture();
  state.searchForm.type = 2;
  const message = state.buildMoveMessage(detail, {id: 12, name: '疗愈师乙'}, detail.startTime);
  assert.match(message, /湿1（保留）/);
  assert.doesNotMatch(message, /同区空床/);
});

test('同时重叠两张卡片明确拒绝而不是猜互换对象', () => {
  const {state, detail} = dragFixture();
  assert.throws(() => state.findSwapTarget({orderDetailList: [
    {...detail, id: 102}, {...detail, id: 103}
  ]}, detail, '14:00'), /多|两/);
});

test('保存成功必须核对两单实际资源，不能接受自动换人', async () => {
  const {state, context, detail, end, warnings} = dragFixture();
  let successes = 0;
  state.$message.success = () => successes++;
  state.$alert = async (message: string) => warnings.push(message);
  state.updateData = async () => {};
  context.orderDetailApi.info = async () => ({data: {...detail, bedId: 7, massagistId: 99}});
  await state.onDragEnd(end);
  assert.equal(successes, 0);
  assert.match(warnings.join(''), /不一致/);
});

test('请求超时且查询仍是旧值时锁住重提，只允许核实结果', async () => {
  const {state, context, detail, end} = dragFixture();
  state.$alert = async () => {};
  state.updateData = async () => {};
  context.orderDetailApi.updateOrderDetail = async () => {throw new Error('timeout');};
  context.orderDetailApi.info = async () => ({data: detail});
  await state.onDragEnd(end);
  assert.equal(state.pendingMove, true);
  assert.ok(state.unresolvedMove);
});

test('跨区互换预览写明双方项目和疗愈师保持不变', () => {
  const {state, detail} = dragFixture();
  const target = {...detail, id: 102, bedId: 7, bedType: 2, bedName: '干1', projectId: 2,
    projectTitle: '全感舒筋', massagistId: 12, massagist: {name: '疗愈师乙'}, startTime: '2026-11-21 15:00:00'};
  const message = state.buildSwapMessage(detail, target, projects);
  assert.match(message, /疗愈师甲/);
  assert.match(message, /疗愈师乙/);
  assert.match(message, /头部水疗/);
  assert.match(message, /全感舒筋/);
  assert.match(message, /湿1/);
  assert.match(message, /干1/);
});
