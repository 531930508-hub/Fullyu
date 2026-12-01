<template>
  <div class="player-root" :class="{ playing: started }">
    <div v-if="!started" class="overlay" @click="start">
      <div class="screen-name">{{ screenName || screenId }}</div>
      <div class="start-btn">开始播放</div>
      <div v-if="errorMsg" class="error">{{ errorMsg }}</div>
    </div>
    <template v-else>
      <CourseBoard
        v-if="isLcd && (boardState !== 'IDLE' || showBoardPage)"
        :board="board"
        :now-tick="nowTick"
        :server-offset-ms="serverOffsetMs"
        :remaining-seconds="remainingSeconds"
        :mode="boardState !== 'IDLE' ? 'scene' : 'page'"
      />
      <MediaStage
        v-else-if="current"
        :key="`${current.id}-${mediaRound}`"
        :item="current"
        :fill-mode="fillMode"
        :muted="cfg.muted !== false"
        :image-duration-sec="Number(cfg.imageDurationSec) || 8"
        @done="onMediaDone"
      />
      <div v-else class="overlay"><div class="placeholder">暂无播放内容</div></div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { listScreens } from '@/api/screen'
import CourseBoard from './CourseBoard.vue'
import MediaStage from './MediaStage.vue'

interface PlayItem { id: string; name: string; type: 'IMAGE' | 'VIDEO'; url: string }
interface PlayPayload { screen: any; items: PlayItem[] }

const route = useRoute()
const screenId = String(route.params.id || '')

const started = ref(false)
const errorMsg = ref('')
const screenName = ref('')
const cfg = ref<Record<string, any>>({})
const isLcd = ref(false)
const board = ref<any>(null)
const boardFetchedAtLocal = ref(0)
const nowTick = ref(Date.now())
const current = ref<PlayItem | null>(null)
const mediaRound = ref(0)
const showBoardPage = ref(false)

let token = ''
let items: PlayItem[] = []
let mediaIndex = 0
let mediaSinceBoard = 0
let stepTimer: ReturnType<typeof setTimeout> | null = null
let boardTimer: ReturnType<typeof setInterval> | null = null
let clockTimer: ReturnType<typeof setInterval> | null = null
let wakeLock: any = null

const boardState = computed(() => (isLcd.value && board.value ? String(board.value.state) : 'IDLE'))
const fillMode = computed<'contain' | 'cover'>(() => (cfg.value.fillMode === 'cover' ? 'cover' : 'contain'))
const serverOffsetMs = computed(() =>
  board.value ? new Date(board.value.serverNow).getTime() - boardFetchedAtLocal.value : 0,
)
const remainingSeconds = computed(() => {
  const next = board.value?.scene?.next
  if (!next || boardState.value !== 'STARTING_SOON') return 0
  const elapsed = Math.floor((nowTick.value - boardFetchedAtLocal.value) / 1000)
  return Math.max(0, Number(next.remainingSeconds) - elapsed)
})

async function rawGet<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => null)
  if (!body || body.code !== 0) throw new Error(body?.message || '加载失败')
  return body.data as T
}

async function resolveToken(): Promise<void> {
  const k = typeof route.query.k === 'string' ? route.query.k : ''
  if (k) { token = k; return }
  const screens = await listScreens()
  const hit = screens.find((s) => s.id === screenId)
  if (!hit) throw new Error('屏幕不存在')
  token = hit.playToken
}

async function loadPlaylist(): Promise<void> {
  const data = await rawGet<PlayPayload>(`/api/v1/screen/screens/${screenId}/playlist?k=${encodeURIComponent(token)}`)
  cfg.value = data.screen
  screenName.value = data.screen.name
  isLcd.value = data.screen.mode === 'COURSE_BOARD'
  items = data.items || []
}

async function loadBoard(): Promise<void> {
  if (!isLcd.value) return
  try {
    const data = await rawGet<any>(`/api/v1/screen/screens/${screenId}/board?k=${encodeURIComponent(token)}`)
    board.value = data
    boardFetchedAtLocal.value = Date.now()
  } catch { /* 保留上一次看板数据，占位逻辑兜底 */ }
}

function clearStep() {
  if (stepTimer) { clearTimeout(stepTimer); stepTimer = null }
}

function nextStep(): void {
  clearStep()
  if (!started.value) return
  if (boardState.value !== 'IDLE') {
    current.value = null
    showBoardPage.value = false
    stepTimer = setTimeout(nextStep, 1000)
    return
  }
  if (showBoardPage.value) return
  if (!items.length) {
    showBoardPage.value = isLcd.value
    stepTimer = setTimeout(() => { showBoardPage.value = false; nextStep() }, 30_000)
    return
  }
  const everyN = Number(cfg.value.boardEveryN) > 0 ? Number(cfg.value.boardEveryN) : 2
  if (isLcd.value && mediaSinceBoard >= everyN) {
    mediaSinceBoard = 0
    showBoardPage.value = true
    const stay = (Number(cfg.value.boardStaySec) || 20) * 1000
    stepTimer = setTimeout(() => { showBoardPage.value = false; nextStep() }, stay)
    return
  }
  current.value = items[mediaIndex % items.length]
  mediaIndex++
  mediaSinceBoard++
  mediaRound.value++
  if (items.length && mediaIndex % items.length === 0) void loadPlaylist().catch(() => {})
}

function onMediaDone(): void {
  if (boardState.value !== 'IDLE') return
  stepTimer = setTimeout(nextStep, 200)
}

watch(boardState, () => {
  if (!started.value) return
  clearStep()
  if (boardState.value === 'IDLE') {
    showBoardPage.value = false
    nextStep()
  } else {
    // 被状态打断的是媒体时回退一次下标，降级后从这条素材继续，而不是跳过
    if (current.value) {
      mediaIndex = Math.max(0, mediaIndex - 1)
      mediaSinceBoard = Math.max(0, mediaSinceBoard - 1)
    }
    current.value = null
    showBoardPage.value = false
    stepTimer = setTimeout(nextStep, 1000)
  }
})

watch(remainingSeconds, (value) => {
  if (started.value && boardState.value === 'STARTING_SOON' && value <= 0) void loadBoard()
})

function isFullViewport(): boolean {
  return Math.abs(window.innerWidth - screen.width) < 8 && Math.abs(window.innerHeight - screen.height) < 8
}

async function requestFullscreen(): Promise<void> {
  try {
    if (!document.fullscreenElement && !isFullViewport()) {
      await document.documentElement.requestFullscreen()
    }
  } catch { /* 不支持时保持窗口模式 */ }
}

async function acquireWakeLock(): Promise<void> {
  try {
    const nav = navigator as any
    if (nav.wakeLock?.request) wakeLock = await nav.wakeLock.request('screen')
  } catch { /* 不支持则忽略 */ }
}

function handleVisibility(): void {
  if (document.visibilityState === 'visible' && started.value) {
    void acquireWakeLock()
    void loadPlaylist().catch(() => {})
    void loadBoard()
  }
}

function handleFullscreenChange(): void {
  if (started.value && !document.fullscreenElement && !isFullViewport()) {
    started.value = false
    clearStep()
  }
}

async function start(): Promise<void> {
  errorMsg.value = ''
  try {
    if (!token) await resolveToken()
    await loadPlaylist()
    await loadBoard()
    started.value = true
    void requestFullscreen()
    void acquireWakeLock()
    mediaIndex = 0
    mediaSinceBoard = 0
    nextStep()
    if (!clockTimer) clockTimer = setInterval(() => { nowTick.value = Date.now() }, 1000)
    if (isLcd.value && !boardTimer) boardTimer = setInterval(() => { void loadBoard() }, 60_000)
  } catch (e: any) {
    errorMsg.value = e?.message || '播放失败，请检查播放链接或网络'
  }
}

onMounted(async () => {
  document.addEventListener('fullscreenchange', handleFullscreenChange)
  document.addEventListener('visibilitychange', handleVisibility)
  try {
    await resolveToken()
    await loadPlaylist()
  } catch (e: any) {
    errorMsg.value = e?.message || ''
  }
  if (isFullViewport()) void start() // kiosk：已全屏直接开播
})

onBeforeUnmount(() => {
  clearStep()
  if (boardTimer) clearInterval(boardTimer)
  if (clockTimer) clearInterval(clockTimer)
  wakeLock?.release?.().catch(() => {})
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  document.removeEventListener('visibilitychange', handleVisibility)
})
</script>

<style scoped>
.player-root { position: fixed; inset: 0; background: #000; }
.player-root.playing { cursor: none; }
.overlay { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3vh; background: radial-gradient(120% 90% at 20% 0%, #4a3730 0%, #1d1512 55%, #120d0b 100%); color: #f5efe9; cursor: pointer; }
.screen-name { font-size: clamp(20px, 3vh, 40px); letter-spacing: 0.12em; color: #cbbfb4; }
.start-btn { font-size: clamp(26px, 4vh, 52px); border: 2px solid #d9b98f; color: #d9b98f; border-radius: 999px; padding: 0.6em 1.6em; letter-spacing: 0.12em; }
.error { color: #e08a7a; font-size: clamp(14px, 2.2vh, 26px); max-width: 70vw; text-align: center; }
.placeholder { color: #9c8f84; font-size: clamp(18px, 2.6vh, 32px); }
</style>