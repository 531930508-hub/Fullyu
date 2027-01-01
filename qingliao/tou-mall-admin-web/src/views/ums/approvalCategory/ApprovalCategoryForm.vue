<template>
  <div class="ApprovalCategoryForm">
    <el-dialog
      :title="form.id ? '配置审批流程':'新增审批流程'"
      :visible.sync="dialogVisible"
      width="min(760px, calc(100vw - 32px))"
      :before-close="handleClose">
      <el-form :model="form" ref="refForm" label-width="90px" label-position="top" class="form-body">
        <el-form-item label="审批类型">
          <el-select v-model="form.code" placeholder="请选择审批类型" @change="changeCode" :disabled="!!form.id">
            <el-option
              v-for="item in constant.approvalCategory"
              :key="item.value"
              :label="item.label"
              :value="item.value">
            </el-option>
          </el-select>
        </el-form-item>

        <div class="section-title">
          审批流程
          <span class="section-tip">按节点顺序依次流转；节点内可混合“指定人员”和“按身份”，身份会解析为本店或全部门店当前在职人员。节点可设置生效条件（如请假是否当天、退款金额），提交时先过滤不满足条件的节点。</span>
        </div>

        <flow-node-card v-for="(node, index) in form.nodes"
                        :key="index"
                        :node="node"
                        :index="index"
                        :total="form.nodes.length"
                        :identity-options="identityOptions"
                        :condition-fields="conditionFields"
                        @move-up="moveNode(index, -1)"
                        @move-down="moveNode(index, 1)"
                        @remove="removeNode(index)"></flow-node-card>

        <el-button type="primary" plain icon="el-icon-plus" class="add-node" @click="addNode">添加审批节点</el-button>

        <el-form-item label="抄送人（可选）" class="cc-item">
          <el-select v-model="form.ccIdList" multiple filterable placeholder="审批结束后抄送，可多选" style="width: 100%">
            <el-option v-for="item in adminUserList"
                       :key="item.id"
                       :label="adminLabel(item)"
                       :value="item.id"></el-option>
          </el-select>
        </el-form-item>
      </el-form>
      <span slot="footer" class="dialog-footer">
        <el-button @click="handleClose">取 消</el-button>
        <el-button type="primary" :loading="submitting" @click="onSubmit">确 定</el-button>
      </span>
    </el-dialog>
  </div>
</template>

<script>
import {mapGetters} from 'vuex'
import FlowNodeCard from '@/views/ums/approvalCategory/FlowNodeCard'
import approvalCategoryApi from '@/api/shop/approvalCategory'
import massagistApi from '@/api/massagist'

const FALLBACK_IDENTITIES = [
  {value: 'SHOP_MANAGER', label: '店长'},
  {value: 'TRAINER', label: '内训师'},
]

// 各审批类别可配置的节点生效条件字段（与服务端 ApprovalNodeConditions 白名单一致）
const CONDITION_FIELDS = {
  askForLeave: [
    {value: 'leave.sameDay', label: '请假日期含今天', type: 'BOOL'},
    {value: 'requester.shopManager', label: '申请人本人是本店店长', type: 'BOOL'},
  ],
  refund: [
    {value: 'refund.amount', label: '退款金额（元）', type: 'NUMBER'},
  ],
}

const NUMBER_OPS = ['eq', 'gt', 'gte', 'lt', 'lte']

export default {
  name: 'ApprovalCategoryForm',
  components: {FlowNodeCard},
  data() {
    return {
      form: {
        nodes: [],
        ccIdList: [],
      },
      identityOptions: FALLBACK_IDENTITIES.slice(),
      dialogVisible: false,
      submitting: false,
    }
  },
  computed: {
    ...mapGetters(['adminUserList']),
    conditionFields() {
      return CONDITION_FIELDS[this.form.code] || []
    }
  },
  created() {
    this.$store.dispatch('setAdminUserList')
    this.loadIdentityOptions()
  },
  methods: {
    async loadIdentityOptions() {
      try {
        let res = await massagistApi.identityOptions()
        if (res.data && res.data.length) this.identityOptions = res.data
      } catch (e) {
        // 接口异常时使用内置身份，不影响配置
      }
    },
    open(form = {}) {
      this.form = {shopId: null, ...form}
      this.$set(this.form, 'ccIdList', this.parseIds(form.ccIds))
      this.$set(this.form, 'nodes', this.buildNodes(form))
      this.dialogVisible = true
    },
    parseIds(json) {
      if (!json) return []
      try {
        const ids = JSON.parse(json)
        return Array.isArray(ids) ? ids : []
      } catch (e) {
        return []
      }
    },
    // 昵称（账号）：账号一般是登录手机号，抄送人选人多时也能按姓名/手机号搜到
    adminLabel(item) {
      if (!item) return ''
      if (item.nickName && item.username) return `${item.nickName}（${item.username}）`
      return item.nickName || item.username || `id=${item.id}`
    },
    /**
     * 已有流程节点直接编辑；旧版按“级”配置的审批人转换成同名节点，保存后即迁移为新流程。
     * 新建请假配置按原请假规则预置两条带条件的节点：提前仅店长；当天/店长本人 → 店长 → 总部CEO。
     */
    buildNodes(form) {
      if (Array.isArray(form.nodes) && form.nodes.length) {
        return form.nodes.map((node, index) => ({
          nodeName: node.nodeName || `审批节点${index + 1}`,
          approveMode: node.approveMode === 'ALL' ? 'ALL' : 'ANY',
          targets: (node.targets || []).map(target => this.normalizeTarget(target)),
          condition: this.parseCondition(node),
        }))
      }
      // 请假没配节点时，旧版 approvalIds 本来就不参与（后端按内置规则流转），不能改成无条件节点
      if (form.code === 'askForLeave') return this.leaveTemplateNodes(form.secondApproverAdminId || null)
      const legacyApprovers = this.parseIds(form.approvalIds)
      if (legacyApprovers.length) {
        return legacyApprovers.map((adminId, index) => ({
          nodeName: `审批节点${index + 1}`,
          approveMode: 'ANY',
          targets: [{type: 'USER', adminId}],
          condition: {logic: 'ALL', items: []},
        }))
      }
      return [this.emptyNode(0)]
    },
    leaveTemplateNodes(ceoId) {
      return [
        {
          nodeName: '店长审批',
          approveMode: 'ANY',
          targets: [{type: 'IDENTITY', code: 'SHOP_MANAGER', scope: 'SHOP'}],
          condition: {logic: 'ALL', items: [{field: 'requester.shopManager', op: 'eq', value: false}]},
        },
        {
          nodeName: '总部CEO审批',
          approveMode: 'ANY',
          targets: [{type: 'USER', adminId: ceoId}],
          condition: {
            logic: 'OR',
            items: [
              {field: 'leave.sameDay', op: 'eq', value: true},
              {field: 'requester.shopManager', op: 'eq', value: true},
            ],
          },
        },
      ]
    },
    normalizeCondition(condition) {
      if (!condition || !Array.isArray(condition.items)) return {logic: 'ALL', items: []}
      return {
        logic: condition.logic === 'OR' ? 'OR' : 'ALL',
        items: condition.items
          .filter(item => item && item.field)
          .map(item => ({field: item.field, op: item.op || 'eq', value: item.value})),
      }
    },
    parseCondition(node) {
      if (node && node.condition) return this.normalizeCondition(node.condition)
      if (node && node.conditionJson) {
        try {
          return this.normalizeCondition(JSON.parse(node.conditionJson))
        } catch (e) {
          // 配置串损坏时按无条件展示，保存后由服务端校验拦截或修复
        }
      }
      return {logic: 'ALL', items: []}
    },
    normalizeTarget(target) {
      if (target && target.type === 'IDENTITY') {
        return {type: 'IDENTITY', code: target.code || null, scope: target.scope === 'ALL' ? 'ALL' : 'SHOP'}
      }
      return {type: 'USER', adminId: target ? target.adminId : null}
    },
    emptyNode(index) {
      const first = this.identityOptions[0]
      return {
        nodeName: `审批节点${index + 1}`,
        approveMode: 'ANY',
        targets: [{type: 'IDENTITY', code: first ? first.value : 'SHOP_MANAGER', scope: 'SHOP'}],
        condition: {logic: 'ALL', items: []},
      }
    },
    addNode() {
      this.form.nodes.push(this.emptyNode(this.form.nodes.length))
    },
    removeNode(index) {
      this.form.nodes.splice(index, 1)
    },
    moveNode(index, offset) {
      const target = index + offset
      if (target < 0 || target >= this.form.nodes.length) return
      const nodes = this.form.nodes
      const temp = nodes[target]
      this.$set(nodes, target, nodes[index])
      this.$set(nodes, index, temp)
    },
    handleClose() {
      this.dialogVisible = false
      this.form = {nodes: [], ccIdList: []}
    },
    changeCode(code) {
      let findIndex = this.constant.approvalCategory.findIndex(e => e.value == code)
      if (findIndex < 0) return
      const previous = this.form.code
      this.$set(this.form, 'code', this.constant.approvalCategory[findIndex].value)
      this.$set(this.form, 'title', this.constant.approvalCategory[findIndex].label)
      // 新建且还没动过节点时，切到请假按原请假规则预置节点
      if (code === 'askForLeave' && previous !== 'askForLeave' && !this.form.id
        && this.isUntouchedSingleNode()) {
        this.$set(this.form, 'nodes', this.leaveTemplateNodes(null))
      }
    },
    isUntouchedSingleNode() {
      const nodes = this.form.nodes || []
      if (nodes.length !== 1) return false
      const node = nodes[0]
      const items = node && node.condition && Array.isArray(node.condition.items) ? node.condition.items : []
      return items.length === 0 && node.targets && node.targets.length === 1
        && node.targets[0].type === 'IDENTITY' && node.targets[0].code === 'SHOP_MANAGER'
    },
    validateNodes() {
      if (!this.form.nodes.length) return '请至少配置一个审批节点'
      for (let i = 0; i < this.form.nodes.length; i++) {
        const node = this.form.nodes[i]
        const label = node.nodeName || `节点${i + 1}`
        if (!node.targets || !node.targets.length) return `${label}：请至少添加一位审批人或一个身份`
        for (const target of node.targets) {
          if (target.type === 'IDENTITY') {
            if (!target.code) return `${label}：请选择身份`
            if (!target.scope) return `${label}：请选择身份范围`
          } else if (!target.adminId) {
            return `${label}：请选择审批人`
          }
        }
        const conditionError = this.validateCondition(node, label)
        if (conditionError) return conditionError
      }
      return null
    },
    validateCondition(node, label) {
      const items = node && node.condition && Array.isArray(node.condition.items) ? node.condition.items : []
      if (!items.length) return null
      const fields = this.conditionFields
      if (!fields.length) return `${label}：该审批类型不支持配置生效条件`
      for (const item of items) {
        const def = fields.find(opt => opt.value === item.field)
        if (!def) return `${label}：生效条件字段无效，请重新选择`
        if (def.type === 'BOOL') {
          if (item.op !== 'eq') return `${label}：是/否类生效条件只支持等于判断`
          if (typeof item.value !== 'boolean') return `${label}：请选择生效条件为“是”或“否”`
        } else {
          if (!NUMBER_OPS.includes(item.op)) return `${label}：生效条件比较方式无效`
          if (typeof item.value !== 'number' || Number.isNaN(item.value)) {
            return `${label}：生效条件请填写数字金额`
          }
        }
      }
      return null
    },
    conditionPayload(node) {
      const items = node && node.condition && Array.isArray(node.condition.items) ? node.condition.items : []
      if (!items.length) return null
      return {
        logic: node.condition.logic === 'OR' ? 'OR' : 'ALL',
        items: items.map(item => ({field: item.field, op: item.op, value: item.value})),
      }
    },
    async onSubmit() {
      if (this.submitting) return
      const message = this.validateNodes()
      if (message) {
        this.$message.warning(message)
        return
      }
      this.submitting = true
      let loadingShown = false
      try {
        const request = {
          id: this.form.id,
          code: this.form.code,
          title: this.form.title,
          shopId: this.form.shopId,
          processingTime: this.form.processingTime,
          ccIdList: this.form.ccIdList || [],
          nodes: this.form.nodes.map((node, index) => ({
            nodeName: (node.nodeName || '').trim() || `审批节点${index + 1}`,
            approveMode: node.approveMode === 'ALL' ? 'ALL' : 'ANY',
            targets: node.targets.map(target => target.type === 'IDENTITY'
              ? {type: 'IDENTITY', code: target.code, scope: target.scope}
              : {type: 'USER', adminId: target.adminId}),
            condition: this.conditionPayload(node),
          })),
        }
        this.showFullLoading()
        loadingShown = true
        if (request.id) await approvalCategoryApi.update(request)
        else await approvalCategoryApi.add(request)
        this.handleClose()
        this.$notify.success('操作成功')
        this.$emit('submit-success')
      } finally {
        if (loadingShown) this.hideFullLoading()
        this.submitting = false
      }
    }
  }
}
</script>

<style rel="stylesheet/less" lang="less" scoped>
.ApprovalCategoryForm {
  .form-body {
    max-height: 62vh;
    overflow-y: auto;
    padding-right: 6px;
  }

  .section-title {
    font-size: 14px;
    font-weight: 600;
    color: #303133;
    margin: 4px 0 12px;
    line-height: 1.7;
  }

  .section-tip {
    display: block;
    font-size: 12px;
    font-weight: 400;
    color: #909399;
    letter-spacing: 0.05em;
  }

  .field-tip {
    display: block;
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.6;
    color: #909399;
  }

  .add-node {
    margin-bottom: 18px;
  }

  .cc-item {
    margin-top: 4px;
  }
}
</style>
