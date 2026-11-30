<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">供应商支付</h2>
        <div class="subtle">对公付款、进项发票与合同状态放在一张表里核对</div>
      </div>
      <a-button @click="load">刷新</a-button>
    </div>

    <a-card>
      <a-space wrap style="margin-bottom: 16px">
        <a-input-search v-model:value="filters.keyword" placeholder="搜索供应商名称" style="width: 240px" allow-clear @search="search" />
        <a-select v-model:value="filters.type" placeholder="供应商类型" allow-clear style="width: 150px" @change="search">
          <a-select-option v-for="(label, key) in SUPPLIER_TYPE_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
        </a-select>
        <a-select v-model:value="filters.contractStatus" placeholder="合同状态" allow-clear style="width: 130px" @change="search">
          <a-select-option v-for="(label, key) in CONTRACT_STATUS_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
        </a-select>
        <a-checkbox v-model:checked="filters.relatedParty" @change="search">只看关联方</a-checkbox>
      </a-space>

      <a-table
        :data-source="items"
        :columns="columns"
        row-key="id"
        size="small"
        :loading="loading"
        :scroll="{ x: 1180 }"
        :pagination="{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (t: number) => `共 ${t} 家`,
          onChange: onPageChange,
        }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <div class="strong">{{ record.name }}</div>
            <a-tag v-if="record.isRelatedParty" color="purple" style="margin-top: 4px">关联方</a-tag>
          </template>
          <template v-else-if="column.key === 'type'">
            <a-tag>{{ SUPPLIER_TYPE_NAMES[record.type] || record.type }}</a-tag>
          </template>
          <template v-else-if="column.key === 'contract'">
            <a-tag :color="record.contractStatus === 'SIGNED' ? 'green' : record.contractStatus === 'MISSING' ? 'red' : 'default'">
              {{ CONTRACT_STATUS_NAMES[record.contractStatus] || record.contractStatus }}
            </a-tag>
          </template>
          <template v-else-if="column.key === 'payment'">
            <b>{{ money(record.paymentTotal) }}</b>
            <div class="muted">{{ record.paymentCount }} 笔 · 最近 {{ record.lastPaymentAt ? day(record.lastPaymentAt) : '—' }}</div>
          </template>
          <template v-else-if="column.key === 'invoice'">
            <b>{{ money(record.invoiceTotal) }}</b>
            <div class="muted">{{ record.invoiceCount }} 张进项</div>
          </template>
          <template v-else-if="column.key === 'gap'">
            <span :class="gapClass(record)">{{ money(gap(record)) }}</span>
          </template>
          <template v-else-if="column.key === 'action'">
            <a @click="openDetail(record)">详情</a>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-drawer v-model:open="drawerOpen" title="供应商详情" :width="880" destroy-on-close>
      <a-spin :spinning="detailLoading">
        <template v-if="detail">
          <div class="supplier-head">
            <div>
              <div class="supplier-name">{{ detail.supplier.name }}</div>
              <a-space wrap style="margin-top: 8px">
                <a-tag>{{ SUPPLIER_TYPE_NAMES[detail.supplier.type] }}</a-tag>
                <a-tag v-if="detail.supplier.isRelatedParty" color="purple">关联方</a-tag>
                <a-tag :color="detail.supplier.contractStatus === 'SIGNED' ? 'green' : 'red'">
                  {{ CONTRACT_STATUS_NAMES[detail.supplier.contractStatus] }}
                </a-tag>
              </a-space>
            </div>
            <a-space v-if="canSettings" direction="vertical">
              <a-select v-model:value="edit.type" style="width: 180px" @change="saveSupplier">
                <a-select-option v-for="(label, key) in SUPPLIER_TYPE_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
              </a-select>
              <a-select v-model:value="edit.contractStatus" style="width: 180px" @change="saveSupplier">
                <a-select-option v-for="(label, key) in CONTRACT_STATUS_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
              </a-select>
            </a-space>
          </div>

          <a-row :gutter="16" style="margin-top: 12px">
            <a-col :span="8"><a-card size="small"><a-statistic title="付款合计" :value="detail.summary.paymentTotal" :precision="2" prefix="¥" /></a-card></a-col>
            <a-col :span="8"><a-card size="small"><a-statistic title="进项发票合计" :value="detail.summary.invoiceTotal" :precision="2" prefix="¥" /></a-card></a-col>
            <a-col :span="8"><a-card size="small"><a-statistic title="未勾稽付款" :value="detail.summary.unmatchedAmount" :precision="2" prefix="¥" :value-style="{ color: '#c47b27' }" /></a-card></a-col>
          </a-row>

          <a-tabs style="margin-top: 16px">
            <a-tab-pane key="bank" :tab="`付款流水（${detail.bankTxns.length}）`">
              <a-table :data-source="detail.bankTxns" :columns="bankColumns" row-key="id" size="small" :pagination="{ pageSize: 8 }">
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'date'">{{ day(record.txnDate) }}</template>
                  <template v-else-if="column.key === 'amount'">{{ money(record.amount) }}</template>
                  <template v-else-if="column.key === 'match'">
                    <a-tag :color="record.matchStatus === 'UNMATCHED' ? 'default' : 'green'">
                      {{ MATCH_STATUS_NAMES[record.matchStatus] }}
                    </a-tag>
                  </template>
                </template>
              </a-table>
            </a-tab-pane>
            <a-tab-pane key="invoice" :tab="`进项发票（${detail.invoices.length}）`">
              <a-table :data-source="detail.invoices" :columns="invoiceColumns" row-key="id" size="small" :pagination="{ pageSize: 8 }">
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'date'">{{ day(record.invoiceDate) }}</template>
                  <template v-else-if="column.key === 'total'">{{ money(record.total) }}</template>
                  <template v-else-if="column.key === 'match'">
                    <a-tag :color="record.matchStatus === 'UNMATCHED' ? 'default' : 'green'">
                      {{ MATCH_STATUS_NAMES[record.matchStatus] }}
                    </a-tag>
                  </template>
                </template>
              </a-table>
            </a-tab-pane>
          </a-tabs>
        </template>
      </a-spin>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import {
  CONTRACT_STATUS_NAMES,
  MATCH_STATUS_NAMES,
  SUPPLIER_TYPE_NAMES,
  financeGroupApi,
  type BankTxn,
  type FgInvoice,
  type FgSupplier,
} from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const canSettings = computed(() => auth.hasPerm('finance:group:settings'))
const loading = ref(false)
const detailLoading = ref(false)
const items = ref<FgSupplier[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const filters = reactive<{ keyword?: string; type?: string; contractStatus?: string; relatedParty: boolean }>({ relatedParty: false })
const drawerOpen = ref(false)
const detail = ref<{ supplier: FgSupplier; bankTxns: BankTxn[]; invoices: FgInvoice[]; summary: any } | null>(null)
const edit = reactive<{ type?: string; contractStatus?: string }>({})

const columns = [
  { title: '供应商', key: 'name', width: 260, fixed: 'left' as const },
  { title: '类型', key: 'type', width: 110 },
  { title: '合同', key: 'contract', width: 90 },
  { title: '付款金额', key: 'payment', width: 190, align: 'right' as const },
  { title: '进项发票', key: 'invoice', width: 170, align: 'right' as const },
  { title: '付款-发票差', key: 'gap', width: 150, align: 'right' as const },
  { title: '操作', key: 'action', width: 70, fixed: 'right' as const },
]
const bankColumns = [
  { title: '日期', key: 'date', width: 100 },
  { title: '摘要', dataIndex: 'memo', ellipsis: true },
  { title: '金额', key: 'amount', width: 120, align: 'right' as const },
  { title: '勾稽', key: 'match', width: 100 },
]
const invoiceColumns = [
  { title: '日期', key: 'date', width: 100 },
  { title: '发票号', dataIndex: 'invoiceNo', width: 180 },
  { title: '金额', key: 'total', width: 120, align: 'right' as const },
  { title: '勾稽', key: 'match', width: 100 },
]

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function day(v: string) {
  return dayjs(v).format('YYYY-MM-DD')
}
function gap(record: FgSupplier) {
  return Number(record.paymentTotal || 0) - Number(record.invoiceTotal || 0)
}
function gapClass(record: FgSupplier) {
  return Math.abs(gap(record)) < 1 ? 'green' : 'orange'
}

async function load() {
  loading.value = true
  try {
    const res = await financeGroupApi.suppliers({
      page: page.value,
      pageSize: pageSize.value,
      keyword: filters.keyword,
      type: filters.type,
      contractStatus: filters.contractStatus,
      relatedParty: filters.relatedParty ? 'true' : undefined,
    })
    items.value = res.items
    total.value = res.total
  } finally {
    loading.value = false
  }
}
function search() {
  page.value = 1
  load()
}
function onPageChange(p: number, ps: number) {
  page.value = p
  pageSize.value = ps
  load()
}

async function openDetail(row: FgSupplier) {
  drawerOpen.value = true
  detail.value = null
  detailLoading.value = true
  try {
    detail.value = await financeGroupApi.supplierDetail(row.id)
    edit.type = detail.value.supplier.type
    edit.contractStatus = detail.value.supplier.contractStatus
  } finally {
    detailLoading.value = false
  }
}

async function saveSupplier() {
  if (!detail.value || !canSettings.value) return
  await financeGroupApi.updateSupplier(detail.value.supplier.id, {
    type: edit.type,
    contractStatus: edit.contractStatus,
  })
  message.success('供应商信息已更新')
  detail.value = await financeGroupApi.supplierDetail(detail.value.supplier.id)
  await load()
}

onMounted(load)
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.strong { color: #4b3621; font-weight: 500; }
.muted { color: #9a8a78; font-size: 12px; }
.green { color: #2f7d5c; }
.orange { color: #c47b27; }
.supplier-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
.supplier-name { font-size: 20px; font-weight: 700; color: #4b3621; }
</style>
