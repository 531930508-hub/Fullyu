<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">导入中心</h2>
        <div class="subtle">Excel 上传、批次追溯、异常与待确认口径，一份文件只存解析结果与哈希</div>
      </div>
      <a-space wrap>
        <a-button @click="router.push('/finance/group/intercompany')">公司间往来</a-button>
        <a-button @click="router.push('/finance/group/vouchers')">凭证中心</a-button>
        <a-button v-if="canMatch" :loading="suggesting" @click="runSuggest">生成勾稽建议</a-button>
        <a-button @click="loadAll">刷新</a-button>
      </a-space>
    </div>

    <input ref="fileInput" type="file" accept=".xlsx" style="display: none" @change="onFileChange" />

    <a-row :gutter="[16, 16]">
      <a-col v-for="d in datasetCards" :key="d.dataset" :xs="24" :md="12" :xl="6">
        <a-card size="small" class="dataset-card">
          <div class="dataset-head">
            <div>
              <div class="dataset-title">{{ DATASET_NAMES[d.dataset] }}</div>
              <div class="muted">{{ DATASET_HINTS[d.dataset] }}</div>
            </div>
            <a-tag v-if="d.latest" :color="statusColor(d.latest.status)">{{ statusText(d.latest.status) }}</a-tag>
            <a-tag v-else>未导入</a-tag>
          </div>
          <div v-if="d.latest" class="dataset-meta">
            <div>{{ d.latest.rowsImported }} / {{ d.latest.rowsTotal }} 行 · {{ d.latest.fileName }}</div>
            <div class="muted">{{ dt(d.latest.importedAt) }} · {{ d.latest.importedBy }}</div>
            <div v-if="d.latest.rowsError" class="error">解析异常 {{ d.latest.rowsError }} 行</div>
          </div>
          <div v-else class="dataset-meta muted">尚未导入数据</div>
          <div class="dataset-actions">
            <template v-if="d.dataset === 'MONTHLY_DETAIL'">
              <a-button v-if="canImport" size="small" type="primary" ghost :loading="uploading === d.dataset" @click="openMonthlyImport">
                导入账单
              </a-button>
            </template>
            <template v-else-if="d.dataset === 'R09_VOUCHER'">
              <a-button v-if="canImport" size="small" type="primary" ghost :loading="uploading === d.dataset" @click="pickFile(d.dataset)">
                导入正式凭证
              </a-button>
              <a-button v-if="canImport" size="small" type="link" @click="pickFile(d.dataset)">整本重导</a-button>
            </template>
            <template v-else>
              <a-button v-if="canImport" size="small" type="primary" ghost :loading="uploading === d.dataset" @click="pickFile(d.dataset)">
                上传 Excel
              </a-button>
              <a-button v-if="canImport" size="small" type="link" @click="pickFile(d.dataset)">重新导入</a-button>
            </template>
          </div>
        </a-card>
      </a-col>
    </a-row>

    <a-card title="导入批次" size="small" style="margin-top: 16px">
      <a-table :data-source="batches" :columns="batchColumns" row-key="id" size="small" :loading="batchLoading" :pagination="{ pageSize: 8 }">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'dataset'">{{ DATASET_NAMES[record.dataset] || record.dataset }}</template>
          <template v-else-if="column.key === 'rows'">
            {{ record.rowsImported }} / {{ record.rowsTotal }}
            <a-tag v-if="record.rowsError" color="red" style="margin-left: 6px">{{ record.rowsError }} 异常</a-tag>
          </template>
          <template v-else-if="column.key === 'amount'">{{ money(record.amountTotal) }}</template>
          <template v-else-if="column.key === 'status'">
            <a-tag :color="statusColor(record.status)">{{ statusText(record.status) }}</a-tag>
          </template>
          <template v-else-if="column.key === 'time'">{{ dt(record.importedAt) }}</template>
        </template>
      </a-table>
    </a-card>

    <a-card size="small" style="margin-top: 16px">
      <template #title>
        <a-space>
          <span>异常与待确认口径</span>
          <a-tag color="orange">{{ exceptionSummary.open }} 条待处理</a-tag>
          <span class="muted">涉及金额 {{ money(exceptionSummary.openAmount) }}</span>
        </a-space>
      </template>
      <template #extra>
        <a-button size="small" @click="router.push('/finance/group/exceptions')">进入异常台账</a-button>
      </template>
      <a-space wrap style="margin-bottom: 12px">
        <a-select v-model:value="exceptionStatus" style="width: 130px" @change="loadExceptions">
          <a-select-option value="OPEN">待处理</a-select-option>
          <a-select-option value="CLOSED">已关闭</a-select-option>
        </a-select>
      </a-space>
      <a-table :data-source="exceptions" :columns="exceptionColumns" row-key="id" size="small" :loading="exceptionLoading" :pagination="{ pageSize: 8 }">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'amount'">{{ record.amount == null ? '—' : money(record.amount) }}</template>
          <template v-else-if="column.key === 'status'">
            <a-tag :color="record.status === 'OPEN' ? 'orange' : 'green'">{{ record.status === 'OPEN' ? '待处理' : '已关闭' }}</a-tag>
          </template>
          <template v-else-if="column.key === 'action'">
            <a @click="goException(record)">{{ record.status === 'OPEN' ? '处理' : '查看' }}</a>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-modal
      v-model:open="monthlyImport.open"
      title="导入月结账单明细"
      :confirm-loading="monthlyImport.loading"
      ok-text="选择文件并导入"
      @ok="submitMonthlyImport"
    >
      <a-form layout="vertical">
        <a-form-item label="供应商" required>
          <a-select
            v-model:value="monthlyImport.supplierId"
            show-search
            :filter-option="filterSupplier"
            :options="supplierOptions"
            placeholder="选择月结供应商"
          />
        </a-form-item>
        <a-form-item label="账期" required>
          <a-date-picker v-model:value="monthlyImport.period" picker="month" style="width: 100%" />
        </a-form-item>
        <a-form-item label="业务线">
          <a-select v-model:value="monthlyImport.businessLine" allow-clear placeholder="月结大供应商建议按业务线分开导入" style="width: 100%">
            <a-select-option v-for="line in MONTHLY_BUSINESS_LINES" :key="line" :value="line">{{ line }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="入账主体">
          <a-select v-model:value="monthlyImport.entityCode" allow-clear :options="entityOptions" placeholder="可选，账单里没有主体列时按此归档" style="width: 100%" />
        </a-form-item>
        <div class="muted">同一供应商同一账期可重复导入不同业务线的账单，系统按明细行去重。</div>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import {
  DATASET_HINTS,
  DATASET_NAMES,
  MONTHLY_BUSINESS_LINES,
  financeGroupApi,
  type DatasetStatus,
  type FgEntity,
  type FgException,
  type FgSupplier,
  type ImportBatch,
} from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const canImport = computed(() => auth.hasPerm('finance:group:import'))
const canMatch = computed(() => auth.hasPerm('finance:group:match'))

const datasets = ref<DatasetStatus[]>([])
const batches = ref<ImportBatch[]>([])
const batchLoading = ref(false)
const exceptions = ref<FgException[]>([])
const exceptionLoading = ref(false)
const exceptionSummary = ref<{ open: number; openAmount: number; byStatus: any[]; byCategory: any[] }>({ open: 0, openAmount: 0, byStatus: [], byCategory: [] })
const exceptionStatus = ref('OPEN')
const uploading = ref('')
const suggesting = ref(false)
const fileInput = ref<HTMLInputElement>()
const pendingDataset = ref('')
const pendingMeta = ref<Record<string, string> | undefined>()
const suppliers = ref<FgSupplier[]>([])
const entities = ref<FgEntity[]>([])
const monthlyImport = reactive<{
  open: boolean
  loading: boolean
  supplierId?: string
  period: dayjs.Dayjs
  businessLine?: string
  entityCode?: string
}>({ open: false, loading: false, period: dayjs() })
const supplierOptions = computed(() => suppliers.value.map((s) => ({ value: s.id, label: s.name })))
const entityOptions = computed(() => entities.value.map((e) => ({ value: e.code, label: `${e.code} ${e.name}` })))

const DATASET_ORDER = [
  'BANK',
  'REIMBURSEMENT',
  'MAIN_LEDGER',
  'REIMB_PAYMENT',
  'INVOICE_INPUT',
  'INVOICE_OUTPUT',
  'MONTHLY_DETAIL',
  'INTERNAL_TRANSFER',
  'R09_VOUCHER',
  'COA',
  'EXCEPTION',
]

const datasetCards = computed(() => {
  const map = new Map(datasets.value.map((d) => [d.dataset, d]))
  return DATASET_ORDER.map((dataset) => map.get(dataset) || { dataset, latest: null })
})

const batchColumns = [
  { title: '数据集', key: 'dataset', width: 150 },
  { title: '文件', dataIndex: 'fileName', ellipsis: true },
  { title: '行数', key: 'rows', width: 160 },
  { title: '金额', key: 'amount', width: 140, align: 'right' as const },
  { title: '状态', key: 'status', width: 100 },
  { title: '导入时间', key: 'time', width: 160 },
]
const exceptionColumns = [
  { title: '编号', dataIndex: 'code', width: 130 },
  { title: '分类', dataIndex: 'category', width: 100 },
  { title: '事实', dataIndex: 'fact', ellipsis: true },
  { title: '金额', key: 'amount', width: 130, align: 'right' as const },
  { title: '负责人', dataIndex: 'owner', width: 90 },
  { title: '状态', key: 'status', width: 90 },
  { title: '处理', key: 'action', width: 100 },
]

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function dt(v: string | null | undefined) {
  return v ? dayjs(v).format('YYYY-MM-DD HH:mm') : '—'
}
function statusColor(status: string) {
  return status === 'IMPORTED' ? 'green' : status === 'PARTIAL' ? 'orange' : status === 'FAILED' ? 'red' : 'blue'
}
function statusText(status: string) {
  return status === 'IMPORTED' ? '成功' : status === 'PARTIAL' ? '部分成功' : status === 'FAILED' ? '失败' : '处理中'
}

async function loadAll() {
  await Promise.all([loadDatasets(), loadBatches(), loadExceptions(), loadExceptionSummary()])
}
async function loadDatasets() {
  datasets.value = await financeGroupApi.datasets()
}
async function loadBatches() {
  batchLoading.value = true
  try {
    const res = await financeGroupApi.batches({ pageSize: 60 })
    batches.value = res.items
  } finally {
    batchLoading.value = false
  }
}
async function loadExceptions() {
  exceptionLoading.value = true
  try {
    const res = await financeGroupApi.exceptions({ status: exceptionStatus.value, pageSize: 50 })
    exceptions.value = res.items
  } finally {
    exceptionLoading.value = false
  }
}
async function loadExceptionSummary() {
  exceptionSummary.value = await financeGroupApi.exceptionSummary()
}

function pickFile(dataset: string) {
  pendingDataset.value = dataset
  pendingMeta.value = undefined
  fileInput.value?.click()
}

function openMonthlyImport() {
  monthlyImport.open = true
  monthlyImport.loading = false
  monthlyImport.supplierId = undefined
  monthlyImport.period = dayjs()
  monthlyImport.businessLine = undefined
  monthlyImport.entityCode = undefined
}

function submitMonthlyImport() {
  if (!monthlyImport.supplierId || !monthlyImport.period) {
    message.warning('请选择供应商和账期')
    return
  }
  monthlyImport.loading = true
  pendingDataset.value = 'MONTHLY_DETAIL'
  pendingMeta.value = {
    supplierId: monthlyImport.supplierId,
    period: monthlyImport.period.format('YYYY-MM'),
    ...(monthlyImport.businessLine ? { businessLine: monthlyImport.businessLine } : {}),
    ...(monthlyImport.entityCode ? { entityCode: monthlyImport.entityCode } : {}),
  }
  fileInput.value?.click()
}

function filterSupplier(input: string, option: any) {
  return String(option.label || '').toLowerCase().includes(input.toLowerCase())
}

function goException(row: FgException) {
  router.push({ path: '/finance/group/exceptions', query: { id: row.id } })
}

async function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) {
    monthlyImport.loading = false
    return
  }
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    message.warning('目前只接受 .xlsx 文件')
    monthlyImport.loading = false
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    message.warning('文件超过 10MB，请先拆分')
    monthlyImport.loading = false
    return
  }
  const dataset = pendingDataset.value
  const meta = pendingMeta.value
  uploading.value = dataset
  try {
    const base64 = await fileToBase64(file)
    const result = await financeGroupApi.importExcel(dataset, file.name, base64, meta)
    if (result.duplicate) {
      message.info(`该文件已导入过：${result.fileName}，本次跳过`)
    } else {
      message.success(`导入完成：${result.rowsImported} 行成功，${result.rowsError} 行异常`)
    }
    if (dataset === 'MONTHLY_DETAIL') monthlyImport.open = false
    await loadAll()
  } finally {
    uploading.value = ''
    monthlyImport.loading = false
    pendingMeta.value = undefined
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const bytes = new Uint8Array(reader.result as ArrayBuffer)
      let binary = ''
      const chunk = 0x8000
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
      }
      resolve(btoa(binary))
    }
    reader.onerror = reject
    reader.readAsArrayBuffer(file)
  })
}

async function runSuggest() {
  suggesting.value = true
  try {
    const results = await financeGroupApi.autoSuggest({ limit: 50 })
    const created = results.reduce((s, r: any) => s + (r.created || 0), 0)
    message.success(`已生成 ${created} 组勾稽建议，请到报销/流水页面确认`)
  } finally {
    suggesting.value = false
  }
}

onMounted(async () => {
  const [supplierRows, entityRows] = await Promise.all([financeGroupApi.metaSuppliers('', 200), financeGroupApi.entities()])
  suppliers.value = supplierRows
  entities.value = entityRows
  await loadAll()
})
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.muted { color: #9a8a78; font-size: 12px; }
.dataset-card { height: 100%; display: flex; flex-direction: column; }
.dataset-head { display: flex; justify-content: space-between; gap: 8px; align-items: flex-start; }
.dataset-title { font-size: 15px; font-weight: 600; color: #4b3621; }
.dataset-meta { margin-top: 10px; font-size: 12px; color: #5d4a38; min-height: 52px; }
.dataset-meta .error { color: #b03a2e; margin-top: 4px; }
.dataset-actions { margin-top: 8px; display: flex; justify-content: space-between; }
</style>
