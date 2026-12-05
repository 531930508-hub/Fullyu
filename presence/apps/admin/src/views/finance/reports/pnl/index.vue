<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">门店月度P&L</h2>
        <div class="subtle">管理口径与轻疗待确认实收并列；工资、房租、折旧缺失时经营利润显示待补</div>
      </div>
      <a-space wrap>
        <a-tag v-if="data" color="blue">{{ data.period.label }}</a-tag>
        <a-button :loading="loading" @click="load">刷新</a-button>
        <a-button v-perm="'finance:report:export'" :loading="exporting" @click="onExport">导出 Excel</a-button>
      </a-space>
    </div>

    <ReportPeriodFilter @change="onFilterChange" />

    <a-alert
      v-if="data?.restricted"
      type="info"
      show-icon
      style="margin-bottom: 16px"
      message="当前账号没有利润与成本明细权限（finance:report:profit），金额与科目字段已隐藏"
    />

    <a-spin :spinning="loading">
      <a-card size="small">
        <template #title>
          <a-space wrap>
            <span>{{ data?.scopeKey === 'GROUP' || !data ? '集团全部主体' : data.scopeKey }} 管理损益</span>
            <a-tag color="default">{{ data?.period.months.join(' + ') || '—' }}</a-tag>
          </a-space>
        </template>
        <template #extra>
          <a-space wrap>
            <a-checkbox v-model:checked="showActual">实际</a-checkbox>
            <a-checkbox v-model:checked="showAllocated">管理分摊</a-checkbox>
            <a-checkbox v-model:checked="showPending">待确认</a-checkbox>
          </a-space>
        </template>
        <PnlMatrix
          :lines="data?.data.lines || []"
          :show-actual="showActual"
          :show-allocated="showAllocated"
          :show-pending="showPending"
          @drill="openDrill"
        />
        <div class="muted" style="margin-top: 8px">
          点击有金额的行下钻到明细；灰色「待补」表示关键数据缺失，不等于 0。
        </div>
      </a-card>

      <a-row :gutter="[16, 16]" style="margin-top: 16px">
        <a-col :xs="24" :xl="10">
          <a-card size="small" title="轻疗实收（待确认收入）">
            <a-descriptions :column="2" size="small" bordered>
              <a-descriptions-item label="实收金额">{{ money(data?.data.pending.receipts ?? 0) }}</a-descriptions-item>
              <a-descriptions-item label="订单数">{{ data?.data.pending.orders ?? 0 }}</a-descriptions-item>
            </a-descriptions>
            <div class="muted" style="margin-top: 8px">
              履约确认前只列待确认收入，不并入营业收入；缺失不按 0 计。
            </div>
            <a-table
              :data-source="data?.data.pending.byChannel || []"
              :columns="channelColumns"
              row-key="channel"
              size="small"
              :pagination="false"
              style="margin-top: 12px"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'netAmount'">{{ money(record.netAmount) }}</template>
              </template>
            </a-table>
          </a-card>
        </a-col>

        <a-col :xs="24" :xl="14">
          <a-card size="small" title="数据缺口（阻塞 / 缺失 / 警告）">
            <ReportGapTable :gaps="data?.gaps || []" :loading="loading" @drill="onGapDrill" />
          </a-card>
        </a-col>
      </a-row>

      <a-collapse v-if="legacy" style="margin-top: 16px">
        <a-collapse-panel key="legacy" header="旧表对照（只读，不参与计算）">
          <a-descriptions :column="2" size="small" bordered>
            <a-descriptions-item label="旧表收入">{{ money(legacy.old) }}</a-descriptions-item>
            <a-descriptions-item label="当前待确认实收">{{ money(legacy.pending) }}</a-descriptions-item>
            <a-descriptions-item label="当前已确认收入">{{ money(legacy.recognized) }}</a-descriptions-item>
            <a-descriptions-item label="差异（旧表 - 待确认实收）">
              <span :class="legacy.difference === 0 ? '' : 'red'">{{ money(legacy.difference) }}</span>
            </a-descriptions-item>
          </a-descriptions>
          <div class="muted" style="margin-top: 8px">
            差异原因：旧表为含税/渠道估算口径，当前轻疗实收尚未确认收入；差异进入桥接，不强制调平。
            旧表数值只读展示，不进入报表计算。
          </div>
        </a-collapse-panel>
      </a-collapse>
    </a-spin>

    <a-drawer v-model:open="drawerOpen" :title="drawerTitle" :width="1150" destroy-on-close>
      <a-alert
        v-if="detail?.restricted"
        type="info"
        show-icon
        style="margin-bottom: 12px"
        message="当前账号无利润与成本明细权限，科目与金额字段已隐藏"
      />
      <a-table
        :data-source="detailRows"
        :columns="detailColumns"
        row-key="_key"
        size="small"
        :loading="detailLoading"
        :pagination="{ current: detailPage, pageSize: detailPageSize, total: detail?.total || 0, showSizeChanger: false }"
        :scroll="{ x: 1400 }"
        @change="onDetailTableChange"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'sourceType'">
            <a-tag :color="SOURCE_COLORS[record.sourceType] || 'default'">
              {{ SOURCE_NAMES[record.sourceType] || record.sourceType }}
            </a-tag>
          </template>
          <template v-else-if="column.key === 'date'">{{ record.date ? day(record.date) : '—' }}</template>
          <template v-else-if="column.key === 'account'">{{ record.accountCode }} {{ record.accountName }}</template>
          <template v-else-if="column.key === 'debit'">{{ money(record.debit ?? 0) }}</template>
          <template v-else-if="column.key === 'credit'">{{ money(record.credit ?? 0) }}</template>
          <template v-else-if="column.key === 'reportAmount'">
            <b :class="(record.reportAmount ?? 0) < 0 ? 'red' : ''">{{ money(record.reportAmount ?? 0) }}</b>
          </template>
          <template v-else-if="column.key === 'summary'">{{ record.summary || '—' }}</template>
          <template v-else-if="column.key === 'sourceFile'">{{ record.sourceFile || '—' }}</template>
          <template v-else-if="column.key === 'importBatchId'">{{ record.importBatchId || '—' }}</template>
        </template>
      </a-table>
      <a-empty v-if="detail && !detail.items.length" description="该行本期没有明细" />
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { message, Modal } from 'ant-design-vue'
import {
  financeReportingApi,
  type PnlDetailResponse,
  type PnlLine,
  type ReportGap,
  type ReportQuery,
} from '@/api/finance-reporting'
import ReportPeriodFilter from '../components/ReportPeriodFilter.vue'
import ReportGapTable from '../components/ReportGapTable.vue'
import PnlMatrix from '../components/PnlMatrix.vue'

const router = useRouter()
const loading = ref(false)
const exporting = ref(false)
const data = ref<Awaited<ReturnType<typeof financeReportingApi.pnl>> | null>(null)
const query = ref<ReportQuery>({})

const showActual = ref(true)
const showAllocated = ref(true)
const showPending = ref(false)

const drawerOpen = ref(false)
const detailLoading = ref(false)
const detail = ref<PnlDetailResponse | null>(null)
const detailLine = ref<PnlLine | null>(null)
const detailPage = ref(1)
const detailPageSize = 50

const SOURCE_NAMES: Record<string, string> = {
  VOUCHER: '正式凭证',
  REIMBURSEMENT: '报销',
  QINGLIAO_LABOR: '劳务分摊',
}
const SOURCE_COLORS: Record<string, string> = {
  VOUCHER: 'blue',
  REIMBURSEMENT: 'orange',
  QINGLIAO_LABOR: 'purple',
}

const LEGACY_REVENUE: Record<string, number> = {
  '2026-01': 182090.08,
  '2026-09': 205189.56,
}

const channelColumns = [
  { title: '渠道', key: 'channel', dataIndex: 'channel' },
  { title: '实收', key: 'netAmount', width: 140, align: 'right' as const },
  { title: '订单数', key: 'orderCount', dataIndex: 'orderCount', width: 90, align: 'right' as const },
]

const legacy = computed(() => {
  const period = data.value?.period.value
  const entity = data.value?.data.entityCode
  if (!period || entity !== 'FU') return null
  if (query.value.storeName && query.value.storeName !== '来福士店') return null
  const old = LEGACY_REVENUE[period]
  if (old == null) return null
  const recognized = data.value?.data.lines.find((line) => line.key === 'REVENUE')?.actual.amount ?? 0
  const pending = data.value?.data.pending.receipts ?? 0
  return {
    old,
    pending,
    recognized,
    difference: Math.round((old - pending) * 100) / 100,
  }
})

const detailRows = computed(() =>
  (detail.value?.items || []).map((item, index) => ({ ...item, _key: `${detail.value?.page || 1}-${index}` })),
)

const detailColumns = computed(() => {
  const restricted = detail.value?.restricted
  const columns: Array<Record<string, unknown>> = [
    { title: '来源类型', key: 'sourceType', width: 100 },
    { title: '单据号', key: 'documentNo', dataIndex: 'documentNo', width: 160 },
    { title: '日期', key: 'date', width: 110 },
    { title: '主体', key: 'entityCode', dataIndex: 'entityCode', width: 80 },
    { title: '门店', key: 'storeName', dataIndex: 'storeName', width: 120 },
  ]
  if (!restricted) columns.push({ title: '科目', key: 'account', width: 200 })
  columns.push({ title: '摘要', key: 'summary', width: 240 })
  if (!restricted) {
    columns.push(
      { title: '借方', key: 'debit', width: 120, align: 'right' },
      { title: '贷方', key: 'credit', width: 120, align: 'right' },
      { title: '报表金额', key: 'reportAmount', width: 130, align: 'right' },
    )
  }
  columns.push(
    { title: '来源文件', key: 'sourceFile', width: 200 },
    { title: '批次', key: 'importBatchId', width: 150 },
  )
  return columns
})

const drawerTitle = computed(() => `${detailLine.value?.label || ''} 构成明细（共 ${detail.value?.total ?? 0} 行）`)

onMounted(load)

async function load() {
  loading.value = true
  try {
    data.value = await financeReportingApi.pnl({
      period: query.value.period,
      entityCode: query.value.entityCode,
    })
  } finally {
    loading.value = false
  }
}

function onFilterChange(next: ReportQuery) {
  query.value = next
  load()
}

function onGapDrill(gap: ReportGap) {
  router.push({
    path: '/finance/reports/data-quality',
    query: { gap: gap.key, period: data.value?.period.value },
  })
}

async function openDrill(line: PnlLine) {
  detailLine.value = line
  detailPage.value = 1
  drawerOpen.value = true
  await loadDetail()
}

async function loadDetail() {
  if (!detailLine.value || !data.value) return
  detailLoading.value = true
  try {
    detail.value = await financeReportingApi.pnlDetail({
      period: data.value.period.value,
      entityCode: data.value.data.entityCode || undefined,
      lineKey: detailLine.value.key,
      page: detailPage.value,
      pageSize: detailPageSize,
    })
  } finally {
    detailLoading.value = false
  }
}

function onDetailTableChange(pagination: { current?: number }) {
  detailPage.value = pagination.current || 1
  loadDetail()
}

function onExport() {
  if (!data.value) return
  const payload = data.value
  const gaps = payload.gaps.filter((gap) => gap.status !== 'OK')
  Modal.confirm({
    title: `导出 ${payload.period.label} 管理 P&L`,
    content: h('div', { style: 'line-height: 1.9' }, [
      h('div', `期间：${payload.period.label}（${payload.period.months.join('、')}）`),
      h('div', `范围：${payload.scopeKey === 'GROUP' ? '集团全部主体' : payload.scopeKey}`),
      h('div', '口径：管理口径（实际层 + 管理分摊层），轻疗实收仅列待确认'),
      h('div', `缺失项：${gaps.length} 项，导出文件「数据缺口」页会逐项列出`),
      h('div', '导出将生成报表快照并记录文件哈希。'),
    ]),
    okText: '确认导出',
    cancelText: '取消',
    onOk: doExport,
  })
}

async function doExport() {
  if (!data.value) return
  exporting.value = true
  try {
    const result = await financeReportingApi.export({
      reportType: 'PNL',
      period: data.value.period.value,
      scopeKey: data.value.scopeKey,
      entityCode: data.value.data.entityCode || undefined,
    })
    downloadBase64(result.base64, result.fileName)
    message.success(`已导出 ${result.fileName}（${result.rowCount} 行）`)
  } finally {
    exporting.value = false
  }
}

function downloadBase64(base64: string, fileName: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

function money(value: number) {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function day(value: string) {
  return dayjs(value).format('YYYY-MM-DD')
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
.red {
  color: #b03a2e;
}
</style>