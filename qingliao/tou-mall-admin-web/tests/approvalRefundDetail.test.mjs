import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source = await readFile(new URL('../src/views/order/approval/ApprovalRefundApply.vue', import.meta.url), 'utf8');
const template = source.match(/<template>([\s\S]*?)<\/template>/)[1];
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];

function descriptionsItem(label) {
  const match = template.match(new RegExp(`<el-descriptions-item\\s+label="${label}"[^>]*>([\\s\\S]*?)<\\/el-descriptions-item>`));
  assert.ok(match, `退款审批详情缺少「${label}」`);
  return match[1];
}

test('退款审批详情展示客户手机号并按角色脱敏', () => {
  assert.match(descriptionsItem('客户手机号'), /detailData\.customerPhone\s*\|\s*maskPhoneFilter/);
});

test('退款审批详情展示客户称呼并按角色脱敏', () => {
  assert.match(descriptionsItem('客户称呼'), /detailData\.customerNickname\s*\|\s*maskNicknameFilter/);
});

test('退款审批详情展示订单日期', () => {
  assert.match(descriptionsItem('订单日期'), /detailData\.orderDate/);
});

test('退款审批详情展示订单原支付金额和退款金额并标元', () => {
  assert.match(descriptionsItem('原支付金额'), /detailData\.orderPayAmount/);
  assert.match(descriptionsItem('原支付金额'), /元/);
  assert.match(descriptionsItem('退款金额'), /detailData\.refundAmount/);
  assert.match(descriptionsItem('退款金额'), /元/);
});

test('退款审批详情按对象接收接口数据', () => {
  assert.match(script, /type:\s*Object/);
  assert.match(script, /default:\s*\(\)\s*=>\s*\(\{\}\)|default:\s*function\s*\(\)\s*\{\s*return\s*\{\}/);
});
