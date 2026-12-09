<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import SafePage from '../../components/SafePage.vue'
import { request } from '../../session'
const user = ref<{ name: string } | null>(null)
const error = ref('')
const busy = ref(false)
async function refresh() {
  if (!uni.getStorageSync('fde-session')) { user.value = null; return }
  busy.value = true; error.value = ''
  try { user.value = await request('/me') }
  catch (cause) { user.value = null; error.value = (cause as Error).message }
  finally { busy.value = false }
}
function login() { uni.navigateTo({ url: '/pages/login/index?returnTo=' + encodeURIComponent('/pages/home/index') }) }
async function logout() {
  busy.value = true
  try { await request('/auth/logout', {}); uni.removeStorageSync('fde-session'); user.value = null }
  catch (cause) { error.value = (cause as Error).message }
  finally { busy.value = false }
}
onShow(refresh)
</script>
<template>
  <SafePage title="工作台">
    <view class="hero-title">先浏览，再决定。</view>
    <view class="muted">公开内容无需登录。使用个人服务时，再由你主动授权。</view>
    <view class="card">
      <view>{{ user ? '你好，' + user.name : '我的服务' }}</view>
      <view class="muted">登录只获取必要身份，不默认申请手机号、定位或相册权限。</view>
      <button v-if="!user" class="primary" :disabled="busy" @click="login">登录并继续</button>
      <button v-else class="secondary" :loading="busy" @click="logout">退出登录</button>
      <view v-if="error" class="error">{{ error }}</view>
      <button v-if="error" class="secondary" :loading="busy" @click="refresh">重新加载</button>
    </view>
    <view class="card muted">本地基础能力预览。微信身份服务与隐私条款配置完成后，才启用真实授权登录。</view>
  </SafePage>
</template>
