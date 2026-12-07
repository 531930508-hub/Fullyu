<template>
  <div v-finance-en class="page-container dashboard-page" style="padding: 0">
    <iframe
      :key="frameKey"
      ref="frame"
      class="dashboard-frame"
      :src="shellSrc"
      title="管理损益看板"
      @load="onFrameLoad"
    />
    <div v-if="loading" class="dashboard-state">
      <a-spin size="large" tip="正在读取管理口径快照…" />
    </div>
    <div v-else-if="error" class="dashboard-state">
      <a-result status="warning" title="看板加载失败" :sub-title="error">
        <template #extra>
          <a-button type="primary" @click="retry">重新加载</a-button>
        </template>
      </a-result>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import {
  financeReportingApi,
  type ManagementDashboardSnapshot,
} from '@/api/finance-reporting'
import { FINANCE_REPORT_EN } from '../i18n/financeReportEn'

// 壳页面是 public 静态文件，URL 不带哈希；用构建时间戳强制每次发版换 URL，避免旧壳缓存
const shellSrc = `/finance-dashboard/index.html?v=${encodeURIComponent(__BUILD_STAMP__)}`

const frame = ref<HTMLIFrameElement | null>(null)
const frameKey = ref(0)
const snapshot = shallowRef<ManagementDashboardSnapshot | null>(null)
const appScript = ref('')
const loading = ref(false)
const error = ref('')

function postSnapshot() {
  if (!snapshot.value || !appScript.value || !frame.value?.contentWindow) return
  const targetOrigin = window.location.origin === 'null' ? '*' : window.location.origin
  frame.value.contentWindow.postMessage(
    {
      type: 'fullyu:finance-dashboard:data',
      payload: snapshot.value,
      script: appScript.value,
      en: FINANCE_REPORT_EN,
    },
    targetOrigin,
  )
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [data, script] = await Promise.all([
      financeReportingApi.managementDashboard(),
      financeReportingApi.managementDashboardScript(),
    ])
    if (typeof script !== 'string' || !script) {
      throw new Error('empty dashboard script')
    }
    snapshot.value = data
    appScript.value = script
    postSnapshot()
  } catch (e: any) {
    snapshot.value = null
    appScript.value = ''
    error.value =
      e?.response?.status === 403
        ? '当前账号没有利润与成本明细权限（finance:report:profit），请联系管理员授权。'
        : '未能读取管理口径快照，请稍后重试。'
  } finally {
    loading.value = false
  }
}

function onFrameLoad() {
  postSnapshot()
}

function retry() {
  frameKey.value += 1
  load()
}

onMounted(load)
</script>

<style scoped>
.dashboard-page {
  position: relative;
  height: calc(100vh - 112px);
  min-height: 640px;
  overflow: hidden;
  border-radius: 18px;
  background: #f3efe7;
  box-shadow: 0 18px 50px rgba(55, 45, 32, 0.08);
}

.dashboard-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #f3efe7;
}

.dashboard-state {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(243, 239, 231, 0.94);
}

@media (max-width: 767px) {
  .dashboard-page {
    height: calc(100vh - 80px);
    min-height: 520px;
    border-radius: 12px;
  }
}
</style>