<template>
  <a-modal
    :open="open"
    title="运行自动勾稽"
    :width="960"
    :footer="null"
    destroy-on-close
    @cancel="close"
  >
    <a-spin :spinning="loading">
      <a-alert
        type="info"
        show-icon
        message="自动确认只做硬键与唯一强规则；组合、差额、弱提示只生成建议，不会直接改账。"
        style="margin-bottom: 14px"
      />

      <a-space wrap style="margin-bottom: 14px">
        <a-checkbox v-model:checked="replaceSuggestions">重建系统建议（先清理旧系统建议再重算）</a-checkbox>
        <a-button size="small" :loading="loading" @click="preview">重新预览</a-button>
        <a-button type="primary" size="small" :loading="running" :disabled="!result" @click="execute">
          执行并写入
        </a-button>
      </a-space>

      <a-row v-if="result" :gutter="[12, 12]" style="margin-bottom: 14px">
        <a-col :xs="12" :md="6">
          <div class="metric auto">
            <div class="metric-label">自动确认批次</div>
            <div class="metric-value">{{ result.totals.autoBatches }}</div>
            <div class="metric-hint">{{ result.totals.autoItems }} 条明细</div>
          </div>
        </a-col>
        <a-col :xs="12" :md="6">
          <div class="metric suggest">
            <div class="metric-label">生成建议批次</div>
            <div class="metric-value">{{ result.totals.suggestedBatches }}</div>
            <div class="metric-hint">{{ result.totals.suggestedItems }} 条明细</div>
          </div>
        </a-col>
        <a-col :xs="12" :md="6">
          <div class="metric skip">
            <div class="metric-label">跳过 / 冲突</div>
            <div class="metric-value">{{ result.totals.skipped }}</div>
            <div class="metric-hint">已有确认或存在歧义</div>
          </div>
        </a-col>
        <a-col :xs="12" :md="6">
          <div class="metric time">
            <div class="metric-label">本次耗时</div>
            <div class="metric-value">{{ (result.durationMs / 1000).toFixed(1) }}s</div>
            <div class="metric-hint">{{ result.dryRun ? '仅预览，未写入' : '已写入数据库' }}</div>
          </div>
        </a-col>
      </a-row>

      <a-table
        v-if="result"
        :data-source="result.rules"
        :columns="columns"
        row-key="code"
        size="small"
        :pagination="false"
        :scroll="{ x: 760, y: 360 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'code'"><b>{{ record.code }}</b></template>
          <template v-else-if="column.key === 'auto'">
            <a-tag :color="record.auto ? 'green' : 'default'">{{ record.auto }} 批 / {{ record.autoItems }} 条</a-tag>
          </template>
          <template v-else-if="column.key === 'suggested'">
            <a-tag :color="record.suggested ? 'orange' : 'default'">{{ record.suggested }} 批 / {{ record.suggestedItems }} 条</a-tag>
          </template>
          <template v-else-if="column.key === 'skipped'">{{ record.skipped || '—' }}</template>
          <template v-else-if="column.key === 'samples'">
            <div v-for="(s, i) in record.samples.slice(0, 2)" :key="i" class="sample">{{ sampleText(s) }}</div>
            <div v-if="!record.samples.length" class="muted">—</div>
          </template>
        </template>
      </a-table>

      <div v-if="result" class="notes">
        <div v-for="(note, i) in result.notes" :key="i" class="muted">· {{ note }}</div>
        <div v-if="cleaned" class="muted">· 上次系统建议已清理 {{ cleaned }} 批（撤销可从审计记录追溯）</div>
      </div>
    </a-spin>
  </a-modal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { financeGroupApi, type AutoMatchResult } from '@/api/finance-group'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ (e: 'update:open', v: boolean): void; (e: 'done'): void }>()

const loading = ref(false)
const running = ref(false)
const replaceSuggestions = ref(true)
const result = ref<AutoMatchResult | null>(null)
const cleaned = ref(0)

const columns = [
  { title: '规则', key: 'code', width: 74 },
  { title: '名称', dataIndex: 'name', width: 190 },
  { title: '自动确认', key: 'auto', width: 150 },
  { title: '生成建议', key: 'suggested', width: 150 },
  { title: '跳过', key: 'skipped', width: 70, align: 'center' as const },
  { title: '样例', key: 'samples' },
]

watch(
  () => props.open,
  (open) => {
    if (open) {
      result.value = null
      cleaned.value = 0
      preview()
    }
  },
)

function close() {
  emit('update:open', false)
}

function sampleText(sample: Record<string, any>) {
  if (sample.note) return String(sample.note)
  if (sample.invoiceNo) return `${sample.invoiceNo} · ${sample.amount ?? ''}`
  if (sample.bank && sample.reimb) return `${sample.bank} ↔ ${sample.reimb}`
  return Object.entries(sample).slice(0, 3).map(([k, v]) => `${k}:${v}`).join(' · ')
}

async function preview() {
  loading.value = true
  try {
    result.value = await financeGroupApi.autoRun({ dryRun: true, replaceSuggestions: replaceSuggestions.value })
  } finally {
    loading.value = false
  }
}

async function execute() {
  running.value = true
  try {
    const res = await financeGroupApi.autoRun({ dryRun: false, replaceSuggestions: replaceSuggestions.value })
    cleaned.value = res.cleanedSuggestions
    message.success(
      `自动勾稽完成：自动确认 ${res.totals.autoBatches} 批，建议 ${res.totals.suggestedBatches} 批` +
      (res.cleanedSuggestions ? `，清理旧系统建议 ${res.cleanedSuggestions} 批` : ''),
    )
    emit('done')
    close()
  } finally {
    running.value = false
  }
}
</script>

<style scoped>
.metric { border: 1px solid #ead8c2; border-radius: 10px; padding: 12px 14px; background: #fffdf9; height: 100%; }
.metric.auto { border-top: 3px solid #2f7d5c; }
.metric.suggest { border-top: 3px solid #c47b27; }
.metric.skip { border-top: 3px solid #9a8a78; }
.metric.time { border-top: 3px solid #6b463c; }
.metric-label { color: #8c7a68; font-size: 12px; }
.metric-value { font-size: 24px; font-weight: 700; color: #4b3621; margin-top: 4px; }
.metric-hint { color: #a99a8b; font-size: 12px; margin-top: 4px; }
.sample { color: #6b5a48; font-size: 12px; line-height: 1.6; }
.muted { color: #9a8a78; font-size: 12px; }
.notes { margin-top: 12px; line-height: 1.8; }
</style>