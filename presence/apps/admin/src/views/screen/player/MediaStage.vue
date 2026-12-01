<template>
  <div class="media-stage">
    <img
      v-if="item.type === 'IMAGE'"
      :src="item.url"
      class="media"
      :style="{ objectFit: fillMode }"
      @load="startImageTimer"
      @error="emit('done')"
    />
    <video
      v-else
      ref="videoEl"
      :src="item.url"
      class="media"
      :style="{ objectFit: fillMode }"
      :muted="muted"
      playsinline
      @ended="emit('done')"
      @error="emit('done')"
      @timeupdate="onTimeUpdate"
    />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{
  item: { type: 'IMAGE' | 'VIDEO'; url: string }
  fillMode: 'contain' | 'cover'
  muted: boolean
  imageDurationSec: number
}>()
const emit = defineEmits<{ (e: 'done'): void }>()

const videoEl = ref<HTMLVideoElement | null>(null)
let imageTimer: ReturnType<typeof setTimeout> | null = null
let stuckTimer: ReturnType<typeof setInterval> | null = null
let lastProgress = Date.now()

function startImageTimer() {
  clearImageTimer()
  imageTimer = setTimeout(() => emit('done'), Math.max(3, props.imageDurationSec) * 1000)
}
function clearImageTimer() {
  if (imageTimer) { clearTimeout(imageTimer); imageTimer = null }
}
function onTimeUpdate() {
  lastProgress = Date.now()
}

onMounted(() => {
  if (props.item.type === 'VIDEO') {
    lastProgress = Date.now()
    stuckTimer = setInterval(() => {
      if (Date.now() - lastProgress > 30_000) emit('done')
    }, 5_000)
    videoEl.value?.play?.().catch(() => { /* 有声自动播放被拦截时保留首帧，30 秒后自动跳过 */ })
  }
})

onBeforeUnmount(() => {
  clearImageTimer()
  if (stuckTimer) clearInterval(stuckTimer)
})
</script>

<style scoped>
.media-stage { position: fixed; inset: 0; background: #000; display: flex; align-items: center; justify-content: center; }
.media { width: 100%; height: 100%; }
</style>