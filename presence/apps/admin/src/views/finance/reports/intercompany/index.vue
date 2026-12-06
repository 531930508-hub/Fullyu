<template>
  <div v-finance-en class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">公司间往来</h2>
        <div class="subtle">内部往来双边核对、抵销候选与四件套证据；缺件只进差异清单，不自动入账或抵销</div>
      </div>
      <a-space wrap>
        <a-tag v-if="data" color="blue">{{ data.period.label }}</a-tag>
        <a-button :loading="loading" @click="load">刷新</a-button>
      </a-space>
    </div>

    <ReportPeriodFilter :show-entity="false" :show-store="false" @change="onFilterChange" />

    <a-spin :spinning="loading">
      <a-row :gutter="[16, 16]">
        <a-col :xs="12" :md="6">
          <a-card size="small"><div class="stat-label">往来组合</div><div class="stat-value">{{ data?.data.pairs.length ?? 0 }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-card size="small"><div class="stat-label">往来总额</div><div class="stat-value">{{ money(data?.data.pairs.reduce((sum, pair) => sum + pair.amount, 0) || 0) }}</div></a-card>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-card size="small">
            <div class="stat-label">单边未配对</div>
            <div class="stat-value" :class="singleSidedTotal > 0 ? 'red' : ''">{{ singleSidedTotal }}</div>
          </a-card>
        </a-col>
        <a-col :xs="12" :md="6">
          <a-card size="small">
            <div class="stat-label">四件套缺件组合</div>
            <div class="stat-value" :class="missingEvidencePairs.length > 0 ? 'orange' : ''">{{ missingEvidencePairs.length }}</div>
          </a-card>
        </a-col>
      </a-row>

      <a-card size="small" title="内部往来组合" style="margin-top: 16px">
        <a-table
          :data-source="pairRows"
          :columns="pairColumns"
          row-key="rowKey"
          size="small"
          :pagination="false"
          :scroll="{ x: 1080 }"
          :locale="{ emptyText: '本期没有内部往来' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'periods'">{{ record.periods.join('、') || '—' }}</template>
            <template v-else-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'evidence'">
              <a-space :size="4" wrap>
                <a-tag :color="evidenceColor(record.evidence.contract)">合同</a-tag>
                <a-tag :color="evidenceColor(record.evidence.pricing)">定价</a-tag>
                <a-tag :color="evidenceColor(record.evidence.service)">服务</a-tag>
                <a-tag :color="evidenceColor(record.evidence.invoice)">发票</a-tag>
              </a-space>
            </template>
            <template v-else-if="column.key === 'missing'">
              <span v-if="record.evidence.missing.length" class="red">{{ record.evidence.missing.join('、') }}</span>
              <span v-else class="green">齐备</span>
            </template>
            <template v-else-if="column.key === 'singleSidedCount'">
              <span :class="record.singleSidedCount > 0 ? 'red' : ''">{{ record.singleSidedCount }}</span>
            </template>
          </template>
        </a-table>
      </a-card>

      <a-card size="small" title="抵销候选（待确认）" style="margin-top: 16px">
        <a-alert
          v-if="data?.data.eliminations.proposed.length"
          type="warning"
          show-icon
          style="margin-bottom: 12px"
          message="只有已确认的抵销项目才进入报表；四件套缺件的组合禁止确认"
        />
        <a-table
          :data-source="proposedRows"
          :columns="eliminationColumns"
          row-key="id"
          size="small"
          :pagination="false"
          :scroll="{ x: 980 }"
          :locale="{ emptyText: '没有待确认的抵销候选' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'note'">{{ record.note || '—' }}</template>
            <template v-else-if="column.key === 'evidence'">
              <a-tag v-if="missingOf(record).length" color="red">缺{{ missingOf(record).join('、') }}</a-tag>
              <a-tag v-else color="green">齐备</a-tag>
            </template>
            <template v-else-if="column.key === 'action'">
              <a-space v-if="canClassify">
                <a-tooltip :title="missingOf(record).length ? '四件套缺件，禁止确认抵销' : ''">
                  <a-button
                    type="primary"
                    size="small"
                    :disabled="missingOf(record).length > 0"
                    :loading="actingId === record.id"
                    @click="confirm(record, 'CONFIRM')"
                  >
                    确认
                  </a-button>
                </a-tooltip>
                <a-button size="small" danger :disabled="actingId === record.id" @click="confirm(record, 'REJECT')">驳回</a-button>
              </a-space>
              <span v-else class="muted">无确认权限</span>
            </template>
          </template>
        </a-table>
      </a-card>

      <a-card size="small" title="已确认抵销" style="margin-top: 16px">
        <a-table
          :data-source="confirmedRows"
          :columns="confirmedColumns"
          row-key="id"
          size="small"
          :pagination="{ pageSize: 10, showSizeChanger: false }"
          :scroll="{ x: 800 }"
          :locale="{ emptyText: '没有已确认的抵销项目' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'note'">{{ record.note || '—' }}</template>
          </template>
        </a-table>
      </a-card>

      <a-row :gutter="[16, 16]" style="margin-top: 16px">
        <a-col :xs="24" :lg="12">
          <a-card size="small" title="关联发票">
            <a-table
              :data-source="data?.data.relatedInvoices || []"
              :columns="invoiceColumns"
              row-key="id"
              size="small"
              :pagination="{ pageSize: 10, showSizeChanger: false }"
              :scroll="{ x: 620 }"
              :locale="{ emptyText: '本期没有关联发票' }"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'total'">
                  <span :class="record.isPositive ? '' : 'red'">{{ money(record.total) }}</span>
                </template>
              </template>
            </a-table>
          </a-card>
        </a-col>
        <a-col :xs="24" :lg="12">
          <a-card size="small" title="候选分录（内部往来辅助核算）">
            <a-table
              :data-source="candidateRows"
              :columns="candidateColumns"
              row-key="rowKey"
              size="small"
              :pagination="{ pageSize: 10, showSizeChanger: false }"
              :scroll="{ x: 760 }"
              :locale="{ emptyText: '没有标记内部往来的凭证行' }"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'amount'">{{ money(record.amount) }}</template>
                <template v-else-if="column.key === 'voucherNo'">
                  <a @click="goVoucher(record)">{{ record.voucherNo }}</a>
                </template>
              </template>
            </a-table>
          </a-card>
        </a-col>
      </a-row>

      <a-card size="small" title="数据缺口" style="margin-top: 16px">
        <ReportGapTable :gaps="data?.gaps || []" :loading="loading" @drill="onGapDrill" />
      </a-card>
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message, Modal } from 'ant-design-vue'
import { financeReportingApi, type IntercompanyData, type ReportGap, type ReportQuery } from '@/api/finance-reporting'
import { useAuthStore } from '@/stores/auth'
import ReportPeriodFilter from '../components/ReportPeriodFilter.vue'
import ReportGapTable from '../components/ReportGapTable.vue'

type Pair = IntercompanyData['pairs'][number]
type Elimination = IntercompanyData['eliminations']['proposed'][number]

const router = useRouter()
const auth = useAuthStore()
const loading = ref(false)
const actingId = ref('')
const data = ref<Awaited<ReturnType<typeof financeReportingApi.intercompany>> | null>(null)
const query = ref<ReportQuery>({})

const canClassify = computed(() => auth.hasPerm('finance:report:classify'))

const pairRows = computed(() =>
  (data.value?.data.pairs || []).map((pair, index) => ({ ...pair, rowKey: `p-${index}` })),
)
const proposedRows = computed(() => data.value?.data.eliminations.proposed || [])
const confirmedRows = computed(() => data.value?.data.eliminations.confirmed || [])
const singleSidedTotal = computed(() =>
  (data.value?.data.pairs || []).reduce((sum, pair) => sum + pair.singleSidedCount, 0),
)
const missingEvidencePairs = computed(() => (data.value?.data.pairs || []).filter((pair) => pair.evidence.missing.length > 0))

const pairColumns = [
  { title: '从主体', key: 'fromEntityCode', dataIndex: 'fromEntityCode', width: 100 },
  { title: '到主体', key: 'toEntityCode', dataIndex: 'toEntityCode', width: 100 },
  { title: '期间', key: 'periods', width: 180 },
  { title: '金额', key: 'amount', width: 130, align: 'right' },
  { title: '笔数', key: 'count', dataIndex: 'count', width: 80, align: 'right' },
  { title: '单边', key: 'singleSidedCount', width: 80, align: 'right' },
  { title: '四件套', key: 'evidence', width: 250 },
  { title: '缺件', key: 'missing', width: 180 },
]

const eliminationColumns = [
  { title: '期间', key: 'period', dataIndex: 'period', width: 100 },
  { title: '分录键', key: 'lineKey', dataIndex: 'lineKey', width: 180 },
  { title: '从主体', key: 'fromEntityCode', dataIndex: 'fromEntityCode', width: 100 },
  { title: '到主体', key: 'toEntityCode', dataIndex: 'toEntityCode', width: 100 },
  { title: '金额', key: 'amount', width: 130, align: 'right' },
  { title: '证据', key: 'evidence', width: 150 },
  { title: '备注', key: 'note', width: 160 },
  { title: '操作', key: 'action', width: 170 },
]

const confirmedColumns = [
  { title: '期间', key: 'period', dataIndex: 'period', width: 100 },
  { title: '分录键', key: 'lineKey', dataIndex: 'lineKey', width: 170 },
  { title: '从主体', key: 'fromEntityCode', dataIndex: 'fromEntityCode', width: 100 },
  { title: '到主体', key: 'toEntityCode', dataIndex: 'toEntityCode', width: 100 },
  { title: '金额', key: 'amount', width: 140, align: 'right' },
  { title: '备注', key: 'note' },
]

const invoiceColumns = [
  { title: '所属期', key: 'yearMonth', dataIndex: 'yearMonth', width: 90 },
  { title: '发票号', key: 'invoiceNo', dataIndex: 'invoiceNo', width: 150 },
  { title: '销售方', key: 'sellerName', dataIndex: 'sellerName', width: 130, ellipsis: true },
  { title: '购买方', key: 'buyerName', dataIndex: 'buyerName', width: 130, ellipsis: true },
  { title: '金额', key: 'total', width: 120, align: 'right' },
]

const candidateColumns = [
  { title: '凭证号', key: 'voucherNo', width: 150 },
  { title: '主体', key: 'entityCode', dataIndex: 'entityCode', width: 80 },
  { title: '期间', key: 'period', dataIndex: 'period', width: 90 },
  { title: '行号', key: 'lineNo', dataIndex: 'lineNo', width: 70, align: 'right' },
  { title: '科目', key: 'accountCode', dataIndex: 'accountCode', width: 90 },
  { title: '科目名称', key: 'accountName', dataIndex: 'accountName', width: 150, ellipsis: true },
  { title: '金额', key: 'amount', width: 120, align: 'right' },
]

const candidateRows = computed(() =>
  (data.value?.data.candidates || []).map((row, index) => ({ ...row, rowKey: `c-${index}` })),
)

onMounted(load)

async function load() {
  loading.value = true
  try {
    data.value = await financeReportingApi.intercompany({ period: query.value.period })
  } finally {
    loading.value = false
  }
}

function onFilterChange(next: ReportQuery) {
  query.value = next
  load()
}

function evidenceColor(value: boolean | null) {
  if (value === true) return 'green'
  if (value === false) return 'red'
  return 'default'
}

function missingOf(item: Elimination): string[] {
  const pair = findPair(item.fromEntityCode, item.toEntityCode)
  if (!pair) return ['无四件套记录']
  return pair.evidence.missing
}

function findPair(fromEntityCode: string, toEntityCode: string): Pair | undefined {
  const pairs = data.value?.data.pairs || []
  return (
    pairs.find((pair) => pair.fromEntityCode === fromEntityCode && pair.toEntityCode === toEntityCode) ||
    pairs.find((pair) => pair.fromEntityCode === toEntityCode && pair.toEntityCode === fromEntityCode)
  )
}

function confirm(record: Elimination, action: 'CONFIRM' | 'REJECT') {
  const isConfirm = action === 'CONFIRM'
  Modal.confirm({
    title: isConfirm ? '确认抵销项目' : '驳回抵销项目',
    content: isConfirm
      ? `${record.fromEntityCode} → ${record.toEntityCode} ${record.period}，金额 ${money(record.amount)}。确认后进入报表抵销。`
      : `${record.fromEntityCode} → ${record.toEntityCode} ${record.period}，金额 ${money(record.amount)}。驳回后保持原样。`,
    okText: isConfirm ? '确认' : '驳回',
    okType: isConfirm ? 'primary' : 'danger',
    async onOk() {
      actingId.value = record.id
      try {
        await financeReportingApi.confirmIntercompany({ id: record.id, action })
        message.success(isConfirm ? '已确认抵销' : '已驳回')
        await load()
      } finally {
        actingId.value = ''
      }
    },
  })
}

function onGapDrill(gap: ReportGap) {
  router.push({ path: '/finance/reports/data-quality', query: { gap: gap.key, period: data.value?.period.value } })
}

function goVoucher(record: IntercompanyData['candidates'][number]) {
  router.push({ path: '/finance/group/vouchers', query: { period: record.period, entityCode: record.entityCode } })
}

function money(value: number) {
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
.green {
  color: #2f7d5c;
}
.orange {
  color: #c27c2c;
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