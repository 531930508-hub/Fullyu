import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const NOT_PAY = 0, PAID_NOT_COMMENT = 1, PAID_COMMENTED = 2;
const WAITING = 0, DOING = 1, FINISHED = 2, CANCELED = 3;

const drawerSource = await readFile(new URL('../src/views/home/PadOrderDetail.vue', import.meta.url), 'utf8');
const listSource = await readFile(new URL('../src/views/order/OrderList.vue', import.meta.url), 'utf8');

function buttonCondition(source, label) {
  const re = /<el-button\b([^>]*)>\s*([^<>]*?)\s*<\/el-button>/g;
  for (const [, attrs, text] of source.matchAll(re)) {
    if (text.trim() !== label) continue;
    const condition = attrs.match(/v-if="([^"]+)"/);
    assert.ok(condition, `「${label}」按钮没有 v-if，测试用法要更新`);
    return condition[1];
  }
  assert.fail(`没有找到「${label}」按钮`);
}

const drawerPrint = buttonCondition(drawerSource, '打印小票');
const listPrint = buttonCondition(listSource, '打印小票');

function visible(expression, order, type = 0) {
  const run = new Function('orderDetail', 'scope', 'type', `return (${expression})`);
  return !!run({order}, {row: order, $index: 0}, type);
}

function order(state, appointmentState, type = 0) {
  return {id: 1, state, appointmentState, type};
}

function shown(order, type = 0) {
  return {
    drawer: visible(drawerPrint, order, type),
    list: visible(listPrint, order, type),
  };
}

test('已付款订单在未开始、进行中、已完成时都可打印小票', () => {
  for (const state of [PAID_NOT_COMMENT, PAID_COMMENTED]) {
    for (const appointmentState of [WAITING, DOING, FINISHED]) {
      assert.deepEqual(shown(order(state, appointmentState)), {drawer: true, list: true},
        `已付款 ${state} + 预约状态 ${appointmentState} 应能打印小票`);
    }
  }
});

test('未付款、关闭、取消和退款状态订单不可打印小票', () => {
  for (const state of [NOT_PAY, 3, 4, 5, 6, 7]) {
    for (const appointmentState of [WAITING, DOING, FINISHED, CANCELED]) {
      assert.deepEqual(shown(order(state, appointmentState)), {drawer: false, list: false},
        `支付状态 ${state} + 预约状态 ${appointmentState} 不可打印小票`);
    }
  }
});

test('已付款但预约已取消的订单不可打印小票', () => {
  for (const state of [PAID_NOT_COMMENT, PAID_COMMENTED]) {
    assert.deepEqual(shown(order(state, CANCELED)), {drawer: false, list: false},
      `已付款 ${state} + 预约已取消不可打印小票`);
  }
});

test('券订单不显示打印小票入口', () => {
  for (const state of [PAID_NOT_COMMENT, PAID_COMMENTED]) {
    for (const appointmentState of [WAITING, DOING, FINISHED]) {
      assert.deepEqual(shown(order(state, appointmentState, 1), 1), {drawer: false, list: false},
        `券订单 ${state} + 预约状态 ${appointmentState} 不可打印小票`);
    }
  }
});

test('预约状态缺失时不允许打印小票', () => {
  for (const state of [PAID_NOT_COMMENT, PAID_COMMENTED]) {
    assert.deepEqual(shown(order(state, null)), {drawer: false, list: false},
      `已付款 ${state} + 预约状态缺失不可打印小票`);
  }
});
