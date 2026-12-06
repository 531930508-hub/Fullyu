<template>
  <a-table
    :data-source="lines"
    :columns="columns"
    row-key="key"
    size="small"
    :pagination="false"
    :scroll="{ x: scrollX }"
    :custom-row="customRow"
    :row-class-name="rowClass"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.key === 'label'">
        <span class="line-label">{{ record.label }}</span>
      </template>
      <template v-else>
        <span v-if="valueOf(record, column.key).amount == null" class="pending">
          {{ valueOf(record, column.key).status === 'MISSING' ? '待补' : '待确认' }}
        </span>
        <span v-else :class="valueOf(record, column.key).amount! < 0 ? 'red' : valueOf(record, column.key).amount! > 0 ? 'positive' : ''">
          {{ money(valueOf(record, column.key).amount!) }}
          <a-tag v-if="valueOf(record, column.key).status === 'ALLOCATED'" color="blue" class="mini">分摊</a-tag>
          <a-tag v-else-if="valueOf(record, column.key).status === 'PENDING'" color="orange" class="mini">待确认</a-tag>
        </span>
      </template>
    </template>
  </a-table>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { PnlLine, ReportValue } from '@/api/finance-reporting'

const props = withDefaults(
  defineProps<{
    lines: PnlLine[]
    showActual?: boolean
    showAllocated?: boolean
    showPending?: boolean
  }>(),
  { showActual: true, showAllocated: false, showPending: false },
)
const emit = defineEmits<{ (e: 'drill', line: PnlLine): void }>()

const columns = computed(() => {
  const list: Array<Record<string, unknown>> = [
    { title: '项目', key: 'label', dataIndex: 'label', width: 240, fixed: 'left' },
  ]
  if (props.showActual) list.push({ title: '实际', key: 'actual', width: 170, align: 'right' })
  if (props.showAllocated) list.push({ title: '管理分摊', key: 'allocated', width: 170, align: 'right' })
  if (props.showPending) list.push({ title: '待确认', key: 'pending', width: 170, align: 'right' })
  return list
})

const scrollX = computed(() => 240 + 170 * [props.showActual, props.showAllocated, props.showPending].filter(Boolean).length)

function valueOf(line: PnlLine, layer: string): ReportValue {
  if (layer === 'allocated') return line.allocated
  if (layer === 'pending') return line.pending
  return line.actual
}

function customRow(line: PnlLine) {
  const clickable = [line.actual, line.allocated, line.pending].some((value) => value.amount != null)
  return {
    style: clickable ? 'cursor: pointer' : '',
    onClick: () => {
      if (clickable) emit('drill', line)
    },
  }
}

const SECTION_ROWS = new Set(['REVENUE', 'COST', 'LABOR', 'NON_OPERATING', 'HQ_ALLOCATION'])

function rowClass(line: PnlLine) {
  const classes: string[] = []
  if (SECTION_ROWS.has(line.key)) classes.push('section-row')
  if (line.key === 'GROSS_PROFIT') classes.push('gross-row')
  if (line.key === 'OPERATING_PROFIT' || line.key === 'AFTER_ALLOCATION_CONTRIBUTION') classes.push('profit-row')
  return classes.join(' ')
}

function money(value: number) {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
</script>

<style scoped>
.line-label {
  color: #4b3621;
}
.pending {
  color: #b08d57;
}
.positive {
  color: #2f7d5c;
}
.red {
  color: #b03a2e;
}
.mini {
  transform: scale(0.85);
  transform-origin: right center;
  margin-left: 4px;
}
:deep(.ant-table-thead > tr > th) {
  background: #1f4e78;
  color: #ffffff;
  font-weight: 600;
}
:deep(.ant-table-thead > tr > th .ant-table-column-title) {
  color: #ffffff;
}
:deep(.ant-table-thead > tr > th .ant-table-column-title[data-fin-en]::after) {
  color: rgba(255, 255, 255, 0.68);
}
:deep(.section-row > td) {
  background: #d9e1f2;
  font-weight: 600;
}
:deep(.gross-row > td) {
  background: #eaf1fb;
  color: #1f4e78;
  font-weight: 700;
}
:deep(.profit-row > td) {
  background: #e2efda;
  font-weight: 700;
}
</style>