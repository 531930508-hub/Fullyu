<template>
  <div v-finance-en class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">数据质量</h2>
        <div class="subtle">阻塞、缺失、警告分级展示；缺口不隐藏、不按 0 处理，点击定位到来源入口</div>
      </div>
      <a-space wrap>
        <a-tag v-if="data" color="blue">{{ data.period.label }}</a-tag>
        <a-button :loading="loading" @click="load">刷新</a-button>
      </a-space>
    </div>

    <ReportPeriodFilter :show-entity="false" :show-store="false" :initial-period="initialPeriod" @change="onFilterChange" />

    <a-alert
      v-if="focusedKey"
      type="info"
      show-icon
      closable
      style="margin-bottom: 16px"
      :message="`已定位到缺口：${focusedKey}`"
      @close="clearFocus"
    />

    <a-spin :spinning="loading">
      <a-alert
        v-if="blockingChecks.length"
        type="error"
        show-icon
        style="margin-bottom: 16px"
        :message="`存在 ${blockingChecks.length} 项阻塞缺口，报表数据不可直接对外使用`"
      >
        <template #description>
          <div v-for="check in blockingChecks" :key="check.key" class="blocking-line">
            {{ check.label }}：{{ check.reason }}
            <span v-if="check.count">（{{ check.count }} 笔）</span>
            <a v-if="check.drillPath" style="margin-left: 8px" @click="drill(check)">去处理</a>
          </div>
        </template>
      </a-alert>

      <a-alert
        v-if="missingChecks.length"
        type="warning"
        show-icon
        style="margin-bottom: 16px"
        :message="`存在 ${missingChecks.length} 项数据缺失，相关金额显示为待补`"
      />

      <a-row :gutter="[16, 16]">
        <a-col :xs="12" :md="6">
          <a-card size="small"><div class="stat-label">通过</div><div class="stat-value green">{{ summary.ok }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-card size="small"><div class="stat-label">警告</div><div class="stat-value orange">{{ summary.warning }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-card size="small"><div class="stat-label">缺失</div><div class="stat-value pending">{{ summary.missing }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-card size="small"><div class="stat-label">阻塞</div><div class="stat-value red">{{ summary.blocking }}</div></a-card>
        </a-col>
      </a-row>

      <a-card size="small" title="检查明细" style="margin-top: 16px">
        <a-table
          :data-source="rows"
          :columns="columns"
          row-key="key"
          size="small"
          :pagination="false"
          :scroll="{ x: 900 }"
          :row-class-name="rowClass"
          :locale="{ emptyText: '本期没有数据质量检查结果' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'status'">
              <ReportStatusTag :status="record.status" />
            </template>
            <template v-else-if="column.key === 'amount'">
              <span :class="record.amount == null ? 'pending' : ''">{{ record.amount == null ? '待补' : money(record.amount) }}</span>
            </template>
            <template v-else-if="column.key === 'action'">
              <a v-if="record.drillPath" @click="drill(record)">定位</a>
              <span v-else class="muted">—</span>
            </template>
          </template>
        </a-table>
      </a-card>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { financeReportingApi, type DataQualityData, type ReportQuery } from '@/api/finance-reporting'
import ReportPeriodFilter from '../components/ReportPeriodFilter.vue'
import ReportStatusTag from '../components/ReportStatusTag.vue'

type Check = DataQualityData['checks'][number]

const route = useRoute()
const router = useRouter()
const loading = ref(false)
const data = ref<Awaited<ReturnType<typeof financeReportingApi.dataQuality>> | null>(null)
const query = ref<ReportQuery>({ period: typeof route.query.period === 'string' ? route.query.period : undefined })
const focusedKey = ref(typeof route.query.gap === 'string' ? route.query.gap : '')
const initialPeriod = typeof route.query.period === 'string' ? route.query.period : undefined

const summary = computed(() => data.value?.data.summary || { ok: 0, warning: 0, blocking: 0, missing: 0 })
const blockingChecks = computed(() => (data.value?.data.checks || []).filter((check) => check.status === 'BLOCKING'))
const missingChecks = computed(() => (data.value?.data.checks || []).filter((check) => check.status === 'MISSING'))

const STATUS_ORDER: Record<Check['status'], number> = { BLOCKING: 0, MISSING: 1, WARNING: 2, OK: 3 }
const rows = computed(() =>
  [...(data.value?.data.checks || [])].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]),
)

const columns = [
  { title: '级别', key: 'status', width: 100 },
  { title: '检查项', key: 'label', dataIndex: 'label', width: 220 },
  { title: '笔数', key: 'count', dataIndex: 'count', width: 90, align: 'right' },
  { title: '金额', key: 'amount', width: 140, align: 'right' },
  { title: '原因', key: 'reason', dataIndex: 'reason' },
  { title: '操作', key: 'action', width: 90 },
]

onMounted(load)

async function load() {
  loading.value = true
  try {
    data.value = await financeReportingApi.dataQuality({ period: query.value.period })
  } finally {
    loading.value = false
  }
}

function onFilterChange(next: ReportQuery) {
  query.value = next
  load()
}

function clearFocus() {
  focusedKey.value = ''
  const next = { ...route.query }
  delete next.gap
  router.replace({ query: next })
}

function rowClass(record: Check) {
  return record.key === focusedKey.value ? 'focused-row' : ''
}

function drill(check: Check) {
  if (!check.drillPath) return
  const separator = check.drillPath.includes('?') ? '&' : '?'
  const period = data.value?.period.value || query.value.period
  const suffix = period ? `period=${encodeURIComponent(period)}` : `gap=${encodeURIComponent(check.key)}`
  router.push(`${check.drillPath}${separator}${suffix}`)
}

function money(value: number) {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
</script>

<style scoped>
.subtle {
  color: #8c7a68;
  font-size: 13px;
  margin-top: 4px;
}
.muted {
  color: #9a8a78;
  font-size: 12px;
}
.blocking-line + .blocking-line {
  margin-top: 6px;
}
.red {
  color: #b03a2e;
}
.green {
  color: #2f7d5c;
}
.orange {
  color: #c27c2c;
}
.pending {
  color: #b08d57;
}
.stat-label {
  color: #8c7a68;
  font-size: 13px;
}
.stat-value {
  font-size: 20px;
  font-weight: 700;
  margin-top: 6px;
}
:deep(.focused-row) td {
  background: #fff7e6 !important;
}
</style>