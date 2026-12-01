<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">凭证中心</h2>
        <div class="subtle">R-09 平台正式凭证与异常/手工凭证统一查看；导出 Excel 供复核，不等于写入金蝶</div>
      </div>
      <a-space wrap>
        <a-button v-if="canExport" :loading="exporting" @click="exportExcel">导出 Excel</a-button>
        <a-button v-if="canGenerate" type="primary" @click="go('/finance/group/gl')">去总账录手工凭证</a-button>
        <a-button @click="loadAll">刷新</a-button>
      </a-space>
    </div>

    <a-row :gutter="[16, 16]" class="stat-row">
      <a-col :xs="24" :md="8">
        <a-card class="stat-card primary">
          <div class="stat-label">凭证总数</div>
          <div class="stat-value">{{ summary?.total ?? 0 }} 张</div>
          <div class="stat-hint">借方合计 {{ money(summary?.totalDebit) }}</div>
        </a-card>
      </a-col>
      <a-col :xs="12" :md="4">
        <a-card class="stat-card">
          <div class="stat-label">R-09 平台凭证</div>
          <div class="stat-value">{{ summary?.bySource.R09?.count ?? 0 }}</div>
          <div class="stat-hint">{{ money(summary?.bySource.R09?.amount) }}</div>
        </a-card>
      </a-col>
      <a-col :xs="12" :md="4">
        <a-card class="stat-card">
          <div class="stat-label">异常生成</div>
          <div class="stat-value">{{ summary?.bySource.EXCEPTION?.count ?? 0 }}</div>
          <div class="stat-hint">{{ money(summary?.bySource.EXCEPTION?.amount) }}</div>
        </a-card>
      </a-col>
      <a-col :xs="12" :md="4">
        <a-card class="stat-card">
          <div class="stat-label">手工凭证</div>
          <div class="stat-value">{{ summary?.bySource.MANUAL?.count ?? 0 }}</div>
          <div class="stat-hint">{{ money(summary?.bySource.MANUAL?.amount) }}</div>
        </a-card>
      </a-col>
      <a-col :xs="12" :md="4">
        <a-card class="stat-card">
          <div class="stat-label">已推送金蝶</div>
          <div class="stat-value">{{ summary?.byStatus.EXPORTED ?? 0 }}</div>
          <div class="stat-hint">失败 {{ summary?.byStatus.FAILED ?? 0 }} · 暂存 {{ summary?.byStatus.DRAFT ?? 0 }}</div>
        </a-card>
      </a-col>
    </a-row>

    <a-card size="small">
      <a-space wrap style="margin-bottom: 12px">
        <a-date-picker v-model:value="filters.period" picker="month" allow-clear @change="search" />
        <a-select v-model:value="filters.sourceType" allow-clear placeholder="来源" style="width: 150px" @change="search">
          <a-select-option value="R09">R-09 平台凭证</a-select-option>
          <a-select-option value="EXCEPTION">异常生成</a-select-option>
          <a-select-option value="MANUAL">手工</a-select-option>
        </a-select>
        <a-select v-model:value="filters.status" allow-clear placeholder="状态" style="width: 130px" @change="search">
          <a-select-option value="DRAFT">暂存</a-select-option>
          <a-select-option value="CONFIRMED">已确认</a-select-option>
          <a-select-option value="EXPORTED">已推送金蝶</a-select-option>
          <a-select-option value="FAILED">推送失败</a-select-option>
        </a-select>
        <a-select v-model:value="filters.entityCode" allow-clear placeholder="主体" style="width: 150px" @change="search">
          <a-select-option v-for="e in entities" :key="e.code" :value="e.code">{{ e.code }} {{ e.name }}</a-select-option>
        </a-select>
        <a-input-search v-model:value="filters.keyword" placeholder="凭证号 / 摘要 / 金蝶号" style="width: 230px" allow-clear @search="search" />
        <a-button v-if="canGenerate" :loading="suggesting" @click="openSuggestions">报销转凭证建议</a-button>
      </a-space>
      <a-table
        :data-source="items"
        :columns="columns"
        row-key="id"
        size="small"
        :loading="loading"
        :scroll="{ x: 1100 }"
        :pagination="{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (t: number) => `共 ${t} 张`,
          onChange: onPageChange,
        }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'voucherNo'">
            <a @click="openDetail(record.id)">{{ record.voucherNo }}</a>
            <div class="muted">{{ record.voucherWord }} · {{ record.bookCode }}</div>
          </template>
          <template v-else-if="column.key === 'date'">{{ day(record.voucherDate) }}</template>
          <template v-else-if="column.key === 'amount'">
            <div>借 {{ money(record.totalDebit) }}</div>
            <div class="muted">贷 {{ money(record.totalCredit) }}</div>
          </template>
          <template v-else-if="column.key === 'source'">
            <a-tag :color="record.sourceType === 'R09' ? 'purple' : record.sourceType === 'EXCEPTION' ? 'orange' : 'default'">
              {{ VOUCHER_SOURCE_NAMES[record.sourceType] }}
            </a-tag>
          </template>
          <template v-else-if="column.key === 'status'">
            <a-tag :color="statusColor(record.status)">{{ VOUCHER_STATUS_NAMES[record.status] }}</a-tag>
          </template>
          <template v-else-if="column.key === 'kingdee'">
            <div>{{ record.kingdeeVoucherNo || '—' }}</div>
            <div v-if="record.bookCode.startsWith('UNCONFIGURED')" class="warn">账簿未配置</div>
            <div v-if="record.exportError" class="error ellipsis">{{ record.exportError }}</div>
          </template>
          <template v-else-if="column.key === 'action'">
            <a @click="openDetail(record.id)">详情</a>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-drawer v-model:open="detailOpen" title="凭证详情" :width="880" destroy-on-close>
      <a-spin :spinning="detailLoading">
        <template v-if="detail">
          <a-alert
            v-if="detail.bookCode.startsWith('UNCONFIGURED')"
            type="warning"
            show-icon
            style="margin-bottom: 12px"
            message="该主体金蝶账簿尚未配置，当前凭证只保存在本系统，不能推送金蝶"
          />
          <a-alert v-if="detail.exportError" type="error" show-icon style="margin-bottom: 12px" :message="`推送失败：${detail.exportError}`" />
          <a-descriptions :column="3" size="small" bordered>
            <a-descriptions-item label="凭证号">{{ detail.voucherNo }}</a-descriptions-item>
            <a-descriptions-item label="日期">{{ day(detail.voucherDate) }}</a-descriptions-item>
            <a-descriptions-item label="状态">
              <a-tag :color="statusColor(detail.status)">{{ VOUCHER_STATUS_NAMES[detail.status] }}</a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="主体">{{ detail.entityCode }}</a-descriptions-item>
            <a-descriptions-item label="账簿">{{ detail.bookCode }}</a-descriptions-item>
            <a-descriptions-item label="来源">{{ VOUCHER_SOURCE_NAMES[detail.sourceType] }}</a-descriptions-item>
            <a-descriptions-item label="凭证字">{{ detail.voucherWord }}</a-descriptions-item>
            <a-descriptions-item label="币别 / 汇率">{{ detail.currency }} / {{ detail.exchangeRate }}</a-descriptions-item>
            <a-descriptions-item label="来源编号">{{ detail.sourceId || '—' }}</a-descriptions-item>
            <a-descriptions-item label="摘要" :span="3">{{ detail.remark || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="detail.kingdeeVoucherNo" label="金蝶凭证号" :span="3">{{ detail.kingdeeVoucherNo }}</a-descriptions-item>
          </a-descriptions>
          <a-table :data-source="detail.entries" :columns="entryColumns" row-key="lineNo" size="small" :pagination="false" style="margin-top: 12px">
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'debit'">{{ record.debit ? money(record.debit) : '—' }}</template>
              <template v-else-if="column.key === 'credit'">{{ record.credit ? money(record.credit) : '—' }}</template>
              <template v-else-if="column.key === 'aux'">{{ auxText(record.auxJson) }}</template>
            </template>
          </a-table>
          <div class="muted" style="margin-top: 8px">借方合计 {{ money(detail.totalDebit) }} · 贷方合计 {{ money(detail.totalCredit) }}</div>
        </template>
      </a-spin>
    </a-drawer>

    <a-drawer v-model:open="suggestOpen" title="报销转凭证建议" :width="920" destroy-on-close>
      <a-spin :spinning="suggestLoading">
        <a-alert
          type="info"
          show-icon
          style="margin-bottom: 12px"
          :message="`按「主体 + 科目」聚合待生成凭证的报销，共 ${suggestions?.total || 0} 笔 / ${money(suggestions?.amount)}`"
          :description="suggestions?.note || '建议值仅作汇总参考；确认科目与金额后到总账凭证逐张录入，本页不会自动写账。'"
        />
        <a-table
          :data-source="suggestions?.items || []"
          :columns="suggestColumns"
          row-key="rowKey"
          size="small"
          :pagination="false"
          :scroll="{ x: 780 }"
          :expanded-row-render="suggestExpandedRow"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'confidence'">
              <a-progress :percent="Math.round(Number(record.confidence || 0) * 100)" size="small" />
            </template>
          </template>
        </a-table>
        <a-empty v-if="!suggestions?.items.length" description="当前期间没有待生成凭证的报销" />
      </a-spin>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, h } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import {
  VOUCHER_SOURCE_NAMES,
  VOUCHER_STATUS_NAMES,
  financeGroupApi,
  type FgEntity,
  type GlVoucher,
  type VoucherSuggestionResult,
} from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const canGenerate = computed(() => auth.hasPerm('finance:voucher:generate'))
const canExport = computed(() => auth.hasPerm('finance:voucher:export'))

const loading = ref(false)
const items = ref<GlVoucher[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const filters = reactive<{ period?: dayjs.Dayjs; sourceType?: string; status?: string; entityCode?: string; keyword?: string }>({})
const entities = ref<FgEntity[]>([])
const summary = ref<{ total: number; totalDebit: number; bySource: Record<string, { count: number; amount: number }>; byStatus: Record<string, number> } | null>(null)
const exporting = ref(false)

const detailOpen = ref(false)
const detailLoading = ref(false)
const detail = ref<GlVoucher | null>(null)

const suggestOpen = ref(false)
const suggestLoading = ref(false)
const suggesting = ref(false)
const suggestions = ref<VoucherSuggestionResult | null>(null)

const columns = [
  { title: '凭证号', key: 'voucherNo', width: 220, fixed: 'left' as const },
  { title: '日期', key: 'date', width: 110 },
  { title: '主体', dataIndex: 'entityCode', width: 80 },
  { title: '摘要', dataIndex: 'remark', ellipsis: true },
  { title: '金额', key: 'amount', width: 160, align: 'right' as const },
  { title: '来源', key: 'source', width: 110 },
  { title: '状态', key: 'status', width: 110 },
  { title: '金蝶', key: 'kingdee', width: 180 },
  { title: '操作', key: 'action', width: 70, fixed: 'right' as const },
]
const entryColumns = [
  { title: '行号', dataIndex: 'lineNo', width: 60 },
  { title: '摘要', dataIndex: 'summary' },
  { title: '科目', dataIndex: 'accountCode', width: 110 },
  { title: '科目名称', dataIndex: 'accountName', width: 150 },
  { title: '辅助核算', key: 'aux', width: 180 },
  { title: '借方', key: 'debit', width: 120, align: 'right' as const },
  { title: '贷方', key: 'credit', width: 120, align: 'right' as const },
]
const suggestColumns = [
  { title: '主体', dataIndex: 'entityCode', width: 80 },
  { title: '科目', key: 'account', width: 220, customRender: ({ record }: any) => `${record.accountCode} ${record.accountName}` },
  { title: '笔数', dataIndex: 'count', width: 70, align: 'right' as const },
  { title: '金额', key: 'amount', width: 130, align: 'right' as const },
  { title: '平均置信', key: 'confidence', width: 140 },
]

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function day(v: string | null | undefined) {
  return v ? dayjs(v).format('YYYY-MM-DD') : '—'
}
function statusColor(status: string) {
  return status === 'EXPORTED' ? 'green' : status === 'FAILED' ? 'red' : status === 'CONFIRMED' ? 'blue' : 'default'
}
function auxText(value: any) {
  if (!value || typeof value !== 'object') return '—'
  if (typeof value.text === 'string') return value.text
  const parts = Object.entries(value).filter(([, v]) => String(v ?? '').trim()).map(([k, v]) => `${k}=${v}`)
  return parts.length ? parts.join(' / ') : '—'
}
function go(path: string) {
  router.push(path)
}

async function loadAll() {
  await Promise.all([loadSummary(), loadList()])
}
async function loadSummary() {
  summary.value = await financeGroupApi.glSummary()
}
async function loadList() {
  loading.value = true
  try {
    const res = await financeGroupApi.glVouchers({
      page: page.value,
      pageSize: pageSize.value,
      period: filters.period?.format('YYYY-MM'),
      sourceType: filters.sourceType,
      status: filters.status,
      entityCode: filters.entityCode,
      keyword: filters.keyword,
    })
    items.value = res.items
    total.value = res.total
  } finally {
    loading.value = false
  }
}
function search() {
  page.value = 1
  loadList()
}
function onPageChange(p: number, ps: number) {
  page.value = p
  pageSize.value = ps
  loadList()
}

async function openDetail(id: string) {
  detailOpen.value = true
  detail.value = null
  detailLoading.value = true
  try {
    detail.value = await financeGroupApi.glVoucherDetail(id)
  } finally {
    detailLoading.value = false
  }
}

async function openSuggestions() {
  suggesting.value = true
  suggestOpen.value = true
  suggestLoading.value = true
  try {
    suggestions.value = await financeGroupApi.glSuggestions({
      period: filters.period?.format('YYYY-MM'),
      entityCode: filters.entityCode,
    })
    suggestions.value.items = suggestions.value.items.map((item, index) => ({ ...item, rowKey: `${item.entityCode}-${item.accountCode}-${index}` })) as any
  } finally {
    suggesting.value = false
    suggestLoading.value = false
  }
}
function suggestExpandedRow(record: any) {
  return h(
    'div',
    { class: 'suggest-samples' },
    record.samples.map((sample: any) =>
      h('div', { key: sample.id, class: 'sample-line' }, `${sample.sourceNo} · ${sample.item} · ${money(sample.amount)}`),
    ),
  )
}

async function exportExcel() {
  exporting.value = true
  try {
    const res = await financeGroupApi.exportGlVouchers({
      period: filters.period?.format('YYYY-MM'),
      entityCode: filters.entityCode,
      sourceType: filters.sourceType,
      status: filters.status,
    })
    const binary = atob(res.base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = res.fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    message.success(`已导出 ${res.count} 张凭证，Excel 仅供参考，不代表已写入金蝶`)
  } finally {
    exporting.value = false
  }
}

onMounted(async () => {
  entities.value = await financeGroupApi.entities().catch(() => [])
  await loadAll()
})
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.stat-row { margin-bottom: 16px; }
.stat-card { height: 100%; border-top: 3px solid #e3d2bd; }
.stat-card.primary { border-top-color: #6b463c; }
.stat-label { color: #8c7a68; font-size: 13px; }
.stat-value { font-size: 22px; font-weight: 700; color: #4b3621; margin-top: 6px; }
.stat-hint { color: #a99a8b; font-size: 12px; margin-top: 6px; }
.muted { color: #9a8a78; font-size: 12px; }
.error { color: #b03a2e; font-size: 12px; max-width: 180px; }
.warn { color: #c47b27; font-size: 12px; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sample-line { color: #5d4a38; font-size: 12px; line-height: 1.8; }
</style>