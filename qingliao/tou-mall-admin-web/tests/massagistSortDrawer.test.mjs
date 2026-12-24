import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../src/views/massagist/schedules/MassagistSortDrawer.vue', import.meta.url), 'utf8');
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];

function setup(confirm = true) {
  const calls = [];
  const notifications = [];
  const emitted = [];
  const context = vm.createContext({
    mapGetters: () => ({}),
    draggable: {},
    massagistApi: {
      findSortList: async () => ({data: []}),
      rerank: async (...args) => calls.push({api: 'rerank', args})
    },
    roundScheduleApi: {
      swapQueue: async (...args) => calls.push({api: 'swap', args}),
      reorderQueue: async (...args) => calls.push({api: 'reorder', args}),
      saveQueueBaseline: async (...args) => calls.push({api: 'baseline', args}),
      restoreQueueBaseline: async (...args) => {
        calls.push({api: 'restore', args});
        return {data: 2};
      }
    }
  });
  const raw = script.replace(/\bimport\s+[^;\n]*(?:;|\n)/g, '').replace('export default', 'this.options =');
  vm.runInContext(raw, context);
  const state = Object.assign(context.options.data(), context.options.methods, {
    day: '2026-12-24',
    shopId: 1,
    inboundList: [{id: 9}],
    sortList: [{id: 1, order: 1}, {id: 2, order: 2}],
    originalList: [{id: 1, order: 1}, {id: 2, order: 2}],
    notifyConfirm: async () => {
      if (!confirm) throw 'cancel';
    },
    notifySuccess: (msg) => notifications.push(msg),
    notify: (...args) => notifications.push(args),
    showFullLoading() {},
    hideFullLoading() {},
    fetchData: async () => {},
    $emit: (event) => emitted.push(event)
  });
  return {state, calls, notifications, emitted};
}

test('拖拽后按数组顺序重排并标记已修改', () => {
  const {state} = setup();
  state.sortList = [{id: 2, order: 2}, {id: 1, order: 1}];
  state.handleDragChange();
  assert.deepEqual(state.sortList.map(i => [i.id, i.order]), [[2, 1], [1, 2]]);
  assert.equal(state.hasChange, true);
});

test('整队重排提交完整视觉顺序且不走旧 rerank', async () => {
  const {state, calls, emitted} = setup();
  state.sortList = [{id: 2, order: 1}, {id: 1, order: 2}];
  await state.handleReorder();
  assert.deepEqual(calls, [{api: 'reorder', args: [1, '2026-12-24', [9, 2, 1]]}]);
  assert.deepEqual(emitted, ['submit-success']);
});

test('设为基准只提交本店人员，恢复基准展示调整人数', async () => {
  const {state, calls, notifications} = setup();
  state.sortList = [{id: 2, order: 1}, {id: 1, order: 2}];
  await state.handleSaveBaseline();
  assert.deepEqual(calls, [{api: 'baseline', args: [1, [2, 1]]}]);
  await state.handleRestoreBaseline();
  assert.deepEqual(calls[1], {api: 'restore', args: [1, '2026-12-24']});
  assert.equal(notifications[0], '已设为基准，次日生效');
  assert.match(notifications[1], /调整 2 人/);
});

test('取消确认不发请求', async () => {
  const {state, calls} = setup(false);
  await state.handleReorder();
  await state.handleSaveBaseline();
  await state.handleRestoreBaseline();
  assert.equal(calls.length, 0);
});
