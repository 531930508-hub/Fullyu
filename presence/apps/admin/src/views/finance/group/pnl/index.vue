<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">损益看板</h2>
        <div class="subtle">管理口径与现金口径并列，缺口单列，不用银行余额倒推利润</div>
      </div>
      <a-space wrap>
        <a-radio-group v-model:value="periodType" size="small" button-style="solid" @change="onTypeChange">
          <a-radio-button value="month">月度</a-radio-button>
          <a-radio-button value="quarter">季度</a-radio-button>
        </a-radio-group>
        <a-date-picker v-if="periodType === 'month'" v-model:value="monthDate" picker="month" allow-clear @change="load" />
        <a-date-picker v-else v-model:value="quarterDate" picker="quarter" allow-clear @change="load" />
        <a-button @click="load">刷新</a-button>
        <a-button @click="go('/finance/group/import')">去导入</a-button>
      </a-space>
    </div>

    <a-spin :spinning="loading">
      <a-row :gutter="[16, 16]" class="stat-row">
        <a-col :xs="12" :md="6">
          <a-card class="stat-card primary">
            <div class="stat-label">管理收入</div>
            <div class="stat-value">{{ money(data?.totals.revenue) }}</div>
            <div class="stat-hint">R-09 平台收入（已扣平台退款）</div>
          </a-card>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-card class="stat-card">
            <div class="stat-label">贡献毛利</div>
            <div class="stat-value" :class="(data?.totals.contribution || 0) >= 0 ? 'green' : 'red'">{{ money(data?.totals.contribution) }}</div>
            <div class="stat-hint">收入 - 佣金 - 推广 - 报销经营费用</div>
          </a-card>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-card class="stat-card">
            <div class="stat-label">贡献毛利率</div>
            <div class="stat-value">{{ percent(data?.totals.margin) }}</div>
            <div class="stat-hint">未含工资社保、房租、折旧</div>
          </a-card>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-card class="stat-card">
            <div class="stat-label">银行净流入</div>
            <div class="stat-value" :class="(data?.totals.cashNet || 0) >= 0 ? 'green' : 'red'">{{ money(data?.totals.cashNet) }}</div>
            <div class="stat-hint">流入 {{ money(data?.totals.cashIn) }} · 流出 {{ money(data?.totals.cashOut) }}</div>
          </a-card>
        </a-col>
      </a-row>

      <a-card size="small">
        <template #title>
          <a-space wrap>
            <span>{{ data?.label || '—' }} 各主体损益</span>
            <a-tag color="blue">{{ data?.months.join(' + ') }}</a-tag>
          </a-space>
        </template>
        <a-table
          :data-source="data?.rows || []"
          :columns="columns"
          row-key="code"
          size="small"
          :pagination="false"
          :scroll="{ x: 1320 }"
          :custom-row="(record: any) => ({ onClick: () => openDetail(record) })"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              <b>{{ record.code }}</b>
              <div class="muted">{{ record.name }}</div>
            </template>
            <template v-else-if="column.key === 'revenue'">{{ money(record.management.revenue) }}</template>
            <template v-else-if="column.key === 'commission'">{{ money(record.management.commission) }}</template>
            <template v-else-if="column.key === 'promotion'">{{ money(record.management.promotion) }}</template>
            <template v-else-if="column.key === 'expense'">
              {{ money(record.management.reimbExpense) }}
              <div v-if="record.management.reimbAd" class="muted">另推广 {{ money(record.management.reimbAd) }}</div>
            </template>
            <template v-else-if="column.key === 'contribution'">
              <b :class="record.management.contribution >= 0 ? 'green' : 'red'">{{ money(record.management.contribution) }}</b>
              <div class="muted">{{ percent(record.management.margin) }}</div>
            </template>
            <template v-else-if="column.key === 'cash'">
              <div>入 {{ money(record.cash.inflow) }}</div>
              <div class="muted">出 {{ money(record.cash.outflow) }}</div>
            </template>
            <template v-else-if="column.key === 'balance'">
              {{ money(record.cash.balance) }}
              <div class="muted">{{ record.cash.balanceDate ? day(record.cash.balanceDate) : '无流水' }}</div>
            </template>
            <template v-else-if="column.key === 'status'">
              <a-tag :color="statusColor(record.status)">{{ STATUS_NAMES[record.status] || record.status }}</a-tag>
            </template>
          </template>
          <template #summary>
            <a-table-summary-row v-if="data">
              <a-table-summary-cell><b>合计</b></a-table-summary-cell>
              <a-table-summary-cell align="right"><b>{{ money(data.totals.revenue) }}</b></a-table-summary-cell>
              <a-table-summary-cell align="right">{{ money(data.totals.commission) }}</a-table-summary-cell>
              <a-table-summary-cell align="right">{{ money(data.totals.promotion) }}</a-table-summary-cell>
              <a-table-summary-cell align="right">{{ money(data.totals.reimbExpense) }}</a-table-summary-cell>
              <a-table-summary-cell align="right">
                <b>{{ money(data.totals.contribution) }}</b>
                <div class="muted">{{ percent(data.totals.margin) }}</div>
              </a-table-summary-cell>
              <a-table-summary-cell align="right">
                <div>入 {{ money(data.totals.cashIn) }}</div>
                <div class="muted">出 {{ money(data.totals.cashOut) }}</div>
              </a-table-summary-cell>
              <a-table-summary-cell align="right">{{ money(data.totals.cashNet) }}</a-table-summary-cell>
              <a-table-summary-cell />
            </a-table-summary-row>
          </template>
        </a-table>
        <div class="muted" style="margin-top: 8px">点击主体行查看构成明细；金额为管理口径，现金口径只作校验。</div>
      </a-card>

      <a-row :gutter="[16, 16]" style="margin-top: 16px">
        <a-col :xs="24" :xl="13">
          <a-card size="small" title="口径缺口（不补数，单列说明）">
            <a-table :data-source="data?.gaps || []" :columns="gapColumns" row-key="key" size="small" :pagination="false">
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'status'">
                  <a-tag :color="gapColor(record.status)">{{ GAP_STATUS_NAMES[record.status] || record.status }}</a-tag>
                </template>
                <template v-else-if="column.key === 'amount'">
                  <span v-if="record.amount != null">{{ money(record.amount) }}</span>
                  <span v-else class="muted">—</span>
                  <div v-if="record.count" class="muted">{{ record.count }} 笔</div>
                </template>
              </template>
            </a-table>
          </a-card>
        </a-col>
        <a-col :xs="24" :xl="11">
          <a-card size="small" title="口径说明">
            <ul class="notes">
              <li v-for="note in data?.notes || []" :key="note">{{ note }}</li>
            </ul>
            <a-divider style="margin: 12px 0" />
            <div class="legend">
              <div><a-tag color="green">完整</a-tag> 平台凭证、报销、银行流水都有数据</div>
              <div><a-tag color="orange">部分</a-tag> 缺平台凭证或报销，数字只反映已接入部分</div>
              <div><a-tag color="red">无数据</a-tag> 该主体本期没有进入任何数据源</div>
            </div>
          </a-card>
        </a-col>
      </a-row>
    </a-spin>

    <a-drawer v-model:open="detailOpen" :title="detailTitle" :width="1050" destroy-on-close>
      <a-spin :spinning="detailLoading">
        <a-space wrap style="margin-bottom: 12px">
          <a-select v-model:value="detailCategory" style="width: 220px" @change="loadDetail">
            <a-select-option value="all">全部构成</a-select-option>
            <a-select-option value="revenue">平台收入</a-select-option>
            <a-select-option value="commission">平台佣金</a-select-option>
            <a-select-option value="promotion">平台推广费</a-select-option>
            <a-select-option v-for="category in CATEGORIES" :key="category" :value="category">{{ category }}</a-select-option>
          </a-select>
          <span class="muted">共 {{ detail?.total || 0 }} 行 · 金额 {{ money(detail?.amount) }}</span>
          <span v-if="detail && detail.total > 500" class="muted">只展示前 500 行</span>
        </a-space>
        <a-table :data-source="detail?.items || []" :columns="detailColumns" row-key="id" size="small" :pagination="{ pageSize: 20, showSizeChanger: false }" :scroll="{ x: 980 }">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'date'">{{ day(record.date) }}</template>
            <template v-else-if="column.key === 'source'">
              <a-tag :color="record.source === 'R09' ? 'purple' : 'default'">{{ record.source === 'R09' ? 'R-09' : '报销' }}</a-tag>
            </template>
            <template v-else-if="column.key === 'amount'">
              <span :class="record.amount >= 0 ? 'green' : 'red'">{{ money(record.amount) }}</span>
            </template>
            <template v-else-if="column.key === 'aux'">{{ record.aux || '—' }}</template>
          </template>
        </a-table>
        <a-empty v-if="detail && !detail.items.length" description="该分类下没有明细" />
      </a-spin>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import dayjs, { Dayjs } from 'dayjs'
import { financeGroupApi, type PnlBoard, type PnlDetail, type PnlRow } from '@/api/finance-group'

const router = useRouter()
const loading = ref(false)
const periodType = ref<'month' | 'quarter'>('month')
const monthDate = ref<Dayjs | null>(null)
const quarterDate = ref<Dayjs | null>(null)
const data = ref<PnlBoard | null>(null)

const detailOpen = ref(false)
const detailLoading = ref(false)
const detail = ref<PnlDetail | null>(null)
const detailEntity = ref<PnlRow | null>(null)
const detailCategory = ref('all')

const CATEGORIES = ['工资薪酬', '房租物业', '差旅交通', '招待餐饮', '办公行政', '咨询服务', '采购耗材', '其他/未分类', '装修/资产（未进损益）', '推广费（报销）']
const STATUS_NAMES: Record<string, string> = {
  EMPTY: '无数据',
  MISSING_R09: '缺平台凭证',
  MISSING_REIMBURSEMENT: '缺报销',
  PARTIAL: '部分数据',
  UNALLOCATED: '待归属主体',
}
const GAP_STATUS_NAMES: Record<string, string> = {
  missing: '未接入',
  pending: '待补数',
  warning: '需确认',
  ok: '正常',
}

const columns = [
  { title: '主体', key: 'name', width: 170, fixed: 'left' as const },
  { title: '平台收入', key: 'revenue', width: 130, align: 'right' as const },
  { title: '平台佣金', key: 'commission', width: 120, align: 'right' as const },
  { title: '平台推广', key: 'promotion', width: 120, align: 'right' as const },
  { title: '报销经营费用', key: 'expense', width: 150, align: 'right' as const },
  { title: '贡献毛利 / 率', key: 'contribution', width: 150, align: 'right' as const },
  { title: '银行收付', key: 'cash', width: 150, align: 'right' as const },
  { title: '最新余额', key: 'balance', width: 150, align: 'right' as const },
  { title: '数据状态', key: 'status', width: 110, fixed: 'right' as const },
]
const gapColumns = [
  { title: '缺口项', dataIndex: 'label', width: 190 },
  { title: '状态', key: 'status', width: 90 },
  { title: '涉及金额', key: 'amount', width: 130, align: 'right' as const },
  { title: '说明', dataIndex: 'reason' },
]
const detailColumns = [
  { title: '日期', key: 'date', width: 110 },
  { title: '来源', key: 'source', width: 80 },
  { title: '主体', dataIndex: 'entityCode', width: 80 },
  { title: '单据号', dataIndex: 'refNo', width: 210 },
  { title: '摘要', dataIndex: 'summary' },
  { title: '科目', key: 'account', width: 210, customRender: ({ record }: any) => `${record.accountCode} ${record.accountName}` },
  { title: '金额', key: 'amount', width: 130, align: 'right' as const },
  { title: '辅助', key: 'aux', width: 180 },
]

const detailTitle = computed(() => {
  if (!detailEntity.value) return '构成明细'
  return `${detailEntity.value.code} ${detailEntity.value.name} · 构成明细`
})

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function percent(v: number | null | undefined) {
  if (v == null || !Number.isFinite(Number(v))) return '—'
  return `${(Number(v) * 100).toFixed(1)}%`
}
function day(v: string | null | undefined) {
  return v ? dayjs(v).format('YYYY-MM-DD') : '—'
}
function statusColor(status: string) {
  return status === 'PARTIAL' ? 'orange' : status === 'EMPTY' ? 'red' : status === 'UNALLOCATED' ? 'orange' : status === 'MISSING_R09' ? 'orange' : 'red'
}
function gapColor(status: string) {
  return status === 'ok' ? 'green' : status === 'warning' ? 'orange' : status === 'pending' ? 'blue' : 'red'
}
function go(path: string) {
  router.push(path)
}

function periodParam() {
  if (periodType.value === 'month') {
    return monthDate.value ? monthDate.value.format('YYYY-MM') : undefined
  }
  if (!quarterDate.value) return `${dayjs().year()}-Q${Math.floor(dayjs().month() / 3) + 1}`
  const q = Math.floor(quarterDate.value.month() / 3) + 1
  return `${quarterDate.value.year()}-Q${q}`
}
function onTypeChange() {
  load()
}

async function load() {
  loading.value = true
  try {
    data.value = await financeGroupApi.pnl(periodParam())
    if (data.value) {
      if (periodType.value === 'quarter' && /^\d{4}-Q[1-4]$/.test(data.value.period)) {
        const year = Number(data.value.period.slice(0, 4))
        const q = Number(data.value.period.slice(6))
        quarterDate.value = dayjs(`${year}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`)
      } else if (periodType.value === 'month' && /^\d{4}-\d{2}$/.test(data.value.period)) {
        monthDate.value = dayjs(`${data.value.period}-01`)
      }
    }
  } finally {
    loading.value = false
  }
}

async function openDetail(row: PnlRow) {
  detailEntity.value = row
  detailCategory.value = 'all'
  detailOpen.value = true
  await loadDetail()
}
async function loadDetail() {
  if (!detailEntity.value || !data.value) return
  detailLoading.value = true
  try {
    detail.value = await financeGroupApi.pnlDetail({
      period: data.value.period,
      entityCode: detailEntity.value.code,
      category: detailCategory.value,
    })
  } finally {
    detailLoading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.stat-row { margin-bottom: 16px; }
.stat-card { height: 100%; border-top: 3px solid #e3d2bd; }
.stat-card.primary { border-top-color: #6b463c; }
.stat-label { color: #8c7a68; font-size: 13px; }
.stat-value { font-size: 22px; font-weight: 700; color: #4b3621; margin-top: 6px; }
.stat-value.green { color: #2f7d5c; }
.stat-value.red { color: #b03a2e; }
.stat-hint { color: #a99a8b; font-size: 12px; margin-top: 6px; }
.green { color: #2f7d5c; }
.red { color: #b03a2e; }
.muted { color: #9a8a78; font-size: 12px; }
.notes { margin: 0; padding-left: 20px; color: #5d4a38; line-height: 1.9; font-size: 13px; }
.legend { color: #5d4a38; font-size: 12px; line-height: 2; }
</style>