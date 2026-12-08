import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { wxLogin } from '@/utils/wechat'
import { wechatPhoneLogin, devLogin as devLoginApi } from '@/api/auth'

export const useUserStore = defineStore('user', () => {
  const token = ref('')
  const userInfo = ref<{
    id: string
    phone: string
    nickname: string
    avatar?: string
    isTrainer: boolean
  } | null>(null)
  // 语言在 store 创建时即从本地恢复，避免首屏 setup 早于 App.onLaunch 时读到默认中文。
  const storedLanguage = uni.getStorageSync('language')
  const language = ref<'zh' | 'en'>(storedLanguage === 'en' ? 'en' : 'zh')
  // 会员中心（CRM）不可用时后端仍允许登录，登录响应带 memberSync=degraded。
  // 这里只记状态，不改登录结果：顾客先进得来，会员数据按「同步中」展示。
  const memberSync = ref<'live' | 'degraded'>(
    uni.getStorageSync('memberSync') === 'degraded' ? 'degraded' : 'live',
  )
  /**
   * 端内视角（Skool 式双视角）：
   * student = 课程视角（我想上什么课），trainer = 导师视角（经营我的社群）。
   * 只有 isTrainer 的用户才能切到导师视角；非导师强制回落学员视角。
   */
  const viewMode = ref<'student' | 'trainer'>(
    (uni.getStorageSync('viewMode') as 'student' | 'trainer') || 'student',
  )

  const isLoggedIn = computed(() => !!token.value)
  const isTrainer = computed(() => userInfo.value?.isTrainer ?? false)
  /** 当前生效视角：非导师身份永远按学员视角渲染 */
  const activeView = computed<'student' | 'trainer'>(() => (isTrainer.value ? viewMode.value : 'student'))

  function setViewMode(mode: 'student' | 'trainer') {
    viewMode.value = mode
    uni.setStorageSync('viewMode', mode)
  }

  function initFromStorage() {
    const storedToken = uni.getStorageSync('token')
    const storedUser = uni.getStorageSync('userInfo')
    const storedLang = uni.getStorageSync('language')

    if (storedToken) token.value = storedToken
    if (storedUser) userInfo.value = JSON.parse(storedUser)
    if (storedLang) language.value = storedLang
  }

  function setLogin(data: { token: string; user: any; memberSync?: 'live' | 'degraded' }) {
    token.value = data.token
    userInfo.value = data.user
    memberSync.value = data.memberSync === 'degraded' ? 'degraded' : 'live'
    uni.setStorageSync('token', data.token)
    uni.setStorageSync('userInfo', JSON.stringify(data.user))
    uni.setStorageSync('memberSync', memberSync.value)
  }

  function logout() {
    token.value = ''
    userInfo.value = null
    memberSync.value = 'live'
    uni.removeStorageSync('token')
    uni.removeStorageSync('userInfo')
    uni.removeStorageSync('memberSync')
  }

  function switchLanguage() {
    language.value = language.value === 'zh' ? 'en' : 'zh'
    uni.setStorageSync('language', language.value)
  }

  /**
   * 微信一键登录：uni.login 拿 loginCode + getPhoneNumber 拿 phoneCode
   * @param phoneCode 手机号授权按钮回调返回的动态令牌 code
   */
  async function login(phoneCode: string) {
    const loginCode = await wxLogin()
    const invite = String(uni.getStorageSync('teacher_invite_pending') || '')
    const res = await wechatPhoneLogin(loginCode, phoneCode, invite || undefined)
    uni.removeStorageSync('teacher_invite_pending')
    setLogin({ token: res.token, user: res.user, memberSync: res.memberSync })
    return res
  }

  /**
   * 【仅本地开发】手机号快捷登录，跳过微信授权（仅 H5 联调用）
   */
  async function devLogin(phone: string) {
    const res = await devLoginApi(phone)
    setLogin({ token: res.token, user: res.user, memberSync: res.memberSync })
    return res
  }

  return {
    token,
    userInfo,
    memberSync,
    language,
    viewMode,
    isLoggedIn,
    isTrainer,
    activeView,
    initFromStorage,
    setLogin,
    logout,
    switchLanguage,
    setViewMode,
    login,
    devLogin,
  }
})
