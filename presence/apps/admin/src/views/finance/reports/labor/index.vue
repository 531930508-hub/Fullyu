<template>
  <div v-finance-en class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">劳务成本</h2>
        <div class="subtle">按门店分摊管理劳务成本，与总部法定凭证劳务行并列对差异；社保公积金未齐单独提示</div>
      </div>
      <a-space wrap>
        <a-tag v-if="data" color="blue">{{ data.period.label }}</a-tag>
        <a-button :loading="loading" @click="load">刷新</a-button>
      </a-space>
    </div>

    <ReportPeriodFilter :show-entity="false" :show-store="false" @change="onFilterChange" />

    <a-alert
      v-if="data?.restricted"
      type="info"
      show-icon
      style="margin-bottom: 16px"
      message="当前账号没有利润与成本明细权限（finance:report:profit），金额字段已隐藏"
    />

    <a-spin :spinning="loading">
      <a-row :gutter="[16, 16]">
        <a-col :xs="12" :md="6">
          <a-card size="small"><div class="stat-label">劳务总时长</div><div class="stat-value">{{ data?.data.totals.duration ?? 0 }}</div></a-card>
        </a-col>
        <a-col v-if="!data?.restricted" :xs="12" :md="6">
          <a-card size="small"><div class="stat-label">管理口径税前劳务</div><div class="stat-value">{{ moneyOrPending(data?.data.totals.pretaxAmount) }}</div></a-card>
        </a-col>
        <a-col v-if="!data?.restricted" :xs="12" :md="6">
          <a-card size="small"><div class="stat-label">代扣个税</div><div class="stat-value">{{ moneyOrPending(data?.data.totals.taxWithheld) }}</div></a-card>
        </a-col>
        <a-col v-if="!data?.restricted" :xs="12" :md="6">
          <a-card size="small">
            <div class="stat-label">总部凭证劳务差额</div>
            <div class="stat-value" :class="(data?.data.glDifference ?? 0) === 0 ? '' : 'red'">
              {{ data?.data.glDifference == null ? '待补' : money(data.data.glDifference) }}
            </div>
          </a-card>
        </a-col>
      </a-row>

      <a-card v-if="!data?.restricted" size="small" title="总部凭证对照（法定口径）" style="margin-top: 16px">
        <a-descriptions :column="3" size="small" bordered>
          <a-descriptions-item label="总部凭证劳务金额">{{ moneyOrPending(data?.data.gl?.laborAmount) }}</a-descriptions-item>
          <a-descriptions-item label="涉及凭证数">{{ data?.data.gl?.voucherCount ?? 0 }}</a-descriptions-item>
          <a-descriptions-item label="与管理口径差额">
            <span v-if="data?.data.glDifference == null" class="pending">待补</span>
            <span v-else :class="data.data.glDifference === 0 ? 'green' : 'red'">{{ money(data.data.glDifference) }}</span>
          </a-descriptions-item>
        </a-descriptions>
        <div class="muted" style="margin-top: 8px">
          管理口径税前劳务来自轻疗劳务明细；总部凭证按劳务科目映射行取数，两者差异只解释、不强制调平。
        </div>
      </a-card>

      <a-card size="small" title="按门店汇总" style="margin-top: 16px">
        <a-table
          :data-source="data?.data.stores || []"
          :columns="storeColumns"
          row-key="rowKey"
          size="small"
          :pagination="false"
          :scroll="{ x: restricted ? 620 : 1180 }"
          :locale="{ emptyText: '本期没有轻疗劳务数据' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'weightedCoefficient'">{{ record.weightedCoefficient ?? '—' }}</template>
            <template v-else-if="column.key === 'payAmount'">{{ moneyOrPending(record.payAmount) }}</template>
            <template v-else-if="column.key === 'otherAdjustment'">{{ moneyOrPending(record.otherAdjustment) }}</template>
            <template v-else-if="column.key === 'pretaxAmount'"><b>{{ moneyOrPending(record.pretaxAmount) }}</b></template>
            <template v-else-if="column.key === 'taxWithheld'">{{ moneyOrPending(record.taxWithheld) }}</template>
            <template v-else-if="column.key === 'netPay'">{{ moneyOrPending(record.netPay) }}</template>
            <template v-else-if="column.key === 'status'">
              <ReportStatusTag :status="record.storeName === '未归属' ? 'PENDING' : 'ACTUAL'" />
            </template>
          </template>
        </a-table>
      </a-card>

      <a-card size="small" title="疗愈师明细" style="margin-top: 16px">
        <a-table
          :data-source="therapistRows"
          :columns="therapistColumns"
          row-key="rowKey"
          size="small"
          :pagination="{ pageSize: 20, showSizeChanger: false }"
          :scroll="{ x: restricted ? 620 : 1080 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'payAmount'">{{ moneyOrPending(record.payAmount) }}</template>
            <template v-else-if="column.key === 'pretaxAmount'"><b>{{ moneyOrPending(record.pretaxAmount) }}</b></template>
            <template v-else-if="column.key === 'taxWithheld'">{{ moneyOrPending(record.taxWithheld) }}</template>
            <template v-else-if="column.key === 'netPay'">{{ moneyOrPending(record.netPay) }}</template>
            <template v-else-if="column.key === 'action'">
              <a @click="goBatch(record.importBatchId)">查看批次</a>
            </template>
          </template>
        </a-table>
      </a-card>

      <a-card size="small" title="数据缺口" style="margin-top: 16px">
        <a-alert
          v-if="employerCostGap"
          type="warning"
          show-icon
          style="margin-bottom: 12px"
          message="社保、公积金与平台服务费未纳入劳务明细，税前劳务不等于雇主总成本"
        />
        <ReportGapTable :gaps="data?.gaps || []" :loading="loading" @drill="onGapDrill" />
      </a-card>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { financeReportingApi, type ReportGap, type ReportQuery } from '@/api/finance-reporting'
import ReportPeriodFilter from '../components/ReportPeriodFilter.vue'
import ReportGapTable from '../components/ReportGapTable.vue'
import ReportStatusTag from '../components/ReportStatusTag.vue'

const router = useRouter()
const loading = ref(false)
const data = ref<Awaited<ReturnType<typeof financeReportingApi.labor>> | null>(null)
const query = ref<ReportQuery>({})

const restricted = computed(() => Boolean(data.value?.restricted))

const storeColumns = computed(() => {
  const columns: Array<Record<string, unknown>> = [
    { title: '门店', key: 'storeName', dataIndex: 'storeName', width: 150 },
    { title: '人数', key: 'therapistCount', dataIndex: 'therapistCount', width: 70, align: 'right' },
    { title: '时长', key: 'duration', dataIndex: 'duration', width: 90, align: 'right' },
    { title: '加权系数', key: 'weightedCoefficient', width: 90, align: 'right' },
  ]
  if (!restricted.value) {
    columns.push(
      { title: '计薪', key: 'payAmount', width: 120, align: 'right' },
      { title: '其他调整', key: 'otherAdjustment', width: 110, align: 'right' },
      { title: '税前', key: 'pretaxAmount', width: 120, align: 'right' },
      { title: '代扣个税', key: 'taxWithheld', width: 110, align: 'right' },
      { title: '实发', key: 'netPay', width: 120, align: 'right' },
    )
  }
  columns.push({ title: '状态', key: 'status', width: 90 })
  return columns
})

const therapistColumns = computed(() => {
  const columns: Array<Record<string, unknown>> = [
    { title: '门店', key: 'storeName', dataIndex: 'storeName', width: 150 },
    { title: '疗愈师', key: 'therapist', dataIndex: 'therapist', width: 130 },
    { title: '时长', key: 'duration', dataIndex: 'duration', width: 90, align: 'right' },
    { title: '系数', key: 'coefficient', dataIndex: 'coefficient', width: 80, align: 'right' },
  ]
  if (!restricted.value) {
    columns.push(
      { title: '计薪', key: 'payAmount', width: 110, align: 'right' },
      { title: '税前', key: 'pretaxAmount', width: 110, align: 'right' },
      { title: '代扣个税', key: 'taxWithheld', width: 100, align: 'right' },
      { title: '实发', key: 'netPay', width: 110, align: 'right' },
    )
  }
  columns.push({ title: '批次', key: 'importBatchId', dataIndex: 'importBatchId', width: 150 })
  columns.push({ title: '操作', key: 'action', width: 90 })
  return columns
})

const therapistRows = computed(() =>
  (data.value?.data.therapists || []).map((row, index) => ({ ...row, rowKey: `t-${index}` })),
)

const employerCostGap = computed(() =>
  (data.value?.gaps || []).some((gap) => gap.key === 'LABOR_EMPLOYER_COST_MISSING'),
)

onMounted(load)

async function load() {
  loading.value = true
  try {
    data.value = await financeReportingApi.labor({ period: query.value.period })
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

function goBatch(batchId: string) {
  router.push({ path: '/finance/group/import', query: { dataset: 'QINGLIAO_LABOR', batch: batchId } })
}

function money(value: number) {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function moneyOrPending(value: number | null | undefined) {
  return value == null ? '待补' : money(value)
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
.pending {
  color: #b08d57;
}
.red {
  color: #b03a2e;
}
.green {
  color: #2f7d5c;
}
.stat-label {
  color: #8c7a68;
  font-size: 13px;
}
.stat-value {
  font-size: 20px;
  font-weight: 700;
  color: #4b3621;
  margin-top: 6px;
}
</style>