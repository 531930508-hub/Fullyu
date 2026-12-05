<template>
  <a-table
    :data-source="rows"
    :columns="columns"
    row-key="accountKey"
    size="small"
    :pagination="false"
    :scroll="{ x: 980 }"
    :locale="{ emptyText: '本期没有银行账户流水' }"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.key === 'opening'">
        <span v-if="record.opening == null" class="pending">待补</span>
        <span v-else>{{ money(record.opening) }}</span>
      </template>
      <template v-else-if="column.key === 'inflow'">{{ money(record.inflow) }}</template>
      <template v-else-if="column.key === 'outflow'">{{ money(record.outflow) }}</template>
      <template v-else-if="column.key === 'netMovement'">
        <span :class="record.netMovement < 0 ? 'red' : ''">{{ money(record.netMovement) }}</span>
      </template>
      <template v-else-if="column.key === 'closing'">
        <span v-if="record.closing == null" class="pending">待补</span>
        <span v-else>{{ money(record.closing) }}</span>
      </template>
      <template v-else-if="column.key === 'diff'">
        <span v-if="record.diff == null" class="pending">待补</span>
        <span v-else :class="diffClass(record.diff)">{{ money(record.diff) }}</span>
      </template>
      <template v-else-if="column.key === 'status'">
        <a-tag :color="statusOf(record).color">{{ statusOf(record).label }}</a-tag>
      </template>
    </template>
    <template #summary>
      <a-table-summary-row v-if="accounts.length">
        <a-table-summary-cell><b>合计</b></a-table-summary-cell>
        <a-table-summary-cell />
        <a-table-summary-cell align="right">
          <b v-if="totals.opening != null">{{ money(totals.opening) }}</b>
          <span v-else class="pending">待补</span>
        </a-table-summary-cell>
        <a-table-summary-cell align="right">{{ money(totals.inflow) }}</a-table-summary-cell>
        <a-table-summary-cell align="right">{{ money(totals.outflow) }}</a-table-summary-cell>
        <a-table-summary-cell align="right">{{ money(totals.netMovement) }}</a-table-summary-cell>
        <a-table-summary-cell align="right">
          <b v-if="totals.closing != null">{{ money(totals.closing) }}</b>
          <span v-else class="pending">待补</span>
        </a-table-summary-cell>
        <a-table-summary-cell align="right">
          <b v-if="totals.diff != null" :class="diffClass(totals.diff)">{{ money(totals.diff) }}</b>
          <span v-else class="pending">待补</span>
        </a-table-summary-cell>
        <a-table-summary-cell />
      </a-table-summary-row>
    </template>
  </a-table>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { CashFlowAccount } from '@/api/finance-reporting'

const props = defineProps<{ accounts: CashFlowAccount[] }>()

const rows = computed(() =>
  props.accounts.map((account) => ({ ...account, accountKey: `${account.entityCode}-${account.accountNo}` })),
)

const columns = [
  { title: '主体', key: 'entityCode', dataIndex: 'entityCode', width: 80 },
  { title: '账号', key: 'accountNo', dataIndex: 'accountNo', width: 170 },
  { title: '期初', key: 'opening', width: 130, align: 'right' as const },
  { title: '流入', key: 'inflow', width: 130, align: 'right' as const },
  { title: '流出', key: 'outflow', width: 130, align: 'right' as const },
  { title: '净变动', key: 'netMovement', width: 130, align: 'right' as const },
  { title: '期末', key: 'closing', width: 130, align: 'right' as const },
  { title: '差额', key: 'diff', width: 110, align: 'right' as const },
  { title: '状态', key: 'status', width: 90 },
]

const totals = computed(() => {
  const opening = props.accounts.every((row) => row.opening != null)
    ? props.accounts.reduce((sum, row) => sum + (row.opening as number), 0)
    : null
  const closing = props.accounts.every((row) => row.closing != null)
    ? props.accounts.reduce((sum, row) => sum + (row.closing as number), 0)
    : null
  const inflow = props.accounts.reduce((sum, row) => sum + row.inflow, 0)
  const outflow = props.accounts.reduce((sum, row) => sum + row.outflow, 0)
  const netMovement = inflow - outflow
  return {
    opening,
    closing,
    inflow,
    outflow,
    netMovement,
    diff: opening == null || closing == null ? null : Math.round((opening + netMovement - closing) * 100) / 100,
  }
})

function statusOf(row: CashFlowAccount) {
  if (row.opening == null || row.closing == null) return { color: 'volcano', label: '待补' }
  if (row.diff != null && Math.abs(row.diff) > 0.005) return { color: 'red', label: '差额' }
  return { color: 'green', label: '平' }
}

function diffClass(value: number) {
  return Math.abs(value) > 0.005 ? 'red' : 'green-text'
}

function money(value: number) {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
</script>

<style scoped>
.pending {
  color: #b08d57;
}
.red {
  color: #b03a2e;
}
.green-text {
  color: #2f7d5c;
}
</style>