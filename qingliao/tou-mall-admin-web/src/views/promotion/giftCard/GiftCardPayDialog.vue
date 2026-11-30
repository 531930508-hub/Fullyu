<template>
  <el-dialog :title="title" :visible.sync="visible" width="440px" append-to-body
             :close-on-click-modal="false" :before-close="handleClose">
    <div v-if="step === 'form'">
      <el-form label-width="84px" size="small">
        <el-form-item label="礼品卡">
          <span class="card-code">{{ card.code }}</span>
          <span class="card-face">面值 ¥{{ faceAmount }}</span>
        </el-form-item>
        <el-form-item label="收款金额">
          <el-input v-model.trim="amount" style="width: 150px" placeholder="默认面值">
            <template slot="append">元</template>
          </el-input>
        </el-form-item>
        <el-form-item label="收款方式">
          <el-radio-group v-model="method">
            <el-radio label="ALIPAY">支付宝</el-radio>
            <el-radio label="WECHAT">微信</el-radio>
            <el-radio label="BANK">银行转账</el-radio>
          </el-radio-group>
        </el-form-item>
        <template v-if="method === 'BANK'">
          <el-form-item label="到账日期">
            <el-date-picker v-model="receiveDate" type="date" value-format="yyyy-MM-dd"
                            :picker-options="pastOnly" placeholder="选择到账日期" style="width: 150px">
            </el-date-picker>
          </el-form-item>
          <el-form-item label="备注">
            <el-input v-model.trim="remark" maxlength="200" placeholder="转账流水号/说明，可不填"
                      style="width: 260px"></el-input>
          </el-form-item>
        </template>
      </el-form>
      <div v-if="backfill" class="pay-tip">该卡已发放，本次只登记收款，不改变卡状态。</div>
    </div>

    <div v-else-if="step === 'qr'" class="qr-step">
      <div class="qr-head">
        <span>{{ methodLabel }}收款码</span>
        <span class="qr-amount">¥{{ formatAmount(amount) }}</span>
      </div>
      <el-alert v-if="testMode" title="测试环境不发起真实支付，请用下方按钮模拟" type="warning"
                :closable="false" show-icon></el-alert>
      <div v-if="testMode" class="qr-test">
        <el-button type="success" :loading="mockLoading" @click="mockPay">模拟支付成功</el-button>
      </div>
      <div v-else class="qr-body">
        <div class="payment-container" :class="method === 'ALIPAY' ? 'alipay-style' : 'wechat-style'">
          <div class="payment-header">{{ methodLabel }} {{ method === 'ALIPAY' ? 'Alipay' : 'Wechatpay' }}</div>
          <div class="qrcode-mock">
            <img v-if="imageUrl" class="image" :src="imageUrl">
            <div v-else class="qr-loading">二维码生成中…</div>
          </div>
          <div class="payment-footer">请使用{{ methodLabel }}扫码支付</div>
        </div>
        <el-radio-group v-model="method" size="mini" class="qr-switch" @change="switchMethod">
          <el-radio-button label="ALIPAY">支付宝</el-radio-button>
          <el-radio-button label="WECHAT">微信</el-radio-button>
        </el-radio-group>
      </div>
      <div class="qr-tip">客户付款后本页自动刷新；关闭弹窗会取消本次收款码。</div>
    </div>

    <div v-else-if="step === 'done'" class="result-step">
      <i class="el-icon-success c-success"></i>
      <div class="result-title">已收款</div>
      <div class="result-sub">（{{ counter }}）秒后关闭</div>
    </div>

    <div v-else-if="step === 'review'" class="result-step">
      <i class="el-icon-warning c-warning"></i>
      <div class="result-title">款项已到账但未自动发卡</div>
      <div class="result-sub">请到「预收台账 → 收款记录」核对处理。</div>
      <el-button type="primary" size="small" @click="closeNow">我知道了</el-button>
    </div>

    <span slot="footer">
      <template v-if="step === 'form'">
        <el-button @click="handleClose">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">
          {{ method === 'BANK' ? '确认收款' : '生成收款码' }}
        </el-button>
      </template>
      <template v-else-if="step === 'qr'">
        <el-button @click="handleClose">关闭</el-button>
      </template>
    </span>
  </el-dialog>
</template>

<script>
import giftCardApi from '@/api/promotion/giftCard'
import orderApi from '@/api/order/order'

function today() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export default {
  name: 'GiftCardPayDialog',
  data() {
    return {
      visible: false,
      step: 'form',
      submitting: false,
      mockLoading: false,
      card: {},
      amount: '',
      method: 'ALIPAY',
      receiveDate: today(),
      remark: '',
      orderSn: '',
      imageUrl: '',
      testMode: false,
      paid: false,
      counter: 4,
      pollTimer: null,
      countTimer: null,
      pastOnly: {
        disabledDate(time) {
          return time.getTime() > Date.now()
        }
      }
    }
  },
  computed: {
    faceAmount() {
      return this.formatAmount(this.card.amount)
    },
    methodLabel() {
      return {ALIPAY: '支付宝', WECHAT: '微信', BANK: '银行转账'}[this.method] || ''
    },
    backfill() {
      return this.card.status === 2 || this.card.status === 3
    },
    title() {
      return this.backfill ? '补记收款' : '礼品卡收款'
    }
  },
  methods: {
    open(row) {
      this.reset()
      this.card = row
      this.amount = this.formatAmount(row.amount)
      this.visible = true
    },
    reset() {
      this.stopTimers()
      this.step = 'form'
      this.submitting = false
      this.mockLoading = false
      this.card = {}
      this.amount = ''
      this.method = 'ALIPAY'
      this.receiveDate = today()
      this.remark = ''
      this.orderSn = ''
      this.imageUrl = ''
      this.testMode = false
      this.paid = false
      this.counter = 4
    },
    formatAmount(value) {
      const n = Number(value)
      return (Number.isFinite(n) ? n : 0).toFixed(2)
    },
    async submit() {
      const amount = Number(this.amount)
      if (!Number.isFinite(amount) || amount <= 0) {
        this.$message.warning('请输入正确的收款金额')
        return
      }
      if (!/^\d+(\.\d{1,2})?$/.test(String(this.amount))) {
        this.$message.warning('收款金额最多两位小数')
        return
      }
      if (amount.toFixed(2) !== this.faceAmount) {
        await this.notifyConfirm(`收款金额 ¥${amount.toFixed(2)} 与面值 ¥${this.faceAmount} 不一致，确认继续？`, '金额与面值不一致')
      }
      if (this.method === 'BANK') {
        return this.submitBank()
      }
      return this.createQr()
    },
    async createQr() {
      this.submitting = true
      try {
        const res = await giftCardApi.payCreate({
          giftCardId: this.card.id,
          method: this.method,
          amount: this.amount
        })
        const data = (res && res.data) || {}
        this.orderSn = data.orderSn
        this.testMode = !!data.testMode
        if (data.state === 'PAID') {
          this.paid = true
          this.$emit('success')
          return this.showDone()
        }
        if (data.state === 'REVIEW') {
          this.$emit('success')
          this.step = 'review'
          return
        }
        this.step = 'qr'
        if (!this.testMode) {
          await this.loadQrImage()
        }
        this.startPoll()
      } finally {
        this.submitting = false
      }
    },
    async loadQrImage() {
      const channel = this.method === 'ALIPAY' ? 'a_native' : 'wx_wap_scan'
      this.imageUrl = ''
      const res = await orderApi.getPayCode(this.orderSn, channel)
      if (this.imageUrl) {
        URL.revokeObjectURL(this.imageUrl)
      }
      this.imageUrl = URL.createObjectURL(res.data)
    },
    async switchMethod() {
      if (this.paid) {
        return
      }
      const oldSn = this.orderSn
      this.stopTimers()
      if (oldSn) {
        try {
          await giftCardApi.payCancel(oldSn)
        } catch (e) {
          // 取消失败时仍继续生成新码，服务端会按最新 PENDING 单收款
        }
      }
      this.orderSn = ''
      return this.createQr()
    },
    startPoll() {
      this.stopTimers()
      this.paid = false
      this.pollTimer = setInterval(async () => {
        try {
          const res = await orderApi.payedInfo(this.orderSn)
          if (res && res.data) {
            await this.onPaid()
          }
        } catch (e) {
          // 轮询失败继续等下一轮
        }
      }, 1500)
    },
    async onPaid() {
      if (this.paid) {
        return
      }
      this.paid = true
      this.stopTimers()
      let state = 'PAID'
      try {
        const res = await giftCardApi.payStatus(this.orderSn)
        state = (res && res.data && res.data.state) || 'PAID'
      } catch (e) {
        // 查不到状态时按已收款处理，列表刷新会回填真实状态
      }
      this.$emit('success')
      if (state === 'REVIEW') {
        this.step = 'review'
      } else {
        this.showDone()
      }
    },
    async mockPay() {
      this.mockLoading = true
      try {
        const res = await giftCardApi.payMock(this.orderSn)
        const state = res && res.data && res.data.state
        this.paid = true
        this.stopTimers()
        this.$emit('success')
        if (state === 'REVIEW') {
          this.step = 'review'
        } else {
          this.showDone()
        }
      } finally {
        this.mockLoading = false
      }
    },
    async submitBank() {
      if (!this.receiveDate) {
        this.$message.warning('请选择到账日期')
        return
      }
      await this.notifyConfirm(
        `确认已通过银行转账收到 ¥${this.formatAmount(this.amount)}（到账日期 ${this.receiveDate}）？`,
        '确认收款')
      this.submitting = true
      try {
        const res = await giftCardApi.bankPay({
          giftCardId: this.card.id,
          amount: this.amount,
          receiveDate: this.receiveDate,
          remark: this.remark
        })
        const state = res && res.data && res.data.state
        this.paid = true
        this.$emit('success')
        if (state === 'REVIEW') {
          this.step = 'review'
        } else {
          this.showDone()
        }
      } finally {
        this.submitting = false
      }
    },
    showDone() {
      this.step = 'done'
      this.counter = 4
      clearInterval(this.countTimer)
      this.countTimer = setInterval(() => {
        this.counter--
        if (this.counter <= 0) {
          this.closeNow()
        }
      }, 1000)
    },
    async handleClose(done) {
      this.stopTimers()
      if (this.step === 'qr' && this.orderSn && !this.paid) {
        try {
          await giftCardApi.payCancel(this.orderSn)
        } catch (e) {
          // 关闭弹窗取消失败不阻断关闭
        }
      }
      this.visible = false
      if (typeof done === 'function') {
        done()
      }
    },
    closeNow() {
      this.handleClose()
    },
    stopTimers() {
      clearInterval(this.pollTimer)
      clearInterval(this.countTimer)
      this.pollTimer = null
      this.countTimer = null
    }
  },
  beforeDestroy() {
    this.stopTimers()
    if (this.imageUrl) {
      URL.revokeObjectURL(this.imageUrl)
    }
  }
}
</script>

<style rel="stylesheet/less" lang="less" scoped>
.card-code {
  font-weight: 600;
  letter-spacing: 0.05em;
}

.card-face {
  margin-left: 10px;
  color: #909399;
}

.pay-tip {
  margin: 0 0 8px 84px;
  padding: 6px 10px;
  border-radius: 4px;
  background: #f4f7fb;
  color: #606266;
  font-size: 12px;
  line-height: 1.6;
}

.qr-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 10px;
  font-size: 14px;
  color: #303133;
}

.qr-amount {
  font-size: 20px;
  font-weight: 600;
  color: #f56c6c;
}

.qr-test {
  padding: 40px 0;
  text-align: center;
}

.qr-body {
  text-align: center;
}

.qr-switch {
  margin-top: 8px;
}

.qr-tip {
  margin-top: 10px;
  color: #909399;
  font-size: 12px;
  text-align: center;
}

.payment-container {
  width: 260px;
  margin: 10px auto;
  border-radius: 10px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.1);
  overflow: hidden;
  background: #fff;
  border-top: 3px solid #1677ff;
}

.payment-container.wechat-style {
  border-top-color: #07c160;
}

.payment-header {
  padding: 10px 0;
  font-size: 16px;
  font-weight: 600;
  color: #303133;
}

.qrcode-mock {
  width: 200px;
  height: 200px;
  margin: 0 auto;
  border: 1px dashed #dcdfe6;
  display: flex;
  align-items: center;
  justify-content: center;
}

.image {
  width: 180px;
  height: 180px;
}

.qr-loading {
  color: #909399;
  font-size: 13px;
}

.payment-footer {
  padding: 10px 0 14px;
  color: #909399;
  font-size: 12px;
}

.result-step {
  padding: 30px 0;
  text-align: center;
}

.result-step .el-icon-success,
.result-step .el-icon-warning {
  font-size: 56px;
}

.result-title {
  margin-top: 12px;
  font-size: 18px;
  color: #303133;
}

.result-sub {
  margin: 8px 0 16px;
  color: #909399;
  font-size: 13px;
}

.c-success {
  color: #67c23a;
}

.c-warning {
  color: #e6a23c;
}

@media (max-width: 767px) {
  .payment-container {
    width: 100%;
  }
}
</style>
