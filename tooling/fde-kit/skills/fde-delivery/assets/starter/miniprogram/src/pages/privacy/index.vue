<script setup lang="ts">
import SafePage from '../../components/SafePage.vue'
import deployment from '../../deployment.json'
function back() { uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/home/index' }) }) }
</script>
<template>
  <SafePage title="隐私说明与服务条款">
    <view v-if="deployment.legalApproved" class="legal"><view>隐私说明 · {{ deployment.privacyVersion }}</view><view class="card">{{ deployment.privacyText }}</view><view class="card">{{ deployment.termsText }}</view></view>
    <view v-else class="card"><view>正式条款尚未配置</view><view class="muted">上线前须由运营方提供数据用途、保存期限、删除方式、联系方式及服务条款，并在微信平台配置隐私保护指引。当前预览不采集登录信息。</view></view>
    <button class="secondary" @click="back">返回</button>
  </SafePage>
</template>
