<template>
  <section class="teacher-fees">
    <a-alert type="info" show-icon message="合作费用 · 固定课费与招生分成二选一，渠道费独立叠加" description="按实际课次确认完课；成本缺失或退款未决时挂起。次月15日到期出账，不自动转账。历史课时结算保留在下方，不能重复计费。" />
    <a-space wrap class="toolbar">
      <a-date-picker v-model:value="month" picker="month" :allow-clear="false" @change="reload" />
      <a-select v-model:value="trainerId" allow-clear placeholder="全部老师" class="select" :options="trainerOptions" @change="reload" />
      <a-select v-model:value="courseId" allow-clear show-search option-filter-prop="label" placeholder="全部课程（最近500门）" class="course-select" :options="courseOptions" @change="reload" />
      <a-button :loading="loading" @click="reload">刷新</a-button>
      <a-button v-perm="'settlement:create'" :loading="busy" @click="reconcile">核算最新费用</a-button>
      <a-button v-perm="'settlement:create'" @click="openRule">配置计费规则</a-button>
      <a-button v-perm="'settlement:create'" @click="openSessions">登记实际课次</a-button>
      <a-button v-perm="'settlement:create'" @click="batches">生成到期账单</a-button>
    </a-space>
    <a-alert v-if="error" type="error" show-icon :message="error" />
    <a-tabs v-model:active-key="tab">
      <a-tab-pane key="sessions" tab="课次与直接成本">
        <a-table :data-source="data.sessions" :columns="sessionColumns" :loading="loading" row-key="id" :pagination="false" :scroll="{ x: 900 }">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'course'">{{ courseName(record.courseId) }} · 第{{ record.ordinal }}节</template>
            <template v-else-if="column.key === 'time'">{{ clock(record.startAt) }} — {{ clock(record.endAt) }}</template>
            <template v-else-if="column.key === 'mode'">{{ mode(record.policySnapshot.policy.feeMode) }}</template>
            <template v-else-if="column.key === 'status'">{{ status(record.status) }} / {{ record.costsConfirmed ? '成本已确认' : '成本待确认' }}</template>
            <template v-else-if="column.key === 'action'"><a-space><a-button v-perm="'settlement:create'" type="link" @click="openCost(record)">成本明细</a-button><a-popconfirm v-if="record.status === 'SCHEDULED'" title="确认实际授课已结束？" @confirm="updateStatus(record.id, 'COMPLETED')"><a-button v-perm="'settlement:create'" type="link">确认完课</a-button></a-popconfirm><a-popconfirm v-if="record.status !== 'CANCELLED'" title="取消后该节授课费用将冲回，确认？" @confirm="updateStatus(record.id, 'CANCELLED')"><a-button v-perm="'settlement:create'" type="link" danger>取消课次</a-button></a-popconfirm></a-space></template>
          </template>
        </a-table>
      </a-tab-pane>
      <a-tab-pane key="items" tab="费用与待核对">
        <a-table :data-source="data.items" :columns="itemColumns" row-key="id" :pagination="false" :scroll="{ x: 800 }">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'trainer'">{{ trainerName(record.trainerId) }}</template>
            <template v-else-if="column.key === 'kind'">{{ mode(record.kind) }}</template>
            <template v-else-if="column.key === 'amount'">¥{{ money(record.amountFen) }}</template>
            <template v-else-if="column.key === 'hold'"><a-tag :color="record.heldReason ? 'orange' : 'green'">{{ hold(record.heldReason) }}</a-tag></template>
            <template v-else-if="column.key === 'action'"><a-button type="link" @click="detail = record.snapshot">计算依据</a-button><a-button v-perm="'settlement:create'" type="link" @click="openAdjustment(record)">差额调整</a-button></template>
          </template>
        </a-table>
      </a-tab-pane>
      <a-tab-pane key="entries" tab="不可改写流水"><a-table :data-source="data.entries" :columns="entryColumns" row-key="id" :pagination="false" :scroll="{ x: 800 }"><template #bodyCell="{ column, record }"><template v-if="column.key === 'trainer'">{{ trainerName(record.trainerId) }}</template><template v-else-if="column.key === 'kind'">{{ mode(record.kind) }}</template><template v-else-if="column.key === 'amount'">¥{{ money(record.amountFen) }}</template><template v-else-if="column.key === 'action'"><a-button type="link" @click="detail = record.snapshot">查看快照</a-button></template></template></a-table></a-tab-pane>
      <a-tab-pane key="referrals" tab="推荐归因"><a-table :data-source="data.referrals" :columns="referralColumns" row-key="studentUserId" :pagination="false" :scroll="{ x: 900 }"><template #bodyCell="{ column, record }"><template v-if="column.key === 'trainer'">{{ trainerName(record.trainerId) }}</template><template v-else-if="column.key === 'first'">{{ record.firstOrderId || '尚无合格首单' }}</template></template></a-table><p>仅首次注册在场时绑定；首单全退后仍保留归因，不重新计佣。这里使用用户编号，不展示手机号。</p></a-tab-pane>
      <a-tab-pane key="batches" tab="月度账单"><a-table :data-source="data.batches" :columns="batchColumns" row-key="id" :pagination="false"><template #bodyCell="{ column, record }"><template v-if="column.key === 'trainer'">{{ trainerName(record.trainerId) }}</template><template v-else-if="column.key === 'amount'">¥{{ money(record.amountFen) }}</template><template v-else-if="column.key === 'status'">{{ record.status === 'CONFIRMED' ? '已核对（非打款）' : '待核对' }}</template><template v-else-if="column.key === 'action'"><a-popconfirm title="确认账单已核对？此动作不会打款。" @confirm="confirmBatch(record.id)"><a-button v-perm="'settlement:create'" :disabled="record.status === 'CONFIRMED'" type="link">确认账单</a-button></a-popconfirm></template></template></a-table></a-tab-pane>
    </a-tabs>
    <a-space class="toolbar"><a-button :disabled="page === 1" @click="page--; reload()">上一页</a-button><span>第{{ page }}页，每类最多100条</span><a-button :disabled="!hasNext" @click="page++; reload()">下一页</a-button></a-space>
    <a-modal v-model:open="ruleOpen" title="配置合作计费 · 新版本" :confirm-loading="busy" @ok="saveRule">
      <a-form layout="vertical"><a-form-item label="规则归属"><a-radio-group v-model:value="ruleScope"><a-radio value="course">课程优先</a-radio><a-radio value="trainer">老师默认</a-radio></a-radio-group></a-form-item><a-form-item :label="ruleScope === 'course' ? '课程' : '老师'"><a-select v-model:value="ruleId" show-search option-filter-prop="label" :options="ruleScope === 'course' ? courseOptions : trainerOptions" /></a-form-item><a-form-item label="授课费用（二选一）"><a-radio-group v-model:value="rule.feeMode"><a-radio value="FIXED">固定每课</a-radio><a-radio value="SHARE">联合招生分成</a-radio></a-radio-group></a-form-item><a-form-item v-if="rule.feeMode === 'FIXED'" label="每节单价（元）"><a-input-number v-model:value="rule.fixedYuan" :min="data.settings?.minFixedFen / 100" :max="data.settings?.maxFixedFen / 100" :precision="2" /></a-form-item><a-form-item v-else label="招生分成（%，扣直接成本后）"><a-input-number v-model:value="rule.sharePercent" :min="0" :max="100" :precision="2" /></a-form-item><a-form-item label="推荐新学员合格首单渠道费（%）"><a-input-number v-model:value="rule.channelPercent" :min="0" :max="100" :precision="2" /></a-form-item><a-form-item label="次月结算日"><a-input-number v-model:value="rule.settlementDay" :min="1" :max="28" /></a-form-item></a-form><a-alert message="保存产生新版本，仅影响后续新课次/新锁定首单，已锁快照不回算。" type="info" />
    </a-modal>
    <a-modal v-model:open="sessionsOpen" title="登记实际课次（北京时间）" :confirm-loading="busy" @ok="saveSessions"><a-select v-model:value="scheduleCourse" class="wide" show-search option-filter-prop="label" :options="courseOptions" placeholder="选择课程" /><p>总节数须与课程一致。登记后锁定计费规则，不能重复登记。</p><div v-for="(row, i) in dates" :key="i" class="date-row"><span>第{{ i + 1 }}节</span><a-date-picker v-model:value="row.start" show-time placeholder="开始时间" /><a-date-picker v-model:value="row.end" show-time placeholder="结束时间" /><a-button v-if="dates.length > 1" @click="dates.splice(i, 1)">移除此行</a-button></div><a-button @click="dates.push({ start: null, end: null })">添加一节</a-button></a-modal>
    <a-modal v-model:open="costOpen" title="直接成本明细" :confirm-loading="busy" @ok="saveCost"><p>零成本请保留空明细并明确勾选确认，不填不等于零成本。</p><div v-for="(row, i) in costs" :key="i" class="cost-row"><a-input v-model:value="row.name" placeholder="成本名称" /><a-input-number v-model:value="row.yuan" :min="0" :precision="2" addon-after="元" /><a-input v-model:value="row.note" placeholder="凭据或说明" /><a-button @click="costs.splice(i, 1)">移除</a-button></div><a-button @click="costs.push({ name: '', yuan: 0, note: '' })">添加成本</a-button><p><a-checkbox v-model:checked="costConfirmed">直接成本已核对确认</a-checkbox></p></a-modal>
    <a-modal v-model:open="adjustOpen" title="追加差额（不覆盖原金额）" :confirm-loading="busy" @ok="saveAdjustment"><a-form layout="vertical"><a-form-item label="增减金额（元，减少填负数）"><a-input-number v-model:value="adjust.yuan" :precision="2" /></a-form-item><a-form-item label="调整原因"><a-textarea v-model:value="adjust.reason" :maxlength="500" /></a-form-item></a-form></a-modal>
    <a-drawer :open="!!detail" title="可追溯计算快照" width="min(680px, 90vw)" @close="detail = null"><p>{{ detail?.formula }}</p><pre>{{ JSON.stringify(detail, null, 2) }}</pre></a-drawer>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import { get, post } from '@/api/request'
const data = ref<any>({ sessions: [], items: [], entries: [], batches: [], referrals: [], trainers: [], courses: [] })
const month = ref(dayjs()), trainerId = ref<string>(), courseId = ref<string>(), tab = ref('sessions'), page = ref(1)
const loading = ref(false), busy = ref(false), error = ref(''), detail = ref<any>(null)
const trainerOptions = computed(() => data.value.trainers.map((t: any) => ({ label: t.displayName, value: t.id })))
const courseOptions = computed(() => data.value.courses.map((c: any) => ({ label: c.title, value: c.id })))
const hasNext = computed(() => ['sessions', 'items', 'entries', 'batches', 'referrals'].some(k => data.value[k]?.length === 100))
const trainerName = (id: string) => data.value.trainers.find((t: any) => t.id === id)?.displayName || id
const courseName = (id: string) => data.value.courses.find((c: any) => c.id === id)?.title || id
const money = (v: number) => (v / 100).toFixed(2)
const clock = (v: string) => new Date(new Date(v).getTime() + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
const mode = (v: string) => ({ FIXED: '固定课费', SHARE: '招生分成', CHANNEL: '渠道费', ADJUSTMENT: '差额调整' }[v] || v)
const hold = (v: string) => ({ COST_UNCONFIRMED: '直接成本待确认', REFUND_PENDING: '退款待核对', SESSION_UNCONFIRMED: '课次待确认' }[v] || (v || '已核算'))
const status = (v: string) => ({ SCHEDULED: '待确认完课', COMPLETED: '已完课', CANCELLED: '已取消' }[v] || v)
const sessionColumns = [{ title: '课程 / 课次', key: 'course' }, { title: '北京时间', key: 'time' }, { title: '计费', key: 'mode' }, { title: '状态', key: 'status' }, { title: '操作', key: 'action' }]
const itemColumns = [{ title: '老师', key: 'trainer' }, { title: '费用类型', key: 'kind' }, { title: '服务月份', dataIndex: 'serviceMonth' }, { title: '累计核算金额', key: 'amount' }, { title: '核对状态', key: 'hold' }, { title: '操作', key: 'action' }]
const entryColumns = [{ title: '老师', key: 'trainer' }, { title: '类型', key: 'kind' }, { title: '入账月份', dataIndex: 'month' }, { title: '服务月份', dataIndex: 'serviceMonth' }, { title: '本次差额', key: 'amount' }, { title: '依据', key: 'action' }]
const batchColumns = [{ title: '老师', key: 'trainer' }, { title: '账单月份', dataIndex: 'month' }, { title: '金额', key: 'amount' }, { title: '状态', key: 'status' }, { title: '核对', key: 'action' }]
const referralColumns = [{ title: '老师', key: 'trainer' }, { title: '邀请码', dataIndex: 'inviteCode' }, { title: '学员编号', dataIndex: 'studentUserId' }, { title: '永久首单', key: 'first' }]
async function reload() { loading.value = true; error.value = ''; try { data.value = await get('/teacher-fees', { month: month.value.format('YYYY-MM'), trainerId: trainerId.value, courseId: courseId.value, page: page.value }) } catch (e: any) { error.value = e.message || '加载失败，请重试' } finally { loading.value = false } }
async function mutate(url: string, body: any = {}) { if (busy.value) return false; busy.value = true; try { const res = await post(`/teacher-fees/${url}`, body); if (res?.errors?.length) throw new Error(res.errors.map((e: any) => e.message).join('；')); await reload(); return res || true } catch (e: any) { message.error(e.message || '操作失败，未确认成功'); return false } finally { busy.value = false } }
async function reconcile() { if (await mutate('reconcile')) message.success('核算完成；挂起项目请在待核对中处理') }
async function batches() { const res = await mutate('batches', { month: month.value.format('YYYY-MM') }); if (res) { tab.value = 'batches'; message.info(res.batches.length ? `已返回${res.batches.length}张账单` : '暂无可出账费用：请检查结算日或挂起项目') } }
const confirmBatch = (id: string) => mutate(`batches/${id}/confirm`)
const updateStatus = (id: string, status: string) => mutate(`sessions/${id}`, { status })
const ruleOpen = ref(false), ruleScope = ref('course'), ruleId = ref<string>()
const rule = ref({ feeMode: 'FIXED', fixedYuan: 250, sharePercent: 50, channelPercent: 20, settlementDay: 15 })
function openRule() { ruleId.value = courseId.value; const s = data.value.settings; if (s) rule.value = { feeMode: 'FIXED', fixedYuan: (s.minFixedFen + s.maxFixedFen) / 200, sharePercent: s.shareBps / 100, channelPercent: s.channelBps / 100, settlementDay: s.settlementDay }; ruleOpen.value = true }
async function saveRule() { if (!ruleId.value) return message.warning('请选择规则归属'); if (await mutate('rules', { scopeKey: `${ruleScope.value}:${ruleId.value}`, policy: { feeMode: rule.value.feeMode, fixedFen: Math.round(rule.value.fixedYuan * 100), shareBps: Math.round(rule.value.sharePercent * 100), channelBps: Math.round(rule.value.channelPercent * 100), settlementDay: rule.value.settlementDay } })) ruleOpen.value = false }
const sessionsOpen = ref(false), scheduleCourse = ref<string>(), dates = ref<Array<{ start: any; end: any }>>([])
function openSessions() { scheduleCourse.value = courseId.value; dates.value = [{ start: null, end: null }]; sessionsOpen.value = true }
async function saveSessions() { if (!scheduleCourse.value || dates.value.some(d => !d.start || !d.end)) return message.warning('请选择课程及完整起止时间'); if (await mutate(`courses/${scheduleCourse.value}/sessions`, { dates: dates.value.map(d => ({ startAt: d.start.format('YYYY-MM-DDTHH:mm:ss') + '+08:00', endAt: d.end.format('YYYY-MM-DDTHH:mm:ss') + '+08:00' })) })) sessionsOpen.value = false }
const costOpen = ref(false), costId = ref(''), costs = ref<Array<{ name: string; yuan: number; note: string }>>([]), costConfirmed = ref(false)
function openCost(s: any) { costId.value = s.id; costs.value = (s.costs || []).map((c: any) => ({ name: c.name, yuan: c.amountFen / 100, note: c.note })); costConfirmed.value = s.costsConfirmed; costOpen.value = true }
async function saveCost() { if (await mutate(`sessions/${costId.value}`, { costs: costs.value.map(c => ({ name: c.name, amountFen: Math.round(c.yuan * 100), note: c.note })), costsConfirmed: costConfirmed.value })) costOpen.value = false }
const adjustOpen = ref(false), adjust = ref({ itemId: '', yuan: 0, reason: '', requestId: '' })
function openAdjustment(item: any) { adjust.value = { itemId: item.id, yuan: 0, reason: '', requestId: crypto.randomUUID() }; adjustOpen.value = true }
async function saveAdjustment() { if (await mutate('adjustments', { ...adjust.value, amountFen: Math.round(adjust.value.yuan * 100) })) adjustOpen.value = false }
onMounted(reload)
</script>
<style scoped>
.teacher-fees { letter-spacing: .05em; margin-bottom: 32px; }
.toolbar { margin: 16px 0; }
.select { width: 160px; }
.course-select { width: 250px; }
.wide { width: 100%; }
.date-row, .cost-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0; align-items: center; }
.cost-row > * { flex: 1 1 100px; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.8; }
</style>
