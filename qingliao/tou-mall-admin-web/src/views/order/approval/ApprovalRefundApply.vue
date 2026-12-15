<template>
  <div class="ApprovalRefundApply">
    <el-descriptions style="margin-top: 10px;padding-left: 10px">
      <el-descriptions-item label="订单编号">{{detailData.orderCode}}</el-descriptions-item>
      <el-descriptions-item label="客户手机号">{{detailData.customerPhone | maskPhoneFilter}}</el-descriptions-item>
      <el-descriptions-item label="客户称呼">{{detailData.customerNickname | maskNicknameFilter}}</el-descriptions-item>
      <el-descriptions-item label="订单日期">{{detailData.orderDate}}</el-descriptions-item>
      <el-descriptions-item label="原支付金额">{{detailData.orderPayAmount}} 元</el-descriptions-item>
      <el-descriptions-item label="退款金额">{{detailData.refundAmount}} 元</el-descriptions-item>
      <el-descriptions-item label="退款原因">{{detailData.refundReason}}</el-descriptions-item>
    </el-descriptions>
  </div>
</template>

<script>
import {mapGetters} from 'vuex'

export default {
  name: 'ApprovalRefundApply',
  props: {
    detailData: {
      default: () => ({}),
      type: Object
    },
  },
  data() {
    return {}
  },
  computed: {
    ...mapGetters([])
  },
  created() {
  },
  methods: {}
}
</script>

<style rel="stylesheet/less" lang="less" scoped>
.ApprovalRefundApply {
}
</style>
