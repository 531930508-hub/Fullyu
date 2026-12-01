<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">供应商支付</h2>
        <div class="subtle">对公付款、进项发票与合同状态放在一张表里核对</div>
      </div>
      <a-button @click="load">刷新</a-button>
    </div>

    <a-tabs v-model:activeKey="tab" @change="onTabChange">
      <a-tab-pane key="supplier" tab="供应商">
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
              <template v-else-if="column.key === 'settlement'">
                <span>{{ SETTLEMENT_MODE_NAMES[record.settlementMode || 'OTHER'] || record.settlementMode }}</span>
                <div v-if="record.settlementMode === 'MONTHLY'" class="muted">
                  {{ record.settlementDay ? `每月 ${record.settlementDay} 日` : '月结' }}{{ record.billingCycle ? ` · ${record.billingCycle}` : '' }}
                </div>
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
      </a-tab-pane>

      <a-tab-pane key="monthly" tab="月结对账">
        <a-card>
          <a-space wrap style="margin-bottom: 16px">
            <a-date-picker v-model:value="period" picker="month" :allow-clear="false" @change="loadMonthly" />
            <a-button @click="loadMonthly">刷新</a-button>
            <span class="muted">月结供应商：账单明细、进项发票、实际付款、报销代付四路核对</span>
          </a-space>
          <a-row :gutter="12" style="margin-bottom: 12px">
            <a-col :span="6"><a-card size="small"><a-statistic title="账单明细" :value="monthly?.summary.detailTotal || 0" :precision="2" prefix="¥" /></a-card></a-col>
            <a-col :span="6"><a-card size="small"><a-statistic title="进项发票" :value="monthly?.summary.invoiceTotal || 0" :precision="2" prefix="¥" /></a-card></a-col>
            <a-col :span="6"><a-card size="small"><a-statistic title="对公付款" :value="monthly?.summary.bankPaid || 0" :precision="2" prefix="¥" /></a-card></a-col>
            <a-col :span="6"><a-card size="small"><a-statistic title="报销代付" :value="monthly?.summary.payeeTotal || 0" :precision="2" prefix="¥" /></a-card></a-col>
          </a-row>
          <a-table
            :data-source="monthly?.items || []"
            :columns="monthlyColumns"
            row-key="supplierId"
            size="small"
            :loading="monthlyLoading"
            :scroll="{ x: 1180 }"
            :pagination="false"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'supplierName'">
                <a @click="openMonthly(record)">{{ record.supplierName }}</a>
                <div class="muted">{{ SETTLEMENT_MODE_NAMES[record.settlementMode] }} · {{ record.settlementDay ? `每月 ${record.settlementDay} 日` : '—' }}</div>
              </template>
              <template v-else-if="column.key === 'detail'">
                <b>{{ money(record.detailTotal) }}</b>
                <div class="muted">{{ record.detailCount }} 条</div>
              </template>
              <template v-else-if="column.key === 'invoice'">
                <b>{{ money(record.invoiceTotal) }}</b>
                <div class="muted">{{ record.invoiceCount }} 张</div>
              </template>
              <template v-else-if="column.key === 'bank'">
                <b>{{ money(record.bankPaid) }}</b>
                <div class="muted">{{ record.bankPaidCount }} 笔</div>
              </template>
              <template v-else-if="column.key === 'payee'">
                <b>{{ money(record.payeeTotal) }}</b>
                <div class="muted">{{ record.payeeCount }} 笔</div>
              </template>
              <template v-else-if="column.key === 'diff'">
                <div>账单-发票 <span :class="diffClass(record.detailDiff)">{{ money(record.detailDiff) }}</span></div>
                <div>发票-付款 <span :class="diffClass(record.invoiceDiff)">{{ money(record.invoiceDiff) }}</span></div>
              </template>
              <template v-else-if="column.key === 'action'">
                <a @click="openMonthly(record)">对账</a>
              </template>
            </template>
          </a-table>
        </a-card>
      </a-tab-pane>

      <a-tab-pane key="direct" tab="对公直付">
        <a-card>
          <a-space wrap style="margin-bottom: 16px">
            <a-date-picker v-model:value="period" picker="month" :allow-clear="false" @change="loadDirect" />
            <a-select v-model:value="directFilters.expenseNature" placeholder="费用性质" allow-clear style="width: 140px" @change="loadDirect">
              <a-select-option value="EXPENSE">费用化</a-select-option>
              <a-select-option value="COST">进成本</a-select-option>
              <a-select-option value="UNKNOWN">未定</a-select-option>
            </a-select>
            <a-input-search v-model:value="directFilters.keyword" placeholder="搜索供应商 / 事由" style="width: 240px" allow-clear @search="loadDirect" />
          </a-space>
          <a-table
            :data-source="direct.items"
            :columns="directColumns"
            row-key="id"
            size="small"
            :loading="direct.loading"
            :scroll="{ x: 980 }"
            :pagination="{
              current: direct.page,
              pageSize: direct.pageSize,
              total: direct.total,
              showSizeChanger: true,
              showTotal: (t: number) => `共 ${t} 笔`,
              onChange: onDirectPageChange,
            }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'date'">{{ day(record.date) }}</template>
              <template v-else-if="column.key === 'item'">
                <div class="strong">{{ record.item }}</div>
                <div class="muted">{{ record.supplierName || record.sellerName || '—' }}</div>
              </template>
              <template v-else-if="column.key === 'nature'">
                <a-tag :color="record.expenseNature === 'COST' ? 'blue' : record.expenseNature === 'EXPENSE' ? 'green' : 'default'">
                  {{ EXPENSE_NATURE_NAMES[record.expenseNature] }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'amount'">{{ money(record.amount) }}</template>
              <template v-else-if="column.key === 'invoice'">
                <a-tag :color="record.invoiceStatus === 'MATCHED' ? 'green' : record.invoiceStatus === 'MISSING' ? 'red' : 'default'">
                  {{ INVOICE_STATUS_NAMES[record.invoiceStatus] }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'payment'">
                <a-tag :color="record.paymentStatus === 'PAID' ? 'green' : record.paymentStatus === 'UNPAID' ? 'orange' : 'default'">
                  {{ PAYMENT_STATUS_NAMES[record.paymentStatus] }}
                </a-tag>
              </template>
            </template>
          </a-table>
        </a-card>
      </a-tab-pane>
    </a-tabs>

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
              <a-select v-model:value="edit.settlementMode" style="width: 180px" @change="saveSupplier">
                <a-select-option v-for="(label, key) in SETTLEMENT_MODE_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
              </a-select>
              <a-input-number
                v-if="edit.settlementMode === 'MONTHLY'"
                v-model:value="edit.settlementDay"
                :min="1"
                :max="31"
                placeholder="结算日"
                style="width: 180px"
                @change="saveSupplier"
              />
              <a-input v-if="edit.settlementMode === 'MONTHLY'" v-model:value="edit.billingCycle" placeholder="账期说明，如 次月 5 日前" style="width: 180px" @blur="saveSupplier" />
              <a-select v-model:value="edit.defaultExpenseNature" style="width: 180px" @change="saveSupplier">
                <a-select-option value="EXPENSE">默认费用化</a-select-option>
                <a-select-option value="COST">默认进成本</a-select-option>
                <a-select-option value="UNKNOWN">未定</a-select-option>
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

    <a-drawer
      v-model:open="monthlyOpen"
      :title="monthlyDetail ? `${monthlyDetail.supplier.name} · ${monthlyDetail.period} 对账` : '月结对账'"
      :width="980"
      destroy-on-close
    >
      <a-spin :spinning="monthlyDetailLoading">
        <template v-if="monthlyDetail">
          <a-row :gutter="12">
            <a-col :span="5"><a-card size="small"><a-statistic title="账单明细" :value="monthlyDetail.summary.detailTotal" :precision="2" prefix="¥" /></a-card></a-col>
            <a-col :span="5"><a-card size="small"><a-statistic title="进项发票" :value="monthlyDetail.summary.invoiceTotal" :precision="2" prefix="¥" /></a-card></a-col>
            <a-col :span="5"><a-card size="small"><a-statistic title="对公付款" :value="monthlyDetail.summary.bankPaid" :precision="2" prefix="¥" /></a-card></a-col>
            <a-col :span="5"><a-card size="small"><a-statistic title="报销代付" :value="monthlyDetail.summary.payeeTotal" :precision="2" prefix="¥" /></a-card></a-col>
            <a-col :span="4">
              <a-card size="small">
                <a-statistic title="账单-发票差" :value="monthlyDetail.summary.detailDiff" :precision="2" prefix="¥" :value-style="{ color: Math.abs(monthlyDetail.summary.detailDiff) < 1 ? '#2f7d5c' : '#c47b27' }" />
              </a-card>
            </a-col>
          </a-row>
          <a-card size="small" title="业务线汇总" style="margin-top: 12px">
            <a-table :data-source="monthlyDetail.lineSummary" :columns="lineColumns" row-key="businessLine" size="small" :pagination="false">
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'amount'">{{ money(record.amount) }}</template>
              </template>
            </a-table>
          </a-card>
          <a-tabs style="margin-top: 12px">
            <a-tab-pane key="details" :tab="`账单明细（${monthlyDetail.details.length}）`">
              <a-table :data-source="monthlyDetail.details" :columns="detailColumns" row-key="id" size="small" :pagination="{ pageSize: 10 }">
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'date'">{{ day(record.detailDate) }}</template>
                  <template v-else-if="column.key === 'amount'">{{ money(record.amount) }}</template>
                </template>
              </a-table>
            </a-tab-pane>
            <a-tab-pane key="invoices" :tab="`进项发票（${monthlyDetail.invoices.length}）`">
              <a-table :data-source="monthlyDetail.invoices" :columns="invoiceColumns" row-key="id" size="small" :pagination="{ pageSize: 10 }">
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'date'">{{ day(record.invoiceDate) }}</template>
                  <template v-else-if="column.key === 'total'">{{ money(record.total) }}</template>
                  <template v-else-if="column.key === 'match'">
                    <a-tag :color="record.matchStatus === 'UNMATCHED' ? 'default' : 'green'">{{ MATCH_STATUS_NAMES[record.matchStatus] }}</a-tag>
                  </template>
                </template>
              </a-table>
            </a-tab-pane>
            <a-tab-pane key="bank" :tab="`付款流水（${monthlyDetail.bankTxns.length}）`">
              <a-table :data-source="monthlyDetail.bankTxns" :columns="bankColumns" row-key="id" size="small" :pagination="{ pageSize: 10 }">
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'date'">{{ day(record.txnDate) }}</template>
                  <template v-else-if="column.key === 'amount'">{{ money(record.amount) }}</template>
                  <template v-else-if="column.key === 'match'">
                    <a-tag :color="record.matchStatus === 'UNMATCHED' ? 'default' : 'green'">{{ MATCH_STATUS_NAMES[record.matchStatus] }}</a-tag>
                  </template>
                </template>
              </a-table>
            </a-tab-pane>
            <a-tab-pane key="payees" :tab="`报销代付（${monthlyDetail.payees.length}）`">
              <a-table :data-source="monthlyDetail.payees" :columns="payeeColumns" row-key="id" size="small" :pagination="{ pageSize: 10 }">
                <template #bodyCell="{ column, record }">
                  <template v-if="column.key === 'date'">{{ day(record.date) }}</template>
                  <template v-else-if="column.key === 'amount'">{{ money(record.amountAbs) }}</template>
                  <template v-else-if="column.key === 'status'">
                    <a-tag :color="record.paymentStatus === 'PAID' ? 'green' : 'orange'">{{ PAYMENT_STATUS_NAMES[record.paymentStatus] }}</a-tag>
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
  EXPENSE_NATURE_NAMES,
  INVOICE_STATUS_NAMES,
  MATCH_STATUS_NAMES,
  PAYMENT_STATUS_NAMES,
  SETTLEMENT_MODE_NAMES,
  SUPPLIER_TYPE_NAMES,
  financeGroupApi,
  type BankTxn,
  type FgInvoice,
  type FgMonthlyDetail,
  type FgSupplier,
  type MonthlyOverview,
  type MonthlySupplierRow,
  type Reimbursement,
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
const edit = reactive<{
  type?: string
  contractStatus?: string
  settlementMode?: string
  settlementDay?: number | null
  billingCycle?: string | null
  defaultExpenseNature?: string | null
}>({})

const tab = ref('supplier')
const period = ref(dayjs())
const monthlyLoading = ref(false)
const monthly = ref<MonthlyOverview | null>(null)
const monthlyOpen = ref(false)
const monthlyDetailLoading = ref(false)
const monthlyDetail = ref<{
  period: string
  supplier: FgSupplier
  details: FgMonthlyDetail[]
  invoices: FgInvoice[]
  bankTxns: BankTxn[]
  payees: Reimbursement[]
  lineSummary: Array<{ businessLine: string; count: number; amount: number }>
  summary: Record<string, number>
} | null>(null)
const directFilters = reactive<{ expenseNature?: string; keyword?: string }>({})
const direct = reactive<{ items: Reimbursement[]; total: number; page: number; pageSize: number; loading: boolean }>({
  items: [],
  total: 0,
  page: 1,
  pageSize: 20,
  loading: false,
})
const periodValue = computed(() => period.value.format('YYYY-MM'))

const columns = [
  { title: '供应商', key: 'name', width: 260, fixed: 'left' as const },
  { title: '类型', key: 'type', width: 110 },
  { title: '合同', key: 'contract', width: 90 },
  { title: '结算方式', key: 'settlement', width: 150 },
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
const monthlyColumns = [
  { title: '供应商', key: 'supplierName', width: 220, fixed: 'left' as const },
  { title: '账单明细', key: 'detail', width: 140, align: 'right' as const },
  { title: '进项发票', key: 'invoice', width: 130, align: 'right' as const },
  { title: '对公付款', key: 'bank', width: 130, align: 'right' as const },
  { title: '报销代付', key: 'payee', width: 130, align: 'right' as const },
  { title: '差异', key: 'diff', width: 210 },
  { title: '操作', key: 'action', width: 70, fixed: 'right' as const },
]
const directColumns = [
  { title: '日期', key: 'date', width: 100 },
  { title: '事由 / 供应商', key: 'item', width: 260 },
  { title: '费用性质', key: 'nature', width: 100 },
  { title: '金额', key: 'amount', width: 120, align: 'right' as const },
  { title: '发票', key: 'invoice', width: 90 },
  { title: '付款', key: 'payment', width: 90 },
]
const lineColumns = [
  { title: '业务线', dataIndex: 'businessLine', width: 160 },
  { title: '条数', dataIndex: 'count', width: 100, align: 'right' as const },
  { title: '金额', key: 'amount', width: 140, align: 'right' as const },
]
const detailColumns = [
  { title: '日期', key: 'date', width: 100 },
  { title: '业务线', dataIndex: 'businessLine', width: 110 },
  { title: '明细号', dataIndex: 'detailNo', width: 180 },
  { title: '金额', key: 'amount', width: 120, align: 'right' as const },
  { title: '类别', dataIndex: 'category', width: 110 },
  { title: '用车人/门店', dataIndex: 'userRef', width: 130 },
  { title: '备注', dataIndex: 'remark', ellipsis: true },
]
const payeeColumns = [
  { title: '日期', key: 'date', width: 100 },
  { title: '事由', dataIndex: 'item', ellipsis: true },
  { title: '金额', key: 'amount', width: 120, align: 'right' as const },
  { title: '付款状态', key: 'status', width: 100 },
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
function diffClass(v: number) {
  return Math.abs(Number(v || 0)) < 1 ? 'green' : 'orange'
}

async function loadMonthly() {
  monthlyLoading.value = true
  try {
    monthly.value = await financeGroupApi.supplierMonthly(periodValue.value)
  } finally {
    monthlyLoading.value = false
  }
}

async function openMonthly(row: MonthlySupplierRow) {
  monthlyOpen.value = true
  monthlyDetail.value = null
  monthlyDetailLoading.value = true
  try {
    monthlyDetail.value = await financeGroupApi.supplierMonthlyDetail(row.supplierId, periodValue.value)
  } finally {
    monthlyDetailLoading.value = false
  }
}

async function loadDirect() {
  direct.loading = true
  try {
    const res = await financeGroupApi.directPayments({
      page: direct.page,
      pageSize: direct.pageSize,
      period: periodValue.value,
      expenseNature: directFilters.expenseNature,
      keyword: directFilters.keyword,
    })
    direct.items = res.items
    direct.total = res.total
  } finally {
    direct.loading = false
  }
}
function onDirectPageChange(p: number, ps: number) {
  direct.page = p
  direct.pageSize = ps
  loadDirect()
}
function onTabChange(key: string) {
  if (key === 'monthly' && !monthly.value) loadMonthly()
  if (key === 'direct' && !direct.items.length) loadDirect()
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
    edit.settlementMode = detail.value.supplier.settlementMode || 'OTHER'
    edit.settlementDay = detail.value.supplier.settlementDay || undefined
    edit.billingCycle = detail.value.supplier.billingCycle || ''
    edit.defaultExpenseNature = detail.value.supplier.defaultExpenseNature || 'UNKNOWN'
  } finally {
    detailLoading.value = false
  }
}

async function saveSupplier() {
  if (!detail.value || !canSettings.value) return
  await financeGroupApi.updateSupplier(detail.value.supplier.id, {
    type: edit.type,
    contractStatus: edit.contractStatus,
    settlementMode: edit.settlementMode,
    settlementDay: edit.settlementMode === 'MONTHLY' ? edit.settlementDay : null,
    billingCycle: edit.settlementMode === 'MONTHLY' ? edit.billingCycle || null : null,
    defaultExpenseNature: edit.defaultExpenseNature,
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
