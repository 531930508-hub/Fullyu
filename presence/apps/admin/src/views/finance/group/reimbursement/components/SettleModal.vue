<template>
  <a-modal
    v-model:open="visible"
    title="员工报销批量结算登记"
    width="980px"
    destroy-on-close
    :mask-closable="false"
    ok-text="确认结算"
    cancel-text="取消"
    @ok="submit"
  >
    <a-alert
      type="info"
      show-icon
      style="margin-bottom: 14px"
      message="这里登记的是真实银行付款：选择本次一笔转账覆盖的报销，录入银行实际支付日期。提交后这些报销标记为已支付，并与本批次绑定，可随时撤销。"
    />
    <a-space wrap style="margin-bottom: 12px">
      <a-select
        v-model:value="payeeName"
        placeholder="选择垫资员工"
        show-search
        allow-clear
        style="width: 190px"
        :options="employeeOptions"
        @change="onPayeeChange"
      />
      <a-select
        v-model:value="payerCode"
        placeholder="选择付款主体"
        allow-clear
        style="width: 230px"
        :options="payerOptions"
        @change="loadCandidates"
      />
      <a-date-picker
        v-model:value="monthDate"
        picker="month"
        placeholder="全部未付账期"
        allow-clear
        @change="loadCandidates"
      />
      <a-button @click="loadCandidates">重新加载</a-button>
    </a-space>

    <a-spin :spinning="loading">
      <a-table
        :data-source="candidates"
        :columns="columns"
        row-key="id"
        size="small"
        :pagination="false"
        :scroll="{ y: 300 }"
        :row-selection="rowSelection"
        :locale="{ emptyText: payeeName && payerCode ? '没有可结算的报销' : '请先选择垫资员工和付款主体' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'date'">
            <div>{{ day(record.date) }}</div>
            <div class="muted">{{ record.month }}</div>
          </template>
          <template v-else-if="column.key === 'source'">
            <div>{{ record.sourceTable.includes('07') ? '2025主账' : record.sourceTable.includes('05') ? '报销表' : record.sourceTable }}</div>
            <div class="muted">{{ record.sourceNo }}</div>
          </template>
          <template v-else-if="column.key === 'item'">
            <div class="strong">{{ record.item }}</div>
            <div class="muted">{{ record.attributionEntityCode || record.payerCode || '—' }}</div>
          </template>
          <template v-else-if="column.key === 'amount'">
            <b>{{ money(record.amountAbs) }}</b>
          </template>
          <template v-else-if="column.key === 'invoice'">
            <a-tag :color="record.invoiceStatus === 'MATCHED' ? 'green' : record.invoiceStatus === 'MISSING' ? 'red' : 'orange'">
              {{ INVOICE_STATUS_NAMES[record.invoiceStatus] || record.invoiceStatus }}
            </a-tag>
            <div v-if="record.invoiceNo" class="muted">{{ record.invoiceNo }}</div>
          </template>
        </template>
      </a-table>
    </a-spin>

    <div class="settle-strip">
      <div>
        已选 <b>{{ selectedRows.length }}</b> 笔 · 实付合计 <b class="amount">{{ money(selectedAmount) }}</b>
      </div>
      <a-space wrap>
        <a-date-picker v-model:value="payDate" placeholder="真实银行支付日期" :allow-clear="false" />
        <a-input v-model:value="bankSerialNo" placeholder="银行流水号（可空）" style="width: 200px" allow-clear />
      </a-space>
    </div>
    <a-textarea v-model:value="remark" :rows="2" placeholder="备注，例如：11 月门店报销批量付款" style="margin-top: 10px" />
    <div class="muted" style="margin-top: 8px">
      实付金额由所选报销自动合计，不可手改；如与银行实际金额不一致，请拆成多批或先修正报销金额。
    </div>
  </a-modal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { Modal, message } from 'ant-design-vue'
import {
  INVOICE_STATUS_NAMES,
  financeGroupApi,
  type ReimbursementEmployeeGroup,
  type ReimbursementSettleCandidate,
} from '@/api/finance-group'

const props = defineProps<{
  open: boolean
  groups: ReimbursementEmployeeGroup[]
  entities: Array<{ code: string; name: string }>
  initialPayee?: string
  initialPayer?: string
}>()
const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'changed'): void
}>()

const visible = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
})

const payeeName = ref<string>()
const payerCode = ref<string>()
const monthDate = ref<Dayjs | null>(null)
const payDate = ref<Dayjs | null>(null)
const bankSerialNo = ref('')
const remark = ref('')
const loading = ref(false)
const candidates = ref<ReimbursementSettleCandidate[]>([])
const selectedIds = ref<string[]>([])

const columns = [
  { title: '日期', key: 'date', width: 100 },
  { title: '来源', key: 'source', width: 100 },
  { title: '事由', key: 'item', width: 260 },
  { title: '金额', key: 'amount', width: 120, align: 'right' as const },
  { title: '发票', key: 'invoice', width: 130 },
]

const employeeOptions = computed(() =>
  props.groups.map((group) => ({
    value: group.name,
    label: `${group.name} · ${money(group.amount)} · ${group.count} 笔`,
  })),
)
const payerOptions = computed(() => {
  const group = props.groups.find((item) => item.name === payeeName.value)
  const codes = group?.payerCodes || []
  return props.entities
    .filter((entity) => !codes.length || codes.includes(entity.code))
    .map((entity) => ({ value: entity.code, label: `${entity.code} · ${entity.name}` }))
})
const selectedRows = computed(() => candidates.value.filter((row) => selectedIds.value.includes(row.id)))
const selectedAmount = computed(() => round2(selectedRows.value.reduce((sum, row) => sum + row.amountAbs, 0)))
const rowSelection = computed(() => ({
  selectedRowKeys: selectedIds.value,
  onChange: (keys: Array<string | number>) => {
    selectedIds.value = keys.map(String)
  },
}))

function money(value: number | null | undefined) {
  return `¥${Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function day(value: string) {
  return dayjs(value).format('YYYY-MM-DD')
}
function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function onPayeeChange() {
  payerCode.value = undefined
  const group = props.groups.find((item) => item.name === payeeName.value)
  if (group?.payerCodes.length === 1) payerCode.value = group.payerCodes[0]
  candidates.value = []
  selectedIds.value = []
  if (payerCode.value) loadCandidates()
}

async function loadCandidates() {
  if (!payeeName.value || !payerCode.value) {
    candidates.value = []
    selectedIds.value = []
    return
  }
  loading.value = true
  try {
    const result = await financeGroupApi.reimbursementSettleCandidates({
      payeeName: payeeName.value,
      payerCode: payerCode.value,
      month: monthDate.value?.format('YYYY-MM'),
    })
    candidates.value = result.items
    selectedIds.value = result.items.map((row) => row.id)
  } finally {
    loading.value = false
  }
}

function submit() {
  if (!payeeName.value) {
    message.warning('请选择垫资员工')
    return
  }
  if (!payerCode.value) {
    message.warning('请选择付款主体')
    return
  }
  if (!payDate.value) {
    message.warning('请填写真实的银行支付日期')
    return
  }
  if (!selectedRows.value.length) {
    message.warning('请至少选择一笔报销')
    return
  }
  const amount = selectedAmount.value
  const count = selectedRows.value.length
  Modal.confirm({
    title: '确认批量结算',
    content: `确认登记「${payeeName.value}」的 ${count} 笔报销，实付 ${money(amount)}，银行支付日期 ${payDate.value.format('YYYY-MM-DD')}？提交后这些报销将标记为已支付。`,
    okText: '确认结算',
    cancelText: '取消',
    async onOk() {
      await financeGroupApi.settleReimbursements({
        date: payDate.value!.format('YYYY-MM-DD'),
        payerCode: payerCode.value!,
        payeeName: payeeName.value!,
        reimbursementIds: selectedRows.value.map((row) => row.id),
        amount,
        bankSerialNo: bankSerialNo.value.trim() || undefined,
        remark: remark.value.trim() || undefined,
      })
      message.success(`已登记 ${count} 笔，实付 ${money(amount)}`)
      emit('changed')
      visible.value = false
    },
  })
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    payeeName.value = undefined
    payerCode.value = undefined
    monthDate.value = null
    payDate.value = null
    bankSerialNo.value = ''
    remark.value = ''
    candidates.value = []
    selectedIds.value = []
    if (props.initialPayee) {
      payeeName.value = props.initialPayee
      const group = props.groups.find((item) => item.name === props.initialPayee)
      payerCode.value =
        props.initialPayer ||
        (group?.payerCodes.length === 1 ? group.payerCodes[0] : undefined)
      if (payerCode.value) loadCandidates()
    }
  },
  { immediate: true },
)
</script>

<style scoped>
.strong { color: #4b3621; font-weight: 500; }
.muted { color: #9a8a78; font-size: 12px; }
.settle-strip {
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid #efe2d2;
  border-radius: 10px;
  background: #fffdf9;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.amount { color: #b03a2e; font-size: 16px; }
</style>