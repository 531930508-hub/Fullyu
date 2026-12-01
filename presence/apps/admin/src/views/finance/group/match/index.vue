<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">勾稽中心</h2>
        <div class="subtle">自动确认硬键与唯一强规则，组合、差额、弱提示留作建议；确认后回写对象勾稽状态</div>
      </div>
      <a-space wrap>
        <a-button v-if="canMatch" type="primary" ghost @click="autoOpen = true">运行自动勾稽</a-button>
        <a-button @click="load">刷新</a-button>
      </a-space>
    </div>

    <a-row :gutter="[12, 12]" style="margin-bottom: 16px">
      <a-col v-for="card in statusCards" :key="card.status" :xs="12" :md="6">
        <a-card size="small" class="status-card" :class="card.status.toLowerCase()" @click="setStatus(card.status)">
          <div class="status-label">{{ card.label }}</div>
          <div class="status-value">{{ card.count }}</div>
          <div class="status-hint">{{ card.hint }}</div>
        </a-card>
      </a-col>
    </a-row>

    <a-card size="small" style="margin-bottom: 16px">
      <a-space wrap>
        <a-select v-model:value="filters.type" style="width: 190px" allow-clear placeholder="全部类型" @change="reload">
          <a-select-option v-for="(name, key) in MATCH_TYPE_NAMES" :key="key" :value="key">{{ name }}</a-select-option>
        </a-select>
        <a-select v-model:value="filters.status" style="width: 130px" allow-clear placeholder="全部状态" @change="reload">
          <a-select-option v-for="(name, key) in MATCH_BATCH_STATUS_NAMES" :key="key" :value="key">{{ name }}</a-select-option>
        </a-select>
        <a-select v-model:value="filters.rule" style="width: 150px" allow-clear placeholder="全部规则" @change="reload">
          <a-select-option v-for="rule in RULE_OPTIONS" :key="rule" :value="rule">{{ rule }}</a-select-option>
        </a-select>
        <a-input-search
          v-model:value="filters.keyword"
          placeholder="搜索摘要 / 操作人"
          style="width: 240px"
          allow-clear
          @search="reload"
        />
        <a-button v-if="canMatch" :disabled="!selectedIds.length" type="primary" :loading="bulkLoading" @click="bulkConfirm">
          批量确认（{{ selectedIds.length }}）
        </a-button>
      </a-space>
    </a-card>

    <a-card size="small">
      <a-table
        :data-source="batches"
        :columns="columns"
        row-key="id"
        size="small"
        :loading="loading"
        :pagination="{ current: page, pageSize, total, showSizeChanger: true, showTotal: (t: number) => `共 ${t} 批` }"
        :row-selection="rowSelection"
        :scroll="{ x: 1050 }"
        @change="onTableChange"
      >
        <template #expandedRowRender="{ record }">
          <div class="items">
            <div v-for="item in record.items" :key="item.id" class="item-line">
              <span class="side">{{ item.left?.title || item.leftId }}</span>
              <span class="muted">{{ item.left?.subtitle }}</span>
              <span class="link">↔</span>
              <span class="side">{{ item.right?.title || item.rightId }}</span>
              <span class="muted">{{ item.right?.subtitle }}</span>
              <span class="amount">{{ money(item.amount) }}</span>
            </div>
          </div>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'rule'">
            <b>{{ ruleCode(record) }}</b>
            <div class="muted">{{ ruleName(record) }}</div>
          </template>
          <template v-else-if="column.key === 'type'">{{ MATCH_TYPE_NAMES[record.type] || record.type }}</template>
          <template v-else-if="column.key === 'status'">
            <a-tag :color="statusColor(record.status)">{{ MATCH_BATCH_STATUS_NAMES[record.status] || record.status }}</a-tag>
            <a-tag v-if="record.createdBy === 'system'" color="blue" style="margin-left: 4px">自动</a-tag>
          </template>
          <template v-else-if="column.key === 'confidence'">
            <span v-if="record.confidence != null">{{ record.confidence }}%</span>
            <span v-else class="muted">—</span>
          </template>
          <template v-else-if="column.key === 'items'">{{ record.items?.length || 0 }} 条</template>
          <template v-else-if="column.key === 'amount'">{{ money(batchAmount(record)) }}</template>
          <template v-else-if="column.key === 'note'">
            <div class="note">{{ stripRule(record.note) || '—' }}</div>
            <div class="muted">{{ record.createdBy }} · {{ dt(record.createdAt) }}</div>
          </template>
          <template v-else-if="column.key === 'action'">
            <a-space>
              <a v-if="record.status === 'SUGGESTED' && canMatch" @click="confirmBatch(record)">确认</a>
              <a v-if="record.status === 'SUGGESTED' && canMatch" @click="rejectBatch(record)">驳回</a>
              <a v-if="record.status === 'CONFIRMED' && canMatch" @click="undoBatch(record)">撤销</a>
              <a v-if="record.status !== 'CONFIRMED' && canMatch" class="danger" @click="removeBatch(record)">删除</a>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <AutoMatchModal v-model:open="autoOpen" @done="reload" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { message, Modal } from 'ant-design-vue'
import dayjs from 'dayjs'
import AutoMatchModal from '../components/AutoMatchModal.vue'
import {
  MATCH_BATCH_STATUS_NAMES,
  MATCH_TYPE_NAMES,
  financeGroupApi,
  type MatchBatch,
} from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const canMatch = computed(() => auth.hasPerm('finance:group:match'))

const batches = ref<MatchBatch[]>([])
const summary = ref<Array<{ type: string; status: string; count: number }>>([])
const loading = ref(false)
const bulkLoading = ref(false)
const autoOpen = ref(false)
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const selectedIds = ref<string[]>([])
const filters = reactive<{ type?: string; status?: string; rule?: string; keyword?: string }>({})

const RULE_OPTIONS = Array.from({ length: 16 }, (_, i) => `M-${String(i + 1).padStart(2, '0')}`)

const columns = [
  { title: '规则', key: 'rule', width: 130 },
  { title: '类型', key: 'type', width: 170 },
  { title: '状态', key: 'status', width: 140 },
  { title: '置信度', key: 'confidence', width: 80, align: 'center' as const },
  { title: '明细', key: 'items', width: 70, align: 'center' as const },
  { title: '金额', key: 'amount', width: 130, align: 'right' as const },
  { title: '依据与说明', key: 'note' },
  { title: '操作', key: 'action', width: 140 },
]

const statusCards = computed(() => {
  const count = (status: string) => summary.value.filter((s) => s.status === status).reduce((sum, s) => sum + s.count, 0)
  return [
    { status: 'SUGGESTED', label: '待确认建议', count: count('SUGGESTED'), hint: '人工复核后确认' },
    { status: 'CONFIRMED', label: '已确认勾稽', count: count('CONFIRMED'), hint: '已回写对象状态' },
    { status: 'REJECTED', label: '已驳回 / 撤销', count: count('REJECTED'), hint: '保留审计痕迹' },
  ]
})

const rowSelection = computed(() => ({
  selectedRowKeys: selectedIds.value,
  getCheckboxProps: (record: MatchBatch) => ({ disabled: record.status !== 'SUGGESTED' }),
  onChange: (keys: Array<string | number>) => {
    selectedIds.value = keys.map(String)
  },
}))

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function dt(v: string | null | undefined) {
  return v ? dayjs(v).format('YYYY-MM-DD HH:mm') : '—'
}
function ruleCode(record: MatchBatch) {
  return (record.note || '').match(/M-\d{2}/)?.[0] || '手工'
}
function ruleName(record: MatchBatch) {
  const match = (record.note || '').match(/\]\s*([^，,·\n]+)/)
  return match?.[1]?.slice(0, 18) || MATCH_TYPE_NAMES[record.type] || record.type
}
function stripRule(note?: string | null) {
  return (note || '').replace(/^\s*\[M-\d{2}\]\s*/, '').slice(0, 120)
}
function statusColor(status: string) {
  return status === 'CONFIRMED' ? 'green' : status === 'SUGGESTED' ? 'orange' : 'default'
}
function batchAmount(record: MatchBatch) {
  return (record.items || []).reduce((sum, item) => sum + Number(item.amount || 0), 0)
}

function setStatus(status: string) {
  filters.status = filters.status === status ? undefined : status
  reload()
}

function onTableChange(pagination: any) {
  page.value = pagination.current || 1
  pageSize.value = pagination.pageSize || 20
  load()
}

async function reload() {
  page.value = 1
  selectedIds.value = []
  await load()
}

async function load() {
  loading.value = true
  try {
    const [res, rows] = await Promise.all([
      financeGroupApi.matches({
        type: filters.type,
        status: filters.status,
        rule: filters.rule,
        keyword: filters.keyword || undefined,
        page: page.value,
        pageSize: pageSize.value,
      }),
      financeGroupApi.matchSummary(),
    ])
    batches.value = res.items
    total.value = res.total
    summary.value = rows
    selectedIds.value = selectedIds.value.filter((id) => res.items.some((batch) => batch.id === id && batch.status === 'SUGGESTED'))
  } finally {
    loading.value = false
  }
}

async function confirmBatch(record: MatchBatch) {
  await financeGroupApi.confirmMatch(record.id)
  message.success('已确认勾稽')
  await load()
}
async function rejectBatch(record: MatchBatch) {
  await financeGroupApi.rejectMatch(record.id)
  message.success('已驳回')
  await load()
}
async function removeBatch(record: MatchBatch) {
  Modal.confirm({
    title: '删除勾稽建议',
    content: '删除后不可恢复，建议优先使用驳回以保留痕迹。确定删除？',
    okText: '删除',
    okType: 'danger',
    async onOk() {
      await financeGroupApi.removeMatch(record.id)
      message.success('已删除')
      await load()
    },
  })
}
async function undoBatch(record: MatchBatch) {
  Modal.confirm({
    title: '撤销已确认勾稽',
    content: '撤销会把批次标记为已驳回，并重新计算相关银行、报销、发票的勾稽状态。',
    okText: '撤销',
    okType: 'danger',
    async onOk() {
      await financeGroupApi.undoMatch(record.id, '勾稽中心撤销')
      message.success('已撤销')
      await load()
    },
  })
}
async function bulkConfirm() {
  if (!selectedIds.value.length) return
  bulkLoading.value = true
  try {
    const res = await financeGroupApi.bulkConfirmMatch(selectedIds.value)
    message.success(`已批量确认 ${res.confirmed} 批`)
    selectedIds.value = []
    await load()
  } finally {
    bulkLoading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.status-card { cursor: pointer; border-top: 3px solid #e3d2bd; }
.status-card.suggested { border-top-color: #c47b27; }
.status-card.confirmed { border-top-color: #2f7d5c; }
.status-card.rejected { border-top-color: #9a8a78; }
.status-label { color: #8c7a68; font-size: 13px; }
.status-value { font-size: 26px; font-weight: 700; color: #4b3621; margin-top: 4px; }
.status-hint { color: #a99a8b; font-size: 12px; margin-top: 4px; }
.muted { color: #9a8a78; font-size: 12px; }
.note { color: #5d4a38; font-size: 13px; line-height: 1.5; }
.items { padding: 4px 12px; }
.item-line { display: flex; align-items: center; gap: 10px; padding: 4px 0; font-size: 13px; }
.item-line .side { color: #4b3621; }
.item-line .link { color: #b79d82; }
.item-line .amount { margin-left: auto; font-weight: 600; color: #6b463c; }
.danger { color: #b03a2e; }
</style>