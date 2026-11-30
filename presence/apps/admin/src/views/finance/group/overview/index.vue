<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">集团财务总览</h2>
        <div class="subtle">以现有流水、报销、发票数据出经营口径，不替代金蝶法定总账</div>
      </div>
      <a-space wrap>
        <a-date-picker v-model:value="monthDate" picker="month" allow-clear @change="load" />
        <a-button @click="load">刷新</a-button>
        <a-button v-if="canMatch" type="primary" ghost :loading="suggesting" @click="runSuggest">生成勾稽建议</a-button>
      </a-space>
    </div>

    <a-spin :spinning="loading">
      <a-row :gutter="[16, 16]" class="stat-row">
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="stat-card primary">
            <div class="stat-label">银行账户余额</div>
            <div class="stat-value">{{ money(data?.cards.bankBalance) }}</div>
            <div class="stat-hint">各主体最新一笔流水余额合计</div>
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="stat-card">
            <div class="stat-label">{{ data?.month }} 银行流入</div>
            <div class="stat-value green">{{ money(data?.cards.bankInflow) }}</div>
            <div class="stat-hint">经营性 + 往来 + 借款等全部流入</div>
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="stat-card">
            <div class="stat-label">{{ data?.month }} 银行流出</div>
            <div class="stat-value red">{{ money(data?.cards.bankOutflow) }}</div>
            <div class="stat-hint">含报销打款、供应商付款、内部调拨</div>
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="stat-card">
            <div class="stat-label">{{ data?.month }} 报销支出</div>
            <div class="stat-value">{{ money(data?.cards.reimbExpense) }}</div>
            <div class="stat-hint">报销主表 + 2025 主账，按发生月</div>
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="stat-card">
            <div class="stat-label">未勾稽流水</div>
            <div class="stat-value orange">{{ data?.cards.bankUnmatched ?? 0 }} 笔</div>
            <div class="stat-hint">全期间，含历史未匹配</div>
          </a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card class="stat-card clickable" @click="go('/finance/group/import')">
            <div class="stat-label">待确认事项</div>
            <div class="stat-value orange">{{ data?.cards.exceptionOpen ?? 0 }} 条</div>
            <div class="stat-hint">缺票 {{ data?.cards.reimbMissingInvoice ?? 0 }} · 待付 {{ data?.cards.reimbUnpaid ?? 0 }}</div>
          </a-card>
        </a-col>
      </a-row>

      <a-row :gutter="[16, 16]" style="margin-top: 4px">
        <a-col :xs="24" :xl="14">
          <a-card title="近 12 个月资金与报销趋势" size="small">
            <a-table
              :data-source="data?.trend || []"
              :columns="trendColumns"
              row-key="month"
              size="small"
              :pagination="false"
              :scroll="{ x: 620 }"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'month'">{{ record.month }}</template>
                <template v-else-if="column.key === 'bankIn'">
                  <div class="bar-cell">
                    <span class="num green">+{{ compact(record.bankIn) }}</span>
                    <div class="bar"><i class="in" :style="{ width: barWidth(record.bankIn, maxTrend) }" /></div>
                  </div>
                </template>
                <template v-else-if="column.key === 'bankOut'">
                  <div class="bar-cell">
                    <span class="num red">-{{ compact(record.bankOut) }}</span>
                    <div class="bar"><i class="out" :style="{ width: barWidth(record.bankOut, maxTrend) }" /></div>
                  </div>
                </template>
                <template v-else-if="column.key === 'reimb'">{{ money(record.reimbExpense) }}</template>
              </template>
            </a-table>
          </a-card>
        </a-col>
        <a-col :xs="24" :xl="10">
          <a-card title="数据新鲜度" size="small">
            <div v-for="d in data?.datasets || []" :key="d.dataset" class="dataset-line">
              <span class="dataset-name">{{ DATASET_NAMES[d.dataset] || d.dataset }}</span>
              <a-tag v-if="d.latest" :color="d.latest.status === 'IMPORTED' ? 'green' : d.latest.status === 'PARTIAL' ? 'orange' : 'red'">
                {{ d.latest.rowsImported }} 行
              </a-tag>
              <a-tag v-else>未导入</a-tag>
              <span class="muted">{{ d.latest ? day(d.latest.importedAt) : '—' }}</span>
            </div>
            <div class="fresh-actions">
              <a @click="go('/finance/group/import')">去导入中心 →</a>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <a-card title="各主体经营与资金状态" size="small" style="margin-top: 16px">
        <a-table
          :data-source="data?.entities || []"
          :columns="entityColumns"
          row-key="code"
          size="small"
          :pagination="false"
          :scroll="{ x: 980 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              <b>{{ record.code }}</b>
              <span class="muted" style="margin-left: 6px">{{ record.name }}</span>
            </template>
            <template v-else-if="column.key === 'balance'">
              <b>{{ money(record.balance) }}</b>
              <div class="muted">{{ record.balanceDate ? day(record.balanceDate) : '无流水' }}</div>
            </template>
            <template v-else-if="column.key === 'bankIn'"><span class="green">+{{ money(record.bankIn) }}</span></template>
            <template v-else-if="column.key === 'bankOut'"><span class="red">-{{ money(record.bankOut) }}</span></template>
            <template v-else-if="column.key === 'reimb'">{{ money(record.reimbExpense) }}</template>
            <template v-else-if="column.key === 'invoice'">
              {{ money(record.invoiceInput) }}
              <div class="muted">销项 {{ money(record.invoiceOutput) }}</div>
            </template>
            <template v-else-if="column.key === 'unmatched'">
              <a-tag :color="record.unmatchedBank ? 'orange' : 'green'">{{ record.unmatchedBank }} 笔</a-tag>
            </template>
          </template>
        </a-table>
      </a-card>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import dayjs, { Dayjs } from 'dayjs'
import { message } from 'ant-design-vue'
import { useAuthStore } from '@/stores/auth'
import { DATASET_NAMES, financeGroupApi, type OverviewResult } from '@/api/finance-group'

const router = useRouter()
const auth = useAuthStore()
const canMatch = computed(() => auth.hasPerm('finance:group:match'))
const loading = ref(false)
const suggesting = ref(false)
const data = ref<OverviewResult | null>(null)
const monthDate = ref<Dayjs | null>(null)

const trendColumns = [
  { title: '月份', key: 'month', width: 90 },
  { title: '银行流入', key: 'bankIn', width: 190 },
  { title: '银行流出', key: 'bankOut', width: 190 },
  { title: '报销支出', key: 'reimb', align: 'right' as const },
]
const entityColumns = [
  { title: '主体', key: 'name' },
  { title: '最新余额', key: 'balance', width: 160 },
  { title: '本月流入', key: 'bankIn', width: 140, align: 'right' as const },
  { title: '本月流出', key: 'bankOut', width: 140, align: 'right' as const },
  { title: '本月报销支出', key: 'reimb', width: 130, align: 'right' as const },
  { title: '本月进项 / 销项', key: 'invoice', width: 170, align: 'right' as const },
  { title: '未勾稽支出', key: 'unmatched', width: 110 },
]

const maxTrend = computed(() => Math.max(1, ...(data.value?.trend || []).flatMap((t) => [t.bankIn, t.bankOut])))

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function compact(v: number) {
  if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(1)}万`
  return Number(v || 0).toLocaleString('zh-CN')
}
function barWidth(v: number, max: number) {
  return `${Math.max(2, Math.round((v / max) * 100))}%`
}
function day(v: string) {
  return dayjs(v).format('YYYY-MM-DD')
}
function go(path: string) {
  router.push(path)
}

async function load() {
  loading.value = true
  try {
    const month = monthDate.value ? monthDate.value.format('YYYY-MM') : undefined
    data.value = await financeGroupApi.overview(month)
    if (!monthDate.value && data.value?.month) monthDate.value = dayjs(`${data.value.month}-01`)
  } finally {
    loading.value = false
  }
}

async function runSuggest() {
  suggesting.value = true
  try {
    const results = await financeGroupApi.autoSuggest({ limit: 20 })
    const created = results.reduce((s, r: any) => s + (r.created || 0), 0)
    message.success(`已生成 ${created} 组勾稽建议，请到各页面确认`)
  } finally {
    suggesting.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.stat-row { margin-bottom: 16px; }
.stat-card { height: 100%; border-top: 3px solid #e3d2bd; }
.stat-card.primary { border-top-color: #6b463c; }
.stat-card.clickable { cursor: pointer; }
.stat-label { color: #8c7a68; font-size: 13px; }
.stat-value { font-size: 22px; font-weight: 700; color: #4b3621; margin-top: 6px; word-break: break-all; }
.stat-value.green { color: #2f7d5c; }
.stat-value.red { color: #b03a2e; }
.stat-value.orange { color: #c47b27; }
.stat-hint { color: #a99a8b; font-size: 12px; margin-top: 6px; }
.green { color: #2f7d5c; }
.red { color: #b03a2e; }
.muted { color: #9a8a78; font-size: 12px; }
.bar-cell { display: flex; align-items: center; gap: 8px; }
.bar-cell .num { width: 90px; font-size: 12px; text-align: right; }
.bar { flex: 1; height: 8px; background: #f4ece2; border-radius: 4px; overflow: hidden; }
.bar i { display: block; height: 100%; border-radius: 4px; }
.bar i.in { background: #7fb69a; }
.bar i.out { background: #d29b91; }
.dataset-line { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px dashed #f1e7da; }
.dataset-name { flex: 1; color: #4b3621; font-size: 13px; }
.fresh-actions { margin-top: 10px; text-align: right; }
</style>
