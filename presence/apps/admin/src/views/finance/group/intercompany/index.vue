<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">公司间往来</h2>
        <div class="subtle">银行内部往来、美团 R-09 调平、关联方开票三套口径并列；矩阵看净额，明细看依据</div>
      </div>
      <a-space wrap>
        <a-date-picker v-model:value="monthDate" picker="month" allow-clear @change="load" />
        <a-button @click="load">刷新</a-button>
        <a-button @click="go('/finance/group/import')">去导入</a-button>
      </a-space>
    </div>

    <a-spin :spinning="loading">
      <a-row :gutter="[16, 16]" class="stat-row">
        <a-col :xs="24" :md="8">
          <a-card class="stat-card primary">
            <div class="stat-label">银行内部往来</div>
            <div class="stat-value">{{ money(data?.summaries.bank.amount) }}</div>
            <div class="stat-hint">{{ data?.summaries.bank.count ?? 0 }} 笔 · {{ data?.summaries.bank.pairs ?? 0 }} 组方向<span v-if="coverageHint('bank')"> · {{ coverageHint('bank') }}</span></div>
          </a-card>
        </a-col>
        <a-col :xs="24" :md="8">
          <a-card class="stat-card">
            <div class="stat-label">美团 R-09 调平</div>
            <div class="stat-value">{{ money(data?.summaries.r09.amount) }}</div>
            <div class="stat-hint">{{ data?.summaries.r09.count ?? 0 }} 笔 1221 内部应收<span v-if="coverageHint('r09')"> · {{ coverageHint('r09') }}</span></div>
          </a-card>
        </a-col>
        <a-col :xs="24" :md="8">
          <a-card class="stat-card">
            <div class="stat-label">关联方开票</div>
            <div class="stat-value">{{ money(data?.summaries.invoice.amount) }}</div>
            <div class="stat-hint">{{ data?.summaries.invoice.count ?? 0 }} 张销项 · 只取销项避免与进项重复<span v-if="coverageHint('invoice')"> · {{ coverageHint('invoice') }}</span></div>
          </a-card>
        </a-col>
      </a-row>

      <a-card size="small">
        <template #title>
          <a-space wrap>
            <span>{{ data?.month || '—' }} 往来矩阵</span>
            <a-tag color="blue">净额 = 正向 - 反向</a-tag>
          </a-space>
        </template>
        <template #extra>
          <a-radio-group v-model:value="activeSource" size="small" button-style="solid" @change="clearPair">
            <a-radio-button value="bank">银行</a-radio-button>
            <a-radio-button value="r09">R-09 调平</a-radio-button>
            <a-radio-button value="invoice">关联方开票</a-radio-button>
          </a-radio-group>
        </template>
        <div class="matrix-wrap">
          <table class="matrix">
            <thead>
              <tr>
                <th class="corner">付款主体 \ 收款主体</th>
                <th v-for="entity in data?.entities || []" :key="entity.code">
                  <b>{{ entity.code }}</b>
                  <div class="entity-name">{{ shortName(entity.name) }}</div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in activeMatrix.rows" :key="row.fromCode">
                <th class="row-head">
                  <b>{{ row.fromCode }}</b>
                  <div class="entity-name">{{ shortName(row.fromName) }}</div>
                </th>
                <td
                  v-for="cell in row.cells"
                  :key="cell.toCode"
                  :class="{ self: row.fromCode === cell.toCode, negative: cell.net < 0, empty: !cell.amount && !cell.net }"
                  @click="selectPair(row.fromCode, cell.toCode)"
                >
                  <template v-if="row.fromCode === cell.toCode">—</template>
                  <template v-else-if="cell.amount || cell.net">
                    <div class="cell-amount" :class="{ neg: cell.net < 0 }">{{ signed(cell.net) }}</div>
                    <div class="cell-sub">{{ cell.count ? `本向 ${compact(cell.amount)} · ${cell.count} 笔` : '反向净额' }}</div>
                  </template>
                  <template v-else>—</template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="matrix-foot">
          <span>发生额合计 {{ money(activeMatrix.total) }}</span>
          <span class="muted">点击单元格筛选下方明细；再点一次取消</span>
        </div>
      </a-card>

      <a-card size="small" style="margin-top: 16px">
        <template #title>
          <a-space wrap>
            <span>{{ sourceName }}明细</span>
            <a-tag v-if="filterFrom && filterTo" closable @close="clearPair">{{ filterFrom }} ⇄ {{ filterTo }}</a-tag>
            <span class="muted">{{ detailRows.length }} 行</span>
          </a-space>
        </template>
        <a-table
          :data-source="detailRows"
          :columns="detailColumns"
          row-key="id"
          size="small"
          :pagination="{ pageSize: 10, showSizeChanger: false }"
          :scroll="{ x: 900 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'date'">{{ day(record.date) }}</template>
            <template v-else-if="column.key === 'pair'">
              <b>{{ record.fromCode }}</b>
              <span class="muted"> → </span>
              <b>{{ record.toCode }}</b>
            </template>
            <template v-else-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'refNo'">{{ record.refNo || '—' }}</template>
            <template v-else-if="column.key === 'memo'">
              <div>{{ record.memo || '—' }}</div>
              <div v-if="record.aux" class="muted">{{ record.aux }}</div>
            </template>
          </template>
        </a-table>
        <a-empty v-if="!detailRows.length" description="当前口径与期间没有往来明细" />
      </a-card>

      <a-card size="small" title="口径说明" style="margin-top: 16px">
        <ul class="notes">
          <li v-for="note in data?.notes || []" :key="note">{{ note }}</li>
        </ul>
      </a-card>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import dayjs, { Dayjs } from 'dayjs'
import { financeGroupApi, type IntercompanyDetail, type IntercompanyOverview } from '@/api/finance-group'

type SourceKey = 'bank' | 'r09' | 'invoice'

const router = useRouter()
const loading = ref(false)
const data = ref<IntercompanyOverview | null>(null)
const monthDate = ref<Dayjs | null>(null)
const activeSource = ref<SourceKey>('bank')
const filterFrom = ref('')
const filterTo = ref('')

const detailColumns = [
  { title: '日期', key: 'date', width: 110 },
  { title: '方向', key: 'pair', width: 110 },
  { title: '金额', key: 'amount', width: 140, align: 'right' as const },
  { title: '流水/凭证号', key: 'refNo', width: 220 },
  { title: '摘要 / 辅助', key: 'memo' },
]

const activeMatrix = computed(() => data.value?.matrices[activeSource.value] || { total: 0, rows: [] })
const sourceName = computed(() => ({ bank: '银行内部往来', r09: 'R-09 调平', invoice: '关联方开票' })[activeSource.value])
const detailRows = computed(() => {
  const rows = data.value?.details[activeSource.value] || []
  if (!filterFrom.value || !filterTo.value) return rows
  return rows.filter(
    (row) =>
      (row.fromCode === filterFrom.value && row.toCode === filterTo.value) ||
      (row.fromCode === filterTo.value && row.toCode === filterFrom.value),
  )
})

function coverageHint(source: 'bank' | 'r09' | 'invoice') {
  const latest = data.value?.coverage?.[source]
  if (!latest) return '尚无数据'
  if (latest === data.value?.month) return ''
  return `最新 ${latest}`
}

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function signed(v: number) {
  const value = Number(v || 0)
  return `${value < 0 ? '-' : ''}¥${Math.abs(value).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function compact(v: number) {
  const value = Math.abs(Number(v || 0))
  if (value >= 10000) return `${(value / 10000).toFixed(1)}万`
  return value.toLocaleString('zh-CN')
}
function shortName(name: string) {
  return (name || '').replace(/^上海/, '').replace(/有限公司$/, '').replace(/健康管理$/, '')
}
function day(v: string) {
  return v ? dayjs(v).format('YYYY-MM-DD') : '—'
}
function selectPair(from: string, to: string) {
  if (from === to) return
  if (filterFrom.value === from && filterTo.value === to) {
    clearPair()
    return
  }
  filterFrom.value = from
  filterTo.value = to
}
function clearPair() {
  filterFrom.value = ''
  filterTo.value = ''
}
function go(path: string) {
  router.push(path)
}

async function load() {
  loading.value = true
  try {
    const month = monthDate.value ? monthDate.value.format('YYYY-MM') : undefined
    data.value = await financeGroupApi.intercompany(month)
    if (!monthDate.value && data.value?.month) monthDate.value = dayjs(`${data.value.month}-01`)
  } finally {
    loading.value = false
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
.stat-value { font-size: 22px; font-weight: 700; color: #4b3621; margin-top: 6px; word-break: break-all; }
.stat-hint { color: #a99a8b; font-size: 12px; margin-top: 6px; }
.matrix-wrap { overflow-x: auto; padding-bottom: 4px; }
.matrix { width: 100%; border-collapse: separate; border-spacing: 4px; min-width: 860px; }
.matrix th, .matrix td { border-radius: 6px; padding: 8px 10px; text-align: center; font-size: 12px; }
.matrix thead th { background: #f7f1e8; color: #5b4633; font-weight: 600; }
.matrix .corner { text-align: left; min-width: 150px; }
.entity-name { color: #9a8a78; font-size: 11px; font-weight: 400; margin-top: 2px; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.matrix .row-head { background: #f7f1e8; text-align: left; min-width: 120px; }
.matrix td { background: #fffdf9; border: 1px solid #f0e6d8; cursor: pointer; min-width: 108px; }
.matrix td:hover { border-color: #c9a98f; }
.matrix td.self { background: #faf6f0; color: #c2b3a2; cursor: default; }
.matrix td.empty { color: #c2b3a2; cursor: default; }
.matrix td.negative { background: #fdf4f2; }
.cell-amount { color: #2f6f56; font-weight: 700; font-size: 13px; }
.cell-amount.neg { color: #b03a2e; }
.cell-sub { color: #9a8a78; font-size: 11px; margin-top: 3px; }
.matrix-foot { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 10px; color: #4b3621; font-size: 13px; }
.muted { color: #9a8a78; font-size: 12px; }
.notes { margin: 0; padding-left: 20px; color: #5d4a38; line-height: 1.9; font-size: 13px; }
</style>