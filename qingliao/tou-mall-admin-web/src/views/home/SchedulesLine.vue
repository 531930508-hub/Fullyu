<template>
  <el-popover v-if="shop"
              placement="bottom"
              title=""
              width="330"
              trigger="click">
    <div class="flex align-center">
      <img class="icon" :src="avatarUrl" mode="aspectFill"/> <span style="font-size: 16px">{{ name }}</span>
    </div>
    <div style="background-color: #f5f4f4;margin-top: 10px;border-radius: 4px" class="flex">
      <template v-for="(item,index) in schedulesList">
        <div v-if="getWidth(index==0?shop.clockInTime:schedulesList[index-1].endTime,item.startTime)" content=""
             :style="`width:${getWidth(index==0?shop.clockInTime:schedulesList[index-1].endTime,item.startTime)}%`"
             style="display: inline-block;height: 20px;border-radius: 4px">
        </div>
        <div style="background-color: #e6dff6;display: inline-block;height: 20px;border-radius: 4px" content=""
             :style="`width:${getWidth(item.startTime,item.endTime)}%`">
          <div class="flex">
            <template v-for="(detail,dIndex) in schedulesDetailList(item)">
              <div content=""
                   :style="`width:${getWidth(dIndex==0?item.day+' '+item.startTime:schedulesDetailList(item)[dIndex-1].endTime,detail.startTime,item.startTime,item.endTime)}%`"
                   style="display: inline-block;height: 20px">
              </div>
              <div style="background-color: #6750a4;display: inline-block;height: 20px" content=" "
                   :style="`width:${getWidth(detail.startTime,detail.endTime,item.startTime,item.endTime)}%`">
              </div>
              <div style="display: inline-block;height: 20px" content=""
                   :style="`width:${getWidth(detail.endTime,item.endTime,item.startTime,item.endTime)}%`"
                   v-if="dIndex==schedulesDetailList(item).length-1">
              </div>
            </template>
          </div>
        </div>
        <div style="display: inline-block;height: 20px;border-radius: 4px" content=""
             :style="`width:${getWidth(item.endTime,shop.clockOutTime)}%`"
             v-if="index==schedulesList.length-1">
        </div>
      </template>
      <div v-if="!schedulesList || schedulesList.length==0"
           style="display: inline-block;height: 20px;border-radius: 4px" content=""></div>
    </div>

    <div style="margin-top: 10px">
      <div class="flex align-center">
        <div style="width: 4px;height: 4px;border-radius: 4px;background-color: #e6dff6;margin-right: 4px"
             content=""></div>
        <div style="font-size: 12px;width: 50px">上班时间</div>
        <div style="font-size: 12px;margin-left: 10px" class="flex flex1 flex-wrap">
          <div v-for="(item,index) in schedulesList"
               style="background-color: #f4f2f6;margin-right: 6px;margin-bottom: 2px;padding: 2px 4px">
            {{ item.startTime | formatTime }}-{{ item.endTime | formatTime }}
          </div>
        </div>
      </div>
      <div class="flex align-center m-t-10">
        <div style="width: 4px;height: 4px;border-radius: 4px;background-color: #6750a4;margin-right: 4px"
             content=""></div>
        <div style="font-size: 12px;width: 50px">服务时间</div>
        <div style="font-size: 12px;margin-left: 10px" class="flex flex1 flex-wrap">
          <div v-for="(item,index) in orderDetailList"
               style="background-color: #f4f2f6;margin-right: 6px;margin-bottom: 2px;padding: 2px 4px">
            {{ item.startTime | formatDateTime }}-{{ item.endTime | formatDateTime }}
          </div>
        </div>
      </div>
      <div v-if="queuePosition" style="margin-top: 10px;font-size: 12px;line-height: 20px">
        <div>{{ '服务队序：' + queueNoText(queuePosition.serviceNo) }}</div>
        <div>{{ '接待队序：' + queueNoText(queuePosition.receptionNo) }}</div>
        <div :title="'按订单明细算：今天已到店/已完成的单才算；未到店、已取消、系统占位接待都不算'">
          {{ '今日已接：服务 ' + (queuePosition.serviceCount || 0) + ' 单 / 接待 ' + (queuePosition.receptionCount || 0) + ' 单' }}
        </div>
      </div>
    </div>
    <div slot="reference" class="bed-item">
      <div class="person-col">
        <div v-if="skillIcons.length" class="skill-row">
          <span v-for="skill in skillIcons" :key="skill.id"
                class="skill-badge" :class="'skill-badge--' + skill.iconKey"
                :title="skill.title">
            <svg v-if="skill.iconKey === 'ear'" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0"/>
              <path d="M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4"/>
            </svg>
            <svg v-else-if="skill.iconKey === 'water'" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>
            </svg>
            <svg v-else-if="skill.iconKey === 'body'" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="5" r="1"/>
              <path d="m9 20 3-6 3 6"/>
              <path d="m6 8 6 2 6-2"/>
              <path d="M12 10v4"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/>
            </svg>
          </span>
        </div>
        <img class="icon" :class="{'icon-self': isSelf}" :src="avatarUrl" mode="aspectFill"/>
      </div>
      <div style="width: 70px;">
        <div class="flex align-center" style="width: 100%;">
          <div v-if="isSelf" class="self-tag">我</div>
          <div style="width: 75%">{{ name }}</div>
          <div v-if="queuePosition && queuePosition.serviceNo"
               :title="'服务队序：第 ' + queuePosition.serviceNo + ' 位（第 1 位就是下一个接服务单的人）'"
               style="font-size: 12px; width: 16px; height: 16px; border: 1px solid #333; border-radius: 50%; text-align: center; ">
            {{ queuePosition.serviceNo }}
          </div>
        </div>
        <div style="background-color: #f5f4f4;border-radius: 4px;margin-top: 10px" class="flex">
          <template v-for="(item,index) in schedulesList">
            <div v-if="getWidth(index==0?shop.clockInTime:schedulesList[index-1].endTime,item.startTime)" content=""
                 :style="`width:${getWidth(index==0?shop.clockInTime:schedulesList[index-1].endTime,item.startTime)}%`"
                 style="display: inline-block;height: 4px;border-radius: 4px">
            </div>
            <div style="background-color: #e6dff6;display: inline-block;height: 4px;border-radius: 4px" content=""
                 :style="`width:${getWidth(item.startTime,item.endTime)}%`">
              <div class="flex">
                <template v-for="(detail,dIndex) in schedulesDetailList(item)">
                  <div content=""
                       :style="`width:${getWidth(dIndex==0?item.day+' '+item.startTime:schedulesDetailList(item)[dIndex-1].endTime,detail.startTime,item.startTime,item.endTime)}%`"
                       style="display: inline-block;height: 4px">
                  </div>
                  <div style="background-color: #6750a4;display: inline-block;height: 4px" content=" "
                       :style="`width:${getWidth(detail.startTime,detail.endTime,item.startTime,item.endTime)}%`">
                  </div>
                  <div style="display: inline-block;height: 4px" content=""
                       :style="`width:${getWidth(detail.endTime,item.endTime,item.startTime,item.endTime)}%`"
                       v-if="dIndex==schedulesDetailList(item).length-1">
                  </div>
                </template>
              </div>
            </div>
            <div style="display: inline-block;height: 4px;border-radius: 4px" content=""
                 :style="`width:${getWidth(item.endTime,shop.clockOutTime)}%`"
                 v-if="index==schedulesList.length-1">
            </div>
          </template>
          <div v-if="!schedulesList || schedulesList.length==0"
               style="display: inline-block;height: 4px;border-radius: 4px" content=""></div>
        </div>
      </div>
    </div>
  </el-popover>
</template>

<script>
import {mapGetters} from 'vuex'
import dayjs from "dayjs";
import dateUtil from "@/utils/dateUtil";

export default {
  name: 'SchedulesLine',
  props: {
    avatarUrl: {type: String, default: ''},
    name: {type: String, default: ''},
    schedulesList: {
      type: Array, default() {
        return []
      }
    },
    orderDetailList: {
      type: Array, default() {
        return []
      }
    },
    queuePosition: {type: Object, default: null},
    //当前列是否为本登录疗愈师本人（看板全店可见后用于区分「我的列」）
    isSelf: {type: Boolean, default: false},
    //疗愈师基础信息里配置的技能（项目 id 数组，JSON 字符串）
    projectArr: {type: [String, Array], default: ''},
  },
  data() {
    return {
      shop: null
    }
  },
  computed: {
    ...mapGetters(['shopList', "shopId", 'projectList']),
    skillIcons() {
      let ids = []
      try {
        const parsed = typeof this.projectArr === 'string' ? JSON.parse(this.projectArr) : this.projectArr
        if (Array.isArray(parsed)) ids = parsed
      } catch (e) {
        ids = []
      }
      const list = []
      const seen = {}
      ids.forEach(id => {
        const key = String(id)
        if (seen[key]) return
        const project = (this.projectList || []).find(p => String(p.id) === key)
        if (!project) return
        seen[key] = true
        list.push({id: project.id, title: project.title, iconKey: this.skillIconKey(project.title)})
      })
      return list
    },
    schedulesDetailList() {
      return (item) => {
        const startTime = dayjs(item.day + " " + item.startTime);
        const endTime = dayjs(item.day + " " + item.endTime);
        return this.orderDetailList.filter(e => {
          return this.isTimeRangeWithinAnotherInclusive(e.startTime, e.endTime, startTime, endTime);
        })
      }
    }
  },
  created() {
    this.$store.dispatch('setShopList')
    this.$store.dispatch('setProjectList')
  },
  mounted() {
    console.log('Component mounted.')
    console.log(this.shopList)
    this.shop = this.shopList.find(e => e.id == this.shopId)
    console.log(this.shop)
  },
  methods: {
    skillIconKey(title) {
      const t = title || ''
      if (/耳|采耳/.test(t)) return 'ear'
      if (/水疗|头部|洗|spa/i.test(t)) return 'water'
      if (/舒筋|筋|按摩|推拿|身体/.test(t)) return 'body'
      return 'sparkle'
    },
    //队列里没有这个人（休息、调店还没入队）时别显示成第 0 位
    queueNoText(no) {
      return no ? '第 ' + no + ' 位' : '未在队'
    },
    getWidth(startTime, endTime, clockInTime, clockOutTime) {

      let time1 = dayjs(this.shop.clockInTime, 'HH:mm');
      let time2 = dayjs(this.shop.clockOutTime, 'HH:mm');
      let time3 = dayjs(startTime, 'HH:mm');
      let time4 = dayjs(endTime, 'HH:mm');
      if (clockInTime != null && clockOutTime != null) {
        time1 = dayjs(clockInTime, 'HH:mm');
        time2 = dayjs(clockOutTime, 'HH:mm');
        time3 = dayjs(startTime, 'YYYY-MM-DD HH:mm:ss');
        time4 = dayjs(endTime, 'YYYY-MM-DD HH:mm:ss');
      }
      const diffSeconds1 = time2.diff(time1, 'second');
      const diffSeconds2 = time4.diff(time3, 'second');
      return diffSeconds2 / diffSeconds1 * 100
    },
    diffSeconds(startTime, endTime) {
      const time3 = dayjs(startTime, 'HH:mm');
      const time4 = dayjs(endTime, 'HH:mm');
      const diffSeconds2 = time4.diff(time3, 'second');
      return diffSeconds2
    },
    isTimeRangeWithinAnotherInclusive(innerStart, innerEnd, outerStart, outerEnd) {
      return (dayjs(innerStart).isAfter(outerStart) || dayjs(innerStart).isSame(outerStart)) &&
        (dayjs(innerEnd).isBefore(outerEnd) || dayjs(innerEnd).isSame(outerEnd));
    }
  },
  filters: {
    formatTime(timeStr) {
      if (timeStr) {
        return dateUtil.format(timeStr, "HH:mm", 'HH:mm:ss');
      }
      return ''
    },
    formatDateTime(timeStr) {
      if (timeStr) {
        return dateUtil.format(timeStr, "HH:mm");
      }
      return ''
    }
  },
}
</script>

<style rel="stylesheet/less" lang="less" scoped>
.bed-item {
  width: 160px;
  height: 80px;
  display: flex;
  justify-content: center;
  align-items: center;

}

.icon {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  margin-right: 16px;
}

.person-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-right: 16px;
  flex-shrink: 0;

  .icon {
    margin-right: 0;
  }
}

.skill-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 2px;
  max-width: 54px;
  margin-bottom: 2px;
}

.skill-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  flex: none;

  svg {
    width: 11px;
    height: 11px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
}

.skill-badge--ear {
  color: #B26A24;
  background-color: #FCEFE3;
}

.skill-badge--water {
  color: #3B6FD4;
  background-color: #E8F1FF;
}

.skill-badge--body {
  color: #6750A4;
  background-color: #EEE9FB;
}

.skill-badge--sparkle {
  color: #5F5A66;
  background-color: #F1F1F3;
}

.icon-self {
  box-shadow: 0 0 0 2px #6750a4;
}

.self-tag {
  flex: none;
  margin-right: 4px;
  padding: 0 4px;
  font-size: 11px;
  line-height: 16px;
  color: #FFFFFF;
  background-color: #6750a4;
  border-radius: 4px;
}
</style>
