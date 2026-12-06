<template>
  <div v-finance-en class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">财务健康总览</h2>
        <div class="subtle">KPI、现金流勾稽与数据缺口全部来自集团财务中台；缺失不按 0 计</div>
      </div>
      <a-space wrap>
        <a-tag v-if="data" color="blue">{{ data.period.label }}</a-tag>
        <a-button :loading="loading" @click="load">刷新</a-button>
        <a-button v-perm="'finance:report:export'" type="primary" ghost @click="router.push('/finance/reports/exports')">
          导出中心
        </a-button>
      </a-space>
    </div>

    <ReportPeriodFilter :show-entity="false" :show-store="false" @change="onFilterChange" />

    <a-alert
      v-if="data?.restricted"
      type="info"
      show-icon
      style="margin-bottom: 16px"
      message="当前账号没有利润与成本明细权限（finance:report:profit），相关卡片与金额已隐藏"
    />

    <a-spin :spinning="loading">
      <a-row :gutter="[16, 16]">
        <a-col v-for="kpi in data?.kpis || []" :key="kpi.key" :xs="12" :md="8" :xl="6">
          <a-card size="small" class="kpi-card">
            <div class="kpi-head">
              <span class="kpi-label">{{ kpi.label }}</span>
              <ReportStatusTag :status="kpi.status" />
            </div>
            <div class="kpi-value" :class="kpiClass(kpi)">{{ kpiText(kpi) }}</div>
            <div class="kpi-hint">{{ kpiHint(kpi.key) }}</div>
          </a-card>
        </a-col>
      </a-row>

      <a-row :gutter="[16, 16]" style="margin-top: 16px">
        <a-col :xs="24" :xl="12">
          <a-card size="small" title="现金勾稽">
            <a-descriptions :column="2" size="small" bordered>
              <a-descriptions-item label="期初余额">{{ moneyOrPending(data?.cash.opening) }}</a-descriptions-item>
              <a-descriptions-item label="本期净变动">{{ moneyOrPending(data?.cash.netMovement) }}</a-descriptions-item>
              <a-descriptions-item label="期末余额">{{ moneyOrPending(data?.cash.closing) }}</a-descriptions-item>
              <a-descriptions-item label="勾稽差异">
                <span v-if="data?.cash.diff == null" class="muted">待补</span>
                <span v-else :class="data.cash.diff === 0 ? 'green' : 'red'">{{ money(data.cash.diff) }}</span>
              </a-descriptions-item>
            </a-descriptions>
            <div class="muted" style="margin-top: 8px">
              勾稽按 主体 + 银行账号 计算；余额缺失时显示待补，不用流水倒推。
              <a @click="router.push('/finance/reports/cash-flow')">查看现金流量表</a>
            </div>
          </a-card>
        </a-col>

        <a-col :xs="24" :xl="12">
          <a-card size="small" title="数据质量">
            <a-space wrap>
              <a-tag color="green">正常 {{ data?.quality.summary.ok || 0 }}</a-tag>
              <a-tag color="orange">警告 {{ data?.quality.summary.warning || 0 }}</a-tag>
              <a-tag color="red">阻塞 {{ data?.quality.summary.blocking || 0 }}</a-tag>
              <a-tag color="volcano">缺失 {{ data?.quality.summary.missing || 0 }}</a-tag>
            </a-space>
            <div v-if="data?.quality.gaps.length" class="gap-list">
              <div v-for="gap in data.quality.gaps.slice(0, 4)" :key="gap.key" class="gap-item">
                <ReportStatusTag :status="gap.status" />
                <span class="gap-label">{{ gap.label }}</span>
                <span class="muted">{{ gap.reason }}</span>
              </div>
            </div>
            <div v-else class="muted" style="margin-top: 8px">数据质量检查全部通过</div>
            <div style="margin-top: 8px">
              <a @click="router.push('/finance/reports/data-quality')">查看全部检查项</a>
            </div>
          </a-card>
        </a-col>

        <a-col v-if="data?.labor" :xs="24" :xl="12">
          <a-card size="small" title="劳务成本（管理口径）">
            <a-descriptions :column="2" size="small">
              <a-descriptions-item label="劳务税前金额">{{ moneyOrPending(data.labor.pretaxAmount) }}</a-descriptions-item>
              <a-descriptions-item label="与总部凭证差异">
                <span v-if="data.labor.glDifference == null" class="muted">待补</span>
                <span v-else :class="data.labor.glDifference === 0 ? 'green' : 'red'">{{ money(data.labor.glDifference) }}</span>
              </a-descriptions-item>
            </a-descriptions>
            <div class="muted" style="margin-top: 8px">社保、公积金与平台服务费未计入劳务单，需另行确认。</div>
            <div style="margin-top: 8px">
              <a @click="router.push('/finance/reports/labor')">查看劳务成本报表</a>
            </div>
          </a-card>
        </a-col>

        <a-col :xs="24" :xl="12">
          <a-card size="small" title="本期来源数据集">
            <a-table
              :data-source="datasets"
              :columns="datasetColumns"
              row-key="dataset"
              size="small"
              :pagination="false"
              :scroll="{ x: 520 }"
              :locale="{ emptyText: '暂无数据集状态' }"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'dataset'">{{ DATASET_NAMES[record.dataset] || record.dataset }}</template>
                <template v-else-if="column.key === 'batch'">
                  <span v-if="record.latest">{{ record.latest.fileName }}</span>
                  <span v-else class="muted">未导入</span>
                </template>
                <template v-else-if="column.key === 'rows'">
                  <span v-if="record.latest">{{ record.latest.rowsImported }}</span>
                  <span v-else class="muted">—</span>
                </template>
                <template v-else-if="column.key === 'importedAt'">
                  <span v-if="record.latest">{{ day(record.latest.importedAt) }}</span>
                  <span v-else class="muted">—</span>
                </template>
              </template>
            </a-table>
            <div class="muted" style="margin-top: 8px">
              历史批次与导入日志在
              <a @click="router.push('/finance/group/import')">导入中心</a>
            </div>
          </a-card>
        </a-col>
      </a-row>

      <a-card size="small" title="数据缺口（阻塞 / 缺失 / 警告）" style="margin-top: 16px">
        <ReportGapTable :gaps="data?.gaps || []" :loading="loading" @drill="onDrill" />
      </a-card>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { financeGroupApi, type DatasetStatus } from '@/api/finance-group'
import {
  financeReportingApi,
  type OverviewData,
  type OverviewKpi,
  type ReportGap,
  type ReportQuery,
} from '@/api/finance-reporting'
import ReportPeriodFilter from '../components/ReportPeriodFilter.vue'
import ReportGapTable from '../components/ReportGapTable.vue'
import ReportStatusTag from '../components/ReportStatusTag.vue'

const router = useRouter()
const loading = ref(false)
const data = ref<OverviewData | null>(null)
const datasets = ref<DatasetStatus[]>([])
const query = ref<ReportQuery>({})

const DATASET_NAMES: Record<string, string> = {
  BANK: '银行流水',
  REIMBURSEMENT: '报销明细',
  INVOICE_INPUT: '进项发票',
  INVOICE_OUTPUT: '销项发票',
  R09: 'R-09 平台凭证',
  OPERATING: '轻疗经营实收',
  LABOR: '轻疗劳务',
  INTERNAL_TRANSFER: '内部往来',
  MAIN_LEDGER: '主账簿',
  MONTHLY_DETAIL: '月度明细账',
}

const datasetColumns = [
  { title: '数据集', key: 'dataset', dataIndex: 'dataset', width: 160 },
  { title: '最新批次', key: 'batch', width: 200 },
  { title: '导入行数', key: 'rows', width: 90, align: 'right' as const },
  { title: '导入时间', key: 'importedAt', width: 150 },
]

const HINTS: Record<string, string> = {
  revenue: '已确认凭证口径',
  pendingReceipts: '轻疗实收待履约确认',
  storeContribution: '门店直达，未摊总部',
  afterAllocation: '含总部管理分摊',
  operatingCash: '经营类银行流水',
  closingCash: '银行账户期末余额',
  dataCompleteness: '数据质量检查通过率',
  blockingGaps: '需处理后才可对外',
}

const COLORED = new Set(['storeContribution', 'afterAllocation', 'operatingCash'])

onMounted(load)

async function load() {
  loading.value = true
  try {
    const [overview, datasetList] = await Promise.all([
      financeReportingApi.overview(query.value),
      financeGroupApi.datasets().catch(() => [] as DatasetStatus[]),
    ])
    data.value = overview
    datasets.value = datasetList
  } finally {
    loading.value = false
  }
}

function onFilterChange(next: ReportQuery) {
  query.value = next
  load()
}

function onDrill(gap: ReportGap) {
  router.push({
    path: '/finance/reports/data-quality',
    query: { gap: gap.key, period: data.value?.period.value },
  })
}

function money(value: number) {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function moneyOrPending(value: number | null | undefined) {
  return value == null ? '待补' : money(value)
}

function kpiText(kpi: OverviewKpi) {
  if (kpi.amount == null) return '待补'
  if (kpi.unit === 'PERCENT') return `${kpi.amount}%`
  if (kpi.unit === 'COUNT') return `${kpi.amount} 项`
  return money(kpi.amount)
}

function kpiClass(kpi: OverviewKpi) {
  if (kpi.amount == null) return 'pending'
  if (kpi.key === 'blockingGaps') return kpi.amount > 0 ? 'red' : 'green'
  if (!COLORED.has(kpi.key)) return ''
  return kpi.amount >= 0 ? 'green' : 'red'
}

function kpiHint(key: string) {
  return HINTS[key] || ''
}

function day(value: string) {
  return value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—'
}
</script>

<style scoped>
.subtle {
  color: #8c7a68;
  font-size: 13px;
  margin-top: 4px;
}
.kpi-card {
  height: 100%;
  border-top: 3px solid #e3d2bd;
}
.kpi-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.kpi-label {
  color: #8c7a68;
  font-size: 13px;
}
.kpi-value {
  font-size: 22px;
  font-weight: 700;
  color: #4b3621;
  margin-top: 8px;
}
.kpi-value.green {
  color: #2f7d5c;
}
.kpi-value.red {
  color: #b03a2e;
}
.kpi-value.pending {
  color: #b08d57;
  font-size: 18px;
}
.kpi-hint {
  color: #a99a8b;
  font-size: 12px;
  margin-top: 6px;
}
.muted {
  color: #9a8a78;
  font-size: 12px;
}
.green {
  color: #2f7d5c;
}
.red {
  color: #b03a2e;
}
.gap-list {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.gap-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.gap-label {
  color: #5d4a38;
  font-weight: 600;
}
</style>