<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">异常与待确认口径</h2>
        <div class="subtle">逐条定位问题、按异常码给账务建议、生成手工凭证后推送金蝶，再关闭</div>
      </div>
      <a-space>
        <a-button v-if="canManage" type="primary" @click="openCreate">登记异常</a-button>
        <a-button @click="loadAll">刷新</a-button>
      </a-space>
    </div>

    <a-row :gutter="12" style="margin-bottom: 12px">
      <a-col :span="6"><a-card size="small"><a-statistic title="待处理" :value="statusCount('OPEN')" :value-style="{ color: '#c47b27' }" /></a-card></a-col>
      <a-col :span="6"><a-card size="small"><a-statistic title="处理中" :value="statusCount('IN_PROGRESS')" /></a-card></a-col>
      <a-col :span="6"><a-card size="small"><a-statistic title="已关闭" :value="statusCount('CLOSED')" :value-style="{ color: '#2f7d5c' }" /></a-card></a-col>
      <a-col :span="6"><a-card size="small"><a-statistic title="待处理金额" :value="summary.openAmount" :precision="2" prefix="¥" /></a-card></a-col>
    </a-row>

    <a-card>
      <a-space wrap style="margin-bottom: 16px">
        <a-select v-model:value="filters.status" style="width: 130px" @change="search">
          <a-select-option value="">全部状态</a-select-option>
          <a-select-option value="OPEN">待处理</a-select-option>
          <a-select-option value="IN_PROGRESS">处理中</a-select-option>
          <a-select-option value="CLOSED">已关闭</a-select-option>
        </a-select>
        <a-select v-model:value="filters.category" allow-clear placeholder="异常分类" style="width: 180px" @change="search">
          <a-select-option v-for="c in categories" :key="c" :value="c">{{ c }}</a-select-option>
        </a-select>
        <a-input-search v-model:value="filters.keyword" placeholder="搜索编号 / 事实 / 建议" style="width: 260px" allow-clear @search="search" />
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
          showTotal: (t: number) => `共 ${t} 条`,
          onChange: onPageChange,
        }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'code'">
            <div class="strong">{{ record.code }}</div>
            <div class="muted">{{ record.templateTitle || '—' }}</div>
          </template>
          <template v-else-if="column.key === 'fact'">
            <div class="ellipsis">{{ record.fact }}</div>
            <div v-if="record.detail" class="muted ellipsis">{{ record.detail }}</div>
            <div v-if="record.objectType || record.objectId" class="muted ellipsis">
              对象：{{ record.objectType || '—' }} {{ record.objectId || '' }}
            </div>
          </template>
          <template v-else-if="column.key === 'amount'">{{ record.amount == null ? '—' : money(record.amount) }}</template>
          <template v-else-if="column.key === 'handling'">
            <a-tag>{{ HANDLING_NAMES[record.handlingMethod] || record.handlingMethod }}</a-tag>
          </template>
          <template v-else-if="column.key === 'status'">
            <a-tag :color="statusColor(record.status)">{{ EXCEPTION_STATUS_NAMES[record.status] }}</a-tag>
          </template>
          <template v-else-if="column.key === 'action'">
            <a @click="openDetail(record.id)">{{ record.status === 'CLOSED' ? '查看' : '处理' }}</a>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-drawer v-model:open="drawerOpen" title="异常处理" :width="940" destroy-on-close>
      <a-spin :spinning="detailLoading">
        <template v-if="detail">
          <a-alert type="warning" show-icon :message="detail.fact" :description="detail.template?.title || detail.category" />

          <a-descriptions :column="3" size="small" style="margin-top: 16px">
            <a-descriptions-item label="编号">{{ detail.code }}</a-descriptions-item>
            <a-descriptions-item label="分类">{{ detail.category }}</a-descriptions-item>
            <a-descriptions-item label="期间">{{ detail.period || '—' }}</a-descriptions-item>
            <a-descriptions-item label="金额">{{ detail.amount == null ? '—' : money(detail.amount) }}</a-descriptions-item>
            <a-descriptions-item label="负责人">{{ detail.owner || '—' }}</a-descriptions-item>
            <a-descriptions-item label="期限">{{ detail.dueDate ? day(detail.dueDate) : '—' }}</a-descriptions-item>
            <a-descriptions-item label="状态">
              <a-tag :color="statusColor(detail.status)">{{ EXCEPTION_STATUS_NAMES[detail.status] }}</a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="对象" :span="2">{{ detail.objectType || '—' }} {{ detail.objectId || '' }}</a-descriptions-item>
            <a-descriptions-item v-if="detail.detail" label="详细说明" :span="3">{{ detail.detail }}</a-descriptions-item>
          </a-descriptions>

          <a-card size="small" title="账务建议" style="margin-top: 16px">
            <div class="muted" style="margin-bottom: 8px">{{ detail.template?.detailTemplate || detail.suggestion || '暂无模板建议' }}</div>
            <div v-if="suggestionNote" class="note">{{ suggestionNote }}</div>
            <a-table
              v-if="suggestionLines.length"
              :data-source="suggestionLines"
              :columns="suggestionColumns"
              row-key="accountCode"
              size="small"
              :pagination="false"
              style="margin-top: 10px"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'side'">
                  <a-tag :color="record.side === 'DEBIT' ? 'blue' : 'green'">{{ record.side === 'DEBIT' ? '借' : '贷' }}</a-tag>
                </template>
                <template v-else-if="column.key === 'amount'">{{ amountText(record) }}</template>
              </template>
            </a-table>
            <div v-else class="muted" style="margin-top: 8px">该异常码未预设分录，请到总账模块手工录入。</div>
            <div class="muted" style="margin-top: 8px">默认处理方式：{{ HANDLING_NAMES[detail.defaultHandling || detail.template?.defaultHandling] || '未设置' }}</div>
          </a-card>

          <a-card v-if="canManage && detail.status !== 'CLOSED'" size="small" title="处理与关闭" style="margin-top: 16px">
            <a-form layout="vertical">
              <a-row :gutter="12">
                <a-col :span="8">
                  <a-form-item label="处理方式" required>
                    <a-select v-model:value="processForm.handlingMethod">
                      <a-select-option v-for="(label, key) in HANDLING_NAMES" :key="key" :value="key" :disabled="key === 'UNSET'">{{ label }}</a-select-option>
                    </a-select>
                  </a-form-item>
                </a-col>
                <a-col :span="8">
                  <a-form-item label="处理期间">
                    <a-date-picker v-model:value="processForm.period" picker="month" style="width: 100%" />
                  </a-form-item>
                </a-col>
                <a-col :span="8">
                  <a-form-item label="负责人">
                    <a-input v-model:value="processForm.owner" />
                  </a-form-item>
                </a-col>
              </a-row>
              <a-form-item label="处理说明（关闭必填）">
                <a-textarea v-model:value="processForm.result" :rows="3" placeholder="写清做了什么、依据是什么、结果如何" />
              </a-form-item>
              <a-form-item label="补充说明">
                <a-textarea v-model:value="processForm.detail" :rows="2" placeholder="口径、证据位置、待确认事项" />
              </a-form-item>
              <a-space>
                <a-button :loading="saving" @click="saveProcess(false)">保存处理</a-button>
                <a-button type="primary" danger :loading="saving" @click="saveProcess(true)">关闭异常</a-button>
              </a-space>
              <div v-if="detail.handlingMethod === 'MANUAL_VOUCHER' && detail.voucher?.status !== 'EXPORTED'" class="muted" style="margin-top: 8px">
                手工凭证尚未推送金蝶成功，不能关闭；请先在总账确认并推送。
              </div>
            </a-form>
          </a-card>

          <a-card size="small" title="手工凭证" style="margin-top: 16px">
            <template v-if="detail.voucher">
              <a-descriptions :column="3" size="small">
                <a-descriptions-item label="凭证号">{{ detail.voucher.voucherNo }}</a-descriptions-item>
                <a-descriptions-item label="日期">{{ day(detail.voucher.voucherDate) }}</a-descriptions-item>
                <a-descriptions-item label="状态">
                  <a-tag :color="detail.voucher.status === 'EXPORTED' ? 'green' : detail.voucher.status === 'FAILED' ? 'red' : 'default'">
                    {{ VOUCHER_STATUS_NAMES[detail.voucher.status] }}
                  </a-tag>
                </a-descriptions-item>
              </a-descriptions>
              <a-table :data-source="detail.voucher.entries" :columns="voucherEntryColumns" row-key="lineNo" size="small" :pagination="false" style="margin-top: 8px">
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'debit'">{{ record.debit ? money(record.debit) : '—' }}</template>
                  <template v-else-if="column.key === 'credit'">{{ record.credit ? money(record.credit) : '—' }}</template>
                </template>
              </a-table>
              <a-button size="small" style="margin-top: 8px" @click="goVoucher(detail.voucher.id)">去总账确认 / 推送</a-button>
            </template>
            <template v-else>
              <div class="muted">尚未生成凭证。按模板建议生成暂存凭证后，去总账确认并推送金蝶。</div>
              <a-button v-if="canVoucher && detail.status !== 'CLOSED'" type="primary" ghost style="margin-top: 8px" @click="openVoucher">
                生成手工凭证
              </a-button>
            </template>
          </a-card>

          <a-card v-if="detail.evidenceJson" size="small" title="证据" style="margin-top: 16px">
            <pre class="pre">{{ JSON.stringify(detail.evidenceJson, null, 2) }}</pre>
          </a-card>

          <a-card v-if="detail.logs?.length" size="small" title="操作记录" style="margin-top: 16px">
            <a-timeline>
              <a-timeline-item v-for="log in detail.logs" :key="log.id">
                <div>{{ log.action }} · {{ log.operatorName }}</div>
                <div class="muted">{{ dt(log.createdAt) }}</div>
              </a-timeline-item>
            </a-timeline>
          </a-card>
        </template>
      </a-spin>
    </a-drawer>

    <a-modal v-model:open="voucherOpen" title="生成异常手工凭证" :width="880" :confirm-loading="voucherSaving" ok-text="生成暂存凭证" @ok="createVoucher">
      <a-form layout="vertical">
        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="主体" required>
              <a-select v-model:value="voucherForm.entityCode" :options="entityOptions" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="凭证日期" required>
              <a-date-picker v-model:value="voucherForm.voucherDate" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="凭证字">
              <a-select v-model:value="voucherForm.voucherWord">
                <a-select-option value="记">记</a-select-option>
                <a-select-option value="收">收</a-select-option>
                <a-select-option value="付">付</a-select-option>
                <a-select-option value="转">转</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="摘要">
          <a-input v-model:value="voucherForm.remark" />
        </a-form-item>
        <a-table :data-source="voucherForm.lines" :columns="voucherLineColumns" size="small" :pagination="false" row-key="_key">
          <template #bodyCell="{ column, record, index }">
            <template v-if="column.key === 'summary'"><a-input v-model:value="record.summary" size="small" /></template>
            <template v-else-if="column.key === 'accountCode'"><a-input v-model:value="record.accountCode" size="small" placeholder="如 6602.99" /></template>
            <template v-else-if="column.key === 'debit'"><a-input-number v-model:value="record.debit" size="small" :min="0" :precision="2" style="width: 100%" /></template>
            <template v-else-if="column.key === 'credit'"><a-input-number v-model:value="record.credit" size="small" :min="0" :precision="2" style="width: 100%" /></template>
            <template v-else-if="column.key === 'action'">
              <a v-if="voucherForm.lines.length > 2" @click="removeLine(index)">删除</a>
            </template>
          </template>
        </a-table>
        <a-space style="margin-top: 8px">
          <a-button size="small" @click="addLine">加一行</a-button>
          <span class="muted">借方 {{ money(voucherDebit) }} / 贷方 {{ money(voucherCredit) }}</span>
          <a-tag v-if="Math.abs(voucherDebit - voucherCredit) >= 0.005" color="red">借贷不平</a-tag>
        </a-space>
        <div class="muted" style="margin-top: 8px">按异常金额预填，科目和金额需人工确认；生成后为暂存状态，需在总账确认并推送金蝶。</div>
      </a-form>
    </a-modal>

    <a-modal v-model:open="createOpen" title="登记异常" :confirm-loading="createSaving" ok-text="登记" @ok="createException">
      <a-form layout="vertical">
        <a-form-item label="异常码" required>
          <a-select v-model:value="createForm.code" show-search :filter-option="filterTemplate" :options="templateOptions" @change="onTemplateChange" />
        </a-form-item>
        <a-row :gutter="12">
          <a-col :span="8"><a-form-item label="分类"><a-input v-model:value="createForm.category" /></a-form-item></a-col>
          <a-col :span="8"><a-form-item label="金额"><a-input-number v-model:value="createForm.amount" :min="0" :precision="2" style="width: 100%" /></a-form-item></a-col>
          <a-col :span="8"><a-form-item label="期间"><a-date-picker v-model:value="createForm.period" picker="month" style="width: 100%" /></a-form-item></a-col>
        </a-row>
        <a-form-item label="事实" required><a-textarea v-model:value="createForm.fact" :rows="3" /></a-form-item>
        <a-form-item label="详细说明（定位到文件 / 行 / 对象）">
          <a-textarea v-model:value="createForm.detail" :rows="2" placeholder="例：2026-11 美团用餐账单第 18 行，缺发票号；或银行流水 20261103-0042" />
        </a-form-item>
        <a-row :gutter="12">
          <a-col :span="8"><a-form-item label="对象类型"><a-input v-model:value="createForm.objectType" placeholder="报销 / 流水 / 发票 / 供应商" /></a-form-item></a-col>
          <a-col :span="8"><a-form-item label="对象编号"><a-input v-model:value="createForm.objectId" placeholder="单号 / 流水号 / 发票号" /></a-form-item></a-col>
          <a-col :span="8"><a-form-item label="期限"><a-date-picker v-model:value="createForm.dueDate" style="width: 100%" /></a-form-item></a-col>
        </a-row>
        <a-form-item label="负责人"><a-input v-model:value="createForm.owner" /></a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import {
  EXCEPTION_STATUS_NAMES,
  HANDLING_NAMES,
  VOUCHER_STATUS_NAMES,
  financeGroupApi,
  type ExceptionTemplate,
  type FgEntity,
  type FgException,
} from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const canManage = computed(() => auth.hasPerm('finance:exception:manage'))
const canVoucher = computed(() => auth.hasPerm('finance:voucher:generate'))

const loading = ref(false)
const items = ref<FgException[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const filters = reactive<{ status: string; category?: string; keyword?: string }>({ status: 'OPEN' })
const summary = ref({ open: 0, openAmount: 0, byStatus: [] as any[], byCategory: [] as any[] })
const templates = ref<ExceptionTemplate[]>([])
const entities = ref<FgEntity[]>([])

const drawerOpen = ref(false)
const detailLoading = ref(false)
const detail = ref<any>(null)
const saving = ref(false)

const processForm = reactive<{
  handlingMethod?: string
  period?: dayjs.Dayjs
  owner?: string
  detail?: string
  result?: string
}>({})

const voucherOpen = ref(false)
const voucherSaving = ref(false)
const voucherForm = reactive<any>({ voucherWord: '记', lines: [] })

const createOpen = ref(false)
const createSaving = ref(false)
const createForm = reactive<any>({})

const columns = [
  { title: '异常码', key: 'code', width: 190, fixed: 'left' as const },
  { title: '分类', dataIndex: 'category', width: 120 },
  { title: '事实', key: 'fact', ellipsis: true },
  { title: '金额', key: 'amount', width: 130, align: 'right' as const },
  { title: '负责人', dataIndex: 'owner', width: 90 },
  { title: '期限', dataIndex: 'dueDate', width: 110 },
  { title: '处理方式', key: 'handling', width: 110 },
  { title: '状态', key: 'status', width: 90 },
  { title: '操作', key: 'action', width: 70, fixed: 'right' as const },
]
const suggestionColumns = [
  { title: '摘要', dataIndex: 'summary' },
  { title: '科目', dataIndex: 'accountCode', width: 110 },
  { title: '科目名称', dataIndex: 'accountName', width: 130 },
  { title: '方向', key: 'side', width: 70 },
  { title: '金额', key: 'amount', width: 120, align: 'right' as const },
]
const voucherEntryColumns = [
  { title: '摘要', dataIndex: 'summary' },
  { title: '科目', dataIndex: 'accountCode', width: 100 },
  { title: '借方', key: 'debit', width: 120, align: 'right' as const },
  { title: '贷方', key: 'credit', width: 120, align: 'right' as const },
]
const voucherLineColumns = [
  { title: '摘要', key: 'summary' },
  { title: '科目', key: 'accountCode', width: 130 },
  { title: '借方', key: 'debit', width: 130 },
  { title: '贷方', key: 'credit', width: 130 },
  { title: '', key: 'action', width: 50 },
]

const templateOptions = computed(() => templates.value.map((t) => ({ value: t.code, label: `${t.code} ${t.title}` })))
const entityOptions = computed(() => entities.value.map((e) => ({ value: e.code, label: `${e.code} ${e.name}` })))
const categories = computed(() => Array.from(new Set(templates.value.map((t) => t.category))))
const suggestionLines = computed<any[]>(() => detail.value?.suggestionJson?.lines || [])
const suggestionNote = computed(() => detail.value?.suggestionJson?.note || '')
const voucherDebit = computed(() => voucherForm.lines.reduce((s: number, l: any) => s + Number(l.debit || 0), 0))
const voucherCredit = computed(() => voucherForm.lines.reduce((s: number, l: any) => s + Number(l.credit || 0), 0))

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function day(v: string | null | undefined) {
  return v ? dayjs(v).format('YYYY-MM-DD') : '—'
}
function dt(v: string) {
  return dayjs(v).format('YYYY-MM-DD HH:mm')
}
function statusColor(status: string) {
  return status === 'OPEN' ? 'orange' : status === 'IN_PROGRESS' ? 'blue' : 'green'
}
function statusCount(status: string) {
  return summary.value.byStatus.find((s) => s.status === status)?.count || 0
}
function amountText(line: any) {
  const amount = Math.abs(Number(detail.value?.amount ?? 0))
  return amount ? money(amount) : '按实际金额'
}

async function loadAll() {
  await Promise.all([loadList(), loadSummary()])
}
async function loadList() {
  loading.value = true
  try {
    const res = await financeGroupApi.exceptions({
      status: filters.status || undefined,
      category: filters.category,
      keyword: filters.keyword,
      page: page.value,
      pageSize: pageSize.value,
    })
    items.value = res.items
    total.value = res.total
  } finally {
    loading.value = false
  }
}
async function loadSummary() {
  summary.value = await financeGroupApi.exceptionSummary()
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
  drawerOpen.value = true
  detail.value = null
  detailLoading.value = true
  try {
    const row = await financeGroupApi.exceptionDetail(id)
    detail.value = row
    Object.assign(processForm, {
      handlingMethod: row.handlingMethod !== 'UNSET' ? row.handlingMethod : row.template?.defaultHandling || undefined,
      period: row.period ? dayjs(`${row.period}-01`) : dayjs(),
      owner: row.owner || '',
      detail: row.detail || '',
      result: row.result || '',
    })
  } finally {
    detailLoading.value = false
  }
}

async function saveProcess(close: boolean) {
  if (!detail.value) return
  if (!processForm.handlingMethod || processForm.handlingMethod === 'UNSET') {
    message.warning('请选择处理方式')
    return
  }
  if (close && !processForm.result?.trim()) {
    message.warning('关闭前必须填写处理说明')
    return
  }
  saving.value = true
  try {
    await financeGroupApi.updateException(detail.value.id, {
      status: close ? 'CLOSED' : detail.value.status === 'OPEN' ? 'IN_PROGRESS' : detail.value.status,
      handlingMethod: processForm.handlingMethod,
      period: processForm.period?.format('YYYY-MM'),
      owner: processForm.owner,
      detail: processForm.detail,
      result: processForm.result,
    })
    message.success(close ? '异常已关闭' : '处理信息已保存')
    await loadAll()
    await openDetail(detail.value.id)
  } finally {
    saving.value = false
  }
}

function openVoucher() {
  if (!detail.value) return
  const amount = Math.abs(Number(detail.value.amount ?? 0))
  const lines = suggestionLines.value.length
    ? suggestionLines.value.map((line: any, index: number) => ({
        _key: `tpl-${index}`,
        summary: line.summary,
        accountCode: line.accountCode,
        debit: line.side === 'DEBIT' ? amount : 0,
        credit: line.side === 'CREDIT' ? amount : 0,
      }))
    : [
        { _key: 'new-0', summary: '', accountCode: '', debit: amount, credit: 0 },
        { _key: 'new-1', summary: '', accountCode: '', debit: 0, credit: amount },
      ]
  Object.assign(voucherForm, {
    entityCode: undefined,
    voucherDate: dayjs(),
    voucherWord: '记',
    remark: `[${detail.value.code}] ${detail.value.template?.title || detail.value.category}`,
    lines,
  })
  voucherOpen.value = true
}

function addLine() {
  voucherForm.lines.push({ _key: `new-${Date.now()}`, summary: '', accountCode: '', debit: 0, credit: 0 })
}
function removeLine(index: number) {
  voucherForm.lines.splice(index, 1)
}

async function createVoucher() {
  if (!voucherForm.entityCode) {
    message.warning('请选择主体')
    return
  }
  if (Math.abs(voucherDebit.value - voucherCredit.value) >= 0.005) {
    message.warning('借贷不平，请调整金额')
    return
  }
  voucherSaving.value = true
  try {
    await financeGroupApi.createExceptionVoucher(detail.value.id, {
      entityCode: voucherForm.entityCode,
      period: voucherForm.voucherDate.format('YYYY-MM'),
      voucherDate: voucherForm.voucherDate.format('YYYY-MM-DD'),
      voucherWord: voucherForm.voucherWord,
      remark: voucherForm.remark,
      lines: voucherForm.lines.map((line: any) => ({
        summary: line.summary,
        accountCode: line.accountCode,
        debit: Number(line.debit || 0),
        credit: Number(line.credit || 0),
      })),
    })
    message.success('暂存凭证已生成，请到总账确认并推送金蝶')
    voucherOpen.value = false
    await loadAll()
    await openDetail(detail.value.id)
  } finally {
    voucherSaving.value = false
  }
}

function goVoucher(id: string) {
  router.push({ path: '/finance/group/gl', query: { voucherId: id } })
}

function openCreate() {
  Object.assign(createForm, {
    code: undefined,
    category: '',
    amount: undefined,
    fact: '',
    detail: '',
    objectType: '',
    objectId: '',
    period: undefined,
    owner: '',
    dueDate: undefined,
  })
  createOpen.value = true
}
function filterTemplate(input: string, option: any) {
  return String(option.label || '').toLowerCase().includes(input.toLowerCase())
}
function onTemplateChange(code: string) {
  const template = templates.value.find((t) => t.code === code)
  if (template) createForm.category = template.category
}
async function createException() {
  if (!createForm.code || !createForm.fact?.trim()) {
    message.warning('请选择异常码并填写事实')
    return
  }
  createSaving.value = true
  try {
    const created = await financeGroupApi.createException({
      code: createForm.code,
      category: createForm.category,
      fact: createForm.fact.trim(),
      detail: createForm.detail?.trim() || undefined,
      objectType: createForm.objectType?.trim() || undefined,
      objectId: createForm.objectId?.trim() || undefined,
      period: createForm.period ? createForm.period.format('YYYY-MM') : undefined,
      amount: createForm.amount,
      owner: createForm.owner || undefined,
      dueDate: createForm.dueDate ? createForm.dueDate.format('YYYY-MM-DD') : undefined,
    })
    message.success('异常已登记')
    createOpen.value = false
    await loadAll()
    await openDetail(created.id)
  } finally {
    createSaving.value = false
  }
}

onMounted(async () => {
  const [templateRows, entityRows] = await Promise.all([financeGroupApi.exceptionTemplates(), financeGroupApi.entities()])
  templates.value = templateRows
  entities.value = entityRows
  await loadAll()
  const queryId = route.query.id as string | undefined
  if (queryId) await openDetail(queryId)
})
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.muted { color: #9a8a78; font-size: 12px; }
.strong { color: #4b3621; font-weight: 500; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.note { background: #faf6ef; border-left: 3px solid #c9a86a; padding: 8px 10px; font-size: 13px; color: #5d4a38; }
.pre { white-space: pre-wrap; font-size: 12px; background: #faf8f4; padding: 10px; border-radius: 6px; }
</style>