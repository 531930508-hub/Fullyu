<template>
  <div v-finance-en class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">报表导出</h2>
        <div class="subtle">每次导出生成不可变快照并留存来源指纹；可随时按快照重新生成并比对哈希</div>
      </div>
      <a-space wrap>
        <a-button :loading="loading" @click="load">刷新</a-button>
        <a-tooltip :title="canExport ? '' : '需要 finance:report:export 权限'">
          <a-button type="primary" :disabled="!canExport" @click="openExport">新建导出</a-button>
        </a-tooltip>
      </a-space>
    </div>

    <a-alert
      v-if="!canExport"
      type="info"
      show-icon
      style="margin-bottom: 16px"
      message="当前账号没有报表导出权限（finance:report:export），仅可查看导出记录"
    />

    <a-spin :spinning="loading">
      <a-card size="small">
        <a-table
          :data-source="items"
          :columns="columns"
          row-key="id"
          size="small"
          :pagination="pagination"
          :scroll="{ x: 1180 }"
          :locale="{ emptyText: '还没有导出记录' }"
          @change="onTableChange"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'reportType'">{{ reportTypeLabel(record.reportType) }}</template>
            <template v-else-if="column.key === 'snapshot'">
              <div v-if="record.snapshot">
                <a-tag :color="record.snapshot.status === 'FINAL' ? 'green' : 'blue'">
                  {{ record.snapshot.status === 'FINAL' ? '已定稿' : '草稿' }}
                </a-tag>
                <a-tooltip :title="record.snapshot.sourceFingerprint">
                  <span class="fingerprint">{{ shortHash(record.snapshot.sourceFingerprint) }}</span>
                </a-tooltip>
              </div>
              <span v-else class="muted">无快照</span>
            </template>
            <template v-else-if="column.key === 'fileHash'">
              <a-tooltip :title="record.fileHash">
                <span class="fingerprint">{{ shortHash(record.fileHash) }}</span>
              </a-tooltip>
            </template>
            <template v-else-if="column.key === 'exportedAt'">{{ formatTime(record.exportedAt) }}</template>
            <template v-else-if="column.key === 'action'">
              <a-button
                size="small"
                :loading="redownloadingId === record.id"
                :disabled="!record.snapshotId"
                @click="redownload(record)"
              >
                重新下载
              </a-button>
            </template>
          </template>
        </a-table>
      </a-card>
    </a-spin>

    <a-modal
      v-model:open="exportOpen"
      title="新建报表导出"
      ok-text="生成并下载"
      :confirm-loading="exporting"
      @ok="submitExport"
    >
      <a-form layout="vertical" style="margin-top: 12px">
        <a-form-item label="报表类型" required>
          <a-select v-model:value="form.reportType" :options="typeOptions" />
        </a-form-item>
        <a-form-item label="期间" required>
          <a-date-picker v-model:value="form.period" picker="month" style="width: 100%" placeholder="选择月份" />
        </a-form-item>
        <a-form-item v-if="needsEntity" label="主体">
          <a-select v-model:value="form.entityCode" allow-clear placeholder="不选则导出集团口径" :options="entityOptions" />
        </a-form-item>
        <a-alert
          type="warning"
          show-icon
          message="导出文件为管理口径数据，禁止对外发送前未核对缺口；快照生成后不可修改"
        />
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { message } from 'ant-design-vue'
import { financeGroupApi, type FgEntity } from '@/api/finance-group'
import { financeReportingApi, type ExportRecord } from '@/api/finance-reporting'
import { useAuthStore } from '@/stores/auth'
import { downloadBase64 } from '../components/report-download'

const auth = useAuthStore()
const loading = ref(false)
const exporting = ref(false)
const exportOpen = ref(false)
const redownloadingId = ref('')
const items = ref<ExportRecord[]>([])
const entities = ref<FgEntity[]>([])
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)

const form = reactive<{ reportType: string; period: Dayjs | null; entityCode?: string }>({
  reportType: 'PNL',
  period: dayjs(),
  entityCode: undefined,
})

const canExport = computed(() => auth.hasPerm('finance:report:export'))
const needsEntity = computed(() => form.reportType === 'PNL' || form.reportType === 'CASH_FLOW')

const typeOptions = [
  { label: '管理P&L', value: 'PNL' },
  { label: '现金流', value: 'CASH_FLOW' },
  { label: '渠道', value: 'CHANNEL' },
  { label: '劳务', value: 'LABOR' },
  { label: '公司间往来', value: 'INTERCOMPANY' },
  { label: '数据质量', value: 'DATA_QUALITY' },
]

const entityOptions = computed(() => entities.value.map((entity) => ({ label: `${entity.code} · ${entity.name}`, value: entity.code })))

const pagination = computed(() => ({
  current: page.value,
  pageSize: pageSize.value,
  total: total.value,
  showSizeChanger: true,
  showTotal: (value: number) => `共 ${value} 条`,
}))

const columns = [
  { title: '导出时间', key: 'exportedAt', width: 170 },
  { title: '报表', key: 'reportType', width: 120 },
  { title: '期间', key: 'period', dataIndex: 'period', width: 100 },
  { title: '范围', key: 'scopeKey', dataIndex: 'scopeKey', width: 90 },
  { title: '文件名', key: 'fileName', dataIndex: 'fileName', width: 280, ellipsis: true },
  { title: '行数', key: 'rowCount', dataIndex: 'rowCount', width: 80, align: 'right' },
  { title: '快照', key: 'snapshot', width: 180 },
  { title: '文件哈希', key: 'fileHash', width: 130 },
  { title: '导出人', key: 'exportedBy', dataIndex: 'exportedBy', width: 100 },
  { title: '操作', key: 'action', width: 120 },
]

onMounted(async () => {
  load()
  try {
    entities.value = await financeGroupApi.entities()
  } catch {
    // 主体列表加载失败不阻塞导出记录查看
  }
})

async function load() {
  loading.value = true
  try {
    const result = await financeReportingApi.exports({ page: page.value, pageSize: pageSize.value })
    items.value = result.items
    total.value = result.total
  } finally {
    loading.value = false
  }
}

function onTableChange(next: { current?: number; pageSize?: number }) {
  page.value = next.current || 1
  pageSize.value = next.pageSize || 20
  load()
}

function openExport() {
  form.reportType = 'PNL'
  form.period = dayjs()
  form.entityCode = undefined
  exportOpen.value = true
}

async function submitExport() {
  if (!form.period) {
    message.warning('请选择导出期间')
    return
  }
  if (!canExport.value) {
    message.warning('没有报表导出权限')
    return
  }
  exporting.value = true
  try {
    const period = form.period.format('YYYY-MM')
    const entityCode = needsEntity.value ? form.entityCode : undefined
    const result = await financeReportingApi.export({
      reportType: form.reportType,
      period,
      scopeKey: entityCode || 'GROUP',
      entityCode,
    })
    downloadBase64(result.base64, result.fileName)
    message.success(`已生成 ${result.fileName}，共 ${result.rowCount} 行`)
    exportOpen.value = false
    page.value = 1
    await load()
  } finally {
    exporting.value = false
  }
}

async function redownload(record: ExportRecord) {
  redownloadingId.value = record.id
  try {
    const result = await financeReportingApi.reDownload(record.id)
    downloadBase64(result.base64, result.fileName)
    if (result.hashMatches) {
      message.success('重新生成完成，文件哈希与原始导出一致')
    } else {
      message.warning('重新生成完成，但文件哈希与原始导出不一致，请核对快照')
    }
  } finally {
    redownloadingId.value = ''
  }
}

function reportTypeLabel(type: string) {
  return typeOptions.find((option) => option.value === type)?.label || type
}

function shortHash(hash: string) {
  return hash ? `${hash.slice(0, 10)}…` : '—'
}

function formatTime(value: string) {
  return dayjs(value).format('YYYY-MM-DD HH:mm')
}
</script>

<style scoped>
.subtle {
  color: #8c7a68;
  font-size: 13px;
  margin-top: 4px;
}
.muted {
  color: #9a8a78;
  font-size: 12px;
}
.fingerprint {
  font-family: 'SF Mono', Menlo, monospace;
  font-size: 12px;
  color: #6b5642;
}
</style>