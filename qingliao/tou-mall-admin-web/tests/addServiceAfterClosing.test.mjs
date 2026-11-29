import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// 加钟是原单的延续，建单时允许开在疗愈师下班之后（后端 shiftToExtend 把下班时间顺延 119 分钟）。
// 但后台抽屉选时段/选疗愈师走的是另一套可用性接口：不带 addType 时后端按"必须在排班内"算，
// 22:00 打烊后原单疗愈师连时段都点不出来、人也不在列表里，操作员只能换人（客户白等 40 分钟）。
// 这里锁住两端：抽屉加钟时必须带 addType=1，后端必须认识它。
const drawer = await readFile(new URL('../src/views/home/AppointmentDrawer.vue', import.meta.url), 'utf8');
const orderApi = await readFile(new URL('../src/api/order/order.js', import.meta.url), 'utf8');
const server = await readFile(new URL('../../tou-mall-server/mall-admin/src/main/java/com/macro/mall/service/OrderService.java', import.meta.url), 'utf8');

test('加钟抽屉把 addType=1 传给时段接口和疗愈师接口', () => {
  assert.match(drawer, /isAddService\(\)\s*\{\s*return this\.drawerTitle === '加钟'/, '抽屉没有识别加钟的开关');
  assert.match(drawer, /orderApi\.timeList\([^)]*this\.isAddService \? 1 : undefined\)/, '时段接口没带 addType');
  assert.match(drawer, /orderApi\.massagistListNew\([^)]*this\.isAddService \? 1 : undefined\)/, '疗愈师接口没带 addType');
});

test('时段/疗愈师接口透传 addType', () => {
  assert.match(orderApi, /timeList\([^)]*addType\)[\s\S]*?params: \{date, personCount, projectId, durationMinutes, shopId, massagistId, phone, orderId, addType\}/);
  assert.match(orderApi, /massagistListNew\([^)]*addType\)[\s\S]*?params: \{dateTime, personCount, durationMinutes, shopId,projectId,phone, addType\}/);
});

test('后端按 addType 顺延疗愈师下班时间（时段与疗愈师列表同一口径）', () => {
  assert.match(server, /findArriveTimeListForPc\([^)]*Integer addType\)/);
  assert.match(server, /findAvailableMassagistListNew\([^)]*Integer addType\)/);
  assert.equal((server.match(/BookingAvailability\.ADD_SERVICE_EXTRA_MINUTES/g) || []).length >= 2, true,
    '两个可用性入口都要用同一个加钟顺延常量');
});

test('加钟顺延常量与建单校验的 119 分钟一致', async () => {
  const availability = await readFile(new URL('../../tou-mall-server/mall-admin/src/main/java/com/macro/mall/utils/BookingAvailability.java', import.meta.url), 'utf8');
  assert.match(availability, /ADD_SERVICE_EXTRA_MINUTES = 119/);
  assert.match(server, /closeLimit\(m, startTime, extraMinutes\)/, '疗愈师列表要按顺延后的下班时间判断');
});
