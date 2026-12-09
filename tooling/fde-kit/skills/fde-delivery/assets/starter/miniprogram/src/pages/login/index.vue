<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import SafePage from '../../components/SafePage.vue'
import deployment from '../../deployment.json'
import { request, rememberSession } from '../../session'
import { authorizeThenResume, miniReturnPaths } from '../../../../src/core/mini'
const consented = ref(false)
const busy = ref(false)
const error = ref('')
const returnTo = ref('/pages/home/index')
onLoad(options => { if (options?.returnTo && (miniReturnPaths as readonly string[]).includes(options.returnTo)) returnTo.value = options.returnTo })
function legal() { uni.navigateTo({ url: '/pages/privacy/index' }) }
function cancel() { if (!busy.value) uni.reLaunch({ url: '/pages/home/index' }) }
async function login() {
  error.value = ''
  if (!consented.value) { error.value = '请先阅读并同意隐私说明与服务条款；也可以继续浏览。'; return }
  if (!deployment.legalApproved || !deployment.privacyText || !deployment.termsText || !deployment.privacyVersion) { error.value = '运营方尚未配置正式隐私说明，暂不采集登录信息。'; return }
  if (busy.value) return
  busy.value = true
  try {
    let code: string | undefined
    // #ifdef MP-WEIXIN
    await new Promise<void>((resolve, reject) => uni.requirePrivacyAuthorize({ success: () => resolve(), fail: () => reject(new Error('已取消隐私授权，你可以继续浏览。')) }))
    code = await new Promise<string>((resolve, reject) => uni.login({ provider: 'weixin', success: result => resolve(result.code), fail: () => reject(new Error('微信登录已取消或暂不可用')) }))
    // #endif
    if (!code) throw new Error('未获取微信授权码，请在微信环境重试；浏览器不会模拟身份。')
    const result = await authorizeThenResume(consented.value, code, value => request<{ token: string; expiresIn: number }>('/mini/session', { code: value, consent: true, privacyVersion: deployment.privacyVersion }), returnTo.value)
    if (result.status === 'authenticated') { rememberSession(result.session); uni.reLaunch({ url: result.returnTo }) }
  } catch (cause) { error.value = (cause as Error).message }
  finally { busy.value = false }
}
</script>
<template>
  <SafePage title="登录与授权">
    <view class="hero-title">由你决定，何时登录。</view>
    <view class="muted">同意后才向微信获取临时授权码，由服务端核验身份。取消不会影响公开浏览。</view>
    <view class="card">
      <checkbox-group @change="consented = $event.detail.value.includes('agree')"><label><checkbox value="agree" :checked="consented" color="#725346" /><text class="muted">我已阅读并同意</text></label></checkbox-group>
      <text class="link" @click="legal">隐私说明与服务条款</text>
      <view v-if="error" class="error">{{ error }}</view>
      <button class="primary" :loading="busy" :disabled="busy" @click="login">微信授权并继续</button>
      <button class="secondary" :disabled="busy" @click="cancel">暂不登录，继续浏览</button>
    </view>
  </SafePage>
</template>
