<template>
  <div class="board" :class="{ page: mode === 'page' }">
    <!-- 进行中 -->
    <template v-if="mode === 'scene' && board.state === 'ONGOING'">
      <div class="tag">课程进行中</div>
      <div v-if="board.scene.ongoing.length > 1" class="sub">{{ board.scene.ongoing.length }} 节课同时进行</div>
      <div v-for="(c, i) in board.scene.ongoing" :key="i" class="block">
        <div class="title huge">{{ c.title }}</div>
        <div class="time">{{ c.startText }} – {{ c.endText }}</div>
        <div class="meta">{{ [c.venueName, c.trainerName].filter(Boolean).join(' · ') }}</div>
      </div>
    </template>

    <!-- 即将开始 -->
    <template v-else-if="mode === 'scene' && board.state === 'STARTING_SOON' && board.scene.next">
      <div class="countdown">距开始还有 {{ countdownText }}</div>
      <div class="tag">即将开始</div>
      <img v-if="board.scene.next.poster" :src="board.scene.next.poster" class="poster" />
      <div class="title huge">{{ board.scene.next.title }}</div>
      <div class="start-time">今天 {{ board.scene.next.startText }}</div>
      <div class="meta">{{ [board.scene.next.trainerName, board.scene.next.venueName].filter(Boolean).join(' · ') }}</div>
      <div class="tip">请提前 10 分钟到场</div>
    </template>

    <!-- 刚结束 -->
    <template v-else-if="mode === 'scene' && board.state === 'JUST_ENDED' && board.scene.justEnded">
      <div class="title huge">{{ board.scene.justEnded.title }}</div>
      <div class="tag">课程已结束</div>
      <div v-if="board.scene.justEnded.nextPreview" class="preview">
        <div class="preview-label">下一节</div>
        <div class="preview-date">{{ board.scene.justEnded.nextPreview.weekdayText }} {{ board.scene.justEnded.nextPreview.dateText }} {{ board.scene.justEnded.nextPreview.startText }}</div>
        <div class="preview-title">{{ board.scene.justEnded.nextPreview.title }}</div>
      </div>
    </template>

    <!-- 日常课表页 -->
    <template v-else>
      <div class="page-head">
        <div class="clock">{{ clockText }}</div>
        <div class="date">{{ dateText }}</div>
      </div>
      <div class="section">今日课程</div>
      <div v-if="!board.today.length" class="empty">今日暂无课程安排</div>
      <div v-for="(c, i) in board.today" :key="i" class="today-row">
        <div class="today-time">{{ c.startText }}<span class="dash"> – </span>{{ c.endText }}</div>
        <div class="today-main">
          <div class="today-title">{{ c.title }}</div>
          <div class="today-meta">{{ [c.venueName, c.trainerName].filter(Boolean).join(' · ') }}</div>
        </div>
        <div class="today-tag" :class="tagClass(c.tag)">{{ c.tag }}</div>
      </div>
      <template v-if="board.upcoming.length">
        <div class="section">近期课程</div>
        <div v-for="(u, i) in board.upcoming" :key="i" class="upcoming-row">
          <div class="upcoming-date">{{ u.weekdayText }} {{ u.dateText }}</div>
          <div class="upcoming-title">{{ u.title }}</div>
          <div class="upcoming-time">{{ u.startText }}</div>
        </div>
      </template>
      <div class="brand">Full愈 · 轻疗疗愈空间</div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  board: any
  nowTick: number
  serverOffsetMs: number
  remainingSeconds: number
  mode: 'scene' | 'page'
}>()

const now = computed(() => new Date(props.nowTick + props.serverOffsetMs))
const clockText = computed(() => now.value.toTimeString().slice(0, 8))
const dateText = computed(() => {
  const d = now.value
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  return `${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]}`
})
const countdownText = computed(() => {
  const s = Math.max(0, props.remainingSeconds)
  const m = Math.floor(s / 60)
  return m >= 1 ? `${m} 分钟` : `${s} 秒`
})
function tagClass(tag: string) {
  if (tag === '进行中') return 'cyan'
  if (tag === '报名中') return 'green'
  if (tag === '已满') return 'orange'
  return 'gray'
}
</script>

<style scoped>
.board { position: fixed; inset: 0; background: radial-gradient(120% 90% at 20% 0%, #4a3730 0%, #1d1512 55%, #120d0b 100%); color: #f5efe9; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6vh 5vw; text-align: center; gap: 2.2vh; }
.board.page { justify-content: flex-start; align-items: stretch; text-align: left; gap: 1.4vh; }
.tag { font-size: clamp(22px, 3.6vh, 44px); letter-spacing: 0.12em; color: #d9b98f; border: 2px solid #d9b98f; border-radius: 999px; padding: 0.4em 1.2em; }
.title { font-size: clamp(30px, 5vh, 64px); letter-spacing: 0.06em; }
.title.huge { font-size: clamp(44px, 8.4vh, 110px); }
.time, .start-time { font-size: clamp(40px, 7.6vh, 104px); font-weight: 600; letter-spacing: 0.05em; }
.countdown { font-size: clamp(24px, 4.2vh, 52px); color: #d9b98f; letter-spacing: 0.12em; }
.meta { font-size: clamp(18px, 2.8vh, 34px); color: #cbbfb4; letter-spacing: 0.05em; }
.sub { font-size: clamp(18px, 2.8vh, 34px); color: #cbbfb4; }
.tip { font-size: clamp(16px, 2.4vh, 28px); color: #9c8f84; letter-spacing: 0.12em; }
.poster { max-height: 34vh; max-width: 82vw; object-fit: contain; border-radius: 2vh; }
.block { display: flex; flex-direction: column; gap: 1.4vh; }
.preview { margin-top: 3vh; border-top: 1px solid rgba(255, 255, 255, 0.18); padding-top: 2.4vh; display: flex; flex-direction: column; gap: 1vh; }
.preview-label { color: #9c8f84; letter-spacing: 0.12em; font-size: clamp(14px, 2vh, 24px); }
.preview-date { color: #d9b98f; font-size: clamp(20px, 3vh, 36px); }
.preview-title { font-size: clamp(26px, 4.2vh, 54px); }
.page-head { display: flex; align-items: baseline; gap: 2vw; }
.clock { font-size: clamp(44px, 8vh, 100px); font-weight: 600; }
.date { font-size: clamp(20px, 3vh, 40px); color: #cbbfb4; }
.section { margin-top: 1.6vh; font-size: clamp(20px, 3vh, 40px); color: #d9b98f; letter-spacing: 0.12em; border-left: 6px solid #d9b98f; padding-left: 14px; }
.empty { font-size: clamp(22px, 3.4vh, 44px); color: #9c8f84; padding: 2vh 0; }
.today-row { display: flex; align-items: center; gap: 2vw; padding: 1.1vh 0; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
.today-time { width: 26%; font-size: clamp(22px, 3.6vh, 46px); font-weight: 600; white-space: nowrap; }
.today-main { flex: 1; }
.today-title { font-size: clamp(22px, 3.6vh, 46px); }
.today-meta { font-size: clamp(14px, 2.2vh, 26px); color: #a89a8e; margin-top: 0.4vh; }
.today-tag { font-size: clamp(14px, 2.2vh, 26px); padding: 0.2em 0.8em; border-radius: 999px; border: 1px solid currentColor; }
.today-tag.cyan { color: #6fd3d3; }
.today-tag.green { color: #8fd38f; }
.today-tag.orange { color: #e0a060; }
.today-tag.gray { color: #8d8177; }
.upcoming-row { display: flex; align-items: center; gap: 2vw; padding: 0.8vh 0; }
.upcoming-date { width: 24%; font-size: clamp(16px, 2.6vh, 32px); color: #cbbfb4; }
.upcoming-title { flex: 1; font-size: clamp(18px, 2.8vh, 34px); }
.upcoming-time { font-size: clamp(18px, 2.8vh, 34px); color: #d9b98f; }
.brand { position: absolute; bottom: 2.4vh; left: 0; right: 0; text-align: center; color: #6d6055; letter-spacing: 0.18em; font-size: clamp(12px, 1.8vh, 22px); }
</style>