<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">总账凭证</h2>
        <div class="subtle">按金蝶主体与科目录入手工凭证，确认后推送金蝶；推送前自动留快照</div>
      </div>
      <a-space>
        <a-button v-if="canGenerate" type="primary" @click="openCreate">新建凭证</a-button>
        <a-button @click="loadAll">刷新</a-button>
      </a-space>
    </div>

    <a-card>
      <a-space wrap style="margin-bottom: 16px">
        <a-date-picker v-model:value="filters.period" picker="month" allow-clear @change="search" />
        <a-select v-model:value="filters.status" allow-clear placeholder="凭证状态" style="width: 130px" @change="search">
          <a-select-option value="DRAFT">暂存</a-select-option>
          <a-select-option value="CONFIRMED">已确认</a-select-option>
          <a-select-option value="EXPORTED">已推送金蝶</a-select-option>
          <a-select-option value="FAILED">推送失败</a-select-option>
        </a-select>
        <a-select v-model:value="filters.entityCode" allow-clear placeholder="主体" style="width: 150px" @change="search">
          <a-select-option v-for="e in entities" :key="e.code" :value="e.code">{{ e.code }} {{ e.name }}</a-select-option>
        </a-select>
        <a-input-search v-model:value="filters.keyword" placeholder="凭证号 / 摘要 / 金蝶号" style="width: 240px" allow-clear @search="search" />
      </a-space>
      <a-table
        :data-source="items"
        :columns="columns"
        row-key="id"
        size="small"
        :loading="loading"
        :scroll="{ x: 1180 }"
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
            <a-tag>{{ record.sourceType === 'EXCEPTION' ? '异常处置' : '手工' }}</a-tag>
          </template>
          <template v-else-if="column.key === 'status'">
            <a-tag :color="statusColor(record.status)">{{ VOUCHER_STATUS_NAMES[record.status] }}</a-tag>
          </template>
          <template v-else-if="column.key === 'kingdee'">
            <div>{{ record.kingdeeVoucherNo || '—' }}</div>
            <div v-if="record.exportError" class="error ellipsis">{{ record.exportError }}</div>
          </template>
          <template v-else-if="column.key === 'action'">
            <a @click="openDetail(record.id)">详情</a>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-drawer v-model:open="detailOpen" title="凭证详情" :width="860" destroy-on-close>
      <a-spin :spinning="detailLoading">
        <template v-if="detail">
          <a-space direction="vertical" style="width: 100%">
            <a-alert v-if="detail.exportError" type="error" show-icon :message="`推送失败：${detail.exportError}`" />
            <a-descriptions :column="3" size="small" bordered>
              <a-descriptions-item label="凭证号">{{ detail.voucherNo }}</a-descriptions-item>
              <a-descriptions-item label="日期">{{ day(detail.voucherDate) }}</a-descriptions-item>
              <a-descriptions-item label="状态">
                <a-tag :color="statusColor(detail.status)">{{ VOUCHER_STATUS_NAMES[detail.status] }}</a-tag>
              </a-descriptions-item>
              <a-descriptions-item label="主体">{{ detail.entityCode }}</a-descriptions-item>
              <a-descriptions-item label="账簿">{{ detail.bookCode }}</a-descriptions-item>
              <a-descriptions-item label="凭证字">{{ detail.voucherWord }}</a-descriptions-item>
              <a-descriptions-item label="币别">{{ detail.currency }}</a-descriptions-item>
              <a-descriptions-item label="汇率">{{ detail.exchangeRate }}</a-descriptions-item>
              <a-descriptions-item label="来源">{{ detail.sourceType === 'EXCEPTION' ? '异常处置' : '手工' }}</a-descriptions-item>
              <a-descriptions-item label="摘要" :span="3">{{ detail.remark || '—' }}</a-descriptions-item>
              <a-descriptions-item v-if="detail.kingdeeVoucherNo" label="金蝶凭证号" :span="3">{{ detail.kingdeeVoucherNo }}</a-descriptions-item>
            </a-descriptions>
            <a-table :data-source="detail.entries" :columns="entryColumns" row-key="lineNo" size="small" :pagination="false">
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'debit'">{{ record.debit ? money(record.debit) : '—' }}</template>
                <template v-else-if="column.key === 'credit'">{{ record.credit ? money(record.credit) : '—' }}</template>
                <template v-else-if="column.key === 'aux'">{{ auxText(record.auxJson) }}</template>
              </template>
            </a-table>
            <div class="muted">贷方合计 {{ money(detail.totalCredit) }} · 借方合计 {{ money(detail.totalDebit) }}</div>
            <a-space>
              <a-button v-if="detail.status === 'DRAFT' && canGenerate" @click="openEdit(detail)">编辑</a-button>
              <a-button v-if="detail.status === 'DRAFT' && canConfirm" type="primary" :loading="acting" @click="confirmVoucher(detail)">确认</a-button>
              <a-button v-if="(detail.status === 'CONFIRMED' || detail.status === 'FAILED') && canExport" type="primary" :loading="acting" @click="exportVoucher(detail)">
                {{ detail.status === 'FAILED' ? '重新推送金蝶' : '推送金蝶' }}
              </a-button>
              <a-popconfirm v-if="detail.status === 'DRAFT' && canGenerate" title="删除暂存凭证？" @confirm="removeVoucher(detail)">
                <a-button danger>删除</a-button>
              </a-popconfirm>
            </a-space>
          </a-space>
        </template>
      </a-spin>
    </a-drawer>

    <a-modal v-model:open="formOpen" :title="formId ? '编辑暂存凭证' : '新建手工凭证'" :width="900" :confirm-loading="saving" ok-text="保存暂存" @ok="saveVoucher">
      <a-form layout="vertical">
        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="主体" required>
              <a-select v-model:value="form.entityCode" :options="entityOptions" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="凭证日期" required>
              <a-date-picker v-model:value="form.voucherDate" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="凭证字">
              <a-select v-model:value="form.voucherWord">
                <a-select-option value="记">记</a-select-option>
                <a-select-option value="收">收</a-select-option>
                <a-select-option value="付">付</a-select-option>
                <a-select-option value="转">转</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="金蝶账簿">
              <a-input v-model:value="form.bookCode" placeholder="母默认 fullyu@01；其他主体需配置" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="币别">
              <a-select v-model:value="form.currency">
                <a-select-option value="CNY">CNY 人民币</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="汇率">
              <a-input-number v-model:value="form.exchangeRate" :min="0.000001" :precision="6" style="width: 100%" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="摘要">
          <a-input v-model:value="form.remark" />
        </a-form-item>
        <a-table :data-source="form.lines" :columns="lineColumns" size="small" :pagination="false" row-key="_key">
          <template #bodyCell="{ column, record, index }">
            <template v-if="column.key === 'summary'"><a-input v-model:value="record.summary" size="small" /></template>
            <template v-else-if="column.key === 'accountCode'"><a-input v-model:value="record.accountCode" size="small" placeholder="如 6602.99" /></template>
            <template v-else-if="column.key === 'debit'"><a-input-number v-model:value="record.debit" size="small" :min="0" :precision="2" style="width: 100%" /></template>
            <template v-else-if="column.key === 'credit'"><a-input-number v-model:value="record.credit" size="small" :min="0" :precision="2" style="width: 100%" /></template>
            <template v-else-if="column.key === 'aux'">
              <a-button size="small" type="link" @click="openAux(index)">
                {{ auxCount(record.aux) ? `${auxCount(record.aux)} 项` : '设置' }}
              </a-button>
            </template>
            <template v-else-if="column.key === 'action'">
              <a v-if="form.lines.length > 2" @click="removeLine(index)">删除</a>
            </template>
          </template>
        </a-table>
        <a-space style="margin-top: 8px">
          <a-button size="small" @click="addLine">加一行</a-button>
          <span class="muted">借方 {{ money(lineDebit) }} / 贷方 {{ money(lineCredit) }}</span>
          <a-tag v-if="Math.abs(lineDebit - lineCredit) >= 0.005" color="red">借贷不平</a-tag>
        </a-space>
        <div class="muted" style="margin-top: 8px">科目编码按集团科目表（对齐金蝶预置 0001）填写；暂存保存后可再编辑。</div>
      </a-form>
    </a-modal>

    <a-modal v-model:open="auxOpen" title="辅助核算" ok-text="确定" @ok="saveAux">
      <a-form layout="vertical">
        <a-row :gutter="12">
          <a-col v-for="dim in auxDimensions" :key="dim.key" :span="12">
            <a-form-item :label="dim.label">
              <a-input v-model:value="auxForm[dim.key]" :placeholder="dim.placeholder" />
            </a-form-item>
          </a-col>
        </a-row>
        <div class="muted">按金蝶维度填写编码或名称；不涉及的维度留空。联调后再按账套维度编码统一映射。</div>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import {
  VOUCHER_STATUS_NAMES,
  financeGroupApi,
  type FgEntity,
  type GlVoucher,
} from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const auth = useAuthStore()
const canGenerate = computed(() => auth.hasPerm('finance:voucher:generate'))
const canConfirm = computed(() => auth.hasPerm('finance:voucher:confirm'))
const canExport = computed(() => auth.hasPerm('finance:voucher:export'))

const loading = ref(false)
const items = ref<GlVoucher[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const filters = reactive<{ period?: dayjs.Dayjs; status?: string; entityCode?: string; keyword?: string }>({})
const entities = ref<FgEntity[]>([])

const detailOpen = ref(false)
const detailLoading = ref(false)
const detail = ref<GlVoucher | null>(null)
const acting = ref(false)

const formOpen = ref(false)
const formId = ref<string | null>(null)
const saving = ref(false)
const form = reactive<any>({ voucherWord: '记', currency: 'CNY', exchangeRate: 1, lines: [] })

const auxOpen = ref(false)
const auxIndex = ref<number | null>(null)
const auxForm = reactive<Record<string, string>>({})
const auxDimensions = [
  { key: 'supplier', label: '供应商', placeholder: '供应商编码/名称' },
  { key: 'customer', label: '客户', placeholder: '客户编码/名称' },
  { key: 'employee', label: '员工', placeholder: '员工编码/姓名' },
  { key: 'department', label: '部门', placeholder: '部门编码/名称' },
  { key: 'project', label: '项目', placeholder: '项目编码/名称' },
  { key: 'material', label: '存货', placeholder: '存货编码/名称' },
  { key: 'bankAccount', label: '银行账户', placeholder: '银行账户' },
  { key: 'cashflow', label: '现金流量项目', placeholder: '现金流量项目编码/名称' },
]

const columns = [
  { title: '凭证号', key: 'voucherNo', width: 200, fixed: 'left' as const },
  { title: '日期', key: 'date', width: 110 },
  { title: '主体', dataIndex: 'entityCode', width: 80 },
  { title: '摘要', dataIndex: 'remark', ellipsis: true },
  { title: '金额', key: 'amount', width: 160, align: 'right' as const },
  { title: '来源', key: 'source', width: 90 },
  { title: '状态', key: 'status', width: 110 },
  { title: '金蝶', key: 'kingdee', width: 180 },
  { title: '操作', key: 'action', width: 70, fixed: 'right' as const },
]
const entryColumns = [
  { title: '行号', dataIndex: 'lineNo', width: 60 },
  { title: '摘要', dataIndex: 'summary' },
  { title: '科目', dataIndex: 'accountCode', width: 100 },
  { title: '科目名称', dataIndex: 'accountName', width: 140 },
  { title: '辅助核算', key: 'aux', width: 200 },
  { title: '借方', key: 'debit', width: 120, align: 'right' as const },
  { title: '贷方', key: 'credit', width: 120, align: 'right' as const },
]
const lineColumns = [
  { title: '摘要', key: 'summary' },
  { title: '科目', key: 'accountCode', width: 130 },
  { title: '借方', key: 'debit', width: 110 },
  { title: '贷方', key: 'credit', width: 110 },
  { title: '辅助', key: 'aux', width: 70 },
  { title: '', key: 'action', width: 50 },
]

const entityOptions = computed(() => entities.value.map((e) => ({ value: e.code, label: `${e.code} ${e.name}` })))
const lineDebit = computed(() => form.lines.reduce((s: number, l: any) => s + Number(l.debit || 0), 0))
const lineCredit = computed(() => form.lines.reduce((s: number, l: any) => s + Number(l.credit || 0), 0))

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function day(v: string | null | undefined) {
  return v ? dayjs(v).format('YYYY-MM-DD') : '—'
}
function statusColor(status: string) {
  return status === 'EXPORTED' ? 'green' : status === 'FAILED' ? 'red' : status === 'CONFIRMED' ? 'blue' : 'default'
}

async function loadAll() {
  await loadList()
}
async function loadList() {
  loading.value = true
  try {
    const res = await financeGroupApi.glVouchers({
      page: page.value,
      pageSize: pageSize.value,
      period: filters.period?.format('YYYY-MM'),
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

function resetForm(row?: GlVoucher) {
  Object.assign(form, {
    entityCode: row?.entityCode || undefined,
    voucherDate: row ? dayjs(row.voucherDate) : dayjs(),
    voucherWord: row?.voucherWord || '记',
    bookCode: row?.bookCode || '',
    currency: row?.currency || 'CNY',
    exchangeRate: Number(row?.exchangeRate || 1),
    remark: row?.remark || '',
    lines: row
      ? row.entries.map((entry, index) => ({
          _key: `edit-${index}`,
          summary: entry.summary,
          accountCode: entry.accountCode,
          debit: Number(entry.debit),
          credit: Number(entry.credit),
          aux: entry.auxJson || null,
        }))
      : [
          { _key: 'new-0', summary: '', accountCode: '', debit: 0, credit: 0, aux: null },
          { _key: 'new-1', summary: '', accountCode: '', debit: 0, credit: 0, aux: null },
        ],
  })
}
function openCreate() {
  formId.value = null
  resetForm()
  formOpen.value = true
}
function openEdit(row: GlVoucher) {
  formId.value = row.id
  resetForm(row)
  formOpen.value = true
}
function addLine() {
  form.lines.push({ _key: `new-${Date.now()}`, summary: '', accountCode: '', debit: 0, credit: 0, aux: null })
}
function removeLine(index: number) {
  form.lines.splice(index, 1)
}
function auxCount(aux: Record<string, unknown> | null | undefined) {
  return Object.values(aux || {}).filter((value) => String(value ?? '').trim()).length
}
function auxText(aux: Record<string, unknown> | null | undefined) {
  const labels = Object.fromEntries(auxDimensions.map((dim) => [dim.key, dim.label]))
  const parts = Object.entries(aux || {})
    .filter(([, value]) => String(value ?? '').trim())
    .map(([key, value]) => `${labels[key] || key}=${value}`)
  return parts.length ? parts.join(' / ') : '—'
}
function openAux(index: number) {
  auxIndex.value = index
  auxDimensions.forEach((dim) => {
    auxForm[dim.key] = String(form.lines[index]?.aux?.[dim.key] || '')
  })
  auxOpen.value = true
}
function saveAux() {
  if (auxIndex.value == null) return
  const aux: Record<string, string> = {}
  auxDimensions.forEach((dim) => {
    const value = (auxForm[dim.key] || '').trim()
    if (value) aux[dim.key] = value
  })
  form.lines[auxIndex.value].aux = Object.keys(aux).length ? aux : null
  auxOpen.value = false
}

async function saveVoucher() {
  if (!form.entityCode || !form.voucherDate) {
    message.warning('请选择主体和凭证日期')
    return
  }
  if (form.lines.some((l: any) => !l.summary?.trim() || !l.accountCode?.trim())) {
    message.warning('每行都要填写摘要和科目')
    return
  }
  if (Math.abs(lineDebit.value - lineCredit.value) >= 0.005) {
    message.warning('借贷不平，请调整金额')
    return
  }
  const payload = {
    entityCode: form.entityCode,
    voucherDate: form.voucherDate.format('YYYY-MM-DD'),
    voucherWord: form.voucherWord,
    bookCode: form.bookCode?.trim() || undefined,
    currency: form.currency || 'CNY',
    exchangeRate: Number(form.exchangeRate || 1),
    remark: form.remark,
    entries: form.lines.map((line: any) => ({
      summary: line.summary.trim(),
      accountCode: line.accountCode.trim(),
      debit: Number(line.debit || 0),
      credit: Number(line.credit || 0),
      aux: line.aux || null,
    })),
  }
  saving.value = true
  try {
    if (formId.value) {
      await financeGroupApi.updateGlVoucher(formId.value, payload)
      message.success('凭证已更新')
    } else {
      const created = await financeGroupApi.createGlVoucher(payload)
      message.success(`暂存凭证 ${created.voucherNo} 已生成`)
    }
    formOpen.value = false
    await loadList()
    if (detailOpen.value && detail.value) await openDetail(detail.value.id)
  } finally {
    saving.value = false
  }
}

async function confirmVoucher(row: GlVoucher) {
  acting.value = true
  try {
    await financeGroupApi.confirmGlVoucher(row.id)
    message.success('凭证已确认')
    await loadList()
    await openDetail(row.id)
  } finally {
    acting.value = false
  }
}

async function exportVoucher(row: GlVoucher) {
  acting.value = true
  try {
    await financeGroupApi.exportGlVoucher(row.id)
    message.success('已推送金蝶')
    await loadList()
    await openDetail(row.id)
  } catch (error: any) {
    message.error(error?.response?.data?.message || error?.message || '推送失败')
    await loadList()
    await openDetail(row.id)
  } finally {
    acting.value = false
  }
}

async function removeVoucher(row: GlVoucher) {
  await financeGroupApi.deleteGlVoucher(row.id)
  message.success('暂存凭证已删除')
  detailOpen.value = false
  await loadList()
}

onMounted(async () => {
  entities.value = await financeGroupApi.entities()
  await loadList()
  const voucherId = route.query.voucherId as string | undefined
  if (voucherId) await openDetail(voucherId)
})
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.muted { color: #9a8a78; font-size: 12px; }
.error { color: #b03a2e; font-size: 12px; max-width: 180px; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>