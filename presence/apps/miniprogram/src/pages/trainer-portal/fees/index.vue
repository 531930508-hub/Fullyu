<template>
  <view class="page">
    <PortalNav :title="tr('合作费用与邀请', 'Fees & referrals')" />
    <view class="container fee-body">
      <view class="card fee-card">
        <text class="section-title">{{ tr('专属邀请码', 'Your invitation code') }}</text>
        <text class="invite-code latin">{{ inviteCode || '—' }}</text>
        <text class="muted">{{ tr('仅首次注册在场的新学员可建立推荐关系；老学员不会改绑。首单全退不重新计佣。', 'For new Presence members only. Existing referrals never change; a full refund does not reset first-order eligibility.') }}</text>
        <button class="primary-button" :disabled="!inviteCode" @tap="copyInvite">{{ tr('复制邀请码', 'Copy code') }}</button>
        <!-- #ifdef MP-WEIXIN -->
        <button class="secondary-button" open-type="share" :disabled="!inviteCode">{{ tr('邀请新学员', 'Invite a new student') }}</button>
        <!-- #endif -->
        <text v-if="data" class="muted">{{ tr(`已推荐 ${data.referralCount} 位新学员`, `${data.referralCount} new members referred`) }}</text>
      </view>
      <view class="month-row">
        <picker mode="date" fields="month" :value="month" @change="changeMonth"><view class="month-picker">{{ month }} · {{ tr('选择月份', 'Select month') }}</view></picker>
        <button class="refresh" :disabled="loading" @tap="load">{{ tr('刷新', 'Refresh') }}</button>
      </view>
      <PageState v-if="loading" state="loading" :title="tr('正在读取费用', 'Loading fees')" />
      <PageState v-else-if="error" state="error" :title="tr('费用加载失败', 'Could not load fees')" :action="tr('重试', 'Retry')" @action="load" />
      <template v-else-if="data">
        <view class="card fee-card">
          <text class="muted">{{ tr('本月记账费用（含正负调整）', 'Fees booked this month, including adjustments') }}</text>
          <text class="total latin">¥{{ money(data.amountFen) }}</text>
          <text class="muted">{{ tr('按锁定规则于次月结算日出账，默认 15 日。账单确认不代表已打款。', 'Statements are generated on the following month’s settlement day (15th by default). Confirmation is not a payment.') }}</text>
        </view>
        <view v-if="heldItems.length" class="card fee-card">
          <text class="section-title">{{ tr('待核对', 'Pending verification') }}</text>
          <view v-for="item in heldItems" :key="item.id" class="fee-line"><text>{{ kindLabel(item.kind) }}</text><text>{{ holdLabel(item.heldReason) }}</text></view>
        </view>
        <view class="card fee-card">
          <text class="section-title">{{ tr('月结账单', 'Monthly statement') }}</text>
          <text v-if="!data.batches.length" class="muted">{{ tr('尚未到结算日，或存在待核对费用。', 'Not due yet, or fees are still pending verification.') }}</text>
          <view v-for="batch in data.batches" :key="batch.id" class="fee-line"><text>{{ batch.status === 'CONFIRMED' ? tr('已确认（非打款）', 'Confirmed, not paid') : tr('待确认', 'Ready to review') }}</text><text>¥{{ money(batch.amountFen) }}</text></view>
        </view>
        <view class="card fee-card">
          <text class="section-title">{{ tr('记账明细', 'Ledger entries') }}</text>
          <text v-if="!data.entries.length" class="muted">{{ tr('本月暂无费用流水', 'No entries this month') }}</text>
          <view v-for="entry in data.entries" :key="entry.id" class="entry">
            <view class="fee-line"><text>{{ kindLabel(entry.kind) }}</text><text>¥{{ money(entry.amountFen) }}</text></view>
            <text class="muted">{{ entry.courseName || tr('推荐渠道费用', 'Referral fee') }} · {{ tr('服务月份', 'Service month') }} {{ entry.serviceMonth }}</text>
            <text class="muted">{{ tr('结算日', 'Settlement date') }} {{ date(entry.dueAt) }}</text>
          </view>
        </view>
      </template>
      <view class="safe-area-bottom" />
    </view>
  </view>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow, onShareAppMessage } from '@dcloudio/uni-app'
import { tr } from '@/locale'
import { ensureTrainerAuth } from '@/utils/trainer-request'
import { getTeacherFees, getTeacherInvite, type TeacherFees } from '@/api/trainer-portal'
import PortalNav from '@/components/PortalNav.vue'
import PageState from '@/components/PageState.vue'
const month = ref(new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 7))
const data = ref<TeacherFees | null>(null)
const inviteCode = ref('')
const loading = ref(false)
const error = ref(false)
const heldItems = computed(() => data.value?.items.filter(i => i.heldReason) || [])
const money = (fen: number) => (fen / 100).toFixed(2)
const date = (raw: string) => new Date(+new Date(raw) + 8 * 3600000).toISOString().slice(0, 10)
const kindLabel = (kind: string) => ({ FIXED: tr('固定课费', 'Fixed fee'), SHARE: tr('招生分成', 'Revenue share'), CHANNEL: tr('渠道费', 'Referral fee'), ADJUSTMENT: tr('差额调整', 'Adjustment') }[kind] || kind)
const holdLabel = (hold: string | null) => ({ COST_UNCONFIRMED: tr('直接成本待确认', 'Costs unconfirmed'), REFUND_PENDING: tr('退款待核对', 'Refund pending'), SESSION_UNCONFIRMED: tr('课次待确认', 'Class unconfirmed') }[hold || ''] || hold)
async function load() {
  if (loading.value || !(await ensureTrainerAuth())) return
  loading.value = true; error.value = false
  try { const result = await Promise.all([getTeacherFees(month.value), getTeacherInvite()]); data.value = result[0]; inviteCode.value = result[1].code } catch { error.value = true } finally { loading.value = false }
}
function changeMonth(event: any) { month.value = event.detail.value.slice(0, 7); load() }
function copyInvite() { if (inviteCode.value) uni.setClipboardData({ data: inviteCode.value }) }
onShow(load)
onShareAppMessage(() => ({ title: tr('一起身心在场', 'Be present together'), path: `/pages/index/index?teacherInviteCode=${encodeURIComponent(inviteCode.value)}` }))
</script>
<style scoped>
.fee-body { padding-top: 28rpx; letter-spacing: .05em; }
.fee-card { display: flex; flex-direction: column; gap: 20rpx; margin-bottom: 24rpx; padding: 28rpx; }
.invite-code { font-size: 36rpx; color: var(--c-primary); overflow-wrap: anywhere; }
.muted { font-size: 24rpx; line-height: 1.7; color: var(--c-muted); }
.total { font-size: 48rpx; color: var(--c-primary); }
.month-row,.fee-line { display: flex; justify-content: space-between; align-items: center; gap: 20rpx; }
.month-row { margin: 28rpx 0; }
.month-picker,.refresh { padding: 16rpx; background: var(--c-card); color: var(--c-primary); border-radius: 16rpx; font-size: 26rpx; }
.refresh { margin: 0; }
.fee-line { font-size: 26rpx; line-height: 1.7; }
.entry { display: flex; flex-direction: column; gap: 8rpx; border-top: 1rpx solid var(--line-soft); padding-top: 20rpx; }
</style>
