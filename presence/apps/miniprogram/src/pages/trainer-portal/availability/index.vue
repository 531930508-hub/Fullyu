<template>
  <view class="page">
    <PortalNav
      :title="tr('可授课时间', 'Availability')"
      :sub="tr('告诉教务你方便开课的场地与时段', 'Where and when you can teach')"
      fallback="/pages/trainer-portal/home/index"
    />

    <PageState v-if="loading" state="loading" :title="tr('正在载入可授课时间', 'Loading availability')" />

    <view v-else class="container body">
      <AvailabilityPicker v-model="entries" />

      <view v-if="error" class="error-box">{{ error }}</view>
      <button class="btn-primary" :class="{ 'btn-disabled': saving }" :disabled="saving" @tap="save">
        {{ saving ? tr('保存中…', 'Saving…') : tr('保存', 'Save') }}
      </button>
      <text class="footnote">
        {{ tr(
          '仅作为排课参考，不会自动占用场地；保存时会重新核对场地当前空闲情况。',
          'This is a scheduling reference only and does not reserve the venue. Slots are re-checked when you save.',
        ) }}
      </text>
      <view class="safe-area-bottom"></view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import type { TrainerAvailabilityEntry } from '@fullyu/shared'
import { tr } from '@/locale'
import { getMe, updateMe } from '@/api/trainer-portal'
import { ensureTrainerAuth } from '@/utils/trainer-request'
import AvailabilityPicker from '@/components/AvailabilityPicker.vue'
import PortalNav from '@/components/PortalNav.vue'
import PageState from '@/components/PageState.vue'

/**
 * 已入驻导师维护可授课时间：读取 trainer_profiles.availability，
 * 保存整体替换；校验以服务端为准（营业时间、预约占用、今天已过）。
 */
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const entries = ref<TrainerAvailabilityEntry[]>([])

onShow(async () => {
  if (!(await ensureTrainerAuth())) return
  loading.value = true
  error.value = ''
  try {
    const me = await getMe()
    entries.value = (me.availability || []).map((e) => ({ ...e, slots: [...(e.slots || [])] }))
  } catch (e: any) {
    error.value = e?.message || tr('加载失败，请重试', 'Failed to load, please retry')
  } finally {
    loading.value = false
  }
})

async function save() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    await updateMe({ availability: entries.value })
    uni.showToast({ title: tr('已保存', 'Saved'), icon: 'none' })
    setTimeout(() => uni.navigateBack({ delta: 1 }), 600)
  } catch (e: any) {
    error.value = e?.message || tr('保存失败，请重试', 'Save failed, please retry')
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.body {
  padding-top: 24rpx;
}
.error-box {
  font-size: 24rpx;
  color: #b3261e;
  background: #fbeceb;
  border-radius: 16rpx;
  padding: 16rpx 20rpx;
  margin: 12rpx 0;
}
.footnote {
  display: block;
  margin-top: 20rpx;
  font-size: 22rpx;
  color: var(--c-muted);
  text-align: center;
  line-height: 1.6;
}
</style>