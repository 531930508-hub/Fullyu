<template>
  <div class="page-container">
    <h2 class="page-title">老师合作费用</h2>
    <TeacherFeesPanel />

    <a-divider>历史按小时结算（存量，只读）</a-divider>
    <a-alert
      type="info"
      show-icon
      style="margin-bottom: 16px;"
      message="新的费用按课程结算设置生成在老师月度账单中；这里是旧版按小时结算记录，保留用于核对，可单笔人工调整，不再生成新记录。"
    />

    <a-card>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
        <a-statistic title="历史结算总额" prefix="¥" :value="totalAmount" :value-style="{ color: '#6B463C' }" />
        <a-button :loading="loading" @click="loadSettlements">刷新</a-button>
      </div>
      <a-table :columns="columns" :data-source="settlements" :loading="loading" row-key="id">
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'trainer'">
            <div style="display: flex; align-items: center; gap: 8px;">
              <a-avatar size="small" :style="{ backgroundColor: '#6B463C' }">{{ (record.trainerName || '导').charAt(0) }}</a-avatar>
              <span style="font-weight: 500;">{{ record.trainerName || record.trainerId }}</span>
            </div>
          </template>
          <template v-else-if="column.dataIndex === 'course'">
            {{ record.courseName || record.courseId }}
          </template>
          <template v-else-if="column.dataIndex === 'hours'">
            {{ Number(record.hours) }} 小时
          </template>
          <template v-else-if="column.dataIndex === 'rate'">
            ¥{{ Number(record.rate) }}/小时
          </template>
          <template v-else-if="column.dataIndex === 'amount'">
            <div>
              <span style="font-weight: 600; color: #4B3621;">¥{{ Number(record.adjustedAmount ?? record.amount).toLocaleString() }}</span>
              <div v-if="record.status === 'ADJUSTED'" style="font-size: 11px; color: #F39C12;">已调整（原 ¥{{ Number(record.amount).toLocaleString() }}）</div>
            </div>
          </template>
          <template v-else-if="column.dataIndex === 'status'">
            <a-tag :color="record.status === 'ADJUSTED' ? 'orange' : 'green'">{{ record.status === 'ADJUSTED' ? '已调整' : '正常' }}</a-tag>
          </template>
          <template v-else-if="column.dataIndex === 'settledAt'">
            {{ record.settledAt ? dayjs(record.settledAt).format('YYYY-MM-DD HH:mm') : '-' }}
          </template>
          <template v-else-if="column.dataIndex === 'action'">
            <a-button type="link" size="small" @click="openAdjust(record)">调整</a-button>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 人工调整弹窗 -->
    <a-modal v-model:open="adjustVisible" title="人工调整历史结算" :confirm-loading="adjusting" @ok="confirmAdjust">
      <a-form layout="vertical">
        <a-form-item label="当前结算金额">
          <span style="font-weight: 600;">¥{{ Number(adjustForm.originalAmount).toLocaleString() }}</span>
          <span style="margin-left: 8px; color: #999;">（{{ adjustForm.trainerName }} / {{ adjustForm.courseName }}）</span>
        </a-form-item>
        <a-form-item label="调整后金额（元）" required>
          <a-input-number v-model:value="adjustForm.adjustedAmount" :min="0" style="width: 100%" prefix="¥" />
        </a-form-item>
        <a-form-item label="调整原因" required>
          <a-input v-model:value="adjustForm.adjustNote" placeholder="请说明调整原因" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import TeacherFeesPanel from './TeacherFeesPanel.vue'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { listSettlements, adjustSettlement } from '@/api/settlement'

const loading = ref(false)
const adjusting = ref(false)
const settlements = ref<any[]>([])

const columns = [
  { title: '导师', dataIndex: 'trainer', width: 160 },
  { title: '课程', dataIndex: 'course' },
  { title: '课时', dataIndex: 'hours', width: 100 },
  { title: '单价', dataIndex: 'rate', width: 120 },
  { title: '结算金额', dataIndex: 'amount', width: 140 },
  { title: '状态', dataIndex: 'status', width: 80 },
  { title: '结算时间', dataIndex: 'settledAt', width: 160 },
  { title: '操作', dataIndex: 'action', width: 80 },
]

const totalAmount = computed(() => settlements.value.reduce((s, r) => s + Number(r.adjustedAmount ?? r.amount ?? 0), 0))

async function loadSettlements() {
  loading.value = true
  try {
    const res: any = await listSettlements()
    settlements.value = Array.isArray(res) ? res : (res?.list || [])
  } catch (e) {
    // 错误已由拦截器统一提示
  } finally {
    loading.value = false
  }
}

const adjustVisible = ref(false)
const adjustForm = ref({ id: '', originalAmount: 0, adjustedAmount: 0, adjustNote: '', trainerName: '', courseName: '' })

function openAdjust(record: any) {
  adjustForm.value = {
    id: record.id,
    originalAmount: Number(record.amount),
    adjustedAmount: Number(record.adjustedAmount ?? record.amount),
    adjustNote: '',
    trainerName: record.trainerName || '',
    courseName: record.courseName || '',
  }
  adjustVisible.value = true
}

async function confirmAdjust() {
  if (!adjustForm.value.adjustNote) { message.warning('请填写调整原因'); return }
  adjusting.value = true
  try {
    await adjustSettlement(adjustForm.value.id, {
      adjustedAmount: adjustForm.value.adjustedAmount,
      adjustNote: adjustForm.value.adjustNote,
    })
    message.success('结算已调整')
    adjustVisible.value = false
    loadSettlements()
  } catch (e) {} finally { adjusting.value = false }
}

onMounted(loadSettlements)
</script>