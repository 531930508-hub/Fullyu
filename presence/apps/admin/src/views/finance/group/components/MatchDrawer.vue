<template>
  <a-drawer
    :open="open"
    :width="920"
    :title="`勾稽对账 · ${MATCH_TYPE_NAMES[type] || type}`"
    destroy-on-close
    @close="close"
  >
    <a-spin :spinning="loading">
      <div v-if="anchor" class="anchor-card">
        <div class="anchor-main">
          <div class="anchor-title">{{ anchor.title }}</div>
          <div class="anchor-sub">{{ anchor.subtitle }}</div>
        </div>
        <div class="anchor-amount">
          <div class="label">金额</div>
          <div class="value">{{ money(anchor.amount) }}</div>
          <div class="label" style="margin-top: 6px">未勾稽</div>
          <div class="value danger">{{ money(anchor.remaining) }}</div>
        </div>
      </div>

      <section class="block">
        <div class="block-head">
          <h4>已存在的勾稽</h4>
          <a-tag>{{ existing.length }} 个批次</a-tag>
        </div>
        <a-empty v-if="!existing.length" description="还没有勾稽记录" :image-style="{ height: '48px' }" />
        <div v-for="batch in existing" :key="batch.id" class="match-batch">
          <div class="batch-head">
            <a-space wrap>
              <a-tag :color="batch.status === 'CONFIRMED' ? 'green' : batch.status === 'REJECTED' ? 'default' : 'orange'">
                {{ MATCH_BATCH_STATUS_NAMES[batch.status] || batch.status }}
              </a-tag>
              <span class="muted">{{ batch.note || '手工勾稽' }}</span>
              <span class="muted">{{ dt(batch.createdAt) }}</span>
            </a-space>
            <a-space v-if="canMatch">
              <template v-if="batch.status !== 'CONFIRMED'">
                <a-button size="small" type="primary" ghost @click="confirmBatch(batch.id)">确认</a-button>
                <a-button size="small" @click="rejectBatch(batch.id)">驳回</a-button>
                <a-button size="small" danger type="text" @click="removeBatch(batch.id)">删除</a-button>
              </template>
              <a-button v-else size="small" danger type="text" @click="undoBatch(batch.id)">撤销</a-button>
            </a-space>
          </div>
          <div v-for="item in batch.items" :key="item.id" class="match-line">
            <span class="side">{{ item.left?.title || item.leftId }}</span>
            <span class="link">↔</span>
            <span class="side">{{ item.right?.title || item.rightId }}</span>
            <span class="amount">{{ money(item.amount) }}</span>
          </div>
        </div>
      </section>

      <section v-if="canMatch" class="block">
        <div class="block-head">
          <h4>新增勾稽建议</h4>
          <a-space>
            <a-input-search
              v-model:value="keyword"
              placeholder="搜索对方/摘要/发票号"
              style="width: 220px"
              allow-clear
              @search="loadCandidates"
            />
            <a-select v-model:value="days" style="width: 110px" @change="loadCandidates">
              <a-select-option :value="7">±7 天</a-select-option>
              <a-select-option :value="15">±15 天</a-select-option>
              <a-select-option :value="30">±30 天</a-select-option>
              <a-select-option :value="60">±60 天</a-select-option>
              <a-select-option :value="180">±180 天</a-select-option>
            </a-select>
          </a-space>
        </div>

        <a-alert
          type="info"
          show-icon
          :message="`选择右侧对象并填写本次勾稽金额，可多选（多对多）。已选 ${selectedCount} 条，合计 ${money(selectedTotal)}`"
          style="margin-bottom: 12px"
        />

        <a-table
          :data-source="candidates"
          :columns="candidateColumns"
          row-key="id"
          size="small"
          :pagination="{ pageSize: 8 }"
          :scroll="{ x: 780 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'pick'">
              <a-checkbox :checked="selected[record.id] != null" @change="(e: any) => toggle(record, e.target.checked)" />
            </template>
            <template v-else-if="column.key === 'obj'">
              <div class="obj-title">{{ record.title }}</div>
              <div class="muted">{{ record.subtitle }}</div>
            </template>
            <template v-else-if="column.key === 'date'">{{ record.date ? day(record.date) : '—' }}</template>
            <template v-else-if="column.key === 'amount'">{{ money(record.amount) }}</template>
            <template v-else-if="column.key === 'remaining'">{{ money(record.remaining) }}</template>
            <template v-else-if="column.key === 'score'">
              <a-tag :color="record.score >= 60 ? 'green' : record.score >= 30 ? 'orange' : 'default'">{{ record.score }} 分</a-tag>
              <div class="muted">{{ record.reasons.join('、') || '仅按日期' }}</div>
            </template>
            <template v-else-if="column.key === 'alloc'">
              <a-input-number
                v-if="selected[record.id] != null"
                :value="selected[record.id]"
                :min="0.01"
                :max="Math.min(record.remaining, anchor?.remaining || record.remaining)"
                :precision="2"
                size="small"
                style="width: 120px"
                @change="(v: any) => (selected[record.id] = Number(v || 0))"
              />
              <span v-else class="muted">—</span>
            </template>
          </template>
        </a-table>

        <div class="create-bar">
          <a-input v-model:value="note" placeholder="勾稽说明（可选）" style="max-width: 320px" />
          <a-button type="primary" :disabled="!selectedCount" :loading="saving" @click="createMatch">
            创建勾稽建议
          </a-button>
        </div>
      </section>
    </a-spin>
  </a-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { message, Modal } from 'ant-design-vue'
import dayjs from 'dayjs'
import { financeGroupApi, MATCH_BATCH_STATUS_NAMES, MATCH_TYPE_NAMES, type MatchBatch, type MatchCandidate, type MatchObjectSummary } from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{
  open: boolean
  type: string
  leftType: string
  leftId: string
  leftTitle?: string
  rightType?: string
}>()
const emit = defineEmits<{ (e: 'update:open', v: boolean): void; (e: 'changed'): void }>()

const auth = useAuthStore()
const canMatch = computed(() => auth.hasPerm('finance:group:match'))
const loading = ref(false)
const saving = ref(false)
const anchor = ref<MatchObjectSummary | null>(null)
const candidates = ref<MatchCandidate[]>([])
const existing = ref<MatchBatch[]>([])
const selected = ref<Record<string, number>>({})
const days = ref(30)
const keyword = ref('')
const note = ref('')

const candidateColumns = [
  { title: '', key: 'pick', width: 44 },
  { title: '对象', key: 'obj' },
  { title: '日期', key: 'date', width: 100 },
  { title: '金额', key: 'amount', width: 110, align: 'right' as const },
  { title: '未勾稽', key: 'remaining', width: 110, align: 'right' as const },
  { title: '匹配度', key: 'score', width: 150 },
  { title: '本次勾稽', key: 'alloc', width: 130, align: 'right' as const },
]

const selectedCount = computed(() => Object.keys(selected.value).length)
const selectedTotal = computed(() => Object.values(selected.value).reduce((s, v) => s + Number(v || 0), 0))

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function day(v: string) {
  return dayjs(v).format('YYYY-MM-DD')
}
function dt(v: string | null | undefined) {
  return v ? dayjs(v).format('YYYY-MM-DD HH:mm') : '—'
}
function close() {
  emit('update:open', false)
}

watch(
  () => [props.open, props.leftId, props.type],
  ([open]) => {
    if (open) {
      selected.value = {}
      keyword.value = ''
      note.value = ''
      load()
    }
  },
)

async function load() {
  if (!props.leftId) return
  loading.value = true
  try {
    const [cand, left, right] = await Promise.all([
      financeGroupApi.matchCandidates({
        type: props.type,
        leftType: props.leftType,
        leftId: props.leftId,
        rightType: props.rightType,
        days: days.value,
        keyword: keyword.value || undefined,
      }),
      financeGroupApi.matches({ leftType: props.leftType, leftId: props.leftId, pageSize: 50 }),
      financeGroupApi.matches({ rightType: props.leftType, rightId: props.leftId, pageSize: 50 }),
    ])
    anchor.value = cand.anchor
    candidates.value = cand.items
    const map = new Map<string, MatchBatch>()
    for (const b of [...left.items, ...right.items]) map.set(b.id, b)
    existing.value = [...map.values()]
  } finally {
    loading.value = false
  }
}

async function loadCandidates() {
  if (!props.leftId) return
  loading.value = true
  try {
    const res = await financeGroupApi.matchCandidates({
      type: props.type,
      leftType: props.leftType,
      leftId: props.leftId,
      rightType: props.rightType,
      days: days.value,
      keyword: keyword.value || undefined,
    })
    anchor.value = res.anchor
    candidates.value = res.items
  } finally {
    loading.value = false
  }
}

function toggle(record: MatchCandidate, checked: boolean) {
  if (checked) selected.value[record.id] = Number(record.suggestedAmount.toFixed(2))
  else delete selected.value[record.id]
}

async function createMatch() {
  const items = candidates.value
    .filter((c) => selected.value[c.id] != null && selected.value[c.id] > 0)
    .map((c) => ({
      leftType: props.leftType,
      leftId: props.leftId,
      rightType: props.rightType || (props.type === 'INTERNAL' ? 'BANK' : candidates.value[0]?.type || 'BANK'),
      rightId: c.id,
      amount: Number(Number(selected.value[c.id]).toFixed(2)),
    }))
  if (!items.length) return
  saving.value = true
  try {
    await financeGroupApi.createMatch({ type: props.type, note: note.value || undefined, items })
    message.success('勾稽建议已创建，确认后生效')
    selected.value = {}
    note.value = ''
    await load()
    emit('changed')
  } finally {
    saving.value = false
  }
}

async function confirmBatch(id: string) {
  await financeGroupApi.confirmMatch(id)
  message.success('已确认勾稽')
  await load()
  emit('changed')
}
async function rejectBatch(id: string) {
  await financeGroupApi.rejectMatch(id)
  message.success('已驳回')
  await load()
  emit('changed')
}
async function removeBatch(id: string) {
  await financeGroupApi.removeMatch(id)
  message.success('已删除')
  await load()
  emit('changed')
}
async function undoBatch(id: string) {
  Modal.confirm({
    title: '撤销已确认勾稽',
    content: '撤销后相关对象会重新计算勾稽状态，批次保留为已驳回。',
    okText: '撤销',
    okType: 'danger',
    async onOk() {
      await financeGroupApi.undoMatch(id, '对象页撤销')
      message.success('已撤销')
      await load()
      emit('changed')
    },
  })
}
</script>

<style scoped>
.anchor-card {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  padding: 16px 20px;
  border-radius: 12px;
  background: linear-gradient(120deg, #fbf5ec, #f4e6d4);
  border: 1px solid #ead8c2;
  margin-bottom: 20px;
}
.anchor-title { font-size: 17px; font-weight: 600; color: #4b3621; }
.anchor-sub { margin-top: 6px; color: #8c7a68; font-size: 13px; }
.anchor-amount { text-align: right; min-width: 150px; }
.anchor-amount .label { color: #8c7a68; font-size: 12px; }
.anchor-amount .value { font-size: 20px; font-weight: 700; color: #4b3621; }
.anchor-amount .danger { color: #c0392b; }
.block { margin-bottom: 26px; }
.block-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.block-head h4 { margin: 0; font-size: 15px; color: #4b3621; }
.match-batch { border: 1px solid #efe2d2; border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; background: #fffdf9; }
.batch-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 8px; }
.match-line { display: flex; align-items: center; gap: 10px; padding: 4px 0; border-top: 1px dashed #f1e7da; font-size: 13px; }
.match-line .side { flex: 1; color: #4b3621; }
.match-line .link { color: #b79d82; }
.match-line .amount { font-weight: 600; color: #6b463c; }
.muted { color: #9a8a78; font-size: 12px; }
.obj-title { color: #4b3621; font-weight: 500; }
.create-bar { display: flex; justify-content: flex-end; gap: 12px; margin-top: 16px; }
</style>
