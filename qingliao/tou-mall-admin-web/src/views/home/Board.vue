<template>
  <div class="app-container" :style="{height:winHeight+'px'}">
    <div class="flex justify-between flex-wrap align-center" ref="refSearch" :inert="isDragging || pendingMove"
         style="margin-bottom: 24px;background-color: #FFFFFF;padding: 12px 24px;">
      <div class="flex align-center">
        <hamburger class="m-r-10" :toggleClick="toggleSideBar" :isActive="sidebar.opened"></hamburger>
        <el-radio-group class="group" v-model="searchForm.type" @change="updateData(true)" size="large">
          <el-radio-button :label="1">床位</el-radio-button>
          <el-radio-button :label="2">疗愈师</el-radio-button>
        </el-radio-group>
      </div>
      <div class="flex align-center flex-wrap">
        <shop-selector v-if="shopList && !isMassagist" v-model="searchForm.shopId" :clearable="false"
                       @change="changeShop" width="160px" select-class="shop-select"/>
        <!-- 疗愈师：默认就是当天排班所在门店，当天涉及多家门店时才可切换 -->
        <el-select v-else-if="isMassagist && therapistShops.length" v-model="searchForm.shopId"
                   class="shop-select" style="width:200px" :disabled="!therapistMultiShop"
                   @change="changeTherapistShop">
          <el-option v-for="s in therapistShops" :key="s.shopId" :label="s.label" :value="s.shopId"/>
        </el-select>
        <el-button v-show="showTodayBtn" :class="['today_btn', { 'not-today': !isToday }]" round @click="initDate">
          今天
        </el-button>
        <el-button v-show="showPrevAndNextDateBtn" class="next_btn" @click="prevDate" icon="el-icon-arrow-left" circle
                   size="medium"></el-button>
        <el-button v-show="showPrevAndNextDateBtn" class="next_btn" @click="nextDate" icon="el-icon-arrow-right" circle
                   size="medium"></el-button>
        <el-date-picker :style="showChangeDateBtn?{}:{'width':'0px'}" :editable="false"
                        :prefix-icon="'null'"
                        class="picker" ref="refPicker"
                        v-model="searchForm.date"
                        type="date" @change="updateData"
                        :clearable="false"
                        :format="'yyyy年MM月dd号'"
                        :value-format="'yyyy-MM-dd'"
                        placeholder="选择日期">
        </el-date-picker>
        <span v-show="showWeek" @click="$refs.refPicker.focus()"
              style="color: #49454F; font-size: 17px">{{ searchForm.date | formatWeek }}</span>

        <div class="avatar-container">
          <el-dropdown @command="handleCommand" trigger="click">
            <div class="avatar-wrapper">
              <img class="user-avatar" :src="avatar">
              <i class="el-icon-caret-bottom"></i>
            </div>
            <el-dropdown-menu class="user-dropdown" slot="dropdown">
              <el-dropdown-item divided @click.native="updatePassword">
                <span style="display:block;">修改密码</span>
              </el-dropdown-item>
              <el-dropdown-item divided @click.native="logout">
                <span style="display:block;">退出登录</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </el-dropdown>
        </div>
      </div>
    </div>
    <div v-if="moveNotice" role="status" aria-live="polite">
      <el-alert :title="moveNotice.message" :type="moveNotice.type" :closable="false" show-icon/>
      <el-button v-if="unresolvedMove && moveNotice.type === 'warning'" :loading="checkingMove"
                 @click="verifyMoveResult">核实结果（不重复提交）</el-button>
    </div>
    <div class="content" v-loading="listLoading">
      <reception-div v-show="showPrevAndNextDateBtn && !isMassagist" :reception-data="receptionData"></reception-div>
      <div v-if="therapistEmpty" class="therapist-empty">
        <div class="therapist-empty-title">{{ therapistEmptyTitle }}</div>
        <div class="therapist-empty-desc">
          这一天没有你的排班，可能休息或排班还没生成。看板只显示当天有排班门店的排班，
          你可以回今天，或点右上角日期查看其他日期。
        </div>
        <el-button round type="primary" plain @click="initDate">回今天</el-button>
      </div>
      <div v-else class="scroll-container" ref="refScrollContainer" :style="{height:contentHeight+'px'}">
        <div class="bed-wrapper">
          <div class="bed-item"></div>
          <div v-for="item in dataList" class="bed-item" :style="item.type == 0?{'width':'120px'}:{}"
               v-if="searchForm.type==1">
            <img class="icon" src="@/assets/images/home/bed-reception-zone.png" v-if="item.type == 0"/>
            <img class="icon" src="@/assets/images/home/bed-wet-zone.png" v-if="item.type == 1"/>
            <img class="icon" src="@/assets/images/home/bed-dry-zone.png" v-if="item.type == 2"/>
            <span class="name">{{ item.name }}</span>
            <span v-if="item.type != 0" class="sub-name">{{ item.type == 1 ? '湿' : '干' }}区</span>
          </div>
          <schedules-line v-for="(item,index) in dataList" :queue-position="getQueuePosition(item.id)"
                          :key="index" :avatar-url="item.avatarUrl" :name="item.name"
                          :project-arr="item.projectArr"
                          :is-self="isMassagist && massagistId && item.id == massagistId"
                          :order-detail-list="item.orderDetailList"
                          :schedules-list="item.schedulesList"
                          class="bed-item" v-if="searchForm.type==2"></schedules-line>
        </div>
        <div class="main-wrapper" ref="refMainWrapper">
          <div class="current-time-line" :style="timelineStyle">
            <div class="time-tag flex">
              <div style="position: absolute;width: 100px;left: -100px" class="flex">
                <div style="flex:1;height:2px;margin-top:-1px;background-color: #FFFFFF"/>
                <div class="time-label">{{ formattedCurrentTime }}</div>
              </div>
            </div>
          </div>
          <div class="time-wrapper">
            <div v-for="item in timeList" class="item">
              <div class="time">{{ item }}</div>
              <div style="margin-top:25px;font-size: 13px">{{ timeListPeople[item] }} 人</div>
            </div>
          </div>
          <div v-for="item in dataList" class="data-item" :data-item-id="item.id" :key="item.id">
            <div class="line-wrapper">
              <div v-for="time in timeList" class="item" :style="item.type == 0?{'width':'120px'}:{}"
                   @click.stop="showAppointment(item,time)"
                   :class="{'grey':(timeGrey(item.schedulesList,time)||(searchForm.type==1 && item.status == 0)||timeGreyNew(time))}">
              </div>
            </div>
            <draggable v-model="item.orderDetailList" @start="onDragStart" @end="onDragEnd"
                       :data-item-id="item.id" :disabled="isMassagist || item.type == 0 || pendingMove"
                       class="data-wrapper" group="schedule" :sort="false" animation="0" :scroll="true" chosenClass="check-item"
                       :delay="200" :delayOnTouchOnly="true" :touchStartThreshold="5" :forceFallback="true"
                       :fallbackTolerance="3" :style="isDragging ? {width: '100%', height: '100%'} : {}">
              <transition-group tag="div" :style="isDragging ? {width: '100%', height: '100%'} : {}">
                <div v-for="detail in item.orderDetailList" :data-detail-id="detail.id" :class="['item', { 'completed': detail.state === 2 }]"
                     :style="searchForm.type == 1 ? getStyle(detail, item.type) : getStyle(detail, detail.bedType)"
                     @click.stop="handleItemClick(detail, $event)"
                     @touchstart="handleTouchStart(detail, $event)"
                     @touchend="handleTouchEnd(detail, $event)"
                     :key="detail.id">
                  <div v-if="detail.type != 2">
                    <div class="triangle top-left"
                         :style="{'border-left': detail.order.payType == 3?'15px solid #fdad11':'15px solid #8a6a40',
                                'border-top': detail.order.payType == 3?'15px solid #fdad11':'15px solid #8a6a40'}">
                      <span class="text" v-if="detail.order.payType == 1">程</span>
                      <span class="text" v-else-if="detail.order.payType == 2">券</span>
                      <span class="text" v-else-if="detail.order.payType == 3">团</span>
                      <span class="text" v-else-if="detail.order.payType == 4">现</span>
                      <span class="text" v-else>码</span>
                    </div>
                    <div class="triangle top-right"
                         :style="{'border-right': detail.order.state == 1 || detail.order.state == 2|| detail.order.state == 5|| detail.order.state == 7?'15px solid #e4ffc2':'15px solid #c4c4c4',
                                'border-top': detail.order.state == 1 || detail.order.state == 2|| detail.order.state == 5|| detail.order.state == 7?'15px solid #e4ffc2':'15px solid #c4c4c4'}"></div>
                    <div class="triangle bottom-right"
                         :style="{'border-right': detail.state == 0?'15px solid #7a0000':'15px solid #e4ffc2',
                                'border-bottom': detail.state == 0?'15px solid #7a0000':'15px solid #e4ffc2'}"></div>
                    <div v-show="detail.order && detail.order.id" class="triangle bottom flex align-center"
                         :style="getOrderLabelStyle(detail.order)">
                    <span style="margin-left: 15px;font-size: 12px">
                      <span v-for="(item,index) in detail.order.parts" :key="index">
                        <span v-if="index!=0" style="margin:0 1px">|</span>
                        {{ item }}
                      </span>
                    </span>
                    </div>
                    <div class="flex" style="width: 100%;margin-top: 20px">
                      <div v-if="searchForm.type==1&&detail.massagist!=null" class="flex align-center">
                        <img class="avatar" :src="detail.massagist.avatarUrl"/>
                        <img v-if="detail.specifyType"
                             :title="detail.specifyType==1?'小程序指定疗愈师（点钟）':'后台指定疗愈师（点钟）'" src="@/assets/images/specify-type-icon.png" height="10"
                             width="10" style="margin-left: -12px;margin-top: -25px"/>
                        <img v-else-if="!detail.isUpdateSort" title="本单未计入轮次（不占用该疗愈师的轮牌顺序）" src="@/assets/images/not-update-sort.png" height="10"
                             width="10" style="margin-left: -12px;margin-top: -25px"/>
                        <div>
                          <div class="username">{{
                              detail.massagist.name.length > 5 ? detail.massagist.name.substring(0, 4) + '...' : detail.massagist.name
                            }}
                          </div>
                          <div class="time">
                            {{ detail.startTime | formatDateTime }}~{{ detail.endTime  | formatDateTime }}
                          </div>
                        </div>
                      </div>
                      <div v-else-if="searchForm.type==1||searchForm.type==2">
                        <div class="flex align-center">
                          <div class="username">{{ detail.projectTitle }}</div>
                          <div class="bedname-tag" v-if="searchForm.type==2">{{ detail.bedName }}</div>
                        </div>
                        <div class="time">
                          <img v-if="detail.specifyType" :title="detail.specifyType==1?'小程序指定疗愈师（点钟）':'后台指定疗愈师（点钟）'" src="@/assets/images/specify-type-icon.png" height="10"
                               width="10"/>
                          <img v-else-if="!detail.isUpdateSort&&detail.massagist!=null" title="本单未计入轮次（不占用该疗愈师的轮牌顺序）" src="@/assets/images/not-update-sort.png" height="10"
                               width="10"/>
                          {{ detail.startTime | formatDateTime }}~{{ detail.endTime  | formatDateTime }}
                        </div>
                      </div>
                    </div>
                    <div style="margin-top: 5px" class="time">
                      <span v-if="isVisitCountedDetail(detail) && detail.customer.orderCount">【{{ detail.customer.orderCount }}】</span>
                      <span>{{ customerTitle(detail.customer) }}</span>
                      <span>{{ detail.customer.gender == 2 ? '♀' : detail.customer.gender == 1 ? '♂' : '' }}</span>
                      <span v-show="detail.customer.vipLevel">{{ detail.customer.vipLevel }}</span>
                      <span class="brand-card-tag" v-if="detail.customer.brandCardType"
                            :title="brandCardTitle(detail.customer)">大会员</span>
                      <span class="brand-card-days-tag" v-if="isBrandCardExpiring(detail.customer)"
                            :title="brandCardTitle(detail.customer)">{{
                              detail.customer.brandCardDaysLeft > 0 ? '剩' + detail.customer.brandCardDaysLeft + '天' : '今天到期'
                            }}</span>
                      <span>{{ detail.customer.phone.substr(-4) }}</span>
                    </div>
                    <div class="flex" style="width: 100%;margin-top: 6px">
                      <div style="font-size: 12px">{{ detail.comment }}</div>
                    </div>
                  </div>
                  <div v-else-if="detail.type == 2">
                    <div v-if="searchForm.type==1">
                      <div class="flex justify-center" style="margin-bottom: 10px">
                        <img class="avatar" :src="detail.massagist.avatarUrl"/>
                      </div>
                      <div>
                        <div class="username" style="margin-bottom: 10px">{{
                            detail.massagist.name.length > 5 ? detail.massagist.name.substring(0, 4) + '...' : detail.massagist.name
                          }}
                        </div>
                        <div class="time">
                          {{ detail.startTime | formatDateTime }}~{{ detail.endTime  | formatDateTime }}
                        </div>
                      </div>
                    </div>
                    <div v-else>
                      <div class="flex justify-center" style="margin-bottom: 10px">
                        <img class="avatar" src="@/assets/images/home/bed-reception-zone.png"/>
                      </div>
                      <div class="username flex justify-center" style="margin-bottom: 10px;padding-right: 12px">
                        {{ detail.projectTitle }}
                      </div>
                      <div class="time flex justify-center" style="padding-right: 12px">
                        {{ detail.startTime | formatDateTime }}~{{ detail.endTime  | formatDateTime }}
                      </div>
                    </div>
                    <div class="flex" style="width: 100%;margin-top: 10px;padding-right: 10px">
                      <div style="font-size: 12px">{{ detail.comment }}</div>
                    </div>
                  </div>
                </div>
              </transition-group>
            </draggable>
          </div>
        </div>
      </div>
    </div>
    <pad-order-detail ref="refPadOrderDetail" :read-only="isMassagist"
                      @submit-success="updateData"></pad-order-detail>
    <appointment-drawer ref="refAppointmentDrawer" @submit-success="updateData"></appointment-drawer>
    <password-form ref="refPasswordForm"></password-form>
    <reception-drawer ref="refReceptionDrawer" @submit-success="updateData"></reception-drawer>
    <pad-reception-order-detail ref="refPadReceptionOrderDetail"
                                @submit-success="updateData"></pad-reception-order-detail>
    <admin-todo-card v-if="!isMassagist" :shop-id="searchForm.shopId"></admin-todo-card>
  </div>
</template>

<script>
import shopApi from '../../api/shop/shop'
import orderDetailApi from '@/api/order/orderDetail';
import projectApi from '@/api/goods/project';
import dateUtil from '@/utils/dateUtil';
import {formatDate} from '@/utils/date';
import {mapGetters} from 'vuex';
import PadOrderDetail from '@/views/home/PadOrderDetail';
import AppointmentDrawer from '@/views/home/AppointmentDrawer';
import draggable from 'vuedraggable';
import orderApi from "@/api/order/order";
import SchedulesLine from "@/views/home/SchedulesLine";
import dayjs from "dayjs";
import PasswordForm from "@/views/layout/components/PasswordForm";
import ReceptionDiv from "@/views/home/ReceptionDiv";
import ReceptionDrawer from "./ReceptionDrawer";
import PadReceptionOrderDetail from "./PadReceptionOrderDetail";
import Hamburger from "../../components/Hamburger";
import ShopSelector from "../shop/shopList/ShopSelector";
import roundScheduleApi from "../../api/roundSchedule"
import massagistSchedulesApi from "../../api/massagistSchedules"
import AdminTodoCard from "./AdminTodoCard";

export default {
  name: 'board',
  components: {
    ShopSelector,
    Hamburger,
    PadReceptionOrderDetail,
    ReceptionDrawer,
    ReceptionDiv,
    SchedulesLine,
    AppointmentDrawer,
    PadOrderDetail,
    draggable,
    PasswordForm,
    AdminTodoCard
  },
  data() {
    return {
      searchForm: {
        shopId: '',
        date: '',
        type: 1,
        massagistId: ''
      },
      timeList: [],
      timeListPeople:[],
      receptionData: null,
      dataList: [],
      currentTime: new Date(),
      timer: null,
      isDragging: false,
      pendingMove: false,
      checkingMove: false,
      unresolvedMove: null,
      moveNotice: null,
      dragContext: null,
      dragEndedAt: 0,
      boardRequestId: 0,
      locatedBoardKey: '',
      lastMouseX: 0,
      lastMouseY: 0,
      dragOffsetX: 0,
      dragOffsetY: 0,
      touchStartTime: 0,
      touchStartX: 0,
      touchStartY: 0,
      clickPending: false,
      winHeight: window.innerHeight,
      winWidth: window.innerWidth,
      contentHeight: window.innerHeight,
      // 疗愈师列的服务队/接待队队序与今日接单数（按人索引，取不到就不显示这块）
      queuePositions: [],
      listLoading: true,
      // 疗愈师看板：所选日期本人所在门店（含调店），用来决定看哪家店的看板
      therapistDay: null,
      shopEndTime:'22:00'
    }
  },
  created() {
    // 设备宽：1174px 高：693px
    //alert('当前窗口宽度：' + window.innerWidth + '' + '当前窗口高度：' + window.innerHeight)
    this.initData()
    this.$store.dispatch('setShopAllList')
  },
  mounted() {
    this.updateTime();
    this.timer = setInterval(() => {
      let date = new Date();
      if (date.getSeconds() == 0) {
        this.fetchData();
      }
    }, 1000);
    this.handleResize()
    // 添加位置跟踪
    document.addEventListener('mousemove', this.trackPosition);
    document.addEventListener('touchmove', this.trackPosition, {passive: false});
    document.addEventListener('touchstart', this.handleGlobalTouchStart, {passive: true});
    // document.addEventListener('selectstart', this.preventSelect, {passive: false});
    document.addEventListener('contextmenu', this.preventSelect, {passive: false});
    window.addEventListener('resize', this.handleResize);
  },
  beforeDestroy() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    document.removeEventListener('mousemove', this.trackPosition);
    document.removeEventListener('touchmove', this.trackPosition);
    document.removeEventListener('touchstart', this.handleGlobalTouchStart);
    // document.removeEventListener('selectstart', this.preventSelect);
    document.removeEventListener('contextmenu', this.preventSelect);
    window.removeEventListener('resize', this.handleResize);
  },
  computed: {
    ...mapGetters(['shopId', 'avatar', 'roles', 'massagistId', 'sidebar', 'shopList']),
    isToday() {
      return this.searchForm.date === dateUtil.getCurrentDateCode();
    },
    formattedCurrentTime() {
      if (!this.currentTime || isNaN(new Date(this.currentTime))) {
        return '';
      }
      return formatDate(new Date(this.currentTime), 'hh:mm');
    },
    timelineStyle() {
      if (this.timeList.length === 0 || !this.dataList || this.dataList.length === 0) {
        return {display: 'none'};
      }
      const now = this.currentTime;
      const hours = now.getHours();
      const minutes = now.getMinutes();
      const firstTime = String(this.timeList[0] || '').split(':');
      const firstHour = parseInt(firstTime[0]);
      const firstMinute = parseInt(firstTime[1]);
      if (isNaN(firstHour) || isNaN(firstMinute)) {
        return {display: 'none'};
      }

      const totalMinutes = (hours - firstHour) * 60 + (minutes - firstMinute);
      const top = (totalMinutes / 15) * 80 + 8;

      if (top < 8 || this.searchForm.date !== dateUtil.getCurrentDateCode()) {
        return {display: 'none'};
      }

      const lastTimeStr = this.timeList[this.timeList.length - 1].split(':');
      const lastHour = parseInt(lastTimeStr[0]);
      const lastMinute = parseInt(lastTimeStr[1]);
      const endTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), lastHour, lastMinute);
      if (now > endTime) {
        return {display: 'none'};
      }

      const lineWidth = this.searchForm.type == 1 ? this.dataList.length * 160 - 46 : this.dataList.length * 160;

      return {
        position: 'absolute',
        top: `${top}px`,
        left: '66px',
        width: `${lineWidth}px`,
        height: '1px',
        backgroundColor: '#1D1B20',
        zIndex: 3
      };
    },
    timeGreyNew(){
      return (time)=>{
        const date1 = new Date("2026-05-01 "+time+":00");
        const date2 = new Date("2026-05-01 "+this.shopEndTime+":00");

        if(date1 >= date2&&this.searchForm.type==1){
         // if(time=="22:00"||time=="22:15"||time=="22:30"||time=="22:45"||time=="23:00"||time=="23:15"||time=="23:30"){
              return true;
         // }
        }
      }
    },
    timeGrey() {

      return (schedulesList, time) => {
        if (schedulesList) {
          let index = schedulesList.findIndex(e => {

            const start = dayjs(e.startTime, 'HH:mm:ss');
            const end = dayjs(e.endTime, 'HH:mm:ss');
            const checkTime = dayjs(time, 'HH:mm');
            let check = (checkTime.isAfter(start) || checkTime.isSame(start)) &&
              (checkTime.isBefore(end));
            return check;
          })
          return index < 0;
        }
      }
    },
    isMassagist() {
      return this.roles.filter(s => s == '疗愈师').length > 0
    },
    // 疗愈师这天没有排班（含排班接口还没返回）：不拉别家店的看板，直接给空态
    therapistEmpty() {
      if (!this.isMassagist || this.listLoading) {
        return false
      }
      return !this.therapistDay || !this.therapistDay.hasSchedule
    },
    therapistEmptyTitle() {
      return this.searchForm.date + ' 你没有排班记录'
    },
    // 这一天她排班涉及的门店（调店段算目标店），多于一家时允许切换
    therapistShops() {
      return (this.therapistDay && this.therapistDay.shops) || []
    },
    therapistMultiShop() {
      return this.therapistShops.length > 1
    },
    showShopSelector() {
      return this.winWidth >= 515
    },
    showTodayBtn() {
      return this.winWidth >= 640
    },
    showPrevAndNextDateBtn() {
      return this.winWidth >= 755
    },
    showChangeDateBtn() {
      return this.winWidth >= 885
    },
    showWeek() {
      return this.winWidth >= 550
    },
    getQueuePosition() {
      return (massagistId) => this.queuePositions.find(s => massagistId == s.massagistId) || null
    },
  },
  methods: {
    isVisitCountedDetail(detail) {
      if (!detail) return false
      const state = detail.order ? detail.order.state : null
      const appointmentState = detail.state
      //取消/退款中/已退款/超时的订单不占到店次数，卡片上不显示【N】
      const notCounted = [3, 4, 5, 6, 7]
      if (state !== null && state !== undefined && notCounted.indexOf(Number(state)) > -1) return false
      return appointmentState != 3
    },
    hasShopId() {
      const id = this.searchForm.shopId
      return id !== null && id !== undefined && id !== '' && id !== 'null' && !isNaN(Number(id))
    },
    async fetchShopTimeList() {
      if (!this.hasShopId() || this.isDragging || this.pendingMove) return
      const {shopId, date} = this.searchForm
      const requestId = this.boardRequestId
      const [endTime, times, people] = await Promise.all([
        shopApi.timeShopEnd(shopId), shopApi.timeList(shopId), shopApi.timeListNew(shopId, date)
      ])
      if (requestId !== this.boardRequestId || this.isDragging || this.pendingMove
          || shopId !== this.searchForm.shopId || date !== this.searchForm.date) return
      this.shopEndTime = endTime.data
      this.timeList = times.data || []
      this.timeListPeople = people.data || []
    },
    async fetchReceptionData() {
      if (!this.hasShopId()) return
      const res = await shopApi.getReceptionData(this.searchForm.shopId)
      this.receptionData = res.data
    },

    getStyle(item, type) {
      if (!item.startTime || !item.duration) {
        return {display: 'none'};
      }

      // 一个格子高度是80px，一个时间段15分钟
      const height = (item.duration / 15) * 80 - 16; // 16px为上下间距

      let startTime = dateUtil.format(item.startTime, 'HH:mm');
      if (!startTime || typeof startTime !== 'string') {
        return {display: 'none'};
      }
      const timeList = this.timeList || [];
      if (!timeList.length) {
        return {display: 'none'};
      }
      const [startHour, startMinute] = startTime.split(':').map(Number);
      const [firstHour, firstMinute] = timeList[0].split(':').map(Number);
      const minutes = (startHour - firstHour) * 60 + startMinute - firstMinute;
      const marginTop = minutes * (80 / 15) + 8;

      // 检测重叠并计算水平偏移
      const {leftOffset, width, zIndex} = this.calculateOverlapOffset(item, type);

      const style = {
        height: height + 'px',
        top: marginTop + 'px',
        left: leftOffset + 'px',
        width: width + 'px',
        backgroundColor: type === 1 ? '#EADDFF' : type === 2 ? '#FFECD9' : '#85603B',
        color: type === 1 ? '#4F378A' : type === 2 ? '#C14E05' : '#FFF',
        zIndex: zIndex
      };
      return style;
    },
    calculateOverlapOffset(currentItem, type) {
      // 找到当前项所属的床位/疗愈师数据
      let currentBedData = null;
      for (let bed of this.dataList) {
        if (bed.orderDetailList && bed.orderDetailList.find(order => order.id === currentItem.id)) {
          currentBedData = bed;
          break;
        }
      }

      if (!currentBedData) {
        return {leftOffset: 16, width: type == 0 ? 88 : 128, zIndex: 1};
      }

      // 获取当前项的时间范围
      const currentStart = new Date(`2000-01-01 ${dateUtil.format(currentItem.startTime, 'HH:mm:ss')}`);
      const currentEnd = new Date(currentStart.getTime() + currentItem.duration * 60000);

      // 找到所有重叠的项目
      const overlappingItems = currentBedData.orderDetailList.filter(otherItem => {
        if (otherItem.id === currentItem.id) return true;

        const otherStart = new Date(`2000-01-01 ${dateUtil.format(otherItem.startTime, 'HH:mm:ss')}`);
        const otherEnd = new Date(otherStart.getTime() + otherItem.duration * 60000);

        // 检查时间是否重叠
        return (currentStart < otherEnd && currentEnd > otherStart);
      });

      // 如果没有重叠，返回默认值
      if (overlappingItems.length <= 1) {
        return {leftOffset: 16, width: type == 0 ? 88 : 128, zIndex: 1};
      }

      // 按开始时间排序重叠项目
      overlappingItems.sort((a, b) => {
        const aStart = new Date(`2000-01-01 ${dateUtil.format(a.startTime, 'HH:mm:ss')}`);
        const bStart = new Date(`2000-01-01 ${dateUtil.format(b.startTime, 'HH:mm:ss')}`);
        return aStart - bStart;
      });

      // 找到当前项在重叠项目中的索引
      const currentIndex = overlappingItems.findIndex(item => item.id === currentItem.id);
      const totalOverlapping = overlappingItems.length;

      // 计算每个项目的宽度和偏移
      const baseWidth = type == 0 ? 88 : 128;
      const baseOffset = 16;
      const overlapOffset = 30; // 每个重叠项目的水平偏移

      // 调整宽度以适应重叠显示
      const adjustedWidth = Math.max(60, baseWidth - (totalOverlapping - 1) * 15);
      const leftOffset = baseOffset + (currentIndex * overlapOffset);
      const zIndex = currentIndex + 1;

      return {leftOffset, width: adjustedWidth, zIndex};
    },
    initData() {
      this.searchForm.date = dateUtil.getCurrentDateCode()
      // 床位/疗愈师两种视图所有角色都能看，默认床位；疗愈师在床位视图里同样是只读
      this.searchForm.type = 1
      this.searchForm.massagistId = ''
      if (this.isMassagist) {
        // 门店按「这一天我在哪家店」解析，交给 updateData 处理
        this.fetchData()
        return
      }
      this.searchForm.shopId = this.shopId
      if (!this.hasShopId()) {
        // 账号没有门店范围时不要用 null 调接口，等用户选择门店后再加载
        this.dataList = []
        return
      }
      this.fetchShopTimeList()
      this.fetchData()
    },
    initDate() {
      const currentDate = dateUtil.getCurrentDateCode()
      if (this.searchForm.date == currentDate) {
        return
      }
      this.searchForm.date = currentDate
      this.updateData()
    },
    prevDate() {
      this.searchForm.date = dateUtil.subtractDay(this.searchForm.date, 1)
      this.updateData(true)
    },
    nextDate() {
      this.searchForm.date = dateUtil.addDay(this.searchForm.date, 1, 'YYYY-MM-DD');
      this.updateData(true)
    },
    /**
     * 疗愈师看板：先确认「这一天我在哪家店」。
     * 调店日看目标店；休息日返回 false，由上层走空态，不再拿账号门店去碰权限。
     */
    async resolveTherapistDay() {
      this.therapistDay = null
      const date = this.searchForm.date
      if (!date) {
        return false
      }
      try {
        const res = await massagistSchedulesApi.myDay(date)
        this.therapistDay = res.data || {hasSchedule: false}
      } catch (e) {
        this.therapistDay = {hasSchedule: false}
      }
      const day = this.therapistDay
      if (day && day.hasSchedule && day.shopId) {
        // 当天有多家店时保留用户手动切换的那家，其余情况用排班默认门店
        const shops = day.shops || []
        const current = this.searchForm.shopId
        const keepCurrent = current && shops.some(s => String(s.shopId) === String(current))
        this.searchForm.shopId = keepCurrent ? current : day.shopId
        return true
      }
      this.searchForm.shopId = ''
      return false
    },
    async fetchData() {
      await this.updateData()
      this.updateTime();
      if (!this.isMassagist) this.fetchReceptionData()
    },
    async updateData(showloading = false) {
      if (this.isDragging || this.pendingMove) return
      const requestId = ++this.boardRequestId
      if (this.isMassagist) {
        // 疗愈师看板全店可见、不限本人；视图（床位/疗愈师）由用户自己切换
        this.searchForm.massagistId = ''
        this.listLoading = true
        const hasSchedule = await this.resolveTherapistDay()
        if (!hasSchedule) {
          // 这天没有排班：不拿账号门店去顶，直接空态，避免"无权查看该门店"
          this.dataList = []
          this.queuePositions = []
          this.listLoading = false
          return
        }
      }
      if (!this.hasShopId()) {
        this.listLoading = false
        return
      }
      if (showloading){
        this.listLoading = true
        if (this.winWidth < 1600){
          this.dataList = []
        }
      }
      const query = {...this.searchForm}
      try {
        const res = await orderDetailApi.schedulingMap(query)
        if (requestId !== this.boardRequestId || this.isDragging || this.pendingMove) return
        this.dataList = res.data || []
        if (this.searchForm.type == 2) {
          this.fetchQueuePositions()
        }
        await this.fetchShopTimeList()
        const boardKey = `${query.shopId}/${query.date}/${query.type}`
        if (requestId === this.boardRequestId && !this.isDragging && !this.pendingMove && this.locatedBoardKey !== boardKey) {
          this.locatedBoardKey = boardKey
          this.scrollToCurrentTime()
        }
      } finally {
        if (requestId === this.boardRequestId) this.listLoading = false
      }
    },
    async openDetail(orderDetail) {
      this.$refs.refPadOrderDetail.open(orderDetail)
    },
    async openReceptionDetail(orderDetail) {
      this.$refs.refPadReceptionOrderDetail.open(orderDetail)
    },
    handleItemClick(detail, event) {
      if (this.isDragging || this.pendingMove || Date.now() - this.dragEndedAt < 250) return
      //疗愈师看板只读：允许打开订单详情查看，但接待单详情与任何写操作都不开放
      if (this.isMassagist) {
        if (detail.type == 2) {
          return
        }
        this.openDetail(detail)
        return
      }
      if (detail.type == 2) {
        this.openReceptionDetail(detail)
        return
      }
      this.openDetail(detail);
    },
    handleTouchStart(detail, event) {
      console.log("detail+++++++++++++++");
      event.preventDefault();
      this.touchStartTime = Date.now();
      this.touchStartX = event.touches[0].clientX;
      this.touchStartY = event.touches[0].clientY;
      this.clickPending = true;
    },
    handleTouchEnd(detail, event) {
      console.log("end+++++++++++++++");
      const touchDuration = Date.now() - (this.touchStartTime || 0);
      const touchEndX = event.changedTouches[0].clientX;
      const touchEndY = event.changedTouches[0].clientY;
      const moveDistance = Math.sqrt(Math.pow(touchEndX - this.touchStartX, 2) + Math.pow(touchEndY - this.touchStartY, 2));

      if (this.clickPending && !this.isDragging && touchDuration < 200 && moveDistance < 5) {
        setTimeout(() => {
          if (!this.isDragging) {
            this.handleItemClick(detail);
          }
        }, 50);
      }
      this.clickPending = false;
    },
    formatDateTime(timeStr) {
      if (timeStr) {
        return dateUtil.format(timeStr, 'HH:mm');
      }
      return ''
    },
    updateTime() {
      this.currentTime = new Date();
    },
    scrollToCurrentTime() {
      this.$nextTick(() => {
        if (this.$refs.refScrollContainer && this.timelineStyle.display !== 'none' && !this.isDragging) {
          const top = parseFloat(this.timelineStyle.top);
          this.$refs.refScrollContainer.scrollTop = top - (this.$refs.refScrollContainer.clientHeight / 8);
        }
      });
    },
    async showAppointment(item, time) {
      if (this.isDragging || this.pendingMove) return
      if(this.timeGreyNew(time)){
        return
      }
      if ((this.searchForm.type == 2 && this.timeGrey(item.schedulesList, time) || (this.searchForm.type == 1 && item.status == 0))) {
        return
      }

      //疗愈师权限不允许新建
      if (this.isMassagist) {
        return
      }

      //已存在信息的时间段不会触发预约
      if (item.orderDetailList && item.orderDetailList.length > 0 && item.orderDetailList.findIndex(e => {
        let startTime = this.formatDateTime(e.startTime);
        let endTime = this.formatDateTime(e.endTime);
        return startTime <= time && endTime > time
      }) > -1) {
        return
      }
      let res = await orderApi.bookingDates(this.searchForm.date, this.searchForm.shopId)
      let dateToBeSelected = res.data || []
      if (dateToBeSelected.findIndex(e => e.value == this.searchForm.date) < 0) {
        this.notifyWarning("当前日期无排班，不允许预约")
      } else {
        let form = {date: this.searchForm.date, time};
        let params = {type: this.searchForm.type, projectType: item.type, name: item.name};
        console.log("params");
        console.log(params);
        console.log(item.type);
        if (item.type == 0) {
          this.$refs.refReceptionDrawer.open(form, params)
        } else {
          this.$refs.refAppointmentDrawer.open(form, params)
        }
      }
    },
    onDragStart(evt) {
      this.isDragging = true
      this.clickPending = false
      this.boardRequestId++
      const id = evt.item.dataset.detailId
      const detail = this.dataList.reduce((list, item) => list.concat(item.orderDetailList || []), [])
        .find(item => String(item.id) === id)
      this.dragContext = detail ? {detail: {...detail}, query: {...this.searchForm},
        snapshot: JSON.parse(JSON.stringify(this.dataList))} : null
      const event = evt.originalEvent
      if (event) {
        const point = event.touches && event.touches[0] ? event.touches[0] : event
        const rect = evt.item.getBoundingClientRect()
        this.lastMouseX = point.clientX
        this.lastMouseY = point.clientY
        this.dragOffsetX = point.clientX - rect.left
        this.dragOffsetY = point.clientY - rect.top
      }
    },
    async onDragEnd(evt) {
      if (evt.originalEvent) this.trackPosition(evt.originalEvent)
      const context = this.dragContext
      this.isDragging = false
      this.pendingMove = true
      this.dragEndedAt = Date.now()
      this.moveNotice = null
      if (context) this.dataList = JSON.parse(JSON.stringify(context.snapshot))
      let submitted = false
      try {
        if (!context || !this.$refs.refMainWrapper) return
        const sourceItem = context.detail
        const query = context.query
        if (JSON.stringify(query) !== JSON.stringify(this.searchForm)) {
          this.$message.warning('看板日期或视图已变化，本次未调整，请重试')
          return
        }
        const hidden = Array.from(document.querySelectorAll('.sortable-fallback, .sortable-ghost'))
          .map(item => ({item, display: item.style.display}))
        hidden.forEach(({item}) => { item.style.display = 'none' })
        const targetElement = document.elementFromPoint(this.lastMouseX, this.lastMouseY)
        hidden.forEach(({item, display}) => { item.style.display = display })
        const dataItem = targetElement && targetElement.closest('.data-item')
        if (!dataItem) {
          this.$message.warning('请将订单放到看板的床位或疗愈师列内，本次未调整')
          return
        }
        const newId = dataItem.dataset.itemId
        const target = this.dataList.find(item => String(item.id) === newId)
        if (!target) return
        if (query.type === 1 && (target.type === 0 || sourceItem.type === 2)) {
          this.$message.warning('服务订单与接待位置不能互换，本次未调整')
          return
        }
        if (query.type === 1 && target.status === 0) {
          this.$message.warning('目标床位已关闭，本次未调整')
          return
        }
        const relativeTop = this.lastMouseY - this.dragOffsetY - dataItem.getBoundingClientRect().top - 8
        const timeIndex = Math.round(relativeTop / 80)
        if (timeIndex < 0 || timeIndex >= this.timeList.length) {
          this.$message.warning('目标时间超出看板范围，本次未调整')
          return
        }
        const newTime = this.timeList[timeIndex]
        const newStart = `${query.date} ${newTime}:00`
        const oldId = query.type === 1 ? sourceItem.bedId : sourceItem.massagistId
        if (String(oldId) === newId && dayjs(sourceItem.startTime).isSame(dayjs(newStart))) return
        const swapTarget = this.findSwapTarget(target, sourceItem, newTime)
        let projects = []
        if (query.type === 1 && Number(sourceItem.state) < 2) {
          const oldBed = this.dataList.find(item => item.id == sourceItem.bedId)
          if (oldBed && oldBed.type !== target.type) {
            projects = (await projectApi.list({category: 1})).data || []
          }
        }
        if (JSON.stringify(query) !== JSON.stringify(this.searchForm)) {
          this.$message.warning('看板日期或视图已变化，本次未调整，请重试')
          return
        }
        let message = swapTarget ? this.buildSwapMessage(sourceItem, swapTarget, projects)
          : this.buildMoveMessage(sourceItem, target, newStart, projects)
        if (query.type === 2 && (sourceItem.specifyType || (swapTarget && swapTarget.specifyType))) {
          message += '\n更换疗愈师会取消相应订单的原指定标记。'
        }
        await this.$confirm(this.$createElement('div', {style: {whiteSpace: 'pre-line'}}, message),
          swapTarget ? '确认互换排期' : '确认调整', {
            confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning', closeOnClickModal: false
          })
        if (JSON.stringify(query) !== JSON.stringify(this.searchForm)) {
          throw new Error('看板日期或视图已变化，本次未调整，请重试')
        }
        const expected = [this.expectedMove(sourceItem, target, swapTarget ? swapTarget.startTime : newStart, projects)]
        if (swapTarget) {
          const originalResource = this.dataList.find(item => item.id == oldId)
          expected.push(this.expectedMove(swapTarget, originalResource, sourceItem.startTime, projects))
        }
        this.unresolvedMove = {expected, acknowledged: false, query, snapshot: context.snapshot}
        this.moveNotice = {type: 'info', message: '正在保存，请勿重复操作…'}
        submitted = true
        await orderDetailApi.updateOrderDetail({
          id: sourceItem.id,
          bedId: query.type === 1 ? newId : null,
          massagistId: query.type === 2 ? newId : null,
          startTime: newStart,
          swapWithId: swapTarget ? swapTarget.id : null
        })
        this.unresolvedMove.acknowledged = true
        await this.verifyMoveResult()
      } catch (error) {
        if (error !== 'cancel' && error !== 'close') {
          if (submitted && !error.serverRejected) {
            await this.verifyMoveResult()
          } else {
            this.unresolvedMove = null
            this.moveNotice = {type: 'error', message: (error.message || '服务器拒绝本次修改') + '；本次未调整，已恢复拖拽前的位置。'}
            await this.$alert(this.moveNotice.message, '调整未完成', {type: 'error', closeOnClickModal: false}).catch(() => {})
          }
        }
      } finally {
        this.pendingMove = !!this.unresolvedMove
        this.dragContext = null
        this.dragEndedAt = Date.now()
        if (!this.pendingMove) {
          await this.updateData().catch(() => {
            if (!this.moveNotice) this.moveNotice = {type: 'warning', message: '看板刷新失败，当前保留上次数据，请恢复网络后刷新。'}
          })
        }
      }
    },
    expectedMove(detail, resource, startTime, projects) {
      const expected = {...detail, startTime}
      expected.endTime = dayjs(startTime).add(detail.duration || 0, 'minute').format('YYYY-MM-DD HH:mm:ss')
      if (this.searchForm.type === 1) {
        expected.bedId = resource.id
        const oldBed = this.dataList.find(item => item.id == detail.bedId)
        if (Number(detail.state) < 2 && oldBed && oldBed.type !== resource.type) {
          expected.projectId = projects.find(item => Number(item.type) === Number(resource.type)
            && Number(item.category) === 1 && Number(item.id) !== 4).id
        }
      } else {
        expected.massagistId = resource.id
      }
      return expected
    },
    async verifyMoveResult() {
      if (!this.unresolvedMove || this.checkingMove) return
      this.checkingMove = true
      const operation = this.unresolvedMove
      try {
        const actual = await Promise.all(operation.expected.map(async detail => (await orderDetailApi.info(detail.id, true)).data))
        const matches = actual.every((detail, index) => {
          const expected = operation.expected[index]
          return detail && ['id', 'bedId', 'massagistId', 'projectId', 'duration'].every(key =>
            String(detail[key] == null ? '' : detail[key]) === String(expected[key] == null ? '' : expected[key]))
            && dayjs(detail.startTime).isSame(dayjs(expected.startTime))
            && dayjs(detail.endTime).isSame(dayjs(expected.endTime))
        })
        if (!matches && !operation.acknowledged) throw new Error('结果尚未确认')
        if (actual.some(detail => !detail)) throw new Error('排期查询不完整')
        const ids = operation.expected.map(detail => String(detail.id))
        const field = operation.query.type === 1 ? 'bedId' : 'massagistId'
        this.dataList = operation.snapshot.map(column => ({...column,
          orderDetailList: (column.orderDetailList || []).filter(detail => !ids.includes(String(detail.id)))
            .concat(actual.filter(detail => String(detail[field]) === String(column.id)))
        }))
        this.unresolvedMove = null
        if (matches) {
          this.moveNotice = {type: 'success', message: `${actual.length === 2 ? '互换' : '调整'}成功，已核对保存后的疗愈师、座位和时间。`}
          this.$message.success(this.moveNotice.message)
        } else {
          this.moveNotice = {type: 'error', message: '保存结果与确认内容不一致，不能视为本次调整成功。当前已显示服务器实际结果，请核对后再调整。'}
          await this.$alert(this.moveNotice.message, '保存结果不一致', {type: 'error', closeOnClickModal: false}).catch(() => {})
        }
      } catch (error) {
        this.moveNotice = {type: 'warning', message: '结果待核实：网络中断或尚未查到确认结果；当前仍显示拖拽前的数据，不代表修改失败。请勿重复提交，恢复网络后点击“核实结果”。'}
      } finally {
        this.checkingMove = false
        this.pendingMove = !!this.unresolvedMove
      }
    },
    findSwapTarget(targetBed, sourceItem, newTime) {
      if (!targetBed || !Array.isArray(targetBed.orderDetailList)) return null
      // 已完成/已取消的单只做事后挪动，不参与互换
      if (sourceItem.state === 2 || sourceItem.state === 3) return null
      const start = dayjs(`${this.searchForm.date} ${newTime}`)
      const end = start.add(sourceItem.duration || 0, 'minute')
      const candidates = targetBed.orderDetailList.filter(detail => {
        if (!detail || detail.id === sourceItem.id) return false
        if (detail.state === 2 || detail.state === 3) return false
        const detailStart = dayjs(detail.startTime)
        const detailEnd = detailStart.add(detail.duration || 0, 'minute')
        return start.isBefore(detailEnd) && end.isAfter(detailStart)
      })
      if (candidates.length > 1) throw new Error('落点同时重叠多张订单，无法确定互换对象，请选择只覆盖一张订单的位置；本次未调整')
      return candidates.length === 1 ? candidates[0] : null
    },
    buildMoveMessage(detail, target, newStart, projects = []) {
      const range = start => `${dayjs(start).format('HH:mm')}~${dayjs(start).add(detail.duration || 0, 'minute').format('HH:mm')}`
      const oldBed = this.searchForm.type === 1 ? this.dataList.find(item => item.id == detail.bedId) : null
      const oldBedName = detail.bedName || (oldBed && oldBed.name) || '未分配床位'
      const therapist = (detail.massagist && detail.massagist.name) || '未分配疗愈师'
      let project = detail.projectTitle || '原项目'
      if (this.searchForm.type === 1 && Number(detail.state) < 2 && oldBed && oldBed.type !== target.type) {
        const matches = projects.filter(item => Number(item.type) === Number(target.type)
          && Number(item.category) === 1 && Number(item.id) !== 4)
        if (matches.length !== 1) throw new Error('目标区域项目配置不明确，本次未调整，请检查项目配置')
        project = matches[0].title
      }
      const newBed = this.searchForm.type === 1 ? target.name : `${oldBedName}（保留）`
      const newTherapist = this.searchForm.type === 1 ? `${therapist}（保留）` : target.name
      return `原：${detail.projectTitle || '原项目'} · ${oldBedName} · ${range(detail.startTime)} · ${therapist}\n` +
        `新：${project} · ${newBed} · ${range(newStart)} · ${newTherapist}`
    },
    buildSwapMessage(sourceItem, swapTarget, projects = []) {
      const field = this.searchForm.type === 1 ? 'bedId' : 'massagistId'
      const sourceResource = this.dataList.find(item => item.id == sourceItem[field])
      const targetResource = this.dataList.find(item => item.id == swapTarget[field])
      return '确认互换以下两单的排期？\n本单\n' +
        this.buildMoveMessage(sourceItem, targetResource, swapTarget.startTime, projects) + '\n另一单\n' +
        this.buildMoveMessage(swapTarget, sourceResource, sourceItem.startTime, projects) +
        '\n金额、时长不变；校验不通过则整次不调整。'
    },
    trackPosition(e) {
      // 优先使用触摸事件的坐标
      if (e.touches && e.touches[0]) {
        this.lastMouseX = e.touches[0].clientX;
        this.lastMouseY = e.touches[0].clientY;
      } else if (e.changedTouches && e.changedTouches[0]) {
        this.lastMouseX = e.changedTouches[0].clientX;
        this.lastMouseY = e.changedTouches[0].clientY;
      } else if (e.clientX !== undefined && e.clientY !== undefined) {
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }

      // 防止拖拽时的默认行为
      if (this.isDragging && e.preventDefault) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    handleGlobalTouchStart(e) {
      this.touchStartTime = Date.now();
    },
    preventSelect(e) {
      if (e.target.closest('.data-wrapper') || e.target.closest('.item')) {
        e.preventDefault();
        return false;
      }
    },
    handleCommand(command) {
      if (command === 'logout') {
        this.logout();
      }
    },
    updatePassword() {
      this.$refs.refPasswordForm.open();
    },
    logout() {
      this.$store.dispatch('LogOut').then(() => {
        location.reload();
      });
    },
    //大会员统一叫「Full愈大会员」，年卡/月卡只作卡期区分，卡面上不单独露卡型
    brandCardTitle(customer) {
      if (!customer || !customer.brandCardType) {
        return ''
      }
      const typeName = customer.brandCardType === 'year' ? '年卡'
          : customer.brandCardType === 'month' ? '月卡' : '会员卡'
      const endText = customer.brandCardEndDate ? `${customer.brandCardEndDate} 到期` : ''
      return [`Full愈大会员（${typeName}）`, endText].filter(Boolean).join('，')
    },
    //快到期才追加「剩N天」，提醒窗口跟着会员卡配置走：年卡30天、月卡7天
    isBrandCardExpiring(customer) {
      if (!customer || customer.brandCardDaysLeft == null) {
        return false
      }
      const remindDays = customer.brandCardRemindDays || 30
      return customer.brandCardDaysLeft <= remindDays
    },
    customerTitle(customer) {
      if (!customer) {
        return
      }
      const {comment, nickname, phone} = customer
      if (comment) {
        return comment
      }
      //昵称被登记成「用户+手机号」或索性就是手机号时不显示昵称，避免号码随称呼露出去
      if (!nickname || /^用户\d{11}$/.test(nickname) || /^1\d{10}$/.test(nickname)) {
        return null
      }
      //系统默认昵称是「两位中文词+4位数字」（如 青竹4821），和右侧的手机尾号并排时
      //看起来像两个号码，卡片上不展示
      if (/^[\u4e00-\u9fa5]{2}\d{4}$/.test(nickname)) {
        return null
      }
      return nickname
    },
    getOrderLabelStyle(order) {
      if (!order.id) {
        return
      }
      let bgColor = ''
      let color = '#fff'
      if (order.oil == '花') {
        bgColor = 'linear-gradient(to right, #9d8bb6, #f2d8de)'
      } else if (order.oil == '柚') {
        bgColor = 'linear-gradient(to right, #eeb046, #faedc7)'
      } else if (order.oil == '竺') {
        bgColor = 'linear-gradient(to right, #b1d02a, #e5efcb)'
      } else if (order.oil == '森') {
        bgColor = 'linear-gradient(to right, #2a4824, #5c411f)'
      } else if (order.oil == '无') {
        bgColor = 'linear-gradient(to right, #a6a6a6, #ffffff)'
      } else if (order.oil == '花*') {
        bgColor = 'linear-gradient(to right, #f2d8de, #9d8bb6)'
      }else if (order.oil == '果*') {
        bgColor = 'linear-gradient(to right, #faedc7, #eeb046)'
      }else if (order.oil == '草*') {
        bgColor = 'linear-gradient(to right, #e5efcb, #b1d02a)'
      }else if (order.oil == '木*') {
        bgColor = 'linear-gradient(to right, #5c411f, #2a4824)'
      }else if (order.oil == '茶*') {
        bgColor = 'linear-gradient(to right, #6C8149, #D3D3D3)'
      } else {
        color = '#303133'
      }
      return {
        width: '100%',
        height: '30px',
        background: bgColor,
        color: color,
        zIndex: -1
      }
    },
    handleResize() {
      this.winHeight = window.innerHeight
      this.$nextTick(() => {
        this.contentHeight = window.innerHeight - this.$refs.refSearch.offsetHeight - 60
      })
      this.winWidth = window.innerWidth
    },
    toggleSideBar() {
      this.$store.dispatch('ToggleSideBar')
    },
    //队序和接单数跟看板数据分开取：队列当天没起来时接口返回空，卡片上就不显示这块
    async fetchQueuePositions() {
      const res = await roundScheduleApi.queuePositions(this.searchForm)
      this.queuePositions = res.data || []
    },
    changeShop() {
      this.fetchShopTimeList()
      this.fetchData()
    },
    // 疗愈师切换当天排班门店：只换门店，日期不变
    changeTherapistShop() {
      this.updateData(true)
    },
  },
  filters: {
    formatDateTime(timeStr) {
      if (timeStr) {
        return dateUtil.format(timeStr, 'HH:mm');
      }
      return ''
    },
    formatWeek(date) {
      if (date) {
        let weekNumber = dateUtil.formatWeek(date);
        const weekMap = {0: '周日', 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六'}
        return weekMap[weekNumber];
      }
      return ''
    }
  }
}
</script>

<style rel="stylesheet/less" lang="less" scoped>
.app-container {
  background-color: #f7f2fa;
  padding: 0 0 24px;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -moz-user-select: none;
  -ms-user-select: none;
  overflow-y: hidden;

  .group /deep/ .el-radio-button__inner {
    padding: 12px 37.5px;
    color: #1D1B20;
  }

  /* 疗愈师：所选日期本人没有排班时的空态，替代原来的“无权查看该门店”报错 */
  .therapist-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 80px 16px;
    margin-top: 8px;
    background-color: #ffffff;
    border-radius: 8px;
  }

  .therapist-empty-title {
    font-size: 18px;
    font-weight: 600;
    color: #49454f;
    margin-bottom: 8px;
  }

  .therapist-empty-desc {
    max-width: 460px;
    font-size: 13px;
    line-height: 22px;
    color: #79747e;
    text-align: center;
    margin-bottom: 20px;
  }

  .group /deep/ .el-radio-button:first-child .el-radio-button__inner {
    border-top-left-radius: 24px;
    border-bottom-left-radius: 24px;
    box-shadow: none !important;
  }

  .group /deep/ .el-radio-button__inner:hover {
    color: #1D1B20;
  }

  .group /deep/ .el-radio-button:not(:last-child) .el-radio-button__inner {
    border-right: 0;
  }

  .group /deep/ .el-radio-button:last-child .el-radio-button__inner {
    border-top-right-radius: 24px;
    border-bottom-right-radius: 24px;
    padding: 12px 30.5px;
  }

  .group /deep/ .el-radio-button__orig-radio:checked + .el-radio-button__inner {
    background-color: #e8def8;
    box-shadow: -1px 0 0 0 #e8def8
  }

  .group /deep/ .el-radio-button__orig-radio:checked + .el-radio-button__inner:hover {
    color: #4A4459;
  }

  .group /deep/ .el-radio-button__inner {
    border: 1px solid #79747e;
  }

  .group /deep/ .el-radio-button__orig-radio:checked + .el-radio-button__inner {
    color: #4A4459;
    font-weight: 500;
  }

  .shop-select {
    /deep/ .el-input__inner {
      border-radius: 20px;
    }
  }

  .today_btn {
    background-color: #6750a4;
    color: #FFFFFF;
    margin-left: 16px;

    &.not-today {
      background-color: #FFFFFF;
      color: #000000;
      border: 1px solid #dcdfe6;
    }
  }

  .next_btn {
    background-color: #eaddff;
    color: #4F378A;
    border-color: #eaddff;
    margin-left: 16px;

    /deep/ .el-icon-arrow-left, /deep/ .el-icon-arrow-right {
      color: #4F378A;
      font-size: 18px;
      font-weight: 700;
    }
  }

  .picker {
    margin-left: 16px;
    width: 131px;
    font-size: 17px;
    font-weight: 600;
    color: #49454F;
  }

  .picker /deep/ .el-input__inner {
    border: 0 !important;
    padding: 0;
  }

  .picker /deep/ .el-input--suffix .el-input__inner {
    padding: 0;
  }

  .picker /deep/ .el-input--prefix .el-input__inner {
    padding: 0;
  }

  .avatar-container {
    height: 50px;
    display: inline-block;
    margin-left: 10px;

    .avatar-wrapper {
      cursor: pointer;
      margin-top: 5px;
      position: relative;

      .user-avatar {
        width: 40px;
        height: 40px;
        border-radius: 10px;
      }

      .el-icon-caret-bottom {
        position: absolute;
        right: -20px;
        top: 18px;
        font-size: 12px;
      }
    }
  }

  .content {
    background-color: #fff;
    border-radius: 16px;
    width: calc(96vw - 11px);
    overflow: auto;
    margin-left: 24px;
    border: 1px solid #0000001A;
    box-sizing: border-box;

    @media (max-width: 1440px) {
      width: calc(100vw - 8px);
      max-width: calc(100vw - 8px);
    }

    @media (min-width: 1600px) {
      width: fit-content;
    }
  }

  .scroll-container {
    overflow: auto;
    @media (max-width: 1440px) {
      .bed-wrapper,
      .main-wrapper {
        min-width: max-content;
      }
    }
  }

  .bed-wrapper {
    min-width: max-content;
    top: 0;
    z-index: 10;
    position: sticky;
    display: flex;
    box-shadow: 0px 4px 4px 0px #5842191A;
    border-top-left-radius: 16px;
    border-top-right-radius: 16px;
    background-color: #ffffff;

    .bed-item {
      width: 160px;
      height: 80px;
      border-right: 1px solid #eed;
      display: flex;
      justify-content: center;
      align-items: center;
      flex-shrink: 0;

      &:first-child {
        width: 60px;
        position: sticky;
        left: 0;
        top: 0;
        z-index: 10;
        background-color: #ffffff;
        border-right: 1px solid #eed;
      }

      .icon {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        margin-right: 10px;
        border: 1px solid #0000001A;
      }

      .name {
        color: #49454F;
        font-weight: 500;
        font-size: 18px;
      }

      .sub-name {
        font-size: 14px;
        color: #00000073;
        margin-left: 5px;
      }
    }
  }

  .main-wrapper::-webkit-scrollbar {
    width: 0 !important; /* Chrome, Safari, Edge */
  }

  .current-time-line {
    display: flex;
    align-items: center;

    .time-tag {
      position: sticky;
      left: 100px;

      .time-label {
        transform: translateY(-50%);
        background-color:rgba(0, 0, 0, 0.5);
        //background-color: #1D1B20;
        color: white;
        padding: 4px 8px;
        border-radius: 4px 0 0 4px;
        font-size: 14px;
        margin-right: 46px;

        &::after {
          content: '';
          position: absolute;
          left: 100%;
          top: 50%;
          transform: translateY(-50%);
          width: 0;
          height: 0;
          border-top: 12px solid transparent;
          border-bottom: 12px solid transparent;
          //border-left: 12px solid #1D1B20;
          border-left: 12px solid rgba(0, 0, 0, 0.5);
        }
      }
    }


  }

  .main-wrapper {
    min-width: max-content;
    overflow: visible;
    padding-bottom: 10px;
    position: relative;
    display: flex;
    box-sizing: border-box;
    background-color: #ffffff;
    padding-top: 10px;
    // box-sizing: border-box;
    // position: relative;
    // padding-top: 16px;
    // border-top: 1px solid #0000001A;
    .data-item {
      position: relative;
      flex-shrink: 0;

      .line-wrapper {
        display: flex;
        justify-items: center;
        flex-direction: column;

        .grey {
          background-color: #f8f8f8 !important;
        }

        .item {
          width: 160px;
          height: 80px;
          border-bottom: 1px solid #eed;
          border-right: 1px solid #eed;

          &:first-child {
            border-top: 1px solid #eed;
          }
        }
      }

      .data-wrapper {
        position: absolute;
        top: 0;
        left: 0;
        display: flex;
        justify-items: center;
        flex-direction: column;
        user-select: none !important;
        -webkit-user-select: none !important;
        -moz-user-select: none !important;
        -ms-user-select: none !important;
        -webkit-touch-callout: none !important;
        -webkit-tap-highlight-color: transparent !important;
        touch-action: pan-y;

        &::selection {
          background: transparent !important;
        }

        * {
          user-select: none !important;
          -webkit-user-select: none !important;
          -webkit-touch-callout: none !important;
          -webkit-tap-highlight-color: transparent !important;
          -moz-user-select: none !important;
          -ms-user-select: none !important;

          &::selection {
            background: transparent !important;
          }
        }

        .item {
          padding: 12px 0 0 12px;
          position: absolute;
          border-radius: 8px;
          cursor: grab;
          touch-action: none;
          user-select: none !important;
          -webkit-user-select: none !important;
          -webkit-touch-callout: none !important;
          -webkit-tap-highlight-color: transparent !important;
          -webkit-user-drag: none;
          -khtml-user-drag: none;
          -moz-user-drag: none;
          -o-user-drag: none;
          min-height: 44px;
          will-change: transform;
          -webkit-text-size-adjust: none;
          box-sizing: border-box;
          // 堆叠需要边框区别显示
          border: 1px solid rgba(0, 0, 0, 0.1);

          &:active {
            cursor: grabbing;
            transform: scale(0.98);
            transition: transform 0.1s ease;
          }

          &::before {
            border-top: 1px solid #eed;
          }

          .avatar {
            width: 24px;
            height: 24px;
            border-radius: 50%;
            margin-right: 8px;
          }

          .username {
            font-size: 15px;
            font-weight: 500;
            user-select: none !important;
            -webkit-user-select: none !important;
          }

          .time {
            font-size: 12px;
            margin-top: 2px;
            user-select: none !important;
            -webkit-user-select: none !important;
          }

          .bedname-tag {
            font-size: 14px;
            font-weight: 500;
            border: 1px solid;
            padding: 2px 4px;
            border-radius: 4px;
            margin-left: 8px;
            user-select: none !important;
            -webkit-user-select: none !important;
          }

          // 大会员标识：跟着客户信息行显示，字号压到 10px 以免挤掉手机尾号
          .brand-card-tag {
            display: inline-block;
            font-size: 10px;
            line-height: 14px;
            padding: 0 3px;
            margin-left: 2px;
            border-radius: 3px;
            color: #fff;
            background: linear-gradient(to right, #2a4824, #5c411f);
            user-select: none !important;
            -webkit-user-select: none !important;
          }

          // 临近到期单独一个标，暖色提醒前台顺势续费
          .brand-card-days-tag {
            display: inline-block;
            font-size: 10px;
            line-height: 14px;
            padding: 0 3px;
            margin-left: 2px;
            border-radius: 3px;
            border: 1px solid currentColor;
            color: #c0741a;
            user-select: none !important;
            -webkit-user-select: none !important;
          }

          .triangle {
            position: absolute;
            width: 0;
            height: 0;
          }

          .top-left {
            top: 0;
            left: 0;
            border-right: 15px solid transparent;
            border-bottom: 15px solid transparent;
            border-radius: 8px 0 0 0;

            .text {
              position: absolute;
              bottom: 0px;
              right: 0px;
              color: #FFFFFF;
              font-size: 12px;
            }
          }

          .top-right {
            top: 0;
            right: 0;
            border-left: 15px solid transparent;
            border-bottom: 15px solid transparent;
            border-radius: 0 8px 0 0;
          }

          .bottom-right {
            bottom: 0;
            right: 0;
            border-right: 15px solid red;
            border-bottom: 15px solid red;
            border-left: 15px solid transparent;
            border-top: 15px solid transparent;
            border-radius: 0 0 8px 0;
          }

          .bottom {
            bottom: 0;
            right: 0;
            border-radius: 0 0 8px 8px;
          }
        }

        .check-item {
          box-shadow: 0px 4px 4px 0px #0000004D, 0px 8px 12px 6px #00000026;
        }

        .completed {
          cursor: pointer !important;
          opacity: 0.6;

          &:active {
            cursor: pointer !important;
          }
        }

        .status {
          border-bottom-left-radius: 8px;
          border-top-right-radius: 8px;
          padding: 2px 6px;
          font-size: 12px;

          &.red {
            background-color: #FDD3D0;
            color: #900B09;
          }

          &.grey {
            background-color: #eee;
            color: #9a9a9a;
          }

          &.green {
            background-color: #CFF7D3;
            color: #02542D;
          }

          &.white {
            background-color: #F5F5F5;
            color: #1E1E1E;
          }

          &.yellow {
            background-color: #E8B931;
            color: #401B01;
          }
        }
      }
    }


    .time-wrapper {
      position: sticky;
      left: 0;
      z-index: 2;
      background-color: #ffffff;
      width: 60px;
      display: flex;
      align-items: center;
      flex-direction: column;
      border-right: 1px solid #eed;
      height: fit-content;
      flex-shrink: 0;

      .item {
        height: 80px;
        text-align: right;
        box-sizing: border-box;
        margin-right: 4px;

        &::first-child {
          margin-top: 8px;
        }

        .time {
          margin-top: -8px;
          box-sizing: border-box;
          color: #49454F;
          font-size: 12px;
        }
      }
    }
  }

}
</style>
