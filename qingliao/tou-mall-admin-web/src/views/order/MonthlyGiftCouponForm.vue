<template>
  <div class="MonthlyGiftCouponForm">
    <el-dialog
      :title="'月度赠券'"
      :visible.sync="dialogVisible"
      width="920px"
      :before-close="handleClose">

      <div class="el-upload__tip" style="margin: 0 16px 12px">
        每月 1 号 00:05 自动发放，免审批；当月漏发或失败会在每小时 :05 自动补发。
        赠券有效期固定为当月 1 日至月末，本月已成功发放的不会重复发。
      </div>

      <el-tabs v-model="activeTab">
        <el-tab-pane label="规则名单" name="rules">
          <div class="flex justify-end margin-lr-16" style="margin-bottom: 10px">
            <el-button type="primary" size="small" icon="el-icon-plus" @click="openAdd">新增规则</el-button>
            <el-button type="warning" size="small" icon="el-icon-s-promotion" :loading="running"
                       @click="runNow">立即发放本月
            </el-button>
          </div>
          <div class="margin-lr-16">
            <el-table :data="ruleList" v-loading="loading" border>
              <el-table-column label="客户手机号" prop="phone" width="140"></el-table-column>
              <el-table-column label="每月张数" prop="couponNumber" width="90" align="center"></el-table-column>
              <el-table-column label="单券价值（元）" width="130" align="right">
                <template slot-scope="{row}">{{ money(row.couponAmount) }}</template>
              </el-table-column>
              <el-table-column :label="'本月状态（' + currentPeriod + '）'" width="200">
                <template slot-scope="{row}">
                  <el-tag v-if="row.currentState === 1" type="success" size="mini">已发放</el-tag>
                  <el-tooltip v-else-if="row.currentState === 0" :content="row.currentError || '发放失败'"
                              placement="top">
                    <el-tag type="danger" size="mini">发放失败</el-tag>
                  </el-tooltip>
                  <el-tag v-else type="info" size="mini">本月未发</el-tag>
                  <span v-if="row.currentIssueTime" class="c-info" style="margin-left: 6px">{{ row.currentIssueTime }}</span>
                </template>
              </el-table-column>
              <el-table-column label="启用" width="80" align="center">
                <template slot-scope="{row}">
                  <el-switch :value="row.enabled === 1" :disabled="togglingId === row.id"
                             @change="value => toggleEnabled(row, value)"></el-switch>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="130" align="center">
                <template slot-scope="{row}">
                  <el-button type="text" @click="openEdit(row)">编辑</el-button>
                  <el-button type="text" style="color: #F56C6C" @click="removeRule(row)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>

        <el-tab-pane label="发放记录" name="issues">
          <div class="flex align-center" style="margin: 0 16px 10px">
            <el-date-picker v-model="issuePeriod" type="month" value-format="yyyy-MM"
                            placeholder="全部月份" clearable @change="searchIssues"></el-date-picker>
            <el-button icon="el-icon-refresh" size="small" style="margin-left: 10px" @click="loadIssues">刷新</el-button>
          </div>
          <div class="margin-lr-16">
            <el-table :data="issueList" v-loading="issueLoading" border>
              <el-table-column label="月份" prop="period" width="80"></el-table-column>
              <el-table-column label="手机号" prop="phone" width="130"></el-table-column>
              <el-table-column label="张数" prop="couponNumber" width="70" align="center"></el-table-column>
              <el-table-column label="单券价值（元）" width="120" align="right">
                <template slot-scope="{row}">{{ money(row.couponAmount) }}</template>
              </el-table-column>
              <el-table-column label="有效期" width="200">
                <template slot-scope="{row}">{{ row.startTime }} 至 {{ row.endTime }}</template>
              </el-table-column>
              <el-table-column label="状态" width="80" align="center">
                <template slot-scope="{row}">
                  <el-tag v-if="row.state === 1" type="success" size="mini">成功</el-tag>
                  <el-tag v-else type="danger" size="mini">失败</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="失败原因" prop="errorMessage" show-overflow-tooltip></el-table-column>
              <el-table-column label="时间" width="160">
                <template slot-scope="{row}">{{ row.updateTime || row.createTime }}</template>
              </el-table-column>
            </el-table>
            <div class="flex justify-end" style="margin-top: 10px">
              <el-pagination background layout="total, prev, pager, next" :page-size="issueQuery.size"
                             :current-page.sync="issueQuery.page" :total="issueTotal"
                             @current-change="loadIssues"></el-pagination>
            </div>
          </div>
        </el-tab-pane>
      </el-tabs>

      <el-dialog :title="form.id ? '编辑规则' : '新增规则'" :visible.sync="editVisible" width="500px"
                 append-to-body :close-on-click-modal="false">
        <el-form :model="form" ref="refEditForm" label-width="120px" label-position="left" class="margin-lr-16">
          <el-form-item label="客户手机号" prop="phone"
                        :rules="[
                          {required: true, message: '请输入客户手机号', trigger: ['blur', 'change']},
                          {pattern: /^1[3-9]\d{9}$/, message: '请输入11位中国大陆手机号', trigger: ['blur', 'change']}
                        ]">
            <el-input v-model.trim="form.phone" maxlength="11" placeholder="手机号 PhoneNumber"
                      @input="handlePhoneInput"></el-input>
          </el-form-item>
          <el-form-item label="每月发放张数" prop="couponNumber"
                        :rules="{required: true, message: '请输入每月发放张数', trigger: ['blur', 'change']}">
            <el-input-number v-model="form.couponNumber" :min="1" :max="10000" :precision="0"
                             controls-position="right" style="width: 100%"></el-input-number>
          </el-form-item>
          <el-form-item label="单券价值（元）" prop="couponAmount">
            <el-input-number v-model="form.couponAmount" :min="0" :max="99999999.99" :precision="2"
                             controls-position="right" style="width: 100%"></el-input-number>
            <div class="el-upload__tip">
              使用后台送券模板（同「送券申请」），每人每月总价值 = 张数 × 单券价值；不代表现金收款。
            </div>
          </el-form-item>
          <el-form-item label="启用">
            <el-switch v-model="form.enabled" :active-value="1" :inactive-value="0"></el-switch>
            <span class="el-upload__tip" style="display: inline; margin-left: 8px">停用后不再自动发放，历史记录保留。</span>
          </el-form-item>
        </el-form>
        <span slot="footer">
          <el-button @click="editVisible = false">取 消</el-button>
          <el-button type="primary" :loading="saving" @click="submitForm">保 存</el-button>
        </span>
      </el-dialog>
    </el-dialog>
  </div>
</template>

<script>
import giftCouponMonthlyApi from "@/api/order/giftCouponMonthly";

export default {
  name: 'MonthlyGiftCouponForm',
  data() {
    return {
      dialogVisible: false,
      activeTab: 'rules',
      loading: false,
      ruleList: [],
      editVisible: false,
      saving: false,
      togglingId: null,
      running: false,
      form: this.emptyForm(),
      issueLoading: false,
      issueList: [],
      issueTotal: 0,
      issuePeriod: '',
      issueQuery: {page: 1, size: 10}
    }
  },
  computed: {
    currentPeriod() {
      const now = new Date()
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    }
  },
  watch: {
    activeTab(value) {
      if (value === 'issues') {
        this.searchIssues()
      }
    }
  },
  methods: {
    emptyForm() {
      return {id: null, phone: '', couponNumber: 1, couponAmount: 0, enabled: 1}
    },
    open() {
      this.dialogVisible = true
      this.activeTab = 'rules'
      this.loadRules()
    },
    handleClose() {
      this.dialogVisible = false
      this.editVisible = false
    },
    handlePhoneInput(value) {
      this.form.phone = (value || '').replace(/\D/g, '').slice(0, 11)
    },
    money(value) {
      return Number(value || 0).toFixed(2)
    },
    async loadRules() {
      this.loading = true
      try {
        const res = await giftCouponMonthlyApi.rules()
        this.ruleList = res.data || []
      } finally {
        this.loading = false
      }
    },
    openAdd() {
      this.form = this.emptyForm()
      this.editVisible = true
      this.$nextTick(() => this.$refs.refEditForm && this.$refs.refEditForm.clearValidate())
    },
    openEdit(row) {
      this.form = {
        id: row.id,
        phone: row.phone,
        couponNumber: row.couponNumber,
        couponAmount: Number(row.couponAmount || 0),
        enabled: row.enabled
      }
      this.editVisible = true
      this.$nextTick(() => this.$refs.refEditForm && this.$refs.refEditForm.clearValidate())
    },
    async submitForm() {
      const valid = await this.$refs.refEditForm.validate().catch(() => false)
      if (!valid) return
      this.saving = true
      try {
        const payload = {
          phone: this.form.phone,
          couponNumber: this.form.couponNumber,
          couponAmount: this.form.couponAmount,
          enabled: this.form.enabled
        }
        if (this.form.id) {
          await giftCouponMonthlyApi.update(this.form.id, payload)
        } else {
          await giftCouponMonthlyApi.add(payload)
        }
        this.$message.success('保存成功；本月尚未发放的会在下一个整点自动补发，也可点「立即发放本月」')
        this.editVisible = false
        await this.loadRules()
      } finally {
        this.saving = false
      }
    },
    async toggleEnabled(row, value) {
      this.togglingId = row.id
      try {
        await giftCouponMonthlyApi.update(row.id, {enabled: value ? 1 : 0})
        row.enabled = value ? 1 : 0
        this.$message.success(value ? '已启用' : '已停用')
      } finally {
        this.togglingId = null
      }
    },
    async removeRule(row) {
      try {
        await this.notifyConfirm(`删除 ${row.phone} 的月度赠券规则？历史发放记录会保留。`)
      } catch (e) {
        return
      }
      await giftCouponMonthlyApi.remove(row.id)
      this.$message.success('已删除')
      await this.loadRules()
    },
    async runNow() {
      try {
        await this.notifyConfirm('立即补发本月尚未成功发放的规则？已发放成功的不会重复。')
      } catch (e) {
        return
      }
      this.running = true
      try {
        const res = await giftCouponMonthlyApi.run()
        const data = res.data || {}
        if (data.failed > 0) {
          const detail = (data.failures || []).map(item => `${item.phone} ${item.error}`).join('；')
          this.$message.warning(`成功 ${data.issued || 0} 人，跳过 ${data.skipped || 0} 人，失败 ${data.failed} 人${detail ? '：' + detail : ''}`)
        } else {
          this.$message.success(`成功 ${data.issued || 0} 人，跳过 ${data.skipped || 0} 人`)
        }
        await this.loadRules()
        if (this.activeTab === 'issues') {
          this.loadIssues()
        }
      } finally {
        this.running = false
      }
    },
    searchIssues() {
      this.issueQuery.page = 1
      this.loadIssues()
    },
    async loadIssues() {
      this.issueLoading = true
      try {
        const res = await giftCouponMonthlyApi.issues({
          period: this.issuePeriod,
          page: this.issueQuery.page,
          size: this.issueQuery.size
        })
        const data = res.data || {}
        this.issueList = data.list || []
        this.issueTotal = data.total || 0
      } finally {
        this.issueLoading = false
      }
    }
  }
}
</script>

<style rel="stylesheet/less" lang="less" scoped>
.MonthlyGiftCouponForm {
  ::v-deep .el-dialog__body {
    padding-top: 0 !important;
  }
}
</style>