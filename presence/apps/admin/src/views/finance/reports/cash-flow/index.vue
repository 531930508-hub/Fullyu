<template>
  <div v-finance-en class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">现金流量表</h2>
        <div class="subtle">按经营 / 投资 / 筹资 / 公司间 / 未分类列示；期初期末缺失显示待补，不估算</div>
      </div>
      <a-space wrap>
        <a-tag v-if="data" color="blue">{{ data.period.label }}</a-tag>
        <a-button :loading="loading" @click="load">刷新</a-button>
      </a-space>
    </div>

    <ReportPeriodFilter :show-store="false" @change="onFilterChange" />

    <a-spin :spinning="loading">
      <a-card size="small">
        <template #title>
          <a-space wrap>
            <span>{{ data?.scopeKey === 'ALL' || !data ? '集团全部主体' : data.scopeKey }} 现金流量表</span>
            <a-tag color="default">{{ data?.period.months.join(' + ') || '—' }}</a-tag>
          </a-space>
        </template>
        <a-table
          :data-source="statementRows"
          :columns="statementColumns"
          row-key="rowKey"
          size="small"
          :pagination="false"
          :scroll="{ x: 900 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'label'">
              <b>{{ record.label }}</b>
            </template>
            <template v-else-if="column.key === 'UNCLASSIFIED' && record.unclassifiedNetOnly">
              <span class="muted">仅净额</span>
            </template>
            <template v-else>
              <template v-if="!record[column.key]">
                <span class="muted">—</span>
              </template>
              <template v-else-if="record[column.key].amount == null">
                <span class="pending">{{ record[column.key].status === 'MISSING' ? '待补' : '待确认' }}</span>
              </template>
              <template v-else>
                <span :class="record[column.key].amount < 0 ? 'red' : ''">{{ money(record[column.key].amount) }}</span>
                <a-tag v-if="record[column.key].status === 'PENDING'" color="orange" class="mini">待确认</a-tag>
              </template>
            </template>
          </template>
        </a-table>
        <div class="muted" style="margin-top: 8px">
          「待确认」表示该分类来自规则建议，尚未人工确认；未分类仅保留净额，不拆流入流出。
        </div>
      </a-card>

      <a-card size="small" title="账户勾稽（主体 + 账号）" style="margin-top: 16px">
        <a-alert
          v-if="data?.data.reconciliation.diff != null && Math.abs(data.data.reconciliation.diff) > 0.005"
          type="warning"
          show-icon
          style="margin-bottom: 12px"
          :message="`勾稽差额 ${money(data.data.reconciliation.diff)}，请检查期初/期末余额与流水完整性`"
        />
        <a-alert
          v-else-if="data && (data.data.reconciliation.opening == null || data.data.reconciliation.closing == null)"
          type="info"
          show-icon
          style="margin-bottom: 12px"
          message="至少一个账户期初或期末余额缺失，勾稽差额未计算，不用流水倒推"
        />
        <CashFlowReconciliation :accounts="data?.data.reconciliation.accounts || []" />
      </a-card>

      <a-card size="small" title="待确认分类流水" style="margin-top: 16px">
        <template #extra>
          <span class="muted">共 {{ data?.data.pendingClassifications.length || 0 }} 笔</span>
        </template>
        <a-table
          :data-source="data?.data.pendingClassifications || []"
          :columns="pendingColumns"
          row-key="id"
          size="small"
          :pagination="{ pageSize: 20, showSizeChanger: false }"
          :scroll="{ x: 1180 }"
          :locale="{ emptyText: '本期流水已全部确认分类' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'txnDate'">{{ day(record.txnDate) }}</template>
            <template v-else-if="column.key === 'direction'">
              <a-tag :color="record.direction === 'IN' ? 'green' : 'red'">
                {{ record.direction === 'IN' ? '流入' : '流出' }}
              </a-tag>
            </template>
            <template v-else-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'counterparty'">
              <div>{{ record.counterpartyName }}</div>
              <div class="muted">{{ record.memo || '无摘要' }}</div>
            </template>
            <template v-else-if="column.key === 'suggested'">
              <a-tag :color="CATEGORY_COLORS[record.suggestedCategory] || 'default'">
                {{ CATEGORY_LABELS[record.suggestedCategory] || record.suggestedCategory }}
              </a-tag>
              <div v-if="record.suggestedSubcategory" class="muted">
                {{ SUBCATEGORY_LABELS[record.suggestedSubcategory] || record.suggestedSubcategory }}
              </div>
              <div class="muted">规则 {{ record.ruleCode }}</div>
            </template>
            <template v-else-if="column.key === 'action'">
              <a-button
                v-perm="'finance:report:classify'"
                type="link"
                size="small"
                @click="openClassify(record)"
              >
                人工分类
              </a-button>
            </template>
          </template>
        </a-table>
      </a-card>

      <a-card size="small" title="数据缺口" style="margin-top: 16px">
        <ReportGapTable :gaps="data?.gaps || []" :loading="loading" @drill="onGapDrill" />
      </a-card>
    </a-spin>

    <a-modal
      v-model:open="classifyOpen"
      title="人工分类现金流"
      :confirm-loading="classifying"
      ok-text="确认分类"
      cancel-text="取消"
      @ok="submitClassify"
    >
      <a-descriptions v-if="classifyTarget" :column="1" size="small" bordered>
        <a-descriptions-item label="流水">
          {{ classifyTarget.serialNo }} · {{ classifyTarget.entityCode }} · {{ day(classifyTarget.txnDate) }}
        </a-descriptions-item>
        <a-descriptions-item label="对方 / 摘要">
          {{ classifyTarget.counterpartyName }} / {{ classifyTarget.memo || '无摘要' }}
        </a-descriptions-item>
        <a-descriptions-item label="方向 / 金额">
          {{ classifyTarget.direction === 'IN' ? '流入' : '流出' }} {{ money(classifyTarget.amount) }}
        </a-descriptions-item>
      </a-descriptions>
      <a-form layout="vertical" style="margin-top: 16px">
        <a-form-item label="分类" required>
          <a-select v-model:value="classifyForm.category">
            <a-select-option v-for="option in CATEGORY_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="子类（可选）">
          <a-input v-model:value="classifyForm.subcategory" placeholder="如 工资、税费、房租物业" />
        </a-form-item>
        <a-form-item label="备注（可选）">
          <a-textarea v-model:value="classifyForm.note" :rows="2" placeholder="记录分类依据或与业务确认的信息" />
        </a-form-item>
      </a-form>
      <a-alert
        v-if="classifyForm.category === 'INTERCOMPANY'"
        type="warning"
        show-icon
        message="公司间往来分类将确认写入分类表；请确认对方主体存在对应双边流水。"
      />
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import {
  financeReportingApi,
  type CashFlowLine,
  type CashFlowPendingTxn,
  type ReportGap,
  type ReportQuery,
} from '@/api/finance-reporting'
import ReportPeriodFilter from '../components/ReportPeriodFilter.vue'
import ReportGapTable from '../components/ReportGapTable.vue'
import CashFlowReconciliation from '../components/CashFlowReconciliation.vue'

const router = useRouter()
const loading = ref(false)
const data = ref<Awaited<ReturnType<typeof financeReportingApi.cashFlow>> | null>(null)
const query = ref<ReportQuery>({})

const classifyOpen = ref(false)
const classifying = ref(false)
const classifyTarget = ref<CashFlowPendingTxn | null>(null)
const classifyForm = reactive({ category: 'OPERATING', subcategory: '', note: '' })

const CATEGORY_LABELS: Record<string, string> = {
  OPERATING: '经营活动',
  INVESTING: '投资活动',
  FINANCING: '筹资活动',
  INTERCOMPANY: '公司间往来',
  UNCLASSIFIED: '未分类',
}
const CATEGORY_COLORS: Record<string, string> = {
  OPERATING: 'blue',
  INVESTING: 'purple',
  FINANCING: 'cyan',
  INTERCOMPANY: 'geekblue',
  UNCLASSIFIED: 'default',
}
const SUBCATEGORY_LABELS: Record<string, string> = {
  PLATFORM_SETTLEMENT: '平台结算',
  PAYROLL: '工资劳务社保',
  TAX: '税费',
  RENT_PROPERTY: '房租物业',
  CAPEX: '购置与装修',
}
const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))

const statementColumns = [
  { title: '项目', key: 'label', width: 110, fixed: 'left' as const },
  { title: '经营活动', key: 'OPERATING', width: 160, align: 'right' as const },
  { title: '投资活动', key: 'INVESTING', width: 160, align: 'right' as const },
  { title: '筹资活动', key: 'FINANCING', width: 160, align: 'right' as const },
  { title: '公司间往来', key: 'INTERCOMPANY', width: 160, align: 'right' as const },
  { title: '未分类', key: 'UNCLASSIFIED', width: 160, align: 'right' as const },
]

const pendingColumns = [
  { title: '日期', key: 'txnDate', width: 110 },
  { title: '主体', key: 'entityCode', dataIndex: 'entityCode', width: 80 },
  { title: '流水号', key: 'serialNo', dataIndex: 'serialNo', width: 150 },
  { title: '对方 / 摘要', key: 'counterparty', width: 220 },
  { title: '方向', key: 'direction', width: 80 },
  { title: '金额', key: 'amount', width: 130, align: 'right' as const },
  { title: '建议分类', key: 'suggested', width: 180 },
  { title: '操作', key: 'action', width: 100 },
]

type StatementRow = {
  rowKey: string
  label: string
  OPERATING?: CashFlowLine | null
  INVESTING?: CashFlowLine | null
  FINANCING?: CashFlowLine | null
  INTERCOMPANY?: CashFlowLine | null
  UNCLASSIFIED?: CashFlowLine | null
  unclassifiedNetOnly?: boolean
}

const statementRows = computed<StatementRow[]>(() => {
  const map = new Map((data.value?.data.lines || []).map((line) => [line.key, line]))
  const line = (key: string) => map.get(key) || null
  return [
    {
      rowKey: 'IN',
      label: '流入',
      OPERATING: line('OPERATING_IN'),
      INVESTING: line('INVESTING_IN'),
      FINANCING: line('FINANCING_IN'),
      INTERCOMPANY: line('INTERCOMPANY_IN'),
      UNCLASSIFIED: null,
      unclassifiedNetOnly: true,
    },
    {
      rowKey: 'OUT',
      label: '流出',
      OPERATING: line('OPERATING_OUT'),
      INVESTING: line('INVESTING_OUT'),
      FINANCING: line('FINANCING_OUT'),
      INTERCOMPANY: line('INTERCOMPANY_OUT'),
      UNCLASSIFIED: null,
      unclassifiedNetOnly: true,
    },
    {
      rowKey: 'NET',
      label: '净额',
      OPERATING: line('OPERATING_NET'),
      INVESTING: line('INVESTING_NET'),
      FINANCING: line('FINANCING_NET'),
      INTERCOMPANY: line('INTERCOMPANY_NET'),
      UNCLASSIFIED: line('UNCLASSIFIED_NET'),
    },
  ]
})

onMounted(load)

async function load() {
  loading.value = true
  try {
    data.value = await financeReportingApi.cashFlow({
      period: query.value.period,
      entityCode: query.value.entityCode,
    })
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

function openClassify(row: CashFlowPendingTxn) {
  classifyTarget.value = row
  classifyForm.category = row.suggestedCategory === 'UNCLASSIFIED' ? 'OPERATING' : row.suggestedCategory
  classifyForm.subcategory = row.suggestedSubcategory || ''
  classifyForm.note = ''
  classifyOpen.value = true
}

async function submitClassify() {
  if (!classifyTarget.value) return
  classifying.value = true
  try {
    await financeReportingApi.classifyCashFlow({
      bankTxnId: classifyTarget.value.id,
      category: classifyForm.category,
      subcategory: classifyForm.subcategory || undefined,
      note: classifyForm.note || undefined,
    })
    message.success('分类已保存，现金流报表已重新计算')
    classifyOpen.value = false
    await load()
  } finally {
    classifying.value = false
  }
}

function money(value: number) {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function day(value: string) {
  return dayjs(value).format('YYYY-MM-DD')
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
.mini {
  transform: scale(0.85);
  transform-origin: right center;
  margin-left: 4px;
}
</style>