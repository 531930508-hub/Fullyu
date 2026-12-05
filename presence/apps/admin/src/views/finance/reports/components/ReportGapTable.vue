<template>
  <a-table
    :data-source="gaps"
    :columns="columns"
    row-key="key"
    size="small"
    :pagination="false"
    :loading="loading"
    :scroll="{ x: 820 }"
    :locale="{ emptyText: '本期没有数据缺口' }"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.key === 'status'">
        <ReportStatusTag :status="record.status" />
      </template>
      <template v-else-if="column.key === 'count'">
        <span v-if="record.count != null">{{ record.count }} 笔</span>
        <span v-else class="muted">—</span>
      </template>
      <template v-else-if="column.key === 'amount'">
        <span v-if="record.amount != null">{{ money(record.amount) }}</span>
        <span v-else class="muted">—</span>
      </template>
      <template v-else-if="column.key === 'action'">
        <a @click="emit('drill', record)">定位</a>
      </template>
    </template>
  </a-table>
</template>

<script setup lang="ts">
import ReportStatusTag from './ReportStatusTag.vue'
import type { ReportGap } from '@/api/finance-reporting'

defineProps<{ gaps: ReportGap[]; loading?: boolean }>()
const emit = defineEmits<{ (e: 'drill', gap: ReportGap): void }>()

const columns = [
  { title: '级别', key: 'status', dataIndex: 'status', width: 90 },
  { title: '缺口', key: 'label', dataIndex: 'label', width: 220 },
  { title: '笔数', key: 'count', width: 90, align: 'right' as const },
  { title: '金额', key: 'amount', width: 140, align: 'right' as const },
  { title: '原因', key: 'reason', dataIndex: 'reason' },
  { title: '操作', key: 'action', width: 70 },
]

function money(value: number) {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
</script>

<style scoped>
.muted {
  color: #9a8a78;
}
</style>