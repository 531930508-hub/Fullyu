<template>
  <el-dialog title="礼品卡台账" :visible.sync="visible" width="1200px" append-to-body>
    <el-tabs v-model="activeTab" @tab-click="handleTabClick">
      <el-tab-pane label="预收台账" name="prepaid">
        <div class="ledger-tip">
          发放（含导入即发放、收款发放）按面值记正向预收；已发放未领取的卡作废时记负向冲减；同一张卡同一事件只记一次。客户领取不再入账。
        </div>
        <div class="flex flex-wrap ledger-filter">
          <el-date-picker v-model="range" type="daterange" value-format="yyyy-MM-dd" range-separator="-"
                          start-placeholder="入账日期起" end-placeholder="入账日期止" style="width: 260px"
                          @change="handleRange"></el-date-picker>
          <el-select v-model="query.eventType" placeholder="入账类型" clearable style="width: 130px" @change="search">
            <el-option label="发放（正向）" value="DISTRIBUTE"></el-option>
            <el-option label="作废（冲减）" value="VOID"></el-option>
          </el-select>
          <el-input v-model.trim="query.code" placeholder="礼品卡编码" clearable style="width: 160px"
                    @clear="search" @keyup.enter.native="search">
            <el-button slot="append" icon="el-icon-search" @click="search"></el-button>
          </el-input>
        </div>
        <div class="ledger-summary">
          <div class="ledger-summary__item">
            <span class="ledger-summary__label">发放预收</span>
            <span class="ledger-summary__value">¥{{ formatAmount(summary.distributeAmount) }}</span>
          </div>
          <div class="ledger-summary__item">
            <span class="ledger-summary__label">作废冲减</span>
            <span class="ledger-summary__value is-negative">¥{{ formatAmount(summary.voidAmount) }}</span>
          </div>
          <div class="ledger-summary__item">
            <span class="ledger-summary__label">预收净额</span>
            <span class="ledger-summary__value is-strong">¥{{ formatAmount(summary.netAmount) }}</span>
          </div>
          <div class="ledger-summary__item">
            <span class="ledger-summary__label">记录数</span>
            <span class="ledger-summary__value">{{ total }}</span>
          </div>
        </div>
        <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="ledger-error"></el-alert>
        <el-table v-loading="loading" :data="list" border size="small" max-height="420">
          <el-table-column label="入账时间" prop="createTime" width="160"></el-table-column>
          <el-table-column label="类型" prop="eventType" width="110">
            <template slot-scope="scope">{{ scope.row.eventType === 'VOID' ? '作废冲减' : '发放预收' }}</template>
          </el-table-column>
          <el-table-column label="礼品卡编码" prop="code" min-width="120" show-overflow-tooltip></el-table-column>
          <el-table-column label="用途/活动" prop="activityName" min-width="140" show-overflow-tooltip></el-table-column>
          <el-table-column label="金额" prop="amount" width="120" align="right">
            <template slot-scope="scope">
              <span :class="{'is-negative': Number(scope.row.amount) < 0}">¥{{ formatAmount(scope.row.amount) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="操作人" prop="operatorName" width="120" show-overflow-tooltip>
            <template slot-scope="scope">{{ scope.row.operatorName || '—' }}</template>
          </el-table-column>
        </el-table>
        <div class="pagination-container">
          <el-pagination background layout="total, sizes, prev, pager, next" :total="total"
                         :page-size="query.pageSize" :page-sizes="[20, 50, 100]" :current-page="query.pageNum"
                         @size-change="handleSizeChange" @current-change="handlePage"></el-pagination>
        </div>
      </el-tab-pane>

      <el-tab-pane label="收款记录" name="payment">
        <div class="ledger-tip">
          实收口径，与左侧预收台账（面值口径）并列展示。二维码收款按支付日、转账按到账日期入账；整笔作废后不再计入实收。
        </div>
        <div class="flex flex-wrap ledger-filter">
          <el-date-picker v-model="payRange" type="daterange" value-format="yyyy-MM-dd" range-separator="-"
                          start-placeholder="收款日期起" end-placeholder="收款日期止" style="width: 260px"
                          @change="handlePayRange"></el-date-picker>
          <el-select v-model="payQuery.state" placeholder="收款状态" clearable style="width: 120px"
                     @change="searchPayments">
            <el-option label="待支付" value="PENDING"></el-option>
            <el-option label="已收款" value="PAID"></el-option>
            <el-option label="待核对" value="REVIEW"></el-option>
            <el-option label="已取消" value="CANCELED"></el-option>
          </el-select>
          <el-select v-model="payQuery.method" placeholder="收款方式" clearable style="width: 120px"
                     @change="searchPayments">
            <el-option label="支付宝" value="ALIPAY"></el-option>
            <el-option label="微信" value="WECHAT"></el-option>
            <el-option label="银行转账" value="BANK"></el-option>
          </el-select>
          <el-input v-model.trim="payQuery.code" placeholder="礼品卡编码" clearable style="width: 160px"
                    @clear="searchPayments" @keyup.enter.native="searchPayments">
            <el-button slot="append" icon="el-icon-search" @click="searchPayments"></el-button>
          </el-input>
        </div>
        <div class="ledger-summary">
          <div class="ledger-summary__item">
            <span class="ledger-summary__label">实收合计</span>
            <span class="ledger-summary__value is-strong">¥{{ formatAmount(paySummary.paidAmount) }}</span>
          </div>
          <div class="ledger-summary__item">
            <span class="ledger-summary__label">待核对金额</span>
            <span class="ledger-summary__value is-negative">¥{{ formatAmount(paySummary.reviewAmount) }}</span>
          </div>
          <div class="ledger-summary__item">
            <span class="ledger-summary__label">已收款笔数</span>
            <span class="ledger-summary__value">{{ paySummary.paidCount || 0 }}</span>
          </div>
          <div class="ledger-summary__item">
            <span class="ledger-summary__label">记录数</span>
            <span class="ledger-summary__value">{{ payTotal }}</span>
          </div>
        </div>
        <el-alert v-if="payError" :title="payError" type="error" :closable="false" show-icon
                  class="ledger-error"></el-alert>
        <el-table v-loading="payLoading" :data="payList" border size="small" max-height="420">
          <el-table-column label="收款时间" width="150">
            <template slot-scope="scope">{{ scope.row.payTime || scope.row.createTime }}</template>
          </el-table-column>
          <el-table-column label="收款单号" prop="orderSn" min-width="170" show-overflow-tooltip></el-table-column>
          <el-table-column label="礼品卡编码" prop="code" min-width="110" show-overflow-tooltip></el-table-column>
          <el-table-column label="用途/活动" prop="activityName" min-width="120" show-overflow-tooltip></el-table-column>
          <el-table-column label="方式" prop="method" width="90">
            <template slot-scope="scope">{{ methodLabel(scope.row.method) }}</template>
          </el-table-column>
          <el-table-column label="金额" prop="amount" width="110" align="right">
            <template slot-scope="scope">¥{{ formatAmount(scope.row.amount) }}</template>
          </el-table-column>
          <el-table-column label="状态" prop="state" width="90">
            <template slot-scope="scope">
              <el-tag :type="stateTagType(scope.row.state)" size="small">{{ stateLabel(scope.row.state) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="收款日期" prop="receivedDate" width="110">
            <template slot-scope="scope">{{ scope.row.receivedDate || '—' }}</template>
          </el-table-column>
          <el-table-column label="操作人" prop="operatorName" width="100" show-overflow-tooltip>
            <template slot-scope="scope">{{ scope.row.operatorName || '—' }}</template>
          </el-table-column>
          <el-table-column label="备注/原因" prop="remark" min-width="140" show-overflow-tooltip>
            <template slot-scope="scope">{{ scope.row.payError || scope.row.remark || '—' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="80">
            <template slot-scope="scope">
              <el-button v-if="scope.row.state === 'REVIEW'" type="text" class="is-danger"
                         @click="voidPayment(scope.row)">作废
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="pagination-container">
          <el-pagination background layout="total, sizes, prev, pager, next" :total="payTotal"
                         :page-size="payQuery.pageSize" :page-sizes="[20, 50, 100]"
                         :current-page="payQuery.pageNum"
                         @size-change="handlePaySizeChange" @current-change="handlePayPage"></el-pagination>
        </div>
      </el-tab-pane>
    </el-tabs>
  </el-dialog>
</template>

<script>
import giftCardApi from '@/api/promotion/giftCard'

const emptyQuery = () => ({pageNum: 1, pageSize: 20, eventType: '', code: '', startTime: '', endTime: ''})
const emptyPayQuery = () => ({pageNum: 1, pageSize: 20, state: '', method: '', code: '', startDate: '', endDate: ''})

export default {
  name: 'PrepaidLedgerDialog',
  data() {
    return {
      visible: false,
      activeTab: 'prepaid',
      loading: false,
      error: '',
      range: [],
      query: emptyQuery(),
      list: [],
      total: 0,
      summary: {},
      requestSeq: 0,
      payLoading: false,
      payError: '',
      payRange: [],
      payQuery: emptyPayQuery(),
      payList: [],
      payTotal: 0,
      paySummary: {},
      payRequestSeq: 0
    }
  },
  methods: {
    open() {
      this.activeTab = 'prepaid'
      this.range = []
      this.query = emptyQuery()
      this.list = []
      this.total = 0
      this.summary = {}
      this.payRange = []
      this.payQuery = emptyPayQuery()
      this.payList = []
      this.payTotal = 0
      this.paySummary = {}
      this.visible = true
      return this.fetch()
    },
    handleTabClick(tab) {
      if (tab && tab.name === 'payment' && this.payList.length === 0) {
        return this.fetchPayments()
      }
    },
    search() {
      this.query.pageNum = 1
      return this.fetch()
    },
    handleRange(value) {
      this.query.startTime = value && value.length ? value[0] + ' 00:00:00' : ''
      this.query.endTime = value && value.length ? value[1] + ' 23:59:59' : ''
      return this.search()
    },
    handlePage(page) {
      this.query.pageNum = page
      return this.fetch()
    },
    handleSizeChange(size) {
      this.query.pageSize = size
      return this.search()
    },
    async fetch() {
      const seq = ++this.requestSeq
      this.loading = true
      this.error = ''
      try {
        const res = await giftCardApi.prepaidPage({...this.query})
        if (seq !== this.requestSeq) return
        const data = (res && res.data) || {}
        this.list = data.list || []
        this.total = Number(data.total) || 0
        this.summary = data.summary || {}
      } catch (e) {
        if (seq !== this.requestSeq) return
        this.error = '预收台账加载失败，请稍后重试'
      } finally {
        if (seq === this.requestSeq) this.loading = false
      }
    },
    searchPayments() {
      this.payQuery.pageNum = 1
      return this.fetchPayments()
    },
    handlePayRange(value) {
      this.payQuery.startDate = value && value.length ? value[0] : ''
      this.payQuery.endDate = value && value.length ? value[1] : ''
      return this.searchPayments()
    },
    handlePayPage(page) {
      this.payQuery.pageNum = page
      return this.fetchPayments()
    },
    handlePaySizeChange(size) {
      this.payQuery.pageSize = size
      return this.searchPayments()
    },
    async fetchPayments() {
      const seq = ++this.payRequestSeq
      this.payLoading = true
      this.payError = ''
      try {
        const res = await giftCardApi.paymentPage({...this.payQuery})
        if (seq !== this.payRequestSeq) return
        const data = (res && res.data) || {}
        this.payList = data.list || []
        this.payTotal = Number(data.total) || 0
        this.paySummary = data.summary || {}
      } catch (e) {
        if (seq !== this.payRequestSeq) return
        this.payError = '收款记录加载失败，请稍后重试'
      } finally {
        if (seq === this.payRequestSeq) this.payLoading = false
      }
    },
    async voidPayment(row) {
      let reason
      try {
        const {value} = await this.$prompt('请确认渠道退款已完成，再填写作废原因', '作废待核对记录', {
          confirmButtonText: '确认作废',
          cancelButtonText: '取消',
          inputPattern: /\S+/,
          inputErrorMessage: '请填写作废原因'
        })
        reason = value
      } catch (e) {
        return
      }
      await this.notifyConfirm(
        `作废后该笔 ¥${this.formatAmount(row.amount)} 不再计入实收，确认作废？`, '确认作废')
      await giftCardApi.paymentVoid({id: row.id, reason})
      this.notifySuccess('已作废')
      return this.fetchPayments()
    },
    methodLabel(value) {
      return {ALIPAY: '支付宝', WECHAT: '微信', BANK: '银行转账'}[value] || (value || '—')
    },
    stateLabel(value) {
      return {PENDING: '待支付', PAID: '已收款', CANCELED: '已取消', REVIEW: '待核对'}[value] || (value || '—')
    },
    stateTagType(value) {
      if (value === 'PAID') return 'success'
      if (value === 'REVIEW') return 'danger'
      return 'info'
    },
    formatAmount(value) {
      const n = Number(value)
      return (Number.isFinite(n) ? n : 0).toFixed(2)
    }
  }
}
</script>

<style lang="less" scoped>
.ledger-tip {
  margin-bottom: 12px;
  padding: 8px 12px;
  border-radius: 4px;
  background: #f4f7fb;
  color: #606266;
  font-size: 13px;
  line-height: 1.6;
}

.ledger-filter {
  gap: 10px;
  margin-bottom: 12px;
}

// 手机上筛选控件各占一行，避免 260 + 130 + 160 挤在一起
@media (max-width: 767px) {
  .ledger-filter {
    > .el-date-editor,
    > .el-select,
    > .el-input {
      width: 100% !important;
    }
  }
}

.ledger-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}

.ledger-summary__item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 14px;
  border: 1px solid #ebeef5;
  border-radius: 4px;
}

.ledger-summary__label {
  color: #909399;
  font-size: 12px;
}

.ledger-summary__value {
  color: #303133;
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}

.ledger-summary__value.is-strong {
  font-weight: 600;
}

.is-negative {
  color: #f56c6c;
}

.ledger-error {
  margin-bottom: 12px;
}

.is-danger {
  color: #f56c6c;
}
</style>
