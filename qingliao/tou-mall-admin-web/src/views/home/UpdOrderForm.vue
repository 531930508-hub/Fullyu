<template>
  <el-dialog
    :title="'修改订单'"
    :close-on-click-modal="false"
    :visible.sync="dialogVisible"
    width="700px"
    append-to-body
    :before-close="handleClose">
    <div v-loading="loading" class="UpdOrderForm">
      <el-alert v-if="saveNotice" :title="saveNotice.message" :type="saveNotice.type" :closable="false" show-icon/>
      <el-button v-if="unresolvedEdit && saveNotice && saveNotice.type === 'warning'"
                 :loading="checkingResult" @click="verifyEditResult">核实结果（不重复提交）</el-button>
      <el-alert v-if="originalDetails.some(detail => !isEditableDetail(detail))"
                title="已到店、已完成或已取消的明细保持原样，仅修改未到店明细。" type="info" :closable="false"/>
      <el-form :model="form" ref="refForm" :disabled="loading || !!unresolvedEdit"
               label-width="100px" label-position="left" class="margin-lr-16">
        <el-form-item label="到店日期" prop="date"
                      :rules="[{required: true, message: `请选择到店日期`, trigger: ['blur', 'change']}]">
          <el-date-picker
            v-model="form.date"
            align="right" style="width: 100%"
            type="date" :clearable="false"
            placeholder="到店日期" @change="clearTime"
            :picker-options="pickerOptions"
            value-format="yyyy-MM-dd">
          </el-date-picker>
          <!-- 早鸟价单只能改到原预约日期及之后，改早就得取消后重新下单 -->
          <div v-if="earlyBirdDate" class="early-bird-hint">
            此单已享大会员早鸟价（原预约日期 {{ earlyBirdDate }}），只能改到该日期及之后
          </div>
          <el-radio-group v-model="form.date" size="mini" @change="clearTime" class="time">
            <el-radio-button v-for="(item,index) in dateToBeSelected || []"
                             :key="index" :label="item.value"
                             :disabled="isEarlyBirdDateDisabled(item.value)">
              {{ item.label }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="到店时间" prop="time"
                      :rules="[{required: true, message: `请选择到店时间`, trigger: ['blur', 'change']}]">
          <el-time-select
            placeholder="到店时间" @change="fetchMassagistAndBedNew" style="width: 100%"
            v-model="form.time" format="HH:mm" value-format="HH:mm" :clearable="false"
            :picker-options="{ start: clockInTime,step: '00:15',end: clockOutTime}">
          </el-time-select>
          <el-radio-group v-model="form.time" size="mini" @change="fetchMassagistAndBedNew" class="time m-t-10">
            <el-radio-button v-for="(item,index) in  timeList|| []" :disabled="item.state==0"
                             :key="index" :label="item.time" style="border-left: 1px">
              {{ item.time }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="疗愈师" prop="massagistIdList">
          <el-checkbox-group class="group" :max="form.personCount" v-model="form.massagistIdList">
            <el-checkbox-button v-for="massagist in resourceOptions('massagistId', massagistList)"
                                :label="massagist.id" :key="massagist.id" :disabled="massagist.disabled">
              <img v-if="massagist.fixed ==1" src="@/assets/images/specify-type-icon.png" height="10"
                   style="margin-right: 2px" width="10"/>
              <img v-else-if="massagist.fixed ==2" src="@/assets/images/not-update-sort.png" height="10"
                   style="margin-right: 2px" width="10"/>
              {{ massagist.name }}
            </el-checkbox-button>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="座位" prop="bedIdList">
          <el-checkbox-group class="group" :max="form.personCount" v-model="form.bedIdList">
            <el-checkbox-button v-for="bed in resourceOptions('bedId', bedList)"
                                :label="bed.id" :key="bed.id" :disabled="bed.disabled">
              {{ bed.name }}
            </el-checkbox-button>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item v-if="form.state == 0" label="支付方式" prop="payType">
          <el-radio-group v-model="form.payType" size="mini" class="time m-t-10">
            <el-radio-button v-for="item in constant.orderPayType.filter(s=>s.value != 2)"
                             :key="item.value" :label="item.value">
              {{ item.label }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <div slot="footer" class="dialog-footer" style="float: right">
        <el-button @click="handleClose" :disabled="loading || !!unresolvedEdit" class="btn-B m-r-10">取 消</el-button>
        <el-button type="primary" @click="onSubmit" :loading="loading" :disabled="!!unresolvedEdit" class="btn-A">{{ loading ? '保存中' : '确 定' }}</el-button>
      </div>
    </div>
  </el-dialog>
</template>

<script>
import {mapGetters} from 'vuex'
import dateUtil from "@/utils/dateUtil"
import orderApi from "@/api/order/order"

export default {
  name: 'UpdOrderForm',
  components: {},
  props: {},
  data() {
    return {
      form: {},
      dialogVisible: false,
      projectType: '',//1是湿区，2是干区
      projectId: '',
      projectTypeDurationMinutesMap: {
        1: [15, 45, 60, 90],
        2: [30, 60, 90],
      },
      dateToBeSelected: [],
      timeList: [],
      massagistList: [],
      specifyTypevalue:0,
      isUpdateSortvalue:true,
      bedList: [],
      clockInTime: '',
      clockOutTime: '',
      //早鸟价（年卡提前价）单的原预约日期：非空表示这张单不能改到比它更早的日期
      earlyBirdDate: '',
      loading: false,
      originalDetails: [],
      unresolvedEdit: null,
      checkingResult: false,
      saveNotice: null,
    }
  },
  computed: {
    ...mapGetters(['productList', 'shopList', 'shopId']),
    pickerOptions() {
      const earlyBirdDate = this.earlyBirdDate
      return {
        disabledDate(time) {
          if (time.getTime() < Date.now() - 24 * 60 * 60 * 1000) {
            return true;
          }
          //早鸟价单：原预约日期之前的日期一律置灰，避免提交后被后端拦下
          if (earlyBirdDate) {
            return time < new Date(earlyBirdDate + ' 00:00:00');
          }
          return false;
        },
      }
    }
  },
  created() {
    this.$store.dispatch("setProductList")
    this.$store.dispatch("setShopList")
  },
  methods: {
    async open(orderId) {
      if (this.loading || this.unresolvedEdit) return
      this.saveNotice = null
      this.originalDetails = []
      this.dialogVisible = true
      this.loading = true
      try {
        let res = await orderApi.info(orderId);
        if (res.data) {
          this.originalDetails = JSON.parse(JSON.stringify(res.data.orderDetailList)).sort((a, b) => a.id - b.id)
          let productId = res.data.productId
          let startTime = res.data.startTime
          let date = dateUtil.format(startTime, "YYYY-MM-DD")
          let time = dateUtil.format(startTime, "HH:mm")
          let shopId = res.data.shopId
          let personCount = res.data.orderDetailList.length
          let massagistIdList = res.data.orderDetailList.filter(t=>t.massagistId!=null).map(e =>e.massagistId)
          console.log(massagistIdList);
          let bedIdList = res.data.orderDetailList.map(e => e.bedId)
          let durationMinutes = res.data.duration
          let payType = res.data.payType
          let state = res.data.state
          //priceSource=1 表示落单时用的年卡提前价（大会员早鸟价）；优先用落单时锁下的原预约日期，老单退回当前日期
          this.earlyBirdDate = res.data.priceSource == 1 ? (res.data.advanceDate || date) : ''
          this.form = {
            orderId,
            productId,
            startTime,
            shopId,
            personCount,
            massagistIdList,
            bedIdList,
            durationMinutes,
            date,
            time,
            payType,
            state
          }
          const {projectId, specifyType, massagistId, isUpdateSort} = res.data.orderDetailList[0]
          console.log(res.data.orderDetailList[0])
          this.projectId = projectId
          this.specifyTypevalue=specifyType
          this.isUpdateSortvalue=isUpdateSort
          await this.initDateToBeSelected()
          await this.fetchTimeList()
          if (specifyType == 1) {
            await this.fetchMassagistAndBed(massagistId, 1)
          } else if (!isUpdateSort) {
            await this.fetchMassagistAndBed(massagistId, 2)
          } else {
            await this.fetchMassagistAndBed()
          }
          let item = this.shopList.find(e => e.id == shopId)
          if (item) {
            this.clockInTime = item.clockInTime
            this.clockOutTime = item.clockOutTime
          } else {
            this.clockInTime = '08:30'
            this.clockOutTime = '22:30'
          }
          this.form.massagistIdList = massagistIdList
          this.form.bedIdList = bedIdList
        }
      } finally {
        this.loading = false
      }
    },
    handleClose() {
      if (this.loading || this.unresolvedEdit) return
      this.dialogVisible = false
      this.originalDetails = []
      this.saveNotice = null
      this.massagistList = []
      this.bedList = []
      this.timeList = []
      this.dateToBeSelected = []
      this.earlyBirdDate = ''
      this.form = {}
    },
    async initDateToBeSelected() {
      let res = await orderApi.bookingDates(null, this.shopId)
      this.dateToBeSelected = res.data || []
    },
    async onSubmit() {
      if (this.loading || this.unresolvedEdit) return
      this.loading = true
      let submitted = false
      try {
        if (!await this.$refs.refForm.validate().catch(() => false)) return
        if (this.form.massagistIdList.length > this.form.personCount || this.form.bedIdList.length > this.form.personCount) {
          throw new Error('选择的疗愈师或座位数量不能超过订单人数')
        }
        if (this.earlyBirdDate && this.form.date < this.earlyBirdDate) {
          throw new Error('本单已享大会员早鸟价，只能改到原预约日期 ' + this.earlyBirdDate + ' 及之后；如需改早，请取消后重新下单。')
        }
        const startTime = this.form.date + ' ' + this.form.time + ':00'
        if (this.form.personCount > 1) {
          await this.notifyConfirm('仅修改未到店、未完成的明细；已到店、已完成或已取消的明细保持原样。确定修改吗？')
        }
        const bedIdList = this.mapSelectedResources('bedId', this.form.bedIdList, true)
        const massagistIdList = this.mapSelectedResources('massagistId', this.form.massagistIdList, false)
        const data = {...this.form, startTime, bedIdList, massagistIdList}
        delete data.date
        delete data.time
        const expected = this.originalDetails.map((detail, index) => this.isEditableDetail(detail)
          ? {...detail, bedId: bedIdList[index] == null ? detail.bedId : bedIdList[index],
            massagistId: massagistIdList[index], startTime} : {...detail})
        this.unresolvedEdit = {expected, orderId: data.orderId, payType: data.payType, acknowledged: false}
        this.saveNotice = {type: 'info', message: '正在保存，请勿重复提交…'}
        submitted = true
        await orderApi.updateOrder(data)
        this.unresolvedEdit.acknowledged = true
        await this.verifyEditResult()
      } catch (error) {
        if (error !== 'cancel' && error !== 'close') {
          if (submitted && !error.serverRejected) {
            await this.verifyEditResult()
          } else {
            this.unresolvedEdit = null
            this.saveNotice = {type: 'error', message: (error.message || '修改未完成') + '；本次未保存，已保留表单，请调整后重试。'}
            await this.$alert(this.saveNotice.message, '修改未完成', {type: 'error', closeOnClickModal: false}).catch(() => {})
          }
        }
      } finally {
        this.loading = false
      }
    },
    isEditableDetail(detail) {
      return Number(detail.state) === 0 && !detail.finishTime
    },
    resourceOptions(field, available) {
      const selected = field === 'bedId' ? this.form.bedIdList : this.form.massagistIdList
      const options = available.map(item => ({...item}))
      for (const detail of this.originalDetails) {
        const id = detail[field]
        if (id == null || !(selected || []).some(value => String(value) === String(id))) continue
        if (!options.some(item => String(item.id) === String(id))) {
          const name = field === 'bedId' ? detail.bedName : detail.massagist && detail.massagist.name
          options.push({id, name: (name || id) + '（原选择，保存时校验）'})
        }
      }
      return options.map(item => ({...item, disabled: this.originalDetails.some(detail =>
        !this.isEditableDetail(detail) && String(detail[field]) === String(item.id))}))
    },
    mapSelectedResources(field, selected, keepEmpty) {
      const contains = id => selected.some(value => String(value) === String(id))
      const remaining = selected.filter(id => !this.originalDetails.some(detail => String(detail[field]) === String(id)))
      return this.originalDetails.map(detail => {
        if (!this.isEditableDetail(detail) || contains(detail[field])) return detail[field] == null ? null : detail[field]
        if (remaining.length) return remaining.shift()
        return keepEmpty ? detail[field] : null
      })
    },
    async verifyEditResult() {
      if (!this.unresolvedEdit || this.checkingResult) return
      this.checkingResult = true
      const operation = this.unresolvedEdit
      try {
        const actual = (await orderApi.info(operation.orderId, true)).data
        const matches = actual && String(actual.payType) === String(operation.payType)
          && operation.expected.every(expected => {
            const detail = (actual.orderDetailList || []).find(item => String(item.id) === String(expected.id))
            return detail && ['bedId', 'massagistId', 'projectId', 'duration'].every(key =>
              String(detail[key] == null ? '' : detail[key]) === String(expected[key] == null ? '' : expected[key]))
              && dateUtil.format(detail.startTime, 'YYYY-MM-DD HH:mm:ss') === dateUtil.format(expected.startTime, 'YYYY-MM-DD HH:mm:ss')
          })
        if (!matches && !operation.acknowledged) throw new Error('结果尚未确认')
        if (!actual) throw new Error('订单查询不完整')
        this.unresolvedEdit = null
        if (matches) {
          this.notifySuccess('修改成功，已核对保存后的疗愈师、座位和时间')
        } else {
          this.saveNotice = {type: 'error', message: '保存结果与所选内容不一致，不能视为修改成功。请重新打开订单核对实际疗愈师、座位和时间后再操作。'}
          await this.$alert(this.saveNotice.message, '保存结果不一致', {type: 'error', closeOnClickModal: false}).catch(() => {})
        }
        this.loading = false
        this.handleClose()
        this.$emit('submit-success')
      } catch (error) {
        this.saveNotice = {type: 'warning', message: '结果待核实：暂时无法确认是否保存，请勿重复提交。恢复网络后点击“核实结果”，不会再次改单。'}
      } finally {
        this.checkingResult = false
      }
    },
    //早鸟价单的快捷日期里，早于原预约日期的按钮直接置灰
    isEarlyBirdDateDisabled(value) {
      return !!this.earlyBirdDate && !!value && value < this.earlyBirdDate
    },
    async clearTime() {
      if (this.form.time) await this.fetchMassagistAndBedNew()
      await this.fetchTimeList()
    },
    async fetchMassagistAndBed(massagistId, type) {
      await this.fetchMassagistList(massagistId, type)
      await this.fetchBedList()
    },
    async fetchMassagistAndBedNew() {
      const detail = this.originalDetails[0] || {}
      const type = this.specifyTypevalue == 1 ? 1 : (!this.isUpdateSortvalue ? 2 : 0)
      await this.fetchMassagistAndBed(detail.massagistId, type)
    },
    availabilityKey() {
      return JSON.stringify([this.form.orderId, this.form.date, this.form.time, this.form.shopId, this.projectId])
    },
    async fetchMassagistList(massagistId, type) {
      const key = this.availabilityKey()
      try {
        let res = await orderApi.massagistListNew(this.form.date + " " + this.form.time + ":00", this.form.personCount, this.form.durationMinutes, this.form.shopId,this.projectId)
        if (key !== this.availabilityKey()) return
        this.massagistList = res.data || []
        // 如果指定了疗愈师
        if (massagistId) {
          this.massagistList.forEach(v => {
            // 指定疗愈师的，做个标记
            if (massagistId == v.id) {
              this.$set(v, 'fixed', type)
            } else {
              this.$set(v, 'fixed', 0)
            }
          })
        }
      } catch (e) {
        if (key !== this.availabilityKey()) return
        this.massagistList = []
        this.saveNotice = {type: 'warning', message: '可用疗愈师加载失败，原选择未被清除。请重新选择时间刷新后再确认。'}
      }
    },
    async fetchBedList() {
      const key = this.availabilityKey()
      try {
        //带上 orderId：自己这张单/同客户加钟段占用床位时按同客户口径放宽整理期
        let res = await orderApi.bedList(this.form.date + " " + this.form.time + ":00", this.projectId, this.form.durationMinutes, this.form.shopId, this.form.orderId)
        if (key !== this.availabilityKey()) return
        this.bedList = res.data || []
      } catch (e) {
        if (key !== this.availabilityKey()) return
        this.bedList = []
        this.saveNotice = {type: 'warning', message: '可用座位加载失败，原选择未被清除。请重新选择时间刷新后再确认。'}
      }
    },
    async fetchTimeList() {
      const key = this.availabilityKey()
      try {
        let res = await orderApi.timeListEdit(this.form.date, this.form.personCount, this.projectId, this.form.durationMinutes, this.form.shopId,this.form.orderId)
        if (key === this.availabilityKey()) this.timeList = res.data || []
      } catch (e) {
        if (key !== this.availabilityKey()) return
        this.timeList = []
        this.saveNotice = {type: 'warning', message: '可用时间加载失败，请重新选择日期刷新后再确认。'}
      }
    }
  }
}
</script>

<style rel="stylesheet/less" lang="less" scoped>
.UpdOrderForm {
  padding-bottom: 20px;

  .early-bird-hint {
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.6;
    color: #b5641e;
  }

  .time /deep/ .el-radio-button:not(:first-child) .el-radio-button__inner {
    border-left: 1px solid #DCDFE6 !important;
  }

  .time /deep/ .el-radio-button__inner {
    border-radius: 6px;
    color: #49454f;
  }

  .time /deep/ .el-radio-button + .is-active:not(:first-child) .el-radio-button__inner {
    border-left: 1px solid #e8def8 !important;
  }

  .time /deep/ .el-radio-button__orig-radio:disabled + .el-radio-button__inner {
    color: #c0c4cc;
    cursor: not-allowed;
    background-image: none;
    background-color: #fff;
    border-color: #ebeef5;
    box-shadow: none;
  }

  .time /deep/ .el-radio-button .el-radio-button__inner {
    margin-right: 6px;
    margin-bottom: 6px;
  }

  .time /deep/ .el-radio-button__orig-radio:checked + .el-radio-button__inner {
    background-color: #e8def8;
    border-color: #e8def8;
    box-shadow: -1px 0 0 0 #e8def8;
    color: #4a4459;

    &::before {
      content: "";
      display: inline-block;
      width: 10px;
      position: relative;
      height: 6px;
      top: -2px;
      border-left: 2px solid #4a4459;
      border-bottom: 2px solid #4a4459;
      transform: rotate(-45deg);
      margin-right: 5px;
    }
  }

  .group {
    /deep/ .el-checkbox-button:not(:first-child) .el-checkbox-button__inner {
      border-left: 1px solid #DCDFE6 !important;
    }

    /deep/ .el-checkbox-button__inner {
      border-radius: 6px;
      color: #49454f;
      padding: 8px 15px;
      position: relative;
    }

    /deep/ .el-checkbox-button.is-checked:not(:first-child) .el-checkbox-button__inner {
      border-left: 1px solid #e8def8 !important;
    }

    /deep/ .el-checkbox-button.is-disabled .el-checkbox-button__inner {
      color: #c0c4cc;
      cursor: not-allowed;
      background-image: none;
      background-color: #fff;
      border-color: #ebeef5;
      box-shadow: none;
    }

    /deep/ .el-checkbox-button .el-checkbox-button__inner {
      margin-right: 6px;
      margin-bottom: 6px;
    }

    /deep/ .el-checkbox-button.is-checked .el-checkbox-button__inner {
      background-color: #e8def8;
      border-color: #e8def8;
      box-shadow: -1px 0 0 0 #e8def8;
      color: #4a4459;

      &::before {
        content: "";
        display: inline-block;
        width: 10px;
        position: relative;
        height: 6px;
        top: -2px;
        border-left: 2px solid #4a4459;
        border-bottom: 2px solid #4a4459;
        transform: rotate(-45deg);
        margin-right: 5px;
      }
    }

    /deep/ .el-checkbox-button .el-checkbox__input {
      display: none;
    }

    /deep/ .el-checkbox-button.is-checked .el-checkbox-button__inner {
      color: #4a4459 !important;
    }

    /deep/ .el-checkbox-button.is-focus .el-checkbox-button__inner {
      border-color: #DCDFE6;
    }
  }

  .btn-A {
    background-color: #6750a4;
    color: #FFFFFF;
    border: 1px solid #6750a4;
    border-radius: 16px;
    margin-left: 0;
    margin-bottom: 10px;
  }

  .btn-B {
    background-color: #FFFFFF;
    border: 1px solid #d7d3db;
    color: #54515a;
    border-radius: 16px;
    margin-left: 0;
    margin-bottom: 10px;
  }
}

</style>
