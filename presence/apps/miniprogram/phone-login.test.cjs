/**
 * 手机号一键登录（getPhoneNumber）回归测试。
 *
 * 这里锁住两层弹窗顺序与失败分档：第一层只打开协议确认，第二层“同意并登录”直接取号；
 * 拒绝不取号不登录，取号回调不再补弹协议，冷启动也不强制跳独立登录页。
 */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const vue = require('vue')
const { parse } = require('vue/compiler-sfc')

const profileSource = fs.readFileSync(path.join(__dirname, 'src/pages/profile/index.vue'), 'utf8')
const bottomSheetSource = fs.readFileSync(path.join(__dirname, 'src/components/BottomSheet.vue'), 'utf8')

function loadPhoneAuth() {
  const source = fs.readFileSync(path.join(__dirname, 'src/utils/phone-auth.ts'), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const exports = {}
  vm.runInNewContext(compiled, { exports, module: { exports }, console, String, Number })
  return exports
}

const pageSources = {
  profile: 'src/pages/profile/index.vue',
  app: 'src/App.vue',
}
const readSource = name => fs.readFileSync(path.join(__dirname, pageSources[name]), 'utf8')
const pagesConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'src/pages.json'), 'utf8'))

/** 模块自身声明的名字（页面脚本里的 ref/函数），运行时导出给用例直接调用 */
function collectNames(source) {
  const ast = ts.createSourceFile('module.ts', source, ts.ScriptTarget.Latest, true)
  const names = []
  for (const statement of ast.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) names.push(declaration.name.text)
        else if (ts.isObjectBindingPattern(declaration.name)) declaration.name.elements.forEach(e => names.push(e.name.text))
      }
    }
    if (ts.isFunctionDeclaration(statement) && statement.name) names.push(statement.name.text)
  }
  return names
}

/**
 * 只替换平台/网络边界，其余执行真实源码：页面脚本与 usePhoneLogin 组合式函数都是真身，
 * 用例直接验证协议确认层、取号回调和登录请求的顺序。
 */
function createHarness(overrides = {}, { consent = true } = {}) {
  const calls = []
  const logins = []
  const warns = []
  const store = vue.reactive({
    token: '', isLoggedIn: false, isTrainer: false, userInfo: null, language: 'zh', activeView: 'student',
    initFromStorage() {},
    login: async code => { logins.push(code); return { token: 't', user: { id: 'u', phone: '13812345678' } } },
    devLogin: async phone => { logins.push(`dev:${phone}`) },
    logout() { this.token = ''; this.isLoggedIn = false; this.userInfo = null },
  })
  const api = {
    getPoints: async () => ({ balance: 0 }), peekPendingGift: () => '', takePendingGift: () => '', claimGiftCode: async () => null,
    loadBrandMember: async () => null, listMyOrders: async () => [], listMyVouchers: async () => [],
    ...overrides,
  }
  const state = { consent, stack: [], launch: { path: '', query: {} }, shareJump: '' }
  const hooks = { launch: [], show: [], load: [] }
  // 协议确认框：默认按「同意并登录」（模拟顾客同意），传 consent:false 模拟点取消
  const uni = new Proxy({
    getStorageSync: () => store.token,
    setStorageSync: () => {},
    getLaunchOptionsSync: () => state.launch,
    showModal: opts => {
      calls.push(['showModal', opts])
      opts?.success?.({ confirm: state.consent, cancel: !state.consent })
    },
  }, {
    get(target, prop) { return target[prop] || (args => { calls.push([prop, args]); return '' }) },
  })

  const sandbox = {
    exports: {}, uni, console: { ...console, warn: (...a) => warns.push(a) },
    setTimeout: fn => fn(), getCurrentPages: () => state.stack,
  }
  const context = vm.createContext(sandbox)

  let composableModule = null
  const loadComposable = () => {
    if (composableModule) return composableModule
    const source = fs.readFileSync(path.join(__dirname, 'src/composables/usePhoneLogin.ts'), 'utf8')
    const cjs = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText
    const module = { exports: {} }
    vm.runInContext(`(function(require, module, exports){${cjs}\n})`, context)(requireShim, module, module.exports)
    composableModule = module.exports
    return composableModule
  }
  const requireShim = id => {
    if (id === 'vue') return vue
    if (id === '@dcloudio/uni-app') {
      return {
        onLaunch: fn => hooks.launch.push(fn),
        onShow: fn => hooks.show.push(fn),
        onLoad: fn => hooks.load.push(fn),
      }
    }
    if (id === 'pinia') return { storeToRefs: s => vue.toRefs(s) }
    if (id.includes('stores/user')) return { useUserStore: () => store }
    if (id.includes('utils/phone-auth')) return loadPhoneAuth()
    if (id.includes('composables/usePhoneLogin')) return loadComposable()
    if (id.includes('locale')) return { t: key => key, tr: zh => zh, isEnglish: () => false, updateTabBarLanguage: () => {} }
    if (id.includes('utils/capsule')) return { readCapsuleLayout: () => ({ statusBarHeight: 0, headerTop: 16, capsuleRight: 0, navBarHeight: 44, hasCapsule: false }) }
    if (id.includes('utils/share')) return { consumeShareJump: () => state.shareJump }
    if (id.includes('utils/trainer-request')) return { getTrainerToken: () => '' }
    if (id.includes('utils/request')) return { setAuthExpiredHandler: () => {} }
    if (id.includes('utils/dict')) return { hydrateDicts: () => {}, warmupDicts: () => {} }
    if (id.endsWith('.vue')) return {}
    return api
  }
  sandbox.require = requireShim

  const toasts = () => calls.filter(c => c[0] === 'showToast').map(c => c[1].title)
  return {
    store, calls, logins, warns, state, hooks, toasts,
    modals: () => calls.filter(c => c[0] === 'showModal').map(c => c[1]),
    loadPage(name) {
      const source = parse(readSource(name)).descriptor.scriptSetup.content
      const names = collectNames(source)
      const compiled = ts.transpileModule(`${source}\nexport { ${names.join(',')} }`, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
      }).outputText
      const exports = {}
      sandbox.exports = exports
      sandbox.module = { exports }
      vm.runInContext(compiled, context, { filename: `${name}.js` })
      return exports
    },
  }
}

/** 「我的」页用例的旧签名：直接拿到 page 与采集数组 */
function loadProfile(overrides = {}, opts = {}) {
  const harness = createHarness(overrides, opts)
  return {
    page: harness.loadPage('profile'),
    calls: harness.calls, logins: harness.logins, warns: harness.warns, toasts: harness.toasts, store: harness.store,
  }
}

const okEvent = { detail: { errMsg: 'getPhoneNumber:ok', code: 'phone-code-1' } }
const denyEvent = { detail: { errMsg: 'getPhoneNumber:fail user deny' } }
const privacyEvent = { detail: { errMsg: 'getPhoneNumber:fail api scope is not declared in the privacy agreement' } }
const permissionEvent = { detail: { errMsg: 'getPhoneNumber:fail no permission' } }
// 官方文档：额度不足时 errMsg 没有关键词，只有 errno 1400001
const quotaEvent = { detail: { errMsg: 'getPhoneNumber:fail', errno: 1400001 } }

test('phone-auth: 成功事件取到 code，失败事件不当作成功', () => {
  const { readPhoneAuthEvent } = loadPhoneAuth()
  assert.equal(readPhoneAuthEvent(okEvent).code, 'phone-code-1')
  assert.equal(readPhoneAuthEvent(okEvent).reason, null)
  assert.equal(readPhoneAuthEvent(denyEvent).code, '')
  assert.equal(readPhoneAuthEvent({ detail: undefined }).code, '')
})

test('phone-auth: 只有用户拒绝算取消，配置类失败单独分档', () => {
  const { readPhoneAuthEvent } = loadPhoneAuth()
  assert.equal(readPhoneAuthEvent(denyEvent).reason, 'cancelled')
  assert.equal(readPhoneAuthEvent(privacyEvent).reason, 'privacy')
  assert.equal(readPhoneAuthEvent(permissionEvent).reason, 'permission')
  assert.equal(readPhoneAuthEvent(quotaEvent).reason, 'quota')
  assert.equal(readPhoneAuthEvent({ detail: { errMsg: 'getPhoneNumber:fail 该小程序未开通手机号快速验证' } }).reason, 'permission')
  assert.equal(readPhoneAuthEvent({ detail: { errMsg: 'getPhoneNumber:ok' } }).reason, 'legacy')
  assert.equal(readPhoneAuthEvent({ detail: { errMsg: 'getPhoneNumber:fail unknown thing' } }).reason, 'unknown')
  // 原始 errMsg 与 errno 必须保留，否则线上只能看到「已取消登录」这句无信息量的话
  assert.equal(readPhoneAuthEvent(quotaEvent).errno, 1400001)
  assert.match(readPhoneAuthEvent(privacyEvent).raw, /api scope is not declared/)
})

test('phone-auth: 每档失败都有自己的可执行文案', () => {
  const { phoneAuthMessage } = loadPhoneAuth()
  const cancelled = phoneAuthMessage({ reason: 'cancelled', raw: denyEvent.detail.errMsg, errno: null })
  const privacy = phoneAuthMessage({ reason: 'privacy', raw: privacyEvent.detail.errMsg, errno: null })
  const permission = phoneAuthMessage({ reason: 'permission', raw: permissionEvent.detail.errMsg, errno: null })
  const quota = phoneAuthMessage({ reason: 'quota', raw: quotaEvent.detail.errMsg, errno: 1400001 })
  const unknown = phoneAuthMessage({ reason: 'unknown', raw: 'getPhoneNumber:fail weird', errno: null })
  for (const message of [cancelled, privacy, permission, quota, unknown]) {
    assert.ok(message.zh && message.en, 'zh/en 文案都要有')
  }
  const unique = new Set([cancelled.zh, privacy.zh, permission.zh, quota.zh, unknown.zh])
  assert.equal(unique.size, 5, '五档文案不能复用同一句')
  assert.doesNotMatch(privacy.zh, /已取消/)
  assert.doesNotMatch(permission.zh, /已取消/)
  assert.doesNotMatch(quota.zh, /已取消/)
  // 未知档要把微信原文带上，门店/研发才能据此定位
  assert.match(unknown.zh, /weird/)
})

test('profile: 配置类失败不再谎称取消，界面给原因且保留重试', async () => {
  const { page, warns, toasts, logins } = loadProfile()
  await page.onGetPhone(privacyEvent)
  assert.deepEqual(toasts(), [], '隐私/权限失败不能显示「已取消登录」')
  assert.match(page.loginError.value, /隐私|授权/)
  assert.equal(page.loggingIn.value, false)
  assert.ok(warns.some(a => String(a.join(' ')).includes('api scope is not declared')), '原始 errMsg 必须进日志')
  assert.deepEqual(logins, [], '没有 code 时不能请求后端')

  page.loginError.value = ''
  await page.onGetPhone({ detail: { errMsg: 'getPhoneNumber:fail no permission' } })
  assert.equal(page.loginError.value.length > 0, true)
  assert.doesNotMatch(page.loginError.value, /已取消/)
})

test('profile: 用户真的拒绝时仍提示已取消，且不写红字', async () => {
  const { page, toasts } = loadProfile()
  await page.onGetPhone(denyEvent)
  assert.deepEqual(toasts(), ['已取消登录'])
  assert.equal(page.loginError.value, '')
})

test('profile: 拿到 code 才走后端登录', async () => {
  const { page, logins, toasts, store } = loadProfile({ getPoints: async () => ({ balance: 0 }) })
  store.login = async code => { logins.push(code); return { token: 't', user: { id: 'u', phone: '13812345678' } } }
  await page.onGetPhone(okEvent)
  assert.deepEqual(logins, ['phone-code-1'])
  assert.ok(toasts().includes('登录成功'))
})

test('profile: 服务端换号失败要把后端原因留在弹层里，而不是糊成一句「未完成」', async () => {
  const { page, store } = loadProfile()
  store.login = async () => { throw new Error('获取手机号失败，请重试') }
  page.openSignIn()
  await page.onGetPhone(okEvent)
  assert.match(page.loginError.value, /获取手机号失败/)
  assert.equal(page.sheet.value, 'signin', '失败后弹层保持打开，勾选与按钮都还在')
  assert.equal(page.loggingIn.value, false)
})

test('profile: 第一层登录按钮只打开协议确认，第二层同意按钮静态取号', () => {
  const buttonTags = [...profileSource.matchAll(/<button\b[^>]*>/g)].map(match => match[0])
  const firstLayer = buttonTags.find(tag => tag.includes('class="primary-button sheet-button signin-button"') && tag.includes('@tap="requestLoginConsent"'))
  assert.ok(firstLayer, '第一层必须保留可点击的登录入口')
  assert.doesNotMatch(firstLayer, /open-type=/, '第一层不能在协议确认前直接取号')
  const consentButton = buttonTags.find(tag => tag.includes('@getphonenumber="onConsentPhone"'))
  assert.ok(consentButton, '第二层必须渲染同意并登录按钮')
  assert.match(consentButton, /open-type="getPhoneNumber"/, '同意按钮本身必须直接拉起手机号授权')
  assert.doesNotMatch(profileSource, /:open-type=/, 'open-type 不能在已有节点上动态切换')
})

test('profile: 协议遮罩与登录弹窗同级，且稳定盖在登录弹窗之上', () => {
  const { descriptor } = parse(profileSource)
  const pageElement = descriptor.template.ast.children.find(node => node.type === 1 && node.tag === 'view')
  const sheetElement = pageElement.children.find(node => node.type === 1 && node.tag === 'BottomSheet')
  const consentElement = pageElement.children.find(node => node.type === 1 && node.props.some(prop => prop.name === 'class' && prop.value?.content === 'consent-mask'))
  assert.ok(sheetElement, '登录弹窗必须保留')
  assert.ok(consentElement, '协议遮罩必须直接挂在页面根节点，不能嵌在登录弹窗插槽内')
  assert.ok(pageElement.children.indexOf(consentElement) > pageElement.children.indexOf(sheetElement), '协议遮罩必须排在登录弹窗之后')

  const sheetZ = Number(parse(bottomSheetSource).descriptor.styles[0].content.match(/\.sheet-mask\s*\{[^}]*z-index:\s*(\d+)/)?.[1])
  const consentZ = Number(descriptor.styles.find(style => style.content.includes('.consent-mask')).content.match(/\.consent-mask\s*\{[^}]*z-index:\s*(\d+)/)?.[1])
  assert.ok(consentZ > sheetZ, '协议遮罩层级必须高于登录弹窗')
})

test('profile: 未同意点击登录先打开第二层协议确认，不取号不登录', async () => {
  const { page, calls, logins } = loadProfile()
  page.openSignIn()
  page.requestLoginConsent()
  assert.equal(page.consentOpen.value, true)
  assert.equal(page.sheet.value, 'signin', '协议确认叠在现有登录弹窗上')
  assert.equal(calls.filter(c => c[0] === 'showModal').length, 0, '不能等微信取号回调后再弹系统确认框')
  assert.deepEqual(logins, [])
})

test('profile: 同意并登录直接取号，成功后关闭两层弹窗并重置协议', async () => {
  const { page, calls, logins } = loadProfile({ getPoints: async () => ({ balance: 0 }) })
  page.openSignIn()
  page.requestLoginConsent()
  await page.onConsentPhone(okEvent)
  assert.equal(page.consentOpen.value, false)
  assert.equal(page.sheet.value, '')
  assert.equal(page.agreed.value, false, '成功后重置，下次登录重新征求同意')
  assert.equal(calls.filter(c => c[0] === 'showModal').length, 0, '同意后不再二次弹协议确认')
  assert.deepEqual(logins, ['phone-code-1'])
})

test('profile: 暂不或关闭只退出协议确认，不取号不登录', async () => {
  const { page, calls, logins } = loadProfile()
  page.openSignIn()
  page.requestLoginConsent()
  page.cancelLoginConsent()
  assert.equal(page.consentOpen.value, false)
  assert.equal(page.sheet.value, 'signin')
  assert.deepEqual(logins, [])

  page.requestLoginConsent()
  page.closeSheet()
  assert.equal(page.consentOpen.value, false, 'Escape/关闭先退出第二层，而不是直接关掉登录弹窗')
  assert.equal(page.sheet.value, 'signin')
  page.closeSheet()
  assert.equal(page.sheet.value, '')
  assert.equal(calls.filter(c => c[0] === 'showModal').length, 0)
  assert.deepEqual(logins, [])
})

test('profile: 取号回调不再补弹协议确认', async () => {
  const { page, calls, logins } = loadProfile()
  await page.onGetPhone(okEvent)
  assert.equal(calls.filter(c => c[0] === 'showModal').length, 0)
  assert.deepEqual(logins, ['phone-code-1'])
})

test('路由: 独立登录大页已移除，首页仍是启动页', () => {
  const registered = pagesConfig.pages.map(item => item.path)
  assert.equal(registered.includes('pages/login/index'), false, '不再注册独立登录页')
  assert.equal(pagesConfig.pages[0].path, 'pages/index/index')
  assert.equal(pagesConfig.tabBar.list.some(item => String(item.pagePath).includes('login')), false)
})

test('冷启动: 未登录停留在原业务页，不再强制跳独立登录大页', () => {
  const harness = createHarness()
  harness.state.launch = { path: 'pages/course-detail/index', query: { id: 'c1' } }
  harness.loadPage('app')
  harness.hooks.launch[0]()
  harness.hooks.show.forEach(hook => hook())
  assert.equal(harness.calls.filter(c => c[0] === 'reLaunch').length, 0)
  assert.equal(harness.calls.filter(c => c[0] === 'redirectTo').length, 0)
})

test('首页: 无待领会员码的访客冷启动不弹登录层', async () => {
  const harness = createHarness()
  harness.state.launch = { path: 'pages/index/index', query: {} }
  const page = harness.loadPage('profile')
  harness.hooks.show.forEach(hook => hook())
  await Promise.resolve()
  assert.equal(page.sheet.value, '')
  assert.equal(page.consentOpen.value, false)
  assert.equal(harness.calls.filter(c => c[0] === 'showModal').length, 0)
})

test('我的页: 只有真实待领会员码才自动弹一次登录层', async () => {
  const harness = createHarness({ peekPendingGift: () => 'gift-code-1' })
  const page = harness.loadPage('profile')
  harness.hooks.show.forEach(hook => hook())
  await Promise.resolve()
  assert.equal(page.sheet.value, 'signin')
  harness.hooks.show.forEach(hook => hook())
  await Promise.resolve()
  assert.equal(harness.toasts().filter(title => title.includes('登录后自动领取')).length, 1)
})