<template>
  <div class="page-container">
    <div class="page-header">
      <h2 class="page-title">屏幕播放</h2>
    </div>

    <a-tabs v-model:activeKey="tab">
      <a-tab-pane key="settings" tab="屏幕设置">
        <a-spin :spinning="loading">
          <a-row :gutter="24">
            <a-col v-for="s in screens" :key="s.id" :span="12">
              <a-card :title="s.name" size="small">
                <a-form layout="vertical">
                  <template v-if="s.mode === 'COURSE_BOARD'">
                    <a-form-item label="所属教室（场地）" extra="未绑定教室时，场景态（即将开始/进行中/刚结束）会显示所有场地的课程">
                      <a-select v-model:value="s.venueId" allow-clear placeholder="未绑定" style="width: 100%">
                        <a-select-option v-for="v in venues" :key="v.id" :value="v.id">{{ v.name }}</a-select-option>
                      </a-select>
                    </a-form-item>
                    <a-divider orientation="left" style="margin: 8px 0">课程看板</a-divider>
                    <a-row :gutter="12">
                      <a-col :span="12">
                        <a-form-item label="提前提醒（分钟）">
                          <a-select v-model:value="s.leadMinutes">
                            <a-select-option :value="15">15</a-select-option>
                            <a-select-option :value="30">30</a-select-option>
                            <a-select-option :value="60">60</a-select-option>
                          </a-select>
                        </a-form-item>
                      </a-col>
                      <a-col :span="12">
                        <a-form-item label="课后已结束展示（分钟）">
                          <a-input-number v-model:value="s.endedShowMinutes" :min="1" :max="60" style="width: 100%" />
                        </a-form-item>
                      </a-col>
                      <a-col :span="12">
                        <a-form-item label="每播 N 个素材插播课表">
                          <a-input-number v-model:value="s.boardEveryN" :min="1" :max="10" style="width: 100%" />
                        </a-form-item>
                      </a-col>
                      <a-col :span="12">
                        <a-form-item label="课表停留（秒）">
                          <a-input-number v-model:value="s.boardStaySec" :min="5" :max="120" style="width: 100%" />
                        </a-form-item>
                      </a-col>
                    </a-row>
                  </template>
                  <a-row :gutter="12">
                    <a-col :span="12">
                      <a-form-item label="填充方式">
                        <a-select v-model:value="s.fillMode">
                          <a-select-option value="contain">完整显示（留黑边）</a-select-option>
                          <a-select-option value="cover">铺满裁切</a-select-option>
                        </a-select>
                      </a-form-item>
                    </a-col>
                    <a-col :span="12">
                      <a-form-item label="图片停留（秒）">
                        <a-input-number v-model:value="s.imageDurationSec" :min="3" :max="60" style="width: 100%" />
                      </a-form-item>
                    </a-col>
                  </a-row>
                  <a-form-item label="视频声音">
                    <a-switch v-model:checked="s.muted" checked-children="静音" un-checked-children="有声" />
                  </a-form-item>
                  <a-space wrap>
                    <a-button type="primary" @click="saveScreen(s)">保存设置</a-button>
                    <a-button @click="copyLink(s)">复制播放链接</a-button>
                    <a-button @click="preview(s)">预览播放</a-button>
                    <a-popconfirm title="重置后旧链接立即失效，确定？" @confirm="rotate(s)">
                      <a-button danger>重置播放密钥</a-button>
                    </a-popconfirm>
                  </a-space>
                  <div class="meta-line">分辨率 {{ s.width }}×{{ s.height }} · {{ s.mode === 'COURSE_BOARD' ? '课程看板 + 媒体' : '纯媒体轮播' }}</div>
                </a-form>
              </a-card>
            </a-col>
          </a-row>
        </a-spin>
      </a-tab-pane>
      <a-tab-pane key="playlist" tab="播放列表">
        <PlaylistEditor :screens="screens" />
      </a-tab-pane>
      <a-tab-pane key="media" tab="素材库">
        <MediaLibrary />
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { listScreens, rotateScreenToken, updateScreen, type ScreenInfo } from '@/api/screen'
import { listVenues } from '@/api/venue'
import MediaLibrary from './components/MediaLibrary.vue'
import PlaylistEditor from './components/PlaylistEditor.vue'

const tab = ref('settings')
const screens = ref<ScreenInfo[]>([])
const venues = ref<{ id: string; name: string }[]>([])
const loading = ref(false)

function playLink(s: ScreenInfo) {
  return `${window.location.origin}${window.location.pathname}#/screen/${s.id}?k=${s.playToken}`
}

async function load() {
  loading.value = true
  try {
    const [rows, venueRows] = await Promise.all([listScreens(), listVenues()])
    screens.value = rows
    venues.value = (venueRows || []).map((v: any) => ({ id: v.id, name: v.name }))
  } finally {
    loading.value = false
  }
}

async function saveScreen(s: ScreenInfo) {
  try {
    const updated = await updateScreen(s.id, {
      name: s.name,
      venueId: s.venueId ?? null,
      fillMode: s.fillMode,
      imageDurationSec: s.imageDurationSec,
      muted: s.muted,
      leadMinutes: s.leadMinutes,
      endedShowMinutes: s.endedShowMinutes,
      boardEveryN: s.boardEveryN,
      boardStaySec: s.boardStaySec,
    })
    Object.assign(s, updated)
    message.success('已保存')
  } catch { /* 拦截器已提示 */ }
}

async function copyLink(s: ScreenInfo) {
  try {
    await navigator.clipboard.writeText(playLink(s))
    message.success('播放链接已复制')
  } catch {
    message.info(playLink(s))
  }
}

function preview(s: ScreenInfo) {
  window.open(playLink(s), '_blank')
}

async function rotate(s: ScreenInfo) {
  try {
    const res = await rotateScreenToken(s.id)
    s.playToken = res.playToken
    message.success('已重置，请重新复制播放链接')
  } catch { /* 拦截器已提示 */ }
}

onMounted(load)
</script>

<style scoped>
.meta-line { color: #999; font-size: 12px; margin-top: 12px; }
</style>