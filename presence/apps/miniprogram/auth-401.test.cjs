/**
 * 登录态失效（HTTP 401）统一处理回归测试（2026-12-17 兑换券码「未授权」事故后新增）。
 *
 * 锁住四件事：
 *   1. 401 时 storage 与内存 store 一起清，页面不会停在「已登录」假象里反复 401；
 *   2. 非静默 401 提示「登录已过期」并切到「我的」Tab 走重新登录；
 *   3. 静默请求（预加载）只清态不打扰；公开接口（auth:false）不清态不跳转；
 *   4. 并发 401 只提示/跳转一次。
 */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const ENVELOPE_401 = { code: 401, message: 'Unauthorized', data: null }

/** 只替换平台边界（uni / setTimeout），request.ts 其余逻辑跑真实源码 */
function loadRequest(response) {
  const source = fs
    .readFileSync(path.join(__dirname, 'src/utils/request.ts'), 'utf8')
    .replace(/import\.meta/g, 'globalThis.__importMeta')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText

  const storage = new Map([
    ['token', 'expired-token'],
    ['userInfo', JSON.stringify({ id: 'u1', phone: '13812345678' })],
  ])
  const calls = []
  const timeouts = []
  const uni = {
    getStorageSync: key => (storage.has(key) ? storage.get(key) : ''),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
    getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
    showToast: payload => calls.push(['showToast', payload.title]),
    switchTab: payload => calls.push(['switchTab', payload.url]),
    request: options => {
      calls.push(['request', options.url, options.header?.Authorization || ''])
      options.success({ statusCode: response.status, data: response.body })
    },
  }
  const moduleExports = {}
  const sandbox = {
    uni,
    console: { ...console, info: () => {} },
    setTimeout: fn => timeouts.push(fn),
    exports: moduleExports,
    module: { exports: moduleExports },
    __importMeta: { env: {} },
  }
  vm.runInNewContext(compiled, sandbox)
  return { mod: moduleExports, storage, calls, timeouts }
}

const toastTitles = calls => calls.filter(c => c[0] === 'showToast').map(c => c[1])
const switches = calls => calls.filter(c => c[0] === 'switchTab').map(c => c[1])

test('非静默 401: 清 storage 与内存 store，提示后切「我的」登录', async () => {
  const { mod, storage, calls, timeouts } = loadRequest({ status: 401, body: ENVELOPE_401 })
  let loggedOut = 0
  mod.setAuthExpiredHandler(() => loggedOut++)

  const error = await mod.post('/vouchers/redeem', { code: 'J7SPT3S4' }).then(() => null, e => e)

  assert.equal(error?.status, 401)
  assert.match(error?.message, /登录已过期/)
  assert.equal(storage.has('token'), false, 'storage token 必须清除')
  assert.equal(storage.has('userInfo'), false, 'storage userInfo 必须清除')
  assert.equal(loggedOut, 1, '内存 store 必须同步登出')
  assert.deepEqual(toastTitles(calls), ['登录已过期，请重新登录'])
  assert.deepEqual(switches(calls), [], '提示先出，跳转在延时里')
  timeouts.forEach(fn => fn())
  assert.deepEqual(switches(calls), ['/pages/profile/index'], '跳转目标必须是登录入口「我的」Tab')
})

test('并发 401: 只提示并跳转一次', async () => {
  const { mod, calls, timeouts } = loadRequest({ status: 401, body: ENVELOPE_401 })
  mod.setAuthExpiredHandler(() => {})

  await Promise.allSettled([
    mod.post('/vouchers/redeem', { code: 'J7SPT3S4' }),
    mod.get('/orders/next-course'),
  ])
  assert.equal(toastTitles(calls).length, 1, '并发 401 不能重复弹提示')
  timeouts.forEach(fn => fn())
  assert.equal(switches(calls).length, 1, '并发 401 不能重复跳转')
})

test('静默 401: 只清态不打扰（不提示不跳转）', async () => {
  const { mod, storage, calls, timeouts } = loadRequest({ status: 401, body: ENVELOPE_401 })
  let loggedOut = 0
  mod.setAuthExpiredHandler(() => loggedOut++)

  const error = await mod.get('/member/brand/me', undefined, { silent: true }).then(() => null, e => e)

  assert.equal(error?.status, 401)
  assert.equal(storage.has('token'), false, '静默请求也要清掉失效 token')
  assert.equal(loggedOut, 1)
  assert.deepEqual(toastTitles(calls), [])
  timeouts.forEach(fn => fn())
  assert.deepEqual(switches(calls), [])
})

test('公开接口（auth:false）401: 不清登录态、不跳转', async () => {
  const { mod, storage, calls } = loadRequest({ status: 401, body: ENVELOPE_401 })
  let loggedOut = 0
  mod.setAuthExpiredHandler(() => loggedOut++)

  const error = await mod.get('/trainers', undefined, { auth: false }).then(() => null, e => e)

  assert.equal(error?.status, 401)
  assert.equal(storage.get('token'), 'expired-token', '公开接口 401 不动登录态')
  assert.equal(loggedOut, 0)
  assert.deepEqual(toastTitles(calls), [])
  assert.deepEqual(switches(calls), [])
})

test('业务错误（200 + code≠0）仍原样透传服务端文案', async () => {
  const { mod, storage, calls } = loadRequest({ status: 200, body: { code: 4001, message: '兑换码不存在或已失效', data: null } })
  mod.setAuthExpiredHandler(() => {})

  const error = await mod.post('/vouchers/redeem', { code: 'XXXXXXXX' }).then(() => null, e => e)

  assert.equal(error?.status, undefined, '业务错误不能标记成 401')
  assert.equal(error?.message, '兑换码不存在或已失效')
  assert.equal(storage.get('token'), 'expired-token')
  assert.deepEqual(switches(calls), [])
})