<template>
  <section class="teacher-fees">
    <a-alert
      type="info"
      show-icon
      message="课程结算规则已移到课程管理：默认按小时，可单课改为分成"
      description="全部课程统一在次月 3 号出账，也可在这里手动出账。手动出账会按每门课程最新的结算设置重算上月已结束课程；除人工调整并锁定的课程外，一门课生成一条结算。账单只做核对，不会自动打款。若目标月份已关账，迟到的差额会自动入账到下一个开放月份，请到「入账流水」核对所属月份后出账。"
    />
    <a-space wrap class="toolbar">
      <a-date-picker v-model:value="month" picker="month" :allow-clear="false" @change="reload" />
      <a-select v-model:value="trainerId" allow-clear placeholder="全部老师" class="select" :options="trainerOptions" @change="reload" />
      <a-select v-model:value="courseId" allow-clear show-search option-filter-prop="label" placeholder="全部课程" class="course-select" :options="courseOptions" @change="reload" />
      <a-button :loading="loading" @click="reload">刷新</a-button>
      <a-button v-perm="'settlement:create'" type="primary" :loading="busy" @click="bill">手动出账</a-button>
    </a-space>
    <a-alert v-if="error" type="error" show-icon :message="error" />
    <a-alert v-if="billResult && (billResult.errors?.length || billResult.generated?.skipped?.length || billResult.held?.length)" type="warning" show-icon class="result-alert">
      <template #message>出账结果需要核对</template>
      <template #description>
        <div v-if="billResult.held?.length">挂起 {{ billResult.held.length }} 条（退款未决 / 成本未确认），对应账单暂不生成。</div>
        <div v-if="billResult.generated?.skipped?.length">跳过 {{ billResult.generated.skipped.length }} 位老师：{{ billResult.generated.skipped.map((s: any) => `${trainerName(s.trainerId)}（${skipReason(s.reason)}）`).join('；') }}</div>
        <div v-if="billResult.generated?.skipped?.some((s: any) => s.reason === 'NO_ENTRIES')">所选月份没有可入账流水：迟到差额可能已自动入账到后续月份，请按「入账流水」中的入账月份重新出账。</div>
        <div v-if="billResult.errors?.length">核算失败 {{ billResult.errors.length }} 条：{{ billResult.errors.map((e: any) => e.message).join('；') }}</div>
      </template>
    </a-alert>

    <a-row :gutter="16" class="summary-row">
      <a-col :span="5"><a-card size="small"><a-statistic title="应计合计" :value="money(data.summary?.itemTotalFen)" prefix="¥" /></a-card></a-col>
      <a-col :span="5"><a-card size="small"><a-statistic title="已出账" :value="money(data.summary?.batchedFen)" prefix="¥" :value-style="{ color: '#27AE60' }" /></a-card></a-col>
      <a-col :span="5"><a-card size="small"><a-statistic title="挂起待核对" :value="data.summary?.heldCount || 0" suffix="条" :value-style="{ color: '#F39C12' }" /></a-card></a-col>
      <a-col :span="5"><a-card size="small"><a-statistic title="未出账课程" :value="data.summary?.unbilledCount || 0" suffix="门" :value-style="{ color: '#E74C3C' }" /></a-card></a-col>
      <a-col :span="4"><a-card size="small"><a-statistic title="人工锁定" :value="data.summary?.lockedCount || 0" suffix="条" /></a-card></a-col>
    </a-row>

    <a-tabs v-model:active-key="tab">
      <a-tab-pane key="teachers" tab="按老师汇总">
        <a-table :data-source="teacherGroups" :columns="teacherColumns" :loading="loading" row-key="trainerId" :pagination="false" :scroll="{ x: 900 }">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'trainer'">
              <a-avatar size="small" :style="{ backgroundColor: '#6B463C', marginRight: '8px' }">{{ (record.trainerName || '导').charAt(0) }}</a-avatar>
              <span style="font-weight: 500;">{{ record.trainerName || record.trainerId }}</span>
            </template>
            <template v-else-if="column.key === 'count'">{{ record.items.length }} 门课</template>
            <template v-else-if="column.key === 'amount'">¥{{ money(record.totalFen) }}</template>
            <template v-else-if="column.key === 'held'">
              <a-tag v-if="record.heldCount" color="orange">{{ record.heldCount }} 条挂起</a-tag>
              <a-tag v-else color="green">无挂起</a-tag>
            </template>
            <template v-else-if="column.key === 'batch'">
              <a-tag v-if="record.batch?.status === 'CONFIRMED'" color="green">已核对（{{ record.batch.month }}）</a-tag>
              <a-tag v-else-if="record.batch" color="blue">待核对 ¥{{ money(record.batch.amountFen) }}</a-tag>
              <a-tag v-else>未出账</a-tag>
            </template>
          </template>
          <template #expandedRowRender="{ record }">
            <a-table :data-source="record.items" :columns="itemColumns" row-key="id" size="small" :pagination="false" :scroll="{ x: 860 }">
              <template #bodyCell="{ column, record: item }">
                <template v-if="column.key === 'course'">
                  <span>{{ courseLabel(item) }}</span>
                  <div class="hint">{{ item.formula }}</div>
                  <div v-if="item.bookingMonth && item.bookingMonth !== item.serviceMonth" class="hint">差额入账月份：{{ item.bookingMonth }}</div>
                </template>
                <template v-else-if="column.key === 'mode'">
                  <a-tag :color="modeColor(itemMode(item))">{{ modeLabel(itemMode(item)) }}</a-tag>
                </template>
                <template v-else-if="column.key === 'basis'">{{ basis(item) }}</template>
                <template v-else-if="column.key === 'amount'">
                  <span :style="{ fontWeight: 600, color: item.heldReason ? '#F39C12' : '#4B3621' }">¥{{ money(item.amountFen) }}</span>
                </template>
                <template v-else-if="column.key === 'status'">
                  <a-tag v-if="item.heldReason" color="orange">挂起：{{ holdReason(item.heldReason) }}</a-tag>
                  <a-tag v-else-if="item.locked" color="purple">人工调整（锁定）</a-tag>
                  <a-tag v-else-if="itemMode(item) === 'SHARE' && item.costConfirmed !== true" color="orange">成本未登记（按 ¥0 计）</a-tag>
                  <a-tag v-else color="green">已核算</a-tag>
                </template>
                <template v-else-if="column.key === 'action'">
                  <a-space>
                    <a-button type="link" size="small" @click="detail = item">依据</a-button>
                    <a-button v-if="['HOURLY', 'SHARE'].includes(itemMode(item))" v-perm="'settlement:create'" type="link" size="small" @click="openAdjustment(item)">调整</a-button>
                    <a-button v-if="itemMode(item) === 'SHARE'" v-perm="'settlement:create'" type="link" size="small" @click="openCost(item)">直接成本</a-button>
                  </a-space>
                </template>
              </template>
            </a-table>
          </template>
        </a-table>
        <a-empty v-if="!loading && !teacherGroups.length" description="该月暂无已核算的老师费用；可在课程管理检查结算设置，或点「手动出账」重算" />
      </a-tab-pane>

      <a-tab-pane key="unbilled" tab="未出账课程">
        <a-alert type="info" show-icon message="这些课程属于所选月份但尚未生成费用；按原因到课程管理修正后，重新手动出账即可。已生成费用的分成课可在明细里登记并确认直接成本。" />
        <a-table :data-source="data.unbilled" :columns="unbilledColumns" row-key="courseId" :pagination="false" :scroll="{ x: 900 }">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'course'">{{ record.courseName }} · {{ record.startDate ? dayjs(record.startDate).format('MM-DD') : '—' }} · #{{ String(record.courseId).slice(-6) }}</template>
            <template v-else-if="column.key === 'mode'">{{ record.mode === 'SHARE' ? `分成 ${(record.shareBps / 100).toFixed(2)}%` : record.hourlyRateFen ? `按小时 ¥${money(record.hourlyRateFen)}/时` : '按小时 · 时薪未设置' }}</template>
            <template v-else-if="column.key === 'reason'"><a-tag :color="unbilledColor(record.reason)">{{ unbilledReason(record.reason) }}</a-tag></template>
            <template v-else-if="column.key === 'action'">
              <a-button v-if="record.mode === 'SHARE'" v-perm="'settlement:create'" type="link" size="small" @click="openUnbilledCost(record)">登记成本</a-button>
              <span v-else class="hint">—</span>
            </template>
          </template>
        </a-table>
      </a-tab-pane>

      <a-tab-pane key="batches" tab="月度账单">
        <a-table :data-source="data.batches" :columns="batchColumns" row-key="id" :pagination="false">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'trainer'">{{ trainerName(record.trainerId) }}</template>
            <template v-else-if="column.key === 'amount'">¥{{ money(record.amountFen) }}</template>
            <template v-else-if="column.key === 'due'">{{ record.dueAt ? dayjs(record.dueAt).format('YYYY-MM-DD') : '—' }}</template>
            <template v-else-if="column.key === 'status'">{{ record.status === 'CONFIRMED' ? `已核对（${record.confirmedBy || ''}）` : '待核对（非打款）' }}</template>
            <template v-else-if="column.key === 'action'">
              <a-popconfirm title="确认账单已核对？此动作不会打款。" @confirm="confirmBatch(record.id)">
                <a-button v-perm="'settlement:create'" :disabled="record.status === 'CONFIRMED'" type="link" size="small">确认账单</a-button>
              </a-popconfirm>
            </template>
          </template>
        </a-table>
        <a-empty v-if="!data.batches.length" description="尚未出账；点上方「手动出账」按老师生成账单" />
      </a-tab-pane>

      <a-tab-pane key="entries" tab="入账流水">
        <a-table :data-source="data.entries" :columns="entryColumns" row-key="id" :pagination="false" :scroll="{ x: 800 }">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'trainer'">{{ record.trainerName || trainerName(record.trainerId) }}</template>
            <template v-else-if="column.key === 'kind'">{{ modeLabel(record.kind) }}</template>
            <template v-else-if="column.key === 'amount'">¥{{ money(record.amountFen) }}</template>
          </template>
        </a-table>
      </a-tab-pane>

      <a-tab-pane key="referrals" tab="推荐归因">
        <a-table :data-source="data.referrals" :columns="referralColumns" row-key="studentUserId" :pagination="false" :scroll="{ x: 900 }">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'trainer'">{{ trainerName(record.trainerId) }}</template>
            <template v-else-if="column.key === 'first'">{{ record.firstOrderId || '尚无合格首单' }}</template>
          </template>
        </a-table>
        <p class="hint">仅首次注册在场时绑定；首单全退后仍保留归因，不重新计佣。渠道费并入推荐老师的月度账单。这里使用用户编号，不展示手机号。</p>
      </a-tab-pane>
    </a-tabs>

    <a-modal v-model:open="adjustOpen" title="人工调整课程结算" :confirm-loading="busy" ok-text="保存并锁定" @ok="saveAdjustment">
      <a-form layout="vertical">
        <a-form-item label="课程">
          <span>{{ adjustItem ? courseLabel(adjustItem) : '' }}</span>
          <span class="hint" style="margin-left: 8px;">当前核算 ¥{{ money(adjustItem?.amountFen ?? 0) }}</span>
        </a-form-item>
        <a-form-item label="最终结算金额（元）" required>
          <a-input-number v-model:value="adjust.yuan" :precision="2" style="width: 100%" prefix="¥" />
          <div class="hint">调整后该课程锁定为最终金额，不再随结算设置自动重算；差额自动计入账单。</div>
        </a-form-item>
        <a-form-item label="调整原因" required>
          <a-textarea v-model:value="adjust.reason" :maxlength="500" placeholder="例如：加课半小时、扣除物料费等，写清依据" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal v-model:open="costOpen" title="直接成本（分成口径）" :confirm-loading="busy" ok-text="保存" @ok="saveCost">
      <p>按课程 + 月份登记一次。未登记或未勾选确认时，分成按直接成本 ¥0 计提并在明细标记；登记确认后按差额自动修正，已确认账单或关账月的差额顺延到下一个开放月份。</p>
      <div v-for="(row, i) in costs" :key="i" class="cost-row">
        <a-input v-model:value="row.name" placeholder="成本名称" />
        <a-input-number v-model:value="row.yuan" :min="0" :precision="2" addon-after="元" />
        <a-input v-model:value="row.note" placeholder="凭据或说明" />
        <a-button @click="costs.splice(i, 1)">移除</a-button>
      </div>
      <a-button @click="costs.push({ name: '', yuan: 0, note: '' })">添加成本</a-button>
      <p><a-checkbox v-model:checked="costConfirmed">直接成本已核对确认</a-checkbox></p>
    </a-modal>

    <a-drawer :open="!!detail" title="可追溯计算快照" width="min(680px, 90vw)" @close="detail = null">
      <p>{{ detail?.formula }}</p>
      <pre>{{ JSON.stringify(detail, null, 2) }}</pre>
    </a-drawer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import { get, post } from '@/api/request'

const data = ref<any>({ items: [], entries: [], batches: [], referrals: [], unbilled: [], trainers: [], courses: [], costs: [], summary: {} })
const month = ref(dayjs().subtract(1, 'month'))
const trainerId = ref<string>()
const courseId = ref<string>()
const tab = ref('teachers')
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const detail = ref<any>(null)
const billResult = ref<any>(null)

const monthStr = computed(() => month.value.format('YYYY-MM'))
const trainerOptions = computed(() => data.value.trainers.map((t: any) => ({ label: t.displayName, value: t.id })))
const courseMap = computed(() => new Map<string, any>((data.value.courses || []).map((c: any) => [c.id, c])))
const courseOptions = computed(() =>
  (data.value.courses || []).map((c: any) => ({
    label: `${c.title} · ${c.startDate ? dayjs(c.startDate).format('MM-DD') : '—'} · ${c.trainerName || ''}`,
    value: c.id,
  })),
)

const trainerName = (id: string) => data.value.trainers.find((t: any) => t.id === id)?.displayName || id
const money = (v: number | null | undefined) => (Number(v || 0) / 100).toFixed(2)
const modeLabel = (v: string) => ({ HOURLY: '按小时', SHARE: '分成', CHANNEL: '渠道费', FIXED: '历史固定课费', ADJUSTMENT: '差额调整' }[v] || v || '-')
const modeColor = (v: string) => ({ HOURLY: 'blue', SHARE: 'purple', CHANNEL: 'gold' }[v] || 'default')
const holdReason = (v: string) => ({ REFUND_PENDING: '退款未决', COST_UNCONFIRMED: '成本未确认' }[v] || v)
const skipReason = (v: string) => ({ HELD_ITEMS: '有挂起费用', NO_ENTRIES: '无入账流水', NOT_DUE: '未到出账日' }[v] || v)
const unbilledReason = (v: string) => ({
  RATE_MISSING: '未设置时薪',
  HOURS_ZERO: '未填起止时间',
  NOT_COMPLETED: '未结课',
  NOT_ENDED: '未结束',
  PENDING: '待核算',
}[v] || v)
const unbilledColor = (v: string) => ({ RATE_MISSING: 'red', HOURS_ZERO: 'red', NOT_COMPLETED: 'orange' }[v] || 'blue')

function courseLabel(item: any) {
  const c = courseMap.value.get(item.courseId)
  const date = c?.startDate ? dayjs(c.startDate).format('MM-DD') : ''
  const tail = item.courseId ? `#${String(item.courseId).slice(-6)}` : ''
  return [item.courseName || c?.title || item.courseId || '（无课程）', date, tail].filter(Boolean).join(' · ')
}

/** 以课程当前设置为准，档案快照仅作兜底，避免设置已改但快照未重算时入口消失 */
function itemMode(item: any) {
  return courseMap.value.get(item.courseId)?.settlementMode || item.mode || item.kind
}

/** 一行说明金额怎么来的，便于老师/财务复核 */
function basis(item: any) {
  const mode = itemMode(item)
  if (mode === 'HOURLY') {
    const rate = item.hourlyRateFen ? `¥${money(item.hourlyRateFen)}/时` : '时薪未设置'
    return `${rate} × ${item.hours ?? 0} 时（课程单次时长）`
  }
  if (mode === 'SHARE') {
    const cost = item.costDefaulted ? '成本未登记，按 ¥0 计' : `成本 ¥${money(item.directCostFen)}`
    return `实收 ¥${money(item.paidFen)} − 退款 ¥${money(item.refundFen)} − ${cost}，× ${(Number(item.shareBps || 0) / 100).toFixed(2)}%`
  }
  if (mode === 'CHANNEL') return '首单渠道费：(实收 − 成功退款) × 渠道比例'
  return item.formula || '-'
}

const teacherGroups = computed(() => {
  const map = new Map<string, any>()
  for (const item of data.value.items || []) {
    const group = map.get(item.trainerId) || {
      trainerId: item.trainerId,
      trainerName: item.trainerName || trainerName(item.trainerId),
      items: [] as any[],
      totalFen: 0,
      heldCount: 0,
    }
    group.items.push(item)
    group.totalFen += Number(item.amountFen || 0)
    if (item.heldReason) group.heldCount += 1
    map.set(item.trainerId, group)
  }
  for (const group of map.values()) {
    group.batch = (data.value.batches || []).find((b: any) => b.trainerId === group.trainerId)
  }
  return [...map.values()].sort((a, b) => b.totalFen - a.totalFen)
})

const teacherColumns = [
  { title: '老师', key: 'trainer', width: 180 },
  { title: '课程数', key: 'count', width: 100 },
  { title: '应计金额', key: 'amount', width: 140 },
  { title: '挂起', key: 'held', width: 120 },
  { title: '出账状态', key: 'batch', width: 200 },
]
const itemColumns = [
  { title: '课程', key: 'course' },
  { title: '方式', key: 'mode', width: 100 },
  { title: '计算口径', key: 'basis', width: 240 },
  { title: '金额', key: 'amount', width: 110 },
  { title: '状态', key: 'status', width: 150 },
  { title: '操作', key: 'action', width: 200 },
]
const unbilledColumns = [
  { title: '课程', key: 'course' },
  { title: '老师', dataIndex: 'trainerName', width: 120 },
  { title: '结算方式', key: 'mode', width: 180 },
  { title: '未出账原因', key: 'reason', width: 140 },
  { title: '操作', key: 'action', width: 120 },
]
const batchColumns = [
  { title: '老师', key: 'trainer', width: 160 },
  { title: '账单月份', dataIndex: 'month', width: 100 },
  { title: '金额', key: 'amount', width: 140 },
  { title: '出账日期', key: 'due', width: 120 },
  { title: '状态', key: 'status', width: 160 },
  { title: '核对', key: 'action', width: 110 },
]
const entryColumns = [
  { title: '老师', key: 'trainer' },
  { title: '类型', key: 'kind', width: 110 },
  { title: '入账月份', dataIndex: 'month', width: 110 },
  { title: '服务月份', dataIndex: 'serviceMonth', width: 110 },
  { title: '本次差额', key: 'amount', width: 120 },
  { title: '课程', key: 'course', dataIndex: 'courseName' },
]
const referralColumns = [
  { title: '老师', key: 'trainer' },
  { title: '邀请码', dataIndex: 'inviteCode', width: 140 },
  { title: '学员编号', dataIndex: 'studentUserId' },
  { title: '永久首单', key: 'first', width: 220 },
]

async function reload() {
  loading.value = true
  error.value = ''
  billResult.value = null
  try {
    data.value = await get('/teacher-fees', { month: monthStr.value, trainerId: trainerId.value, courseId: courseId.value })
  } catch (e: any) {
    error.value = e.message || '加载失败，请重试'
  } finally {
    loading.value = false
  }
}

/** 手动出账：按课程最新设置重算该月，再按老师生成/更新待核对账单 */
async function bill() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const res: any = await post('/teacher-fees/batches', { month: monthStr.value, trainerId: trainerId.value })
    await reload()
    billResult.value = res
    tab.value = 'batches'
    message.success(`已按最新设置重算 ${monthStr.value}，生成/更新 ${res.batches.length} 张账单${res.held?.length ? `，${res.held.length} 条费用挂起待核对` : ''}`)
  } catch (e: any) {
    message.error(e.message || '出账失败，未确认成功')
  } finally {
    busy.value = false
  }
}

async function confirmBatch(id: string) {
  if (busy.value) return
  busy.value = true
  try {
    await post(`/teacher-fees/batches/${id}/confirm`)
    message.success('账单已核对（不会自动打款）')
    await reload()
    tab.value = 'batches'
  } catch (e: any) {
    message.error(e.message || '确认失败')
  } finally {
    busy.value = false
  }
}

const adjustOpen = ref(false)
const adjustItem = ref<any>(null)
const adjust = ref({ yuan: 0, reason: '', requestId: '' })

function requestId() {
  const uuid = globalThis.crypto?.randomUUID?.()
  return uuid || `adj-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function openAdjustment(item: any) {
  adjustItem.value = item
  adjust.value = { yuan: Number(item.amountFen || 0) / 100, reason: '', requestId: requestId() }
  adjustOpen.value = true
}

async function saveAdjustment() {
  if (busy.value) return
  if (!adjust.value.reason.trim()) { message.warning('请填写调整原因'); return }
  if (!adjust.value.yuan || Number(adjust.value.yuan) === 0) { message.warning('调整金额不能为 0'); return }
  busy.value = true
  try {
    await post('/teacher-fees/adjustments', {
      itemId: adjustItem.value.id,
      amountFen: Math.round(Number(adjust.value.yuan) * 100),
      reason: adjust.value.reason.trim(),
      requestId: adjust.value.requestId,
    })
    adjustOpen.value = false
    message.success('已设为最终金额并锁定；差额已计入账单')
    await reload()
  } catch (e: any) {
    message.error(e.message || '调整失败')
  } finally {
    busy.value = false
  }
}

const costOpen = ref(false)
const costItem = ref<any>(null)
const costs = ref<Array<{ name: string; yuan: number; note: string }>>([])
const costConfirmed = ref(false)

function openCost(item: any) {
  costItem.value = item
  const existing = (data.value.costs || []).find((c: any) => c.courseId === item.courseId && c.month === item.serviceMonth)
  costs.value = (existing?.items || []).map((c: any) => ({ name: c.name, yuan: Number(c.amountFen || 0) / 100, note: c.note || '' }))
  costConfirmed.value = existing?.confirmed === true
  if (!costs.value.length) costs.value = [{ name: '', yuan: 0, note: '' }]
  costOpen.value = true
}

function openUnbilledCost(record: any) {
  openCost({ courseId: record.courseId, serviceMonth: monthStr.value, courseName: record.courseName })
}

async function saveCost() {
  if (busy.value) return
  busy.value = true
  try {
    await post('/teacher-fees/costs', {
      courseId: costItem.value.courseId,
      month: costItem.value.serviceMonth,
      items: costs.value
        .filter((c) => c.name.trim())
        .map((c) => ({ name: c.name.trim(), amountFen: Math.round(Number(c.yuan || 0) * 100), note: c.note || '' })),
      confirmed: costConfirmed.value,
    })
    costOpen.value = false
    message.success(costConfirmed.value ? '直接成本已保存并确认，分成已按此重算' : '直接成本已保存；未确认期间分成按 ¥0 成本计提')
    await reload()
  } catch (e: any) {
    message.error(e.message || '保存失败')
  } finally {
    busy.value = false
  }
}

onMounted(reload)
</script>

<style scoped>
.teacher-fees { letter-spacing: .05em; margin-bottom: 32px; }
.toolbar { margin: 16px 0; }
.select { width: 160px; }
.course-select { width: 300px; }
.summary-row { margin: 8px 0 16px; }
.result-alert { margin-bottom: 12px; }
.hint { color: #999; font-size: 12px; }
.cost-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0; align-items: center; }
.cost-row > * { flex: 1 1 100px; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.8; }
</style>