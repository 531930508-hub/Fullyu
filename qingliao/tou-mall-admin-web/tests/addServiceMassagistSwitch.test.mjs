import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// 加钟是原单的延续：客户人还在店里，原疗愈师该时段已经接了别人（或已经下班）时，
// 不能直接报"所选疗愈师在该时段已有预约"把加钟堵死——应该静默改派同技能且该时段空闲的疗愈师，
// 一个都没有才留待分配，并且把"换人了"提示给前台。
const detailService = await readFile(new URL('../../tou-mall-server/mall-admin/src/main/java/com/macro/mall/service/OrderDetailService.java', import.meta.url), 'utf8');
const orderService = await readFile(new URL('../../tou-mall-server/mall-admin/src/main/java/com/macro/mall/service/OrderService.java', import.meta.url), 'utf8');
const drawer = await readFile(new URL('../src/views/home/AppointmentDrawer.vue', import.meta.url), 'utf8');

test('加钟指定疗愈师冲突时不报错，只放掉这一位', () => {
  assert.match(detailService, /if \(!isAddService\) \{\s*throw new BusinessException\(blockReason\);\s*\}/,
    '加钟仍会因为指定疗愈师冲突抛错');
  assert.match(detailService, /addServiceReleasedList\.add\(specifiedId\)/, '加钟没有记录被放掉的疗愈师');
});

test('加钟被放掉的人从同技能空闲疗愈师里改派', () => {
  // 两条建单路径（小程序/接待单 与 后台抽屉）都要补人
  assert.equal((detailService.match(/addServiceReleasedList\.isEmpty\(\) \? new ArrayList<>\(\) : availableMassagistIdList/g) || []).length, 2,
    '两条建单路径都要在加钟时从空闲疗愈师里补一位');
});

test('加钟判定把来源订单也算上（小程序加钟只传 orderId）', () => {
  assert.match(detailService, /if \(orderDetailDto\.getFromOrderId\(\) != null && orderDetailDto\.getFromOrderId\(\) > 0\) \{\s*addType = 1;\s*\}/,
    '挂了来源订单的加钟单仍会被当成新单校验');
  assert.match(detailService, /boolean isAddService = Objects\.equals\(addType, 1\);/);
});

test('加钟顺延下班时间的口径也用在指定疗愈师校验上', () => {
  assert.match(detailService, /int shiftExtraMinutes = isAddService \? BookingAvailability\.ADD_SERVICE_EXTRA_MINUTES : 0;/);
  assert.match(detailService, /BookingAvailability\.scheduledIds\(startTime, allMassagistList, shiftExtraMinutes\)/);
});

test('一个能换的人都没有时不建单，直接报具体冲突', () => {
  // 两条建单路径都要在补人之后、落库之前拦住
  assert.equal((detailService.match(/if \(isAddService && !addServiceReleasedList\.isEmpty\(\) && massgistIdList\.size\(\) < personCount\) \{\s*throw new BusinessException\(addServiceNoReplacementMessage\(addServiceReleasedReasonMap\)\);\s*\}/g) || []).length, 2,
    '没人可换时两条建单路径都要在落库前抛错');
  assert.match(detailService, /return "加钟未创建：原疗愈师 " \+ detail \+ "，该时段也没有其他空闲的疗愈师，请换个时段或手动安排";/);
  assert.match(detailService, /"该时段已被其他预约占用"/);
  assert.match(detailService, /"该时段不在班"/);
});

test('前台加钟换人后要提示（加钟单人，最多换一位）', () => {
  assert.match(drawer, /const requestedMassagistId = this\.form\.addType === 1 \? \(this\.form\.massagistIdList \|\| \[\]\)\[0\] : null/);
  assert.match(drawer, /notifyMassagistSwitch\(res, requestedMassagistId\)/);
  assert.match(drawer, /已自动改派/);
  assert.doesNotMatch(drawer, /requestedMassagistIdList = this\.form\.addType/, '加钟单人后不应再聚合多人 id 列表');
});

test('加钟锁死 1 人：抽屉不给人选，画布入口 + 建单单点都兜底', () => {
  assert.match(drawer, /v-if="!isAddService" label="服务人数"/, '加钟抽屉仍让人选人数');
  assert.match(drawer, /if \(this\.drawerTitle === '加钟'\) \{[\s\S]{0,120}?this\.form\.personCount = 1/, '加钟没有把人数固定为 1');
  assert.match(detailService, /public static void assertAddServiceSinglePerson\(Integer addType, Long fromOrderId, Integer personCount\)/);
  assert.match(detailService, /加钟按人开单，人数只能为 1，请分别加钟/);
  assert.match(detailService, /assertAddServiceSinglePerson\(addType, orderDetailDto\.getFromOrderId\(\), orderDetailDto\.getPersonCount\(\)\)/, '建单单点没有拦人数');
  assert.match(orderService, /OrderDetailService\.assertAddServiceSinglePerson\(appointmentParam\.getAddType\(\), appointmentParam\.getOrderId\(\), personCount\)/, '到店支付拆单入口没有先拦人数');
});