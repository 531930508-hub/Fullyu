import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

async function load(name: string) {
  const url = new URL(`../src/core/${name}.ts`, import.meta.url)
  assert.ok(existsSync(url), `${name} 能力尚未实现`)
  return import(url.href)
}

test('金额按十进制精确转换，元分往返不损失', async () => {
  const { yuanToFen, fenToYuan } = await load('money')
  for (const [yuan, fen] of [['299', 29900], ['299.50', 29950], ['0.01', 1], ['1.01', 101], ['0', 0]]) {
    assert.equal(yuanToFen(yuan), fen)
    assert.equal(yuanToFen(fenToYuan(fen)), fen)
  }
  assert.equal(fenToYuan(29900), '299.00')
})

test('金额拒绝隐式数字、超精度、负值、科学计数和不安全整数', async () => {
  const { yuanToFen, fenToYuan } = await load('money')
  for (const value of ['', ' ', '-1', '1.005', '1e2', 'NaN', '1,000', '12元', 299, null, '90071992547409.92']) {
    assert.throws(() => yuanToFen(value), /金额/)
  }
  for (const value of [-1, 0.01, Number.MAX_SAFE_INTEGER + 1, NaN]) assert.throws(() => fenToYuan(value), /金额/)
})

test('业务日期按指定时区计算，UTC宿主不改变上海午夜', async () => {
  const { businessDate, validateBusinessDate, normalizeInstant } = await load('time')
  assert.equal(businessDate('2026-12-31T16:00:00Z', 'Asia/Shanghai'), '2027-01-01')
  assert.equal(businessDate('2026-12-31T15:59:59Z', 'Asia/Shanghai'), '2026-12-31')
  assert.equal(businessDate('2026-03-08T07:00:00Z', 'America/New_York'), '2026-03-08')
  assert.equal(validateBusinessDate('2028-02-29'), '2028-02-29')
  assert.throws(() => validateBusinessDate('2026-02-29'))
  assert.throws(() => normalizeInstant('2026-12-09 10:00:00'))
  assert.throws(() => normalizeInstant('2026-02-30T00:00:00Z'))
  assert.equal(normalizeInstant('2026-12-09T08:00:00+08:00'), '2026-12-09T00:00:00.000Z')
})

test('胶囊及无胶囊环境都返回完整安全区布局', async () => {
  const { capsuleLayout } = await load('mini')
  const layout = capsuleLayout({ statusBarHeight: 44, windowWidth: 390, menu: { top: 48, bottom: 80, left: 290, height: 32 }, safeBottom: 34 })
  assert.ok(layout.contentTop >= 88)
  assert.ok(layout.rightInset >= 100)
  assert.equal(layout.bottomInset, 34)
  assert.ok(capsuleLayout({ statusBarHeight: 24, windowWidth: 360 }).contentTop >= 68)
})

test('小程序正式构建按运行环境选域名且拒绝串线', async () => {
  const { resolveMiniApi } = await load('mini-env')
  const hosts = { production: 'https://prod.example.test/api', test: 'https://test.example.test/api', development: 'http://127.0.0.1:4319/api' }
  assert.equal(resolveMiniApi(true, 'release', hosts, hosts.test), hosts.production)
  assert.equal(resolveMiniApi(true, 'trial', hosts, hosts.production), hosts.test)
  assert.equal(resolveMiniApi(true, 'develop', hosts, hosts.production), hosts.test)
  assert.equal(resolveMiniApi(false, 'develop', hosts, hosts.development), hosts.development)
  assert.throws(() => resolveMiniApi(true, 'release', { ...hosts, production: '' }))
  assert.throws(() => resolveMiniApi(true, 'release', { ...hosts, production: hosts.test }))
  assert.throws(() => resolveMiniApi(true, 'release', { ...hosts, production: hosts.test + '/' }))
})

test('隐私未同意不得换取登录凭证，取消不得触发后续操作', async () => {
  const { authorizeThenResume } = await load('mini')
  let exchanges = 0
  const exchange = async () => { exchanges++; return 'session' }
  assert.deepEqual(await authorizeThenResume(false, undefined, exchange, '/pages/home/index'), { status: 'consent-required' })
  assert.deepEqual(await authorizeThenResume(true, undefined, exchange, '/pages/home/index'), { status: 'cancelled' })
  assert.equal(exchanges, 0)
  assert.deepEqual(await authorizeThenResume(true, 'platform-code', exchange, '/pages/home/index'), { status: 'authenticated', session: 'session', returnTo: '/pages/home/index' })
  assert.equal(exchanges, 1)
  await assert.rejects(() => authorizeThenResume(true, 'code', exchange, 'https://example.com'), /返回地址/)
})

test('支付结果未知不当失败，重复确认不会重复收款', async () => {
  const { applyPaymentEvent } = await load('payment')
  const initial = { status: 'PENDING', amountFen: 29900, refundedFen: 0, events: [] }
  const unknown = applyPaymentEvent(initial, { id: 'u1', kind: 'UNKNOWN' })
  assert.equal(unknown.status, 'PENDING')
  const paid = applyPaymentEvent(unknown, { id: 'p1', kind: 'PAID', amountFen: 29900 })
  assert.equal(paid.status, 'PAID')
  assert.deepEqual(applyPaymentEvent(paid, { id: 'p1', kind: 'PAID', amountFen: 29900 }), paid)
  assert.throws(() => applyPaymentEvent(initial, { id: 'bad', kind: 'PAID', amountFen: 299 }), /金额/)
})

test('退款分次累加且不超退，迟到支付和乱序退款进入核对', async () => {
  const { applyPaymentEvent } = await load('payment')
  const paid = { status: 'PAID', amountFen: 29900, refundedFen: 0, events: ['paid'] }
  const pending = applyPaymentEvent(paid, { id: 'r1', kind: 'REFUND_REQUESTED', amountFen: 10000 })
  assert.equal(applyPaymentEvent(pending, { id: 'u1', kind: 'UNKNOWN' }).status, 'REFUND_PENDING')
  assert.throws(() => applyPaymentEvent(pending, { id: 'r2', kind: 'REFUND_REQUESTED', amountFen: 10000 }), /处理中/)
  const partial = applyPaymentEvent(pending, { id: 'r1-ok', kind: 'REFUNDED', amountFen: 10000 })
  assert.equal(partial.status, 'PARTIALLY_REFUNDED')
  assert.equal(partial.refundedFen, 10000)
  assert.throws(() => applyPaymentEvent(partial, { id: 'r2', kind: 'REFUND_REQUESTED', amountFen: 19901 }), /可退/)
  const rest = applyPaymentEvent(partial, { id: 'r2', kind: 'REFUND_REQUESTED', amountFen: 19900 })
  assert.equal(applyPaymentEvent(rest, { id: 'r2-ok', kind: 'REFUNDED', amountFen: 19900 }).status, 'REFUNDED')
  assert.equal(applyPaymentEvent({ ...paid, status: 'CLOSED' }, { id: 'late', kind: 'PAID', amountFen: 29900 }).status, 'REVIEW')
  assert.equal(applyPaymentEvent(paid, { id: 'late-refund', kind: 'REFUNDED', amountFen: 10 }).status, 'REVIEW')
})
