<template>
  <div class="index">
    <div class="flex justify-between operate-container">
      <div class="flex flex-wrap" style="gap:10px;flex:1">
        <el-input placeholder="订单号" v-model.trim="searchForm.orderSn" clearable @clear="searchData"
                  @keyup.enter.native="searchData" style="width: 220px;"></el-input>
        <el-input placeholder="客户手机号" v-model.trim="searchForm.keyword" clearable @clear="searchData"
                  @keyup.enter.native="searchData" style="width: 200px;">
          <el-button slot="append" type="primary" icon="el-icon-search" @click="searchData"></el-button>
        </el-input>
        <el-select v-model="searchForm.state" style="width: 160px" placeholder="订单状态" clearable
                   @change="searchData">
          <el-option v-for="item in stateOptions" :key="item.value" :label="item.label" :value="item.value">
          </el-option>
        </el-select>
      </div>
    </div>
    <div class="table-container">
      <el-table :data="dataList" style="width: 100%;" border>
        <el-table-column label="订单号" prop="orderSn" min-width="200" show-overflow-tooltip></el-table-column>
        <el-table-column label="客户" prop="nickname" min-width="120" show-overflow-tooltip></el-table-column>
        <el-table-column label="手机号" prop="phone" width="130"></el-table-column>
        <el-table-column label="金额" width="100">
          <template slot-scope="scope">¥{{ scope.row.amount }}</template>
        </el-table-column>
        <el-table-column label="状态" width="140">
          <template slot-scope="scope">
            <el-tag :type="stateTag(scope.row.state)">{{ scope.row.stateText }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="权益发放" min-width="220">
          <template slot-scope="scope">
            <el-tag v-for="task in scope.row.tasks" :key="task.type" size="mini"
                    :type="taskTag(task.status)" style="margin-right:4px;margin-bottom:2px">
              {{ taskLabel(task.type) }}·{{ task.statusText }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="会员卡有效期" prop="crmValidUntil" width="120"></el-table-column>
        <el-table-column label="支付时间" prop="payTime" width="160"></el-table-column>
        <el-table-column label="退款时间" prop="refundTime" width="160"></el-table-column>
        <el-table-column label="异常" prop="payError" min-width="180" show-overflow-tooltip>
          <template slot-scope="scope">
            <span style="color:#F56C6C">{{ scope.row.payError }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="200" fixed="right">
          <template slot-scope="scope">
            <el-button type="text" @click="openPreview(scope.row)">详情</el-button>
            <el-button type="text" v-if="canRetry(scope.row)" @click="handleRetry(scope.row)">补发</el-button>
            <el-button type="text" v-if="canRefund(scope.row)" style="color:#F56C6C"
                       @click="openRefund(scope.row)">退款</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <div class="pagination-container">
      <el-pagination background @size-change="handleSizeChange" @current-change="handleCurrentChange"
                     layout="total, sizes,prev, pager, next,jumper" :page-size="searchForm.size"
                     :page-sizes="[5,10,15]" :total="total"
                     hide-on-single-page :current-page.sync="searchForm.page">
      </el-pagination>
    </div>

    <el-dialog title="联合权益订单详情" :visible.sync="previewVisible" width="720px">
      <div v-if="preview" v-loading="previewLoading">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="订单号">{{ preview.orderSn }}</el-descriptions-item>
          <el-descriptions-item label="状态">{{ preview.stateText }}</el-descriptions-item>
          <el-descriptions-item label="金额">¥{{ preview.amount }}</el-descriptions-item>
          <el-descriptions-item label="支付时间">{{ preview.payTime || '-' }}</el-descriptions-item>
          <el-descriptions-item label="CRM 卡号">{{ preview.crmCardId || '-' }}</el-descriptions-item>
          <el-descriptions-item label="会员卡有效期">{{ preview.crmValidUntil || '-' }}</el-descriptions-item>
          <el-descriptions-item label="轻疗券发放">{{ preview.localIssued }} 张</el-descriptions-item>
          <el-descriptions-item label="已使用/已赠送">
            {{ preview.localUsed }} / {{ preview.localGifted }}
          </el-descriptions-item>
        </el-descriptions>
        <el-alert :title="preview.policy" :type="preview.refundable ? 'success' : 'warning'"
                  :closable="false" style="margin:12px 0"></el-alert>
        <el-table :data="preview.tasks" size="mini" border>
          <el-table-column label="权益" width="140">
            <template slot-scope="scope">{{ taskLabel(scope.row.type) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="140">
            <template slot-scope="scope">
              <el-tag size="mini" :type="taskTag(scope.row.status)">{{ scope.row.statusText }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="尝试次数" prop="attempts" width="80"></el-table-column>
          <el-table-column label="失败原因" prop="lastError" show-overflow-tooltip></el-table-column>
        </el-table>
      </div>
      <span slot="footer">
        <el-button @click="previewVisible = false">关闭</el-button>
        <el-button v-if="preview && preview.refundable" type="danger"
                   @click="openRefund(preview)">整单退款</el-button>
      </span>
    </el-dialog>
  </div>
</template>

<script>
import jointBenefitApi from "@/api/promotion/jointBenefit";

export default {
  name: 'jointBenefit',
  data() {
    return {
      searchForm: {
        page: 1,
        size: 10,
        orderSn: null,
        keyword: null,
        state: null
      },
      dataList: [],
      total: 0,
      previewVisible: false,
      previewLoading: false,
      preview: null,
      stateOptions: [
        {value: 'CREATED', label: '待支付'},
        {value: 'PAID', label: '已支付（发放中）'},
        {value: 'ACTIVE', label: '已生效'},
        {value: 'PARTIAL_FAILED', label: '部分发放失败'},
        {value: 'REFUNDED', label: '已退款'}
      ]
    }
  },
  created() {
    this.fetchData()
  },
  methods: {
    searchData() {
      this.searchForm.page = 1
      this.fetchData()
    },
    async fetchData() {
      this.showFullLoading()
      try {
        let res = await jointBenefitApi.page(this.searchForm)
        let {list, total} = res.data
        this.dataList = list || []
        this.total = total || 0
      } finally {
        this.hideFullLoading()
      }
    },
    handleSizeChange(val) {
      this.searchForm.size = val
      this.searchData()
    },
    handleCurrentChange(val) {
      this.searchForm.page = val
      this.fetchData()
    },
    stateTag(state) {
      if (state === 'ACTIVE') return 'success'
      if (state === 'PAID') return ''
      if (state === 'PARTIAL_FAILED') return 'warning'
      if (state === 'REFUNDED') return 'info'
      return 'info'
    },
    taskTag(status) {
      if (status === 'SUCCESS') return 'success'
      if (status === 'FAILED') return 'danger'
      if (status === 'CANCELED') return 'info'
      return 'warning'
    },
    taskLabel(type) {
      const map = {
        LOCAL_COUPONS: '轻疗服务券',
        CRM_CARD: '会员卡',
        PUSH_PRESENCE: '在场课程',
        PUSH_SHIXU: '时叙茶饮'
      }
      return map[type] || type
    },
    canRetry(row) {
      if (!['PAID', 'ACTIVE', 'PARTIAL_FAILED'].includes(row.state)) {
        return false
      }
      return (row.tasks || []).some(t => t.status === 'FAILED')
    },
    canRefund(row) {
      return ['PAID', 'ACTIVE', 'PARTIAL_FAILED'].includes(row.state)
    },
    async openPreview(row) {
      this.previewVisible = true
      this.previewLoading = true
      this.preview = null
      try {
        let res = await jointBenefitApi.preview(row.orderSn)
        this.preview = res.data
      } finally {
        this.previewLoading = false
      }
    },
    async handleRetry(row) {
      await this.$confirm('重新执行该订单失败的权益发放任务？', '补发', {type: 'warning'})
      this.showFullLoading()
      try {
        await jointBenefitApi.retry(row.orderSn)
        this.$message.success('已触发补发')
        this.fetchData()
      } finally {
        this.hideFullLoading()
      }
    },
    async openRefund(row) {
      const {value} = await this.$prompt('整单退款会撤销四项权益并原路退回全款，请填写退款原因', '联合权益退款', {
        inputPlaceholder: '退款原因',
        inputValidator: v => (v && v.trim() ? true : '请填写退款原因'),
        type: 'warning'
      })
      this.showFullLoading()
      try {
        await jointBenefitApi.refund({orderSn: row.orderSn, reason: value.trim()})
        this.$message.success('退款已提交')
        this.previewVisible = false
        this.fetchData()
      } finally {
        this.hideFullLoading()
      }
    }
  }
}
</script>