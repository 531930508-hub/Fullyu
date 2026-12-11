// 协议确认由登录弹层在 getPhoneNumber 前完成；这里只处理取号回调和登录结果。
import { ref } from 'vue'
import { useUserStore } from '@/stores/user'
import { tr } from '@/locale'
import { readPhoneAuthEvent, phoneAuthMessage } from '@/utils/phone-auth'

export function usePhoneLogin() {
  const userStore = useUserStore()
  const agreed = ref(false)
  const loggingIn = ref(false)
  const loginError = ref('')
  const loginPhone = ref('')

  /** 打开登录入口时清掉上一次的报错与残留手机号 */
  function resetLoginState() {
    loginError.value = ''
    loginPhone.value = ''
  }

  function toggleAgreement() {
    agreed.value = !agreed.value
    if (agreed.value) loginError.value = ''
  }

  /** 协议闸门：返回 true 表示已同意协议、可以继续登录 */
  async function ensureConsent(): Promise<boolean> {
    if (agreed.value) return true
    const confirmed = await new Promise<boolean>((resolve) => {
      uni.showModal({
        title: tr('同意用户协议', 'Terms & privacy'),
        content: tr(
          '登录前请先阅读并同意《用户协议》与《隐私政策》。',
          'Please read and agree to the Terms of Service and Privacy Policy before signing in.',
        ),
        confirmText: tr('同意并登录', 'Agree & sign in'),
        cancelText: tr('取消', 'Cancel'),
        success: res => resolve(!!(res && res.confirm)),
        fail: () => resolve(false),
      })
    })
    if (!confirmed) {
      // 顾客点了取消也要有回音：告诉他差在哪一步，而不是让按钮看起来失灵
      uni.showToast({ title: tr('需同意用户协议后才能登录', 'Agree to the terms to sign in'), icon: 'none' })
      return false
    }
    agreed.value = true
    loginError.value = ''
    return true
  }

  /** 真正的登录请求：成功后重置协议勾选，失败原因留在原位供重试 */
  async function runLogin(action: () => Promise<unknown>): Promise<boolean> {
    loggingIn.value = true
    loginError.value = ''
    try {
      const result = (await action()) as { jointBenefit?: { claimed?: number } } | undefined
      agreed.value = false
      loginPhone.value = ''
      // 联合权益（轻疗 499）在登录时自动入账：有领取就提示到哪看，替代普通「登录成功」。
      const claimed = Number(result?.jointBenefit?.claimed) || 0
      if (claimed > 0) {
        uni.showToast({ title: tr('已领取联合权益，可在「我的资产」查看', 'Joint benefits collected — find them in My Assets'), icon: 'none' })
      } else {
        uni.showToast({ title: tr('登录成功', 'Logged in'), icon: 'success' })
      }
      return true
    } catch (error: any) {
      // 服务端已按微信 errcode 归类（微信登录失败 / 获取手机号失败 / 会员身份冲突），
      // 这里再糊成一句「登录未完成」会把唯一可执行的线索也丢掉。
      loginError.value = (error && error.message) || tr('登录未完成，请重试', 'Login was not completed. Please retry.')
      return false
    } finally {
      loggingIn.value = false
    }
  }

  /** 微信一键登录：协议已在第二层确认卡中取得，这里只处理取号回调 */
  async function handlePhoneAuth(event: any): Promise<boolean> {
    if (loggingIn.value) return false
    const auth = readPhoneAuthEvent(event)
    if (!auth.code) {
      // 微信把「用户取消」和「手机号快速验证不可用（隐私指引未声明手机号 / 未开通 / 未认证 / 额度不足）」
      // 都从这个回调返回，且都没有 code。所有情况都报「已取消登录」= 当场断案成用户的问题，
      // 顾客只会反复点同一个按钮，门店也拿不到线索；这里必须分档，并把微信原文写进日志。
      console.warn('[login] getPhoneNumber 未返回 code', auth.reason, auth.errno ?? '', auth.raw)
      const message = phoneAuthMessage(auth)
      if (auth.reason === 'cancelled') {
        uni.showToast({ title: tr(message.zh, message.en), icon: 'none' })
        return false
      }
      // 配置类失败停在原地给原因，勾选与按钮都保留，修好后可直接重试
      loginError.value = tr(message.zh, message.en)
      return false
    }
    return runLogin(() => userStore.login(auth.code))
  }

  /** H5 预览环境的手机号登录（服务端开关控制），同样先过协议闸门 */
  async function handleDevLogin(): Promise<boolean> {
    if (loggingIn.value) return false
    if (!(await ensureConsent())) return false
    const phone = loginPhone.value.trim()
    if (!/^1\d{10}$/.test(phone)) {
      loginError.value = tr('请输入正确的11位手机号', 'Enter a valid 11-digit phone number')
      return false
    }
    return runLogin(() => userStore.devLogin(phone))
  }

  return {
    agreed,
    loggingIn,
    loginError,
    loginPhone,
    resetLoginState,
    toggleAgreement,
    ensureConsent,
    handlePhoneAuth,
    handleDevLogin,
  }
}