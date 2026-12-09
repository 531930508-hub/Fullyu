<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { capsuleLayout } from '../../../src/core/mini'
defineProps<{ title: string }>()
const layout = ref(capsuleLayout({ statusBarHeight: 0, windowWidth: 375 }))
function measure() {
  const info = uni.getSystemInfoSync()
  let menu: { top: number; bottom: number; left: number; height: number } | undefined
  // #ifdef MP-WEIXIN
  menu = uni.getMenuButtonBoundingClientRect()
  // #endif
  layout.value = capsuleLayout({ statusBarHeight: info.statusBarHeight ?? 0, windowWidth: info.windowWidth, menu, safeBottom: info.safeAreaInsets?.bottom ?? 0 })
}
onMounted(() => { measure(); uni.onWindowResize(measure) })
onUnmounted(() => uni.offWindowResize(measure))
</script>
<template>
  <view :style="{ paddingBottom: layout.bottomInset + 'px' }">
    <view class="safe-header" :style="{ paddingTop: layout.titleTop + 'px', paddingRight: layout.rightInset + 'px', minHeight: layout.contentTop + 'px' }"><text class="header-title">{{ title }}</text></view>
    <view class="screen-body"><slot /></view>
  </view>
</template>
<style scoped>
.safe-header { box-sizing: border-box; display: flex; align-items: center; padding-left: 24px; }
.header-title { font-size: 18px; line-height: 32px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
