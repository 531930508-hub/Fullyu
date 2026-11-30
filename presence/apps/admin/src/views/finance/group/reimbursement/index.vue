<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">报销管理</h2>
        <div class="subtle">每笔报销的入账科目、支付状态、银行流水与发票比对，支持多对多勾稽</div>
      </div>
      <a-space>
        <a-date-picker v-model:value="monthDate" picker="month" allow-clear @change="search" />
        <a-button @click="load">刷新</a-button>
      </a-space>
    </div>

    <a-row :gutter="16" style="margin-bottom: 16px">
      <a-col :xs="12" :md="6">
        <a-card size="small"><a-statistic title="筛选月份支出" :value="summary.expenseAmount" :precision="2" prefix="¥" /></a-card>
      </a-col>
      <a-col :xs="12" :md="6">
        <a-card size="small"><a-statistic title="已支付" :value="summary.paid" suffix="笔" /></a-card>
      </a-col>
      <a-col :xs="12" :md="6">
        <a-card size="small"><a-statistic title="未支付 / 待确认" :value="summary.unpaid + summary.toConfirm" suffix="笔" :value-style="{ color: '#c47b27' }" /></a-card>
      </a-col>
      <a-col :xs="12" :md="6">
        <a-card size="small"><a-statistic title="缺发票" :value="summary.missingInvoice" suffix="笔" :value-style="{ color: '#b03a2e' }" /></a-card>
      </a-col>
    </a-row>

    <a-card>
      <a-space wrap style="margin-bottom: 16px">
        <a-select v-model:value="filters.entityCode" placeholder="全部主体" allow-clear style="width: 150px" :options="entityOptions" @change="search" />
        <a-select v-model:value="filters.paymentStatus" placeholder="支付状态" allow-clear style="width: 130px" @change="search">
          <a-select-option v-for="(label, key) in PAYMENT_STATUS_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
        </a-select>
        <a-select v-model:value="filters.invoiceStatus" placeholder="发票状态" allow-clear style="width: 120px" @change="search">
          <a-select-option v-for="(label, key) in INVOICE_STATUS_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
        </a-select>
        <a-select v-model:value="filters.direction" placeholder="收支类型" allow-clear style="width: 120px" @change="search">
          <a-select-option v-for="(label, key) in REIMB_DIRECTION_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
        </a-select>
        <a-input-search v-model:value="filters.keyword" placeholder="事由 / 经手人 / 发票号" style="width: 240px" allow-clear @search="search" />
        <a-checkbox v-model:checked="filters.problemOnly" @change="search">只看有问题</a-checkbox>
      </a-space>

      <a-table
        :data-source="items"
        :columns="columns"
        row-key="id"
        size="small"
        :loading="loading"
        :scroll="{ x: 1380 }"
        :pagination="{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (t: number) => `共 ${t} 笔`,
          onChange: onPageChange,
        }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'date'">
            <div>{{ day(record.date) }}</div>
            <div class="muted">{{ record.month }}</div>
          </template>
          <template v-else-if="column.key === 'source'">
            <a-tag :color="record.sourceTable.includes('07') ? 'purple' : 'blue'">
              {{ record.sourceTable.includes('07') ? '2025主账' : '报销表' }}
            </a-tag>
            <div class="muted">{{ record.sourceNo }}</div>
          </template>
          <template v-else-if="column.key === 'item'">
            <div class="strong">{{ record.item }}</div>
            <div class="muted">{{ record.handler || '—' }} · {{ record.payerName || '—' }}</div>
          </template>
          <template v-else-if="column.key === 'direction'">
            <a-tag :color="record.direction === 'INCOME' ? 'green' : record.direction === 'EXPENSE' ? 'red' : 'default'">
              {{ REIMB_DIRECTION_NAMES[record.direction] }}
            </a-tag>
          </template>
          <template v-else-if="column.key === 'amount'">
            <b>{{ money(record.amountAbs) }}</b>
            <div v-if="record.amountOriginal !== record.amountAbs" class="muted">原始 {{ money(record.amountOriginal) }}</div>
          </template>
          <template v-else-if="column.key === 'account'">
            <div class="account">{{ record.account.code }} {{ record.account.name }}</div>
            <a-tag v-if="record.account.overridden" color="green" style="margin-top: 4px">人工</a-tag>
            <a-tag v-else-if="record.account.confidence != null" color="blue" style="margin-top: 4px">
              建议 {{ Math.round(record.account.confidence * 100) }}%
            </a-tag>
          </template>
          <template v-else-if="column.key === 'payment'">
            <a-tag :color="paymentColor(record.paymentStatus)">{{ PAYMENT_STATUS_NAMES[record.paymentStatus] || record.paymentStatus }}</a-tag>
          </template>
          <template v-else-if="column.key === 'invoice'">
            <a-tag :color="record.invoiceStatus === 'MATCHED' ? 'green' : record.invoiceStatus === 'MISSING' ? 'red' : 'orange'">
              {{ INVOICE_STATUS_NAMES[record.invoiceStatus] || record.invoiceStatus }}
            </a-tag>
            <div v-if="record.invoiceNo" class="muted">{{ record.invoiceNo }}</div>
          </template>
          <template v-else-if="column.key === 'match'">
            <a-tag :color="matchColor(record.matchStatus)">{{ MATCH_STATUS_NAMES[record.matchStatus] }}</a-tag>
            <div v-if="record.matchedAmount" class="muted">已勾 {{ money(record.matchedAmount) }}</div>
          </template>
          <template v-else-if="column.key === 'action'">
            <a @click="openDetail(record)">详情</a>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-drawer v-model:open="detailOpen" title="报销详情" :width="900" destroy-on-close>
      <a-spin :spinning="detailLoading">
        <template v-if="detail">
          <a-descriptions :column="2" size="small" bordered>
            <a-descriptions-item label="事由" :span="2">{{ detail.item }}</a-descriptions-item>
            <a-descriptions-item label="来源">{{ detail.sourceTable }} · {{ detail.sourceNo }}</a-descriptions-item>
            <a-descriptions-item label="日期">{{ day(detail.date) }}</a-descriptions-item>
            <a-descriptions-item label="经手人">{{ detail.handler || '—' }}</a-descriptions-item>
            <a-descriptions-item label="付款主体">{{ detail.payerName || '—' }}（{{ detail.payerCode || '—' }}）</a-descriptions-item>
            <a-descriptions-item label="费用主体">{{ detail.expenseEntityName || '—' }}</a-descriptions-item>
            <a-descriptions-item label="归属主体">{{ detail.attributionEntityCode || '—' }} · {{ detail.attributionBasis || '按付款主体' }}</a-descriptions-item>
            <a-descriptions-item label="金额">
              <b>{{ money(detail.amountAbs) }}</b>（{{ REIMB_DIRECTION_NAMES[detail.direction] }}）
            </a-descriptions-item>
            <a-descriptions-item label="发票号">{{ detail.invoiceNo || '—' }}</a-descriptions-item>
            <a-descriptions-item label="销方">{{ detail.sellerName || '—' }}</a-descriptions-item>
            <a-descriptions-item label="备注" :span="2">{{ detail.remark || '—' }}</a-descriptions-item>
          </a-descriptions>

          <div class="account-editor">
            <div>
              <div class="editor-label">入账科目</div>
              <a-select
                v-model:value="accountCode"
                show-search
                :filter-option="filterAccount"
                style="width: 360px"
                :options="accountOptions"
                :disabled="!canMatch"
                @change="saveAccount"
              />
            </div>
            <a-space>
              <a-tag v-if="detail.account.overridden" color="green">人工指定</a-tag>
              <a-tag v-else color="blue">规则建议</a-tag>
              <a-button v-if="canMatch" type="primary" ghost @click="openMatch('REIMB_BANK')">配银行流水</a-button>
              <a-button v-if="canMatch" type="primary" ghost @click="openMatch('INVOICE_REIMB')">配发票</a-button>
            </a-space>
          </div>

          <a-row :gutter="16" style="margin-top: 18px">
            <a-col :span="12">
              <h4>可能对应的银行流水</h4>
              <a-empty v-if="!detail.bankCandidates?.length" description="近 ±15 天无同额支出" :image-style="{ height: '40px' }" />
              <div v-for="b in detail.bankCandidates" :key="b.id" class="candidate-line">
                <div>
                  <div>{{ day(b.txnDate) }} · {{ b.counterpartyName }}</div>
                  <div class="muted">{{ b.memo || b.txnType || '' }}</div>
                </div>
                <b>{{ money(b.amount) }}</b>
              </div>
            </a-col>
            <a-col :span="12">
              <h4>可能对应的发票</h4>
              <a-empty v-if="!detail.invoiceCandidates?.length" description="近 ±30 天无同额进项票" :image-style="{ height: '40px' }" />
              <div v-for="inv in detail.invoiceCandidates" :key="inv.id" class="candidate-line">
                <div>
                  <div>{{ day(inv.invoiceDate) }} · {{ inv.sellerName }}</div>
                  <div class="muted">{{ inv.invoiceNo }}</div>
                </div>
                <b>{{ money(inv.total) }}</b>
              </div>
            </a-col>
          </a-row>

          <h4 style="margin-top: 20px">已关联勾稽</h4>
          <a-empty v-if="!detail.matchItems?.length" description="暂无勾稽记录" :image-style="{ height: '40px' }" />
          <div v-for="item in detail.matchItems" :key="item.id" class="match-row">
            <span>{{ item.leftType }} → {{ item.rightType }}</span>
            <b>{{ money(item.amount) }}</b>
          </div>
        </template>
      </a-spin>
    </a-drawer>

    <MatchDrawer
      v-if="matchState.open"
      v-model:open="matchState.open"
      :type="matchState.type"
      left-type="REIMBURSEMENT"
      :left-id="detail?.id || ''"
      @changed="onMatchChanged"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { message } from 'ant-design-vue'
import {
  INVOICE_STATUS_NAMES,
  MATCH_STATUS_NAMES,
  PAYMENT_STATUS_NAMES,
  REIMB_DIRECTION_NAMES,
  financeGroupApi,
  type FgAccount,
  type FgEntity,
  type Reimbursement,
  type ReimbursementDetail,
} from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'
import MatchDrawer from '../components/MatchDrawer.vue'

const auth = useAuthStore()
const canMatch = computed(() => auth.hasPerm('finance:group:match'))
const loading = ref(false)
const detailLoading = ref(false)
const items = ref<Reimbursement[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const summary = ref({ total: 0, expenseAmount: 0, paid: 0, unpaid: 0, toConfirm: 0, missingInvoice: 0 })
const entities = ref<FgEntity[]>([])
const monthDate = ref<Dayjs | null>(null)
const filters = reactive<{ entityCode?: string; paymentStatus?: string; invoiceStatus?: string; direction?: string; keyword?: string; problemOnly: boolean }>({ problemOnly: false })
const detailOpen = ref(false)
const detail = ref<ReimbursementDetail | null>(null)
const accounts = ref<FgAccount[]>([])
const accountCode = ref<string>()
const matchState = reactive<{ open: boolean; type: string }>({ open: false, type: 'REIMB_BANK' })

const columns = [
  { title: '日期', key: 'date', width: 100, fixed: 'left' as const },
  { title: '来源', key: 'source', width: 105 },
  { title: '事由 / 经手人', key: 'item', width: 260 },
  { title: '类型', key: 'direction', width: 80 },
  { title: '金额', key: 'amount', width: 140, align: 'right' as const },
  { title: '入账科目', key: 'account', width: 190 },
  { title: '支付', key: 'payment', width: 95 },
  { title: '发票', key: 'invoice', width: 110 },
  { title: '勾稽', key: 'match', width: 105 },
  { title: '操作', key: 'action', width: 70, fixed: 'right' as const },
]

const entityOptions = computed(() => entities.value.map((e) => ({ value: e.code, label: `${e.code} · ${e.name}` })))
const accountOptions = computed(() =>
  accounts.value.map((a) => ({ value: a.code, label: `${a.code} ${a.name}`, name: a.name })),
)

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function day(v: string) {
  return dayjs(v).format('YYYY-MM-DD')
}
function paymentColor(status: string) {
  return status === 'PAID' ? 'green' : status === 'UNPAID' ? 'red' : status === 'TO_CONFIRM' ? 'orange' : 'default'
}
function matchColor(status: string) {
  return status === 'SETTLED' || status === 'CONFIRMED' ? 'green' : status === 'SUGGESTED' ? 'orange' : 'default'
}
function filterAccount(input: string, option: any) {
  return `${option.label}`.toLowerCase().includes(input.toLowerCase())
}

async function load() {
  loading.value = true
  try {
    const month = monthDate.value?.format('YYYY-MM')
    const [list, sum] = await Promise.all([
      financeGroupApi.reimbursements({
        page: page.value,
        pageSize: pageSize.value,
        month,
        entityCode: filters.entityCode,
        paymentStatus: filters.paymentStatus,
        invoiceStatus: filters.invoiceStatus,
        direction: filters.direction,
        keyword: filters.keyword,
        problemOnly: filters.problemOnly ? 'true' : undefined,
      }),
      financeGroupApi.reimbursementSummary(month),
    ])
    items.value = list.items
    total.value = list.total
    summary.value = sum
  } finally {
    loading.value = false
  }
}
function search() {
  page.value = 1
  load()
}
function onPageChange(p: number, ps: number) {
  page.value = p
  pageSize.value = ps
  load()
}

async function openDetail(row: Reimbursement) {
  detailOpen.value = true
  detail.value = null
  detailLoading.value = true
  try {
    const [data, acc] = await Promise.all([
      financeGroupApi.reimbursementDetail(row.id),
      canMatch.value ? financeGroupApi.accounts('', 200) : Promise.resolve([]),
    ])
    detail.value = data
    accountCode.value = data.account.code
    accounts.value = acc
  } finally {
    detailLoading.value = false
  }
}

async function saveAccount(code: string) {
  if (!detail.value) return
  await financeGroupApi.updateReimbursementAccount(detail.value.id, code)
  message.success('科目已更新')
  await load()
  detail.value = await financeGroupApi.reimbursementDetail(detail.value.id)
}

function openMatch(type: string) {
  matchState.type = type
  matchState.open = true
}
async function onMatchChanged() {
  await load()
  if (detail.value) detail.value = await financeGroupApi.reimbursementDetail(detail.value.id)
}

onMounted(async () => {
  entities.value = await financeGroupApi.entities()
  await load()
})
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.strong { color: #4b3621; font-weight: 500; }
.muted { color: #9a8a78; font-size: 12px; }
.account { color: #4b3621; font-size: 12px; }
.account-editor {
  margin-top: 16px;
  padding: 14px 16px;
  border: 1px solid #efe2d2;
  border-radius: 10px;
  background: #fffdf9;
  display: flex;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  align-items: center;
}
.editor-label { color: #8c7a68; font-size: 12px; margin-bottom: 6px; }
.candidate-line {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed #f1e7da;
  font-size: 13px;
}
.match-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #f1e7da; font-size: 13px; }
</style>
