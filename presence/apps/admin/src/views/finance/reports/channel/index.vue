<template>
  <div v-finance-en class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">渠道成本</h2>
        <div class="subtle">渠道实收按门店与类目汇总；轻疗实收标待确认，与 R-09 平台收入并列不自动相加</div>
      </div>
      <a-space wrap>
        <a-tag v-if="data" color="blue">{{ data.period.label }}</a-tag>
        <a-button :loading="loading" @click="load">刷新</a-button>
      </a-space>
    </div>

    <ReportPeriodFilter :show-entity="false" :show-store="false" @change="onFilterChange" />

    <a-spin :spinning="loading">
      <a-row :gutter="[16, 16]">
        <a-col :xs="12" :md="8" :xl="4">
          <a-card size="small"><div class="stat-label">订单数</div><div class="stat-value">{{ data?.data.totals.orderCount ?? 0 }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card size="small"><div class="stat-label">实收金额</div><div class="stat-value">{{ money(data?.data.totals.amount) }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card size="small"><div class="stat-label">退款</div><div class="stat-value red">{{ money(data?.data.totals.refund) }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card size="small"><div class="stat-label">实收净额（待确认）</div><div class="stat-value">{{ money(data?.data.totals.netAmount) }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card size="small"><div class="stat-label">R-09 平台收入</div><div class="stat-value">{{ data?.data.r09.revenue == null ? '待补' : money(data.data.r09.revenue) }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="8" :xl="4">
          <a-card size="small">
            <div class="stat-label">差异（R-09 - 实收净额）</div>
            <div class="stat-value" :class="(data?.data.difference ?? 0) === 0 ? '' : 'red'">
              {{ data?.data.difference == null ? '待补' : money(data.data.difference) }}
            </div>
          </a-card>
        </a-col>
      </a-row>

      <a-card size="small" style="margin-top: 16px" title="R-09 平台收入对照">
        <a-alert
          v-if="data?.data.r09.status === 'MISSING'"
          type="warning"
          show-icon
          message="本期没有 R-09 平台凭证，平台收入无法与实收对照"
        />
        <template v-else>
          <a-space wrap>
            <a-tag color="purple">R-09 凭证 {{ data?.data.r09.voucherCount || 0 }} 张</a-tag>
            <span>平台收入 {{ money(data?.data.r09.revenue) }}</span>
            <span>轻疗实收净额 {{ money(data?.data.totals.netAmount) }}</span>
            <span :class="(data?.data.difference ?? 0) === 0 ? '' : 'red'">
              差异 {{ data?.data.difference == null ? '待补' : money(data.data.difference) }}
            </span>
          </a-space>
          <div class="muted" style="margin-top: 8px">
            两者口径不同（平台凭证 vs 轻疗实收），并列展示，不自动相加；差异进入缺口清单。
          </div>
        </template>
      </a-card>

      <a-card size="small" title="渠道汇总" style="margin-top: 16px">
        <a-table
          :data-source="data?.data.channels || []"
          :columns="channelColumns"
          row-key="channel"
          size="small"
          :pagination="false"
          :scroll="{ x: 760 }"
          :locale="{ emptyText: '本期没有轻疗经营数据' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'refund'"><span class="red">{{ money(record.refund) }}</span></template>
            <template v-else-if="column.key === 'netAmount'"><b>{{ money(record.netAmount) }}</b></template>
            <template v-else-if="column.key === 'status'"><ReportStatusTag :status="record.status" /></template>
          </template>
        </a-table>
      </a-card>

      <a-card size="small" title="门店 × 类目 × 渠道" style="margin-top: 16px">
        <a-table
          :data-source="attributedStores"
          :columns="storeColumns"
          row-key="rowKey"
          size="small"
          :pagination="{ pageSize: 20, showSizeChanger: false }"
          :scroll="{ x: 1280 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'refund'"><span class="red">{{ money(record.refund) }}</span></template>
            <template v-else-if="column.key === 'netAmount'"><b>{{ money(record.netAmount) }}</b></template>
            <template v-else-if="column.key === 'commission'"><span class="muted">—</span></template>
            <template v-else-if="column.key === 'promotion'"><span class="muted">—</span></template>
            <template v-else-if="column.key === 'contribution'">{{ money(record.netAmount) }}</template>
            <template v-else-if="column.key === 'status'"><ReportStatusTag :status="record.status" /></template>
          </template>
        </a-table>
        <div class="muted" style="margin-top: 8px">
          平台佣金与推广费按凭证在 P&L 对应行反映，本页不按比例分摊到渠道；渠道贡献 = 实收净额（未扣佣金与推广费）。
        </div>
      </a-card>

      <a-card v-if="unattributedStores.length" size="small" title="未归属门店（不猜测，待补归属）" style="margin-top: 16px">
        <a-table
          :data-source="unattributedStores"
          :columns="storeColumns"
          row-key="rowKey"
          size="small"
          :pagination="false"
          :scroll="{ x: 1280 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'refund'">{{ money(record.refund) }}</template>
            <template v-else-if="column.key === 'netAmount'"><b>{{ money(record.netAmount) }}</b></template>
            <template v-else-if="column.key === 'status'"><ReportStatusTag :status="record.status" /></template>
            <template v-else-if="column.key === 'commission' || column.key === 'promotion' || column.key === 'contribution'">
              <span class="muted">—</span>
            </template>
          </template>
        </a-table>
      </a-card>

      <a-card size="small" title="数据缺口" style="margin-top: 16px">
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
const data = ref<Awaited<ReturnType<typeof financeReportingApi.channel>> | null>(null)
const query = ref<ReportQuery>({})

const channelColumns = [
  { title: '渠道', key: 'channel', dataIndex: 'channel', width: 160 },
  { title: '门店数', key: 'storeCount', dataIndex: 'storeCount', width: 90, align: 'right' as const },
  { title: '单数', key: 'orderCount', dataIndex: 'orderCount', width: 90, align: 'right' as const },
  { title: '金额', key: 'amount', width: 140, align: 'right' as const },
  { title: '退款', key: 'refund', width: 130, align: 'right' as const },
  { title: '净额', key: 'netAmount', width: 140, align: 'right' as const },
  { title: '状态', key: 'status', width: 90 },
]

const storeColumns = [
  { title: '主体', key: 'entityCode', dataIndex: 'entityCode', width: 80 },
  { title: '门店', key: 'storeName', dataIndex: 'storeName', width: 130 },
  { title: '类目', key: 'category', dataIndex: 'category', width: 110 },
  { title: '渠道', key: 'channel', dataIndex: 'channel', width: 130 },
  { title: '单数', key: 'orderCount', dataIndex: 'orderCount', width: 80, align: 'right' as const },
  { title: '金额', key: 'amount', width: 130, align: 'right' as const },
  { title: '退款', key: 'refund', width: 120, align: 'right' as const },
  { title: '净额', key: 'netAmount', width: 130, align: 'right' as const },
  { title: '平台佣金', key: 'commission', width: 100, align: 'right' as const },
  { title: '推广费', key: 'promotion', width: 100, align: 'right' as const },
  { title: '渠道贡献', key: 'contribution', width: 130, align: 'right' as const },
  { title: '状态', key: 'status', width: 90 },
]

const attributedStores = computed(() =>
  (data.value?.data.stores || [])
    .filter((row) => row.entityCode && row.storeName)
    .map((row, index) => ({ ...row, rowKey: `a-${index}` })),
)

const unattributedStores = computed(() =>
  (data.value?.data.stores || [])
    .filter((row) => !row.entityCode || !row.storeName)
    .map((row, index) => ({ ...row, rowKey: `u-${index}` })),
)

onMounted(load)

async function load() {
  loading.value = true
  try {
    data.value = await financeReportingApi.channel({ period: query.value.period })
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

function money(value: number | null | undefined) {
  if (value == null) return '待补'
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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
.red {
  color: #b03a2e;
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