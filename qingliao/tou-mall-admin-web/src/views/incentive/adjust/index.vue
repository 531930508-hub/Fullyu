<template>
  <div class="app-container incentive-page">
    <div class="page-head">
      <div>
        <h2>结算调整</h2>
        <p>人工调整统一从这里录入、导入和导出；保存后，激励看板、月度结算与疗愈师本人页都会显示逐条明细。</p>
      </div>
      <div class="head-actions">
        <el-button size="small" icon="el-icon-refresh" :loading="loading" @click="loadData">刷新</el-button>
        <el-button size="small" type="primary" icon="el-icon-plus" @click="openAdd">新增调整</el-button>
        <el-button size="small" icon="el-icon-upload2" @click="openImport">导入 Excel</el-button>
        <el-button size="small" icon="el-icon-download" :loading="exporting" :disabled="exporting" @click="exportCsv">
          导出明细
        </el-button>
      </div>
    </div>

    <div class="filter-bar">
      <el-date-picker
        v-model="month"
        type="month"
        value-format="yyyy-MM"
        format="yyyy 年 MM 月"
        :clearable="false"
        :picker-options="monthOptions"
        @change="reload"/>
      <el-select v-model="shopId" clearable filterable placeholder="全部门店" style="width: 200px"
                 @change="handleShopChange">
        <el-option v-for="shop in shops" :key="shop.id" :label="shop.name" :value="shop.id"/>
      </el-select>
      <massagist-selector
        v-model="massagistId"
        :shop-id="shopId"
        :filterStatus="-1"
        clearable
        placeholder="全部疗愈师"
        style="width: 200px"
        @change="reload"/>
      <el-input v-model="keyword" clearable placeholder="搜索疗愈师 / 标题 / 原因" style="width: 240px"
                @keyup.enter.native="reload" @clear="reload"/>
      <el-button icon="el-icon-search" @click="reload">查询</el-button>
      <span class="filter-note">金额按“增加 − 减少”计入当月合作结算</span>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card primary">
        <small>本月净调整</small>
        <strong>{{ signedMoney(summary.net) }}</strong>
        <span>{{ summary.count || 0 }} 笔人工调整</span>
      </div>
      <div class="kpi-card">
        <small>增加合计</small>
        <strong>+¥{{ money(summary.increase) }}</strong>
        <span>补发、奖励等正向调整</span>
      </div>
      <div class="kpi-card">
        <small>减少合计</small>
        <strong>-¥{{ money(summary.decrease) }}</strong>
        <span>扣回、冲减等负向调整</span>
      </div>
      <div class="kpi-card">
        <small>当前口径</small>
        <strong>{{ month }}</strong>
        <span>{{ shopLabel || '全部门店' }}</span>
      </div>
    </div>

    <div class="table-card">
      <div class="table-head">
        <div>
          <h3>调整明细</h3>
          <p>新增或删除后会立即影响实时看板与未生成草稿的结算；已确认/已发布的快照不会回写，需重新生成草稿。</p>
        </div>
        <span class="table-note">共 {{ total }} 笔</span>
      </div>

      <el-table v-loading="loading" :data="rows" row-key="id" size="small" border>
        <el-table-column label="月份" prop="monthCode" width="90"/>
        <el-table-column label="门店" min-width="130">
          <template slot-scope="scope">{{ scope.row.shopName || ('门店 ' + scope.row.shopId) }}</template>
        </el-table-column>
        <el-table-column label="疗愈师" min-width="120">
          <template slot-scope="scope">
            <b>{{ scope.row.massagistName || ('疗愈师 ' + scope.row.massagistId) }}</b>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="76" align="center">
          <template slot-scope="scope">
            <el-tag size="mini" :type="scope.row.type === 1 ? 'success' : 'danger'" effect="plain">
              {{ scope.row.type === 1 ? '增加' : '减少' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="金额" width="120" align="right">
          <template slot-scope="scope">
            <span :class="['adjust-amount', {minus: numberValue(scope.row.signedAmount) < 0}]">
              {{ signedMoney(scope.row.signedAmount) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="调整标题" min-width="150" show-overflow-tooltip>
          <template slot-scope="scope">{{ scope.row.title || '—' }}</template>
        </el-table-column>
        <el-table-column label="调整说明" min-width="180" show-overflow-tooltip>
          <template slot-scope="scope">{{ scope.row.content || '—' }}</template>
        </el-table-column>
        <el-table-column label="录入人" width="100">
          <template slot-scope="scope">{{ scope.row.operatorName || '—' }}</template>
        </el-table-column>
        <el-table-column label="录入时间" width="140">
          <template slot-scope="scope">{{ shortTime(scope.row.createTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="70" align="center">
          <template slot-scope="scope">
            <el-button type="text" size="mini" class="danger-text" @click="remove(scope.row)">删除</el-button>
          </template>
        </el-table-column>
        <template slot="empty">
          <div class="table-empty">当前月份还没有结算调整，点击右上角「新增调整」或导入 Excel。</div>
        </template>
      </el-table>

      <div class="pager">
        <el-pagination
          background
          layout="total, sizes, prev, pager, next, jumper"
          :page-sizes="[20, 50, 100]"
          :page-size="size"
          :current-page="page"
          :total="total"
          @size-change="handleSizeChange"
          @current-change="handlePageChange"/>
      </div>
    </div>

    <salary-other-amount-form ref="refAdjustForm" incentive-mode @submit-success="handleSaved"/>
    <salary-other-amount-dialog ref="refImportDialog" incentive-mode @submit-success="handleSaved"/>
  </div>
</template>

<script>
import {saveAs} from 'file-saver'
import incentiveApi from '@/api/incentive'
import SalaryOtherAmountForm from '@/views/statistics/salaryDetail/salaryOtherAmountForm'
import SalaryOtherAmountDialog from '@/views/statistics/salaryDetail/SalaryOtherAmountDialog'
import MassagistSelector from '@/views/massagist/management/MassagitSelector'
import {money, numberValue} from '@/views/incentive/format'

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export default {
  name: 'IncentiveAdjustment',
  components: {SalaryOtherAmountForm, SalaryOtherAmountDialog, MassagistSelector},
  data() {
    return {
      month: currentMonth(),
      shopId: null,
      massagistId: null,
      keyword: '',
      shops: [],
      rows: [],
      total: 0,
      page: 1,
      size: 20,
      summary: {},
      loading: false,
      exporting: false,
      requestSequence: 0,
      monthOptions: {
        disabledDate(date) {
          return date.getTime() > Date.now() || date.getTime() < new Date(2026, 10, 1).getTime()
        }
      }
    }
  },
  computed: {
    shopLabel() {
      const shop = this.shops.find(item => Number(item.id) === Number(this.shopId))
      return shop ? shop.name : ''
    }
  },
  created() {
    this.bootstrap()
  },
  beforeDestroy() {
    this.requestSequence++
  },
  methods: {
    money,
    numberValue,
    async bootstrap() {
      await this.loadShops()
      await this.loadData()
    },
    async loadShops() {
      try {
        const res = await incentiveApi.shops()
        this.shops = res.data || []
      } catch (e) {
        this.shops = []
      }
    },
    reload() {
      this.page = 1
      this.loadData()
    },
    handleShopChange() {
      this.massagistId = null
      this.reload()
    },
    query() {
      return {
        month: this.month,
        shopId: this.shopId || undefined,
        massagistId: this.massagistId || undefined,
        keyword: this.keyword || undefined,
        page: this.page,
        size: this.size
      }
    },
    async loadData() {
      const seq = ++this.requestSequence
      this.loading = true
      try {
        const res = await incentiveApi.adjustments(this.query())
        if (seq !== this.requestSequence) return
        const data = res.data || {}
        this.rows = data.list || []
        this.total = data.total || 0
        this.summary = data.summary || {}
      } catch (e) {
        if (seq === this.requestSequence) {
          this.rows = []
          this.total = 0
          this.summary = {}
        }
      } finally {
        if (seq === this.requestSequence) {
          this.loading = false
        }
      }
    },
    handleSizeChange(value) {
      this.size = value
      this.page = 1
      this.loadData()
    },
    handlePageChange(value) {
      this.page = value
      this.loadData()
    },
    openAdd() {
      this.$refs.refAdjustForm.open({
        shopId: this.shopId,
        massagistId: this.massagistId,
        monthCode: `${this.month}-01`
      })
    },
    openImport() {
      this.$refs.refImportDialog.open()
    },
    handleSaved() {
      this.loadData()
    },
    async remove(row) {
      try {
        await this.$confirm(
          `删除 ${row.massagistName || '该疗愈师'} ${row.monthCode} 的调整「${row.title || ''}」？删除后实时看板会立即少这笔金额。`,
          '删除结算调整', {type: 'warning'}
        )
      } catch (e) {
        return
      }
      await incentiveApi.deleteAdjustment(row.id)
      this.$message.success('已删除')
      await this.loadData()
    },
    async exportCsv() {
      this.exporting = true
      this.showFullLoading()
      try {
        const res = await incentiveApi.exportAdjustments(this.query())
        const blob = new Blob([res.data], {type: 'text/csv;charset=utf-8'})
        saveAs(blob, `结算调整-${this.month}.csv`)
      } finally {
        this.hideFullLoading()
        this.exporting = false
      }
    },
    signedMoney(value) {
      const num = numberValue(value)
      if (num > 0) return '+¥' + money(num)
      if (num < 0) return '-¥' + money(Math.abs(num))
      return '¥' + money(0)
    },
    shortTime(value) {
      if (!value) return '—'
      return String(value).replace('T', ' ').slice(0, 16)
    }
  }
}
</script>

<style rel="stylesheet/scss" lang="scss" scoped>
.incentive-page {
  background: #EEF0F3;
  min-height: calc(100vh - 50px);
}

.page-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 20px;
  margin-bottom: 16px;

  h2 {
    margin: 0;
    font-size: 22px;
    color: #2B2930;
    letter-spacing: -0.5px;
  }

  p {
    margin: 6px 0 0;
    font-size: 12px;
    color: #79747E;
  }
}

.head-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.filter-bar {
  background: #fff;
  border-radius: 10px;
  padding: 14px 18px;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.filter-note {
  margin-left: auto;
  font-size: 11px;
  color: #79747E;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.kpi-card {
  background: #fff;
  border-radius: 10px;
  padding: 18px 20px;
  border: 1px solid #E7E4EC;

  small {
    display: block;
    font-size: 12px;
    color: #79747E;
  }

  strong {
    display: block;
    margin: 8px 0 5px;
    font-size: 27px;
    font-weight: 600;
    color: #2B2930;
    letter-spacing: -0.8px;
  }

  span {
    font-size: 11px;
    color: #9A96A2;
  }

  &.primary {
    background: linear-gradient(135deg, #4A3B63 0%, #6750A4 100%);
    border-color: transparent;

    small, span {
      color: rgba(255, 255, 255, 0.76);
    }

    strong {
      color: #fff;
    }
  }
}

.table-card {
  background: #fff;
  border-radius: 10px;
  border: 1px solid #E7E4EC;
  padding: 18px;
  margin-top: 16px;
}

.table-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  margin-bottom: 12px;

  h3 {
    margin: 0;
    font-size: 15px;
    color: #2B2930;
  }

  p {
    margin: 5px 0 0;
    font-size: 11px;
    color: #79747E;
  }
}

.table-note {
  font-size: 11px;
  color: #79747E;
}

.adjust-amount {
  color: #2E7D32;
  font-weight: 600;

  &.minus {
    color: #C62828;
  }
}

.danger-text {
  color: #C62828;
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
}

.table-empty {
  padding: 40px 0;
  color: #9A96A2;
  font-size: 12px;
}

@media (max-width: 1280px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>