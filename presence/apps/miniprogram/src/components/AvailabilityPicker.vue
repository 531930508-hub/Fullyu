<template>
  <view class="card">
    <view class="head">
      <text class="block-title serif">{{ tr('可授课时间', 'Availability') }}</text>
      <text class="block-hint">
        {{ tr(
          '先选场地和日期，再勾选当天可用的 1 小时时段；可继续添加多个意向日期。选填。',
          'Pick a venue and date, then choose 1-hour slots; you can add more dates. Optional.',
        ) }}
      </text>
    </view>

    <view v-if="!venues.length" class="empty-note">{{ tr('暂无可选场地', 'No venues available') }}</view>

    <template v-else>
      <text class="field-label">{{ tr('场地', 'Venue') }}</text>
      <view class="chip-wrap">
        <view
          v-for="v in venues"
          :key="v.id"
          class="chip"
          :class="v.id === venueId ? 'chip-on' : 'chip-idle'"
          @tap="selectVenue(v.id)"
        >
          {{ v.name }}
        </view>
      </view>

      <text class="field-label">{{ tr('日期', 'Date') }}</text>
      <picker mode="date" :value="date" :start="minDate" :end="maxDate" @change="onDateChange">
        <view class="date-box">
          <text :class="date ? 'date-text' : 'date-placeholder'">
            {{ date ? dateDisplay : tr('选择日期', 'Pick a date') }}
          </text>
          <PresenceIcon name="calendar" :size="30" />
        </view>
      </picker>

      <view v-if="venueId && date" class="slots-wrap">
        <text v-if="loadingSlots" class="slots-hint">{{ tr('正在载入当天时段…', 'Loading slots…') }}</text>
        <text v-else-if="!slots.length" class="slots-hint">{{ tr('当天没有可用时段', 'No slots that day') }}</text>
        <template v-else>
          <view class="slot-grid">
            <view
              v-for="s in slots"
              :key="s.start"
              class="slot"
              :class="slotClass(s)"
              @tap="toggleSlot(s)"
            >
              <text class="slot-time latin">{{ s.start }}–{{ s.end }}</text>
              <text v-if="!s.available" class="slot-note">{{ tr('不可用', 'Unavailable') }}</text>
            </view>
          </view>
          <button
            class="add-btn"
            :class="{ 'add-disabled': !selectedSlots.length }"
            :disabled="!selectedSlots.length"
            @tap="addEntry"
          >
            {{ tr('添加这个意向日期', 'Add this date') }}
          </button>
        </template>
      </view>

      <view v-if="entries.length" class="entry-list">
        <view v-for="(e, i) in entries" :key="e.venueId + e.date" class="entry">
          <text class="entry-title">{{ entryText(e) }}</text>
          <button class="entry-del" @tap="removeEntry(i)">×</button>
        </view>
      </view>
      <text v-else class="empty-note">{{ tr('还没有添加意向日期（选填）', 'No dates added yet (optional)') }}</text>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  AVAILABILITY_LIMITS,
  formatAvailabilityDate,
  formatAvailabilityEntry,
  type TrainerAvailabilityEntry,
} from '@fullyu/shared'
import { getOptions, getVenueSlots, type VenueSlot, type VenueSlots } from '@/api/trainer-portal'
import { tr } from '@/locale'
import PresenceIcon from '@/components/PresenceIcon.vue'

/**
 * 可授课时间选择器（申请页与已入驻导师维护页共用）。
 *
 * 场地单选 → 日期单选 → 当天 1 小时时段多选 → 追加为一条意向日期。
 * 可用性以服务端为准（营业时间、预约占用、当天已过都在服务端算），
 * 这里只做展示与选择；保存时服务端还会重算一次。
 */
const props = defineProps<{ modelValue: TrainerAvailabilityEntry[] }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: TrainerAvailabilityEntry[]): void }>()

interface VenueOption {
  id: string
  name: string
  city?: string
}

const venues = ref<VenueOption[]>([])
const venueId = ref('')
const date = ref('')
const slots = ref<VenueSlot[]>([])
const selectedSlots = ref<string[]>([])
const loadingSlots = ref(false)

let loadSeq = 0

const entries = computed(() => props.modelValue || [])

function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const minDate = fmtDate(new Date())
const maxDate = (() => {
  const d = new Date()
  d.setDate(d.getDate() + AVAILABILITY_LIMITS.daysAhead)
  return fmtDate(d)
})()

const locale = () => (uni.getStorageSync('language') === 'en' ? 'en' : 'zh')

const dateDisplay = computed(() => (date.value ? formatAvailabilityDate(date.value, locale()) : ''))

function entryText(entry: TrainerAvailabilityEntry): string {
  return formatAvailabilityEntry(entry, locale())
}

async function loadVenues() {
  try {
    const options = await getOptions()
    venues.value = options.venues || []
    if (!venueId.value && venues.value.length === 1) venueId.value = venues.value[0].id
  } catch {
    venues.value = []
  }
}

function selectVenue(id: string) {
  if (venueId.value === id) return
  venueId.value = id
  selectedSlots.value = []
  void loadSlots()
}

function onDateChange(e: any) {
  date.value = e?.detail?.value || ''
  selectedSlots.value = []
  void loadSlots()
}

async function loadSlots() {
  if (!venueId.value || !date.value) {
    slots.value = []
    return
  }
  const seq = ++loadSeq
  loadingSlots.value = true
  try {
    const result: VenueSlots = await getVenueSlots(venueId.value, date.value)
    if (seq !== loadSeq) return
    slots.value = result.slots || []
  } catch {
    if (seq === loadSeq) slots.value = []
  } finally {
    if (seq === loadSeq) loadingSlots.value = false
  }
}

function toggleSlot(slot: VenueSlot) {
  if (!slot.available) return
  const i = selectedSlots.value.indexOf(slot.start)
  if (i >= 0) selectedSlots.value.splice(i, 1)
  else selectedSlots.value.push(slot.start)
}

function slotClass(slot: VenueSlot): string {
  if (!slot.available) return 'slot-off'
  return selectedSlots.value.includes(slot.start) ? 'slot-on' : ''
}

function addEntry() {
  if (!venueId.value || !date.value || !selectedSlots.value.length) return
  const venue = venues.value.find((v) => v.id === venueId.value)
  if (!venue) return
  if (entries.value.some((e) => e.venueId === venueId.value && e.date === date.value)) {
    uni.showToast({ title: tr('该场地当天已添加', 'This venue and date is already added'), icon: 'none' })
    return
  }
  if (entries.value.length >= AVAILABILITY_LIMITS.maxEntries) {
    uni.showToast({
      title: tr(`最多添加 ${AVAILABILITY_LIMITS.maxEntries} 个意向日期`, `Up to ${AVAILABILITY_LIMITS.maxEntries} dates`),
      icon: 'none',
    })
    return
  }
  const next = [
    ...entries.value,
    {
      venueId: venue.id,
      venueName: venue.name,
      date: date.value,
      slots: [...selectedSlots.value].sort(),
    },
  ].sort((a, b) => (a.date === b.date ? a.venueId.localeCompare(b.venueId) : a.date.localeCompare(b.date)))
  emit('update:modelValue', next)
  selectedSlots.value = []
  date.value = ''
  slots.value = []
}

function removeEntry(index: number) {
  const next = entries.value.filter((_, i) => i !== index)
  emit('update:modelValue', next)
}

onMounted(loadVenues)
</script>

<style scoped>
.head {
  margin-bottom: 8rpx;
}
.block-title {
  display: block;
  font-size: 32rpx;
  color: var(--c-ink);
  margin-bottom: 8rpx;
}
.block-hint {
  display: block;
  font-size: 23rpx;
  color: var(--c-muted);
  margin-bottom: 16rpx;
  line-height: 1.5;
}
.field-label {
  display: block;
  font-size: 24rpx;
  color: var(--c-muted);
  margin-top: 22rpx;
}
.chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 12rpx;
}
.chip {
  padding: 12rpx 24rpx;
  font-size: 25rpx;
  border-radius: 24rpx;
}
.chip-on {
  background: var(--c-card-2);
  color: var(--c-primary);
}
.chip-idle {
  background: var(--c-cream);
  color: var(--c-muted);
}
.date-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 88rpx;
  border-radius: 18rpx;
  background: var(--c-cream);
  padding: 0 24rpx;
  margin-top: 12rpx;
  color: var(--c-muted);
}
.date-text {
  font-size: 28rpx;
  color: var(--c-ink);
}
.date-placeholder {
  font-size: 28rpx;
  color: #b4ab97;
}
.slots-wrap {
  margin-top: 20rpx;
}
.slots-hint {
  display: block;
  font-size: 24rpx;
  color: var(--c-muted);
  padding: 16rpx 0;
}
.slot-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 14rpx;
}
.slot {
  width: calc((100% - 28rpx) / 3);
  box-sizing: border-box;
  padding: 16rpx 8rpx;
  border-radius: 16rpx;
  border: 2rpx solid #e4dcc8;
  background: var(--c-card);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4rpx;
}
.slot-on {
  background: var(--c-card-2);
  border-color: var(--c-primary);
}
.slot-off {
  background: #f3efe6;
  border-color: #eee7d6;
  opacity: 0.6;
}
.slot-time {
  font-size: 24rpx;
  color: var(--c-ink);
}
.slot-note {
  font-size: 19rpx;
  color: var(--c-muted);
}
.add-btn {
  margin-top: 20rpx;
  height: 80rpx;
  border-radius: 18rpx;
  background: var(--c-primary);
  color: var(--c-rice);
  font-size: 26rpx;
  line-height: 80rpx;
}
.add-disabled {
  opacity: 0.45;
}
.entry-list {
  margin-top: 22rpx;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}
.entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  background: var(--c-cream);
  border-radius: 16rpx;
  padding: 16rpx 20rpx;
}
.entry-title {
  flex: 1;
  font-size: 24rpx;
  color: var(--c-ink);
  line-height: 1.5;
}
.entry-del {
  width: 48rpx;
  height: 48rpx;
  padding: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--c-muted);
  font-size: 32rpx;
  line-height: 48rpx;
}
.empty-note {
  display: block;
  font-size: 23rpx;
  color: var(--c-muted);
  margin-top: 14rpx;
  line-height: 1.6;
}
</style>