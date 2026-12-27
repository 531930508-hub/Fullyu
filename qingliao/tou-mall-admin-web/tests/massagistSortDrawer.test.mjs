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

test('保存提交完整视觉顺序（含调入人员）并通知成功', async () => {
  const {state, calls, emitted} = setup();
  state.sortList = [{id: 2, order: 1}, {id: 1, order: 2}];
  await state.onSubmit();
  assert.deepEqual(calls, [{api: 'reorder', args: [1, '2026-12-24', [9, 2, 1]]}]);
  assert.deepEqual(emitted, ['submit-success']);
});

test('顺序未变化时不发请求并提示', async () => {
  const {state, calls, notifications} = setup();
  await state.onSubmit();
  assert.equal(calls.length, 0);
  assert.equal(notifications[0][1], '顺序没有变化');
});

test('抽屉只保留保存与取消入口', () => {
  assert.doesNotMatch(source, /恢复基准|整队重排|设为基准/);
  assert.match(source, /@click="onSubmit"/);
});
