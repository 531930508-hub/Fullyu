<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">流水中心</h2>
        <div class="subtle">四家主体银行流水统一查看，支持报销、发票、内部往来多对多勾稽</div>
      </div>
      <a-space>
        <a-button @click="load">刷新</a-button>
      </a-space>
    </div>

    <a-row :gutter="16" style="margin-bottom: 16px">
      <a-col :xs="8" :md="8">
        <a-card size="small"><a-statistic title="筛选范围流入" :value="summary.inflow" :precision="2" prefix="¥" /></a-card>
      </a-col>
      <a-col :xs="8" :md="8">
        <a-card size="small"><a-statistic title="筛选范围流出" :value="summary.outflow" :precision="2" prefix="¥" :value-style="{ color: '#b03a2e' }" /></a-card>
      </a-col>
      <a-col :xs="8" :md="8">
        <a-card size="small"><a-statistic title="全部账户当前余额" :value="summary.balance" :precision="2" prefix="¥" /></a-card>
      </a-col>
    </a-row>

    <a-card>
      <a-space wrap style="margin-bottom: 16px">
        <a-select v-model:value="filters.entityCode" placeholder="全部主体" allow-clear style="width: 150px" :options="entityOptions" @change="search" />
        <a-select v-model:value="filters.direction" placeholder="收支方向" allow-clear style="width: 120px" @change="search">
          <a-select-option value="IN">收入</a-select-option>
          <a-select-option value="OUT">支出</a-select-option>
        </a-select>
        <a-select v-model:value="filters.matchStatus" placeholder="勾稽状态" allow-clear style="width: 140px" @change="search">
          <a-select-option v-for="(label, key) in MATCH_STATUS_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
        </a-select>
        <a-range-picker v-model:value="range" style="width: 240px" @change="search" />
        <a-input-search v-model:value="filters.keyword" placeholder="对方 / 摘要 / 流水号" style="width: 230px" allow-clear @search="search" />
      </a-space>

      <a-table
        :data-source="items"
        :columns="columns"
        row-key="id"
        size="small"
        :loading="loading"
        :scroll="{ x: 1280 }"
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
            <div>{{ day(record.txnDate) }}</div>
            <div class="muted">{{ record.txnTime || '' }}</div>
          </template>
          <template v-else-if="column.key === 'entity'">
            <b>{{ record.entityCode }}</b>
            <div class="muted">{{ record.storeName || record.entityName }}</div>
          </template>
          <template v-else-if="column.key === 'counterparty'">
            <div class="strong">{{ record.counterpartyName }}</div>
            <div class="muted">{{ record.counterpartyBank || record.counterpartyAccount || '' }}</div>
          </template>
          <template v-else-if="column.key === 'memo'">
            <div class="memo">{{ record.memo || record.txnType || '—' }}</div>
            <a-tag v-if="record.category" color="default" style="margin-top: 4px">{{ record.category }}</a-tag>
          </template>
          <template v-else-if="column.key === 'amount'">
            <div :class="record.direction === 'IN' ? 'green' : 'red'" class="amount">
              {{ record.direction === 'IN' ? '+' : '-' }}{{ money(record.amount) }}
            </div>
            <div v-if="record.matchedAmount" class="muted">已勾稽 {{ money(record.matchedAmount) }}</div>
          </template>
          <template v-else-if="column.key === 'balance'">{{ record.balance == null ? '—' : money(record.balance) }}</template>
          <template v-else-if="column.key === 'match'">
            <a-tag :color="matchColor(record.matchStatus)">{{ MATCH_STATUS_NAMES[record.matchStatus] || record.matchStatus }}</a-tag>
          </template>
          <template v-else-if="column.key === 'action'">
            <a-space>
              <a @click="openDetail(record)">详情</a>
              <a-dropdown v-if="canMatch">
                <a @click.prevent>勾稽 <DownOutlined /></a>
                <template #overlay>
                  <a-menu @click="(info: any) => openMatch(record, info.key)">
                    <a-menu-item key="REIMB_BANK">配报销</a-menu-item>
                    <a-menu-item key="INVOICE_BANK">配发票</a-menu-item>
                    <a-menu-item key="INTERNAL">内部往来</a-menu-item>
                  </a-menu>
                </template>
              </a-dropdown>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-drawer v-model:open="detailOpen" title="流水详情" :width="760" destroy-on-close>
      <a-spin :spinning="detailLoading">
        <template v-if="detail">
          <a-descriptions :column="2" size="small" bordered>
            <a-descriptions-item label="主体">{{ detail.entityName }}（{{ detail.entityCode }}）</a-descriptions-item>
            <a-descriptions-item label="门店">{{ detail.storeName || '—' }}</a-descriptions-item>
            <a-descriptions-item label="交易时间">{{ day(detail.txnDate) }} {{ detail.txnTime || '' }}</a-descriptions-item>
            <a-descriptions-item label="方向/金额">
              <span :class="detail.direction === 'IN' ? 'green' : 'red'">
                {{ DIRECTION_NAMES[detail.direction] }} {{ money(detail.amount) }}
              </span>
            </a-descriptions-item>
            <a-descriptions-item label="对方户名">{{ detail.counterpartyName }}</a-descriptions-item>
            <a-descriptions-item label="对方账号">{{ detail.counterpartyAccount || '—' }}</a-descriptions-item>
            <a-descriptions-item label="摘要" :span="2">{{ detail.memo || '—' }}</a-descriptions-item>
            <a-descriptions-item label="流水号" :span="2">{{ detail.serialNo }}</a-descriptions-item>
            <a-descriptions-item label="分类">{{ detail.category || '—' }}</a-descriptions-item>
            <a-descriptions-item label="供应商">{{ detail.supplier?.name || '—' }}</a-descriptions-item>
            <a-descriptions-item label="勾稽状态">
              <a-tag :color="matchColor(detail.matchStatus)">{{ MATCH_STATUS_NAMES[detail.matchStatus] }}</a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="已勾稽金额">{{ money(detail.matchedAmount) }}</a-descriptions-item>
          </a-descriptions>

          <div class="drawer-actions" v-if="canMatch">
            <a-dropdown>
              <a-button type="primary" ghost>发起勾稽 <DownOutlined /></a-button>
              <template #overlay>
                <a-menu @click="(info: any) => openMatch(detail!, info.key)">
                  <a-menu-item key="REIMB_BANK">配报销</a-menu-item>
                  <a-menu-item key="INVOICE_BANK">配发票</a-menu-item>
                  <a-menu-item key="INTERNAL">内部往来</a-menu-item>
                </a-menu>
              </template>
            </a-dropdown>
          </div>

          <h4 style="margin-top: 20px">已关联勾稽</h4>
          <a-empty v-if="!detail.matchItems?.length" description="暂无勾稽" :image-style="{ height: '40px' }" />
          <div v-for="item in detail.matchItems" :key="item.id" class="match-row">
            <span>{{ item.leftType }} {{ item.leftId }}</span>
            <span>→</span>
            <span>{{ item.rightType }} {{ item.rightId }}</span>
            <b>{{ money(item.amount) }}</b>
          </div>
        </template>
      </a-spin>
    </a-drawer>

    <MatchDrawer
      v-if="matchState.open"
      v-model:open="matchState.open"
      :type="matchState.type"
      left-type="BANK"
      :left-id="matchState.row?.id || ''"
      @changed="onMatchChanged"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { DownOutlined } from '@ant-design/icons-vue'
import {
  DIRECTION_NAMES,
  MATCH_STATUS_NAMES,
  financeGroupApi,
  type BankListResult,
  type BankTxn,
  type FgEntity,
} from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'
import MatchDrawer from '../components/MatchDrawer.vue'

const auth = useAuthStore()
const canMatch = computed(() => auth.hasPerm('finance:group:match'))
const loading = ref(false)
const detailLoading = ref(false)
const items = ref<BankTxn[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const summary = ref({ inflow: 0, outflow: 0, balance: 0 })
const entities = ref<FgEntity[]>([])
const filters = reactive<{ entityCode?: string; direction?: string; matchStatus?: string; keyword?: string }>({})
const range = ref<[Dayjs, Dayjs] | null>(null)
const detailOpen = ref(false)
const detail = ref<any>(null)
const matchState = reactive<{ open: boolean; type: string; row: BankTxn | null }>({ open: false, type: 'REIMB_BANK', row: null })

const columns = [
  { title: '日期', key: 'date', width: 100, fixed: 'left' as const },
  { title: '主体', key: 'entity', width: 120 },
  { title: '对方', key: 'counterparty', width: 190 },
  { title: '摘要 / 分类', key: 'memo', width: 250 },
  { title: '金额', key: 'amount', width: 150, align: 'right' as const },
  { title: '余额', key: 'balance', width: 130, align: 'right' as const },
  { title: '勾稽', key: 'match', width: 100 },
  { title: '操作', key: 'action', width: 110, fixed: 'right' as const },
]

const entityOptions = computed(() => entities.value.map((e) => ({ value: e.code, label: `${e.code} · ${e.name}` })))

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function day(v: string) {
  return dayjs(v).format('YYYY-MM-DD')
}
function matchColor(status: string) {
  return status === 'SETTLED' || status === 'CONFIRMED' ? 'green' : status === 'SUGGESTED' ? 'orange' : 'default'
}

async function load() {
  loading.value = true
  try {
    const res: BankListResult = await financeGroupApi.bank({
      page: page.value,
      pageSize: pageSize.value,
      entityCode: filters.entityCode,
      direction: filters.direction,
      matchStatus: filters.matchStatus,
      keyword: filters.keyword,
      dateFrom: range.value?.[0]?.format('YYYY-MM-DD'),
      dateTo: range.value?.[1]?.format('YYYY-MM-DD'),
    })
    items.value = res.items
    total.value = res.total
    summary.value = res.summary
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

async function openDetail(row: BankTxn) {
  detailOpen.value = true
  detail.value = null
  detailLoading.value = true
  try {
    detail.value = await financeGroupApi.bankDetail(row.id)
  } finally {
    detailLoading.value = false
  }
}

function openMatch(row: BankTxn, type: string) {
  matchState.row = row
  matchState.type = type
  matchState.open = true
}
async function onMatchChanged() {
  await load()
  if (detail.value) detail.value = await financeGroupApi.bankDetail(detail.value.id)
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
.memo { color: #5d4a38; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.amount { font-weight: 600; }
.green { color: #2f7d5c; }
.red { color: #b03a2e; }
.drawer-actions { margin: 16px 0 4px; }
.match-row { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px dashed #f1e7da; font-size: 13px; }
</style>
