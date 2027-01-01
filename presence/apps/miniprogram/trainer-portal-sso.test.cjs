/**
 * 导师门户免二次登录回归测试：
 *   1. 已用微信登录小程序的合作导师，进门户用会员会话静默换导师令牌，不再弹手机号密码页；
 *   2. 未登录 / 非导师 / 非在职：换不到令牌才回手机号 + 密码登录页；
 *   3. 导师令牌过期：同一位微信导师静默续签；手工换过其他导师账号的不能悄悄切回去。
 */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

function loadTrainerRequest({ memberToken = 'member-token', trainerToken = '', trainerMe = null, sso = null, requestStatus = 200, requestBody = null } = {}) {
  const source = fs.readFileSync(path.join(__dirname, 'src/utils/trainer-request.ts'), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText

  const storage = new Map()
  if (memberToken) storage.set('token', memberToken)
  if (trainerToken) storage.set('trainer_token', trainerToken)
  if (trainerMe) storage.set('trainer_me', trainerMe)

  const calls = []
  const ssoCalls = []
  const uni = {
    getStorageSync: key => (storage.has(key) ? storage.get(key) : ''),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
    showToast: payload => calls.push(['showToast', payload.title]),
    reLaunch: payload => calls.push(['reLaunch', payload.url]),
    request: options => {
      calls.push(['request', options.url, options.header?.Authorization || ''])
      options.success({ statusCode: requestStatus, data: requestBody })
    },
  }
  const requestMod = {
    BASE_URL: 'https://test-presence.fullyu.cn/api/v1',
    post: async (url, _data, options) => {
      ssoCalls.push([url, options])
      if (typeof sso === 'function') return sso()
      if (sso) return sso
      throw new Error('sso failed')
    },
  }
  const moduleExports = {}
  vm.runInNewContext(compiled, {
    uni,
    console: { ...console, info: () => {} },
    setTimeout: fn => fn(),
    exports: moduleExports,
    module: { exports: moduleExports },
    require(id) {
      if (id === './request') return requestMod
      throw new Error(`unexpected require: ${id}`)
    },
  })
  return { mod: moduleExports, storage, calls, ssoCalls }
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const SSO_RESULT = { token: 'trainer-new-token', mustChangePassword: false, trainer: { id: 't1', displayName: '张老师' } }

test('已微信登录的合作导师：静默换取导师令牌直接进门户', async () => {
  const { mod, storage, calls, ssoCalls } = loadTrainerRequest({ sso: SSO_RESULT })

  const ok = await mod.ensureTrainerAuth()

  assert.equal(ok, true)
  assert.equal(storage.get('trainer_token'), 'trainer-new-token')
  assert.equal(ssoCalls.length, 1)
  assert.equal(ssoCalls[0][0], '/trainer-portal/login/sso')
  assert.equal(ssoCalls[0][1].silent, true, '非导师不能弹错误 toast')
  assert.equal(ssoCalls[0][1].auth, false, '学员 401 不能清学员登录态')
  assert.equal(storage.get('token'), 'member-token', '学员登录态不受影响')
  assert.deepEqual(calls.filter(c => c[0] === 'reLaunch'), [])
})

test('已有导师令牌：直接放行，不再请求 SSO', async () => {
  const { mod, calls, ssoCalls } = loadTrainerRequest({ trainerToken: 'old-token' })

  const ok = await mod.ensureTrainerAuth()

  assert.equal(ok, true)
  assert.equal(ssoCalls.length, 0)
  assert.deepEqual(calls.filter(c => c[0] === 'reLaunch'), [])
})

test('未登录小程序（无会员令牌）：不请求 SSO，直接回手机号密码登录页', async () => {
  const { mod, calls, ssoCalls } = loadTrainerRequest({ memberToken: '', sso: SSO_RESULT })

  const ok = await mod.ensureTrainerAuth()

  assert.equal(ok, false)
  assert.equal(ssoCalls.length, 0)
  assert.deepEqual(calls.filter(c => c[0] === 'reLaunch').map(c => c[1]), ['/pages/trainer-portal/login/index'])
})

test('已登录但当前微信账号不是导师：SSO 失败后回手机号密码登录页', async () => {
  const { mod, storage, calls } = loadTrainerRequest({ sso: null })

  const ok = await mod.ensureTrainerAuth()

  assert.equal(ok, false)
  assert.equal(storage.has('trainer_token'), false)
  assert.deepEqual(calls.filter(c => c[0] === 'reLaunch').map(c => c[1]), ['/pages/trainer-portal/login/index'])
})

test('导师令牌过期且是微信登录的同一位导师：静默续签回门户，不弹过期提示', async () => {
  const { mod, storage, calls } = loadTrainerRequest({
    trainerToken: 'expired-token',
    trainerMe: { id: 't1', displayName: '张老师' },
    sso: SSO_RESULT,
    requestStatus: 401,
    requestBody: { code: 401, message: 'Unauthorized', data: null },
  })

  await mod.trainerGet('/trainer-portal/me').catch(() => {})
  await tick()

  assert.equal(storage.get('trainer_token'), 'trainer-new-token')
  assert.equal(storage.get('token'), 'member-token', '学员登录态不受影响')
  assert.deepEqual(calls.filter(c => c[0] === 'showToast'), [])
  assert.deepEqual(calls.filter(c => c[0] === 'reLaunch').map(c => c[1]), ['/pages/trainer-portal/home/index'])
})

test('手机号密码登录的是另一位导师：令牌过期不能自动切回微信账号，回登录页', async () => {
  const { mod, storage, calls } = loadTrainerRequest({
    trainerToken: 'expired-token',
    trainerMe: { id: 't2', displayName: '李老师' },
    sso: SSO_RESULT,
    requestStatus: 401,
    requestBody: { code: 401, message: 'Unauthorized', data: null },
  })

  await mod.trainerGet('/trainer-portal/me').catch(() => {})
  await tick()

  assert.equal(storage.has('trainer_token'), false)
  assert.equal(calls.filter(c => c[0] === 'showToast').length, 1)
  assert.deepEqual(calls.filter(c => c[0] === 'reLaunch').map(c => c[1]), ['/pages/trainer-portal/login/index'])
})
