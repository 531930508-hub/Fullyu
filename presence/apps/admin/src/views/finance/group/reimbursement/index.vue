<template>
  <div class="page-container">
    <div class="page-header" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
      <div>
        <h2 class="page-title">报销管理</h2>
        <div class="subtle">{{ subtitle }}</div>
      </div>
      <a-space>
        <a-date-picker v-if="viewTab !== 'settlements'" v-model:value="monthDate" picker="month" placeholder="筛选月份" allow-clear @change="search" />
        <a-button v-if="viewTab === 'employee' && canMatch" type="primary" @click="openSettle()">批量结算登记</a-button>
        <a-button v-if="canImport" @click="openEntry()">手工录入</a-button>
        <a-button @click="refreshCurrent">刷新</a-button>
      </a-space>
    </div>

    <a-tabs v-model:activeKey="viewTab" @change="onTabChange">
      <a-tab-pane key="employee" tab="员工报销">
        <a-row :gutter="16" style="margin-bottom: 16px">
          <a-col :xs="12" :md="6">
            <a-card size="small"><a-statistic title="待付垫资款" :value="employeeSummary.totalAmount" :precision="2" prefix="¥" :value-style="{ color: '#b03a2e' }" /></a-card>
          </a-col>
          <a-col :xs="12" :md="6">
            <a-card size="small"><a-statistic title="待付笔数" :value="employeeSummary.totalCount" suffix="笔" /></a-card>
          </a-col>
          <a-col :xs="12" :md="6">
            <a-card size="small"><a-statistic title="其中缺发票" :value="employeeSummary.missingInvoice" suffix="笔" :value-style="{ color: '#c47b27' }" /></a-card>
          </a-col>
          <a-col :xs="12" :md="6">
            <a-card size="small"><a-statistic title="待付垫资人" :value="employeeSummary.employeeCount" suffix="人" /></a-card>
          </a-col>
        </a-row>

        <a-card size="small" title="按垫资人汇总待付" style="margin-bottom: 16px">
          <template #extra>
            <span class="muted">点击行进入批量结算；只统计未支付且未结算的支出</span>
          </template>
          <a-table
            :data-source="employeeSummary.employees"
            :columns="groupColumns"
            row-key="name"
            size="small"
            :loading="loading"
            :pagination="false"
            :custom-row="groupRow"
            :locale="{ emptyText: '当前没有待结算的员工报销' }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'name'">
                <div class="strong">{{ record.name }}</div>
                <div class="muted">{{ record.payerNames?.join('、') || record.payerCodes?.join('、') || '付款主体未登记' }}</div>
              </template>
              <template v-else-if="column.key === 'amount'">
                <b class="pending-amount">{{ money(record.amount) }}</b>
              </template>
              <template v-else-if="column.key === 'count'">
                {{ record.count }} 笔
              </template>
              <template v-else-if="column.key === 'missingInvoice'">
                <a-tag v-if="record.missingInvoice" color="red">{{ record.missingInvoice }} 笔</a-tag>
                <span v-else class="muted">—</span>
              </template>
              <template v-else-if="column.key === 'range'">
                <span class="muted">{{ record.oldestDate ? `${day(record.oldestDate)} ~ ${day(record.latestDate)}` : '—' }}</span>
              </template>
              <template v-else-if="column.key === 'action'">
                <a-button type="link" size="small" :disabled="!canMatch" @click.stop="openSettle(record.name, record.payerCodes.length === 1 ? record.payerCodes[0] : undefined)">
                  结算
                </a-button>
              </template>
            </template>
          </a-table>
        </a-card>
      </a-tab-pane>

      <a-tab-pane key="other" tab="对公及其他">
        <a-row :gutter="16" style="margin-bottom: 16px">
          <a-col :xs="12" :md="6">
            <a-card size="small"><a-statistic title="筛选月份支出" :value="summary.expenseAmount" :precision="2" prefix="¥" /></a-card>
          </a-col>
          <a-col :xs="12" :md="6">
            <a-card size="small"><a-statistic title="已支付" :value="summary.paid" suffix="笔" /></a-card>
          </a-col>
          <a-col :xs="12" :md="6">
            <a-card size="small"><a-statistic title="未支付 / 待确认" :value="summary.unpaid + summary.toConfirm" suffix="笔" :value-style="{ color: '#c47b27' }" /></a-card>
          </a-col>
          <a-col :xs="12" :md="6">
            <a-card size="small"><a-statistic title="缺发票" :value="summary.missingInvoice" suffix="笔" :value-style="{ color: '#b03a2e' }" /></a-card>
          </a-col>
        </a-row>
      </a-tab-pane>

      <a-tab-pane key="settlements" tab="结算记录">
        <a-card>
          <a-space wrap style="margin-bottom: 12px">
            <a-date-picker v-model:value="settlementMonthDate" picker="month" allow-clear placeholder="全部月份" @change="searchSettlements" />
            <a-input-search v-model:value="settlementPayee" placeholder="垫资人" allow-clear style="width: 200px" @search="searchSettlements" />
            <a-button @click="loadSettlements">刷新</a-button>
          </a-space>
          <a-table
            :data-source="settlementItems"
            :columns="settlementColumns"
            row-key="id"
            size="small"
            :loading="settlementLoading"
            :pagination="{
              current: settlementPage,
              pageSize: settlementPageSize,
              total: settlementTotal,
              showSizeChanger: true,
              showTotal: (t: number) => `共 ${t} 批`,
              onChange: onSettlementPageChange,
            }"
            :locale="{ emptyText: '暂无结算批次' }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'date'">
                <div>{{ day(record.date) }}</div>
                <div class="muted">{{ record.month }}</div>
              </template>
              <template v-else-if="column.key === 'payee'">
                <div class="strong">{{ record.payeeName }}</div>
                <div class="muted">{{ record.payerCode || '—' }} · {{ record.payerName || '—' }}</div>
              </template>
              <template v-else-if="column.key === 'count'">
                {{ record.items.length }} 笔
              </template>
              <template v-else-if="column.key === 'amount'">
                <b>{{ money(record.amount) }}</b>
              </template>
              <template v-else-if="column.key === 'serial'">
                <span>{{ record.bankSerialNo || '—' }}</span>
              </template>
              <template v-else-if="column.key === 'remark'">
                <span>{{ record.remark || '—' }}</span>
              </template>
              <template v-else-if="column.key === 'created'">
                <div>{{ record.createdBy }}</div>
                <div class="muted">{{ dayjs(record.createdAt).format('MM-DD HH:mm') }}</div>
              </template>
              <template v-else-if="column.key === 'action'">
                <a v-if="canMatch" class="danger-link" @click="voidSettlement(record)">撤销</a>
                <span v-else class="muted">—</span>
              </template>
            </template>
            <template #expandedRowRender="{ record }">
              <a-table
                :data-source="record.items"
                :columns="settlementItemColumns"
                row-key="id"
                size="small"
                :pagination="false"
              >
                <template #bodyCell="{ column, record: item }">
                  <template v-if="column.key === 'date'">{{ item.reimbursement ? day(item.reimbursement.date) : '—' }}</template>
                  <template v-else-if="column.key === 'item'">
                    <div>{{ item.reimbursement?.item || '（报销记录不可用）' }}</div>
                    <div class="muted">{{ item.reimbursement?.sourceTable }} · {{ item.reimbursement?.sourceNo }}</div>
                  </template>
                  <template v-else-if="column.key === 'amount'">{{ money(item.amount) }}</template>
                  <template v-else-if="column.key === 'invoice'">
                    <span>{{ item.reimbursement ? INVOICE_STATUS_NAMES[item.reimbursement.invoiceStatus] || item.reimbursement.invoiceStatus : '—' }}</span>
                  </template>
                </template>
              </a-table>
            </template>
          </a-table>
        </a-card>
      </a-tab-pane>
    </a-tabs>

    <a-card v-if="viewTab !== 'settlements'">
      <a-space wrap style="margin-bottom: 16px">
        <template v-if="viewTab === 'employee'">
          <a-select v-model:value="filters.advanceName" placeholder="垫资人" allow-clear show-search style="width: 150px" :options="advanceOptions" @change="search" />
          <a-select v-model:value="filters.paymentStatus" placeholder="支付状态" allow-clear style="width: 130px" @change="search">
            <a-select-option v-for="(label, key) in PAYMENT_STATUS_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
          </a-select>
          <a-select v-model:value="filters.invoiceStatus" placeholder="发票状态" allow-clear style="width: 120px" @change="search">
            <a-select-option v-for="(label, key) in INVOICE_STATUS_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
          </a-select>
        </template>
        <template v-else>
          <a-select v-model:value="filters.entityCode" placeholder="全部主体" allow-clear style="width: 150px" :options="entityOptions" @change="search" />
          <a-select v-model:value="filters.paymentStatus" placeholder="支付状态" allow-clear style="width: 130px" @change="search">
            <a-select-option v-for="(label, key) in PAYMENT_STATUS_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
          </a-select>
          <a-select v-model:value="filters.invoiceStatus" placeholder="发票状态" allow-clear style="width: 120px" @change="search">
            <a-select-option v-for="(label, key) in INVOICE_STATUS_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
          </a-select>
          <a-select v-model:value="filters.direction" placeholder="收支类型" allow-clear style="width: 120px" @change="search">
            <a-select-option v-for="(label, key) in REIMB_DIRECTION_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
          </a-select>
          <a-select v-model:value="filters.origin" placeholder="来源" allow-clear style="width: 100px" @change="search">
            <a-select-option v-for="(label, key) in ORIGIN_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
          </a-select>
          <a-select v-model:value="filters.payeeType" placeholder="支付对象" allow-clear style="width: 130px" @change="search">
            <a-select-option v-for="(label, key) in PAYEE_TYPE_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
          </a-select>
          <a-select v-model:value="filters.expenseNature" placeholder="费用性质" allow-clear style="width: 120px" @change="search">
            <a-select-option v-for="(label, key) in EXPENSE_NATURE_NAMES" :key="key" :value="key">{{ label }}</a-select-option>
          </a-select>
        </template>
        <a-input-search v-model:value="filters.keyword" placeholder="事由 / 经手人 / 发票号" style="width: 240px" allow-clear @search="search" />
        <a-checkbox v-model:checked="filters.problemOnly" @change="search">只看有问题</a-checkbox>
      </a-space>

      <a-table
        :data-source="items"
        :columns="columns"
        row-key="id"
        size="small"
        :loading="loading"
        :scroll="{ x: 1540 }"
        :pagination="{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (t: number) => `共 ${t} 笔`,
          onChange: onPageChange,
        }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'date'">
            <div>{{ day(record.date) }}</div>
            <div class="muted">{{ record.month }}</div>
          </template>
          <template v-else-if="column.key === 'source'">
            <a-tag :color="record.origin === 'MANUAL' ? 'gold' : record.sourceTable.includes('07') ? 'purple' : 'blue'">
              {{ record.origin === 'MANUAL' ? '手工' : record.sourceTable.includes('07') ? '2025主账' : '报销表' }}
            </a-tag>
            <div class="muted">{{ record.sourceNo }}</div>
          </template>
          <template v-else-if="column.key === 'item'">
            <div class="strong">{{ record.item }}</div>
            <div class="muted">{{ record.handler || '—' }} · {{ record.payerName || '—' }}</div>
          </template>
          <template v-else-if="column.key === 'direction'">
            <a-tag :color="record.direction === 'INCOME' ? 'green' : record.direction === 'EXPENSE' ? 'red' : 'default'">
              {{ REIMB_DIRECTION_NAMES[record.direction] }}
            </a-tag>
          </template>
          <template v-else-if="column.key === 'amount'">
            <b>{{ money(record.amountAbs) }}</b>
            <div v-if="Math.abs(record.amountOriginal) !== record.amountAbs" class="muted">原始 {{ money(record.amountOriginal) }}</div>
          </template>
          <template v-else-if="column.key === 'payee'">
            <div>{{ record.payeeType === 'SUPPLIER' ? record.payeeName || '—' : record.advanceName || record.payeeName || '—' }}</div>
            <a-tag v-if="record.payeeType !== 'UNKNOWN'" :color="record.payeeType === 'EMPLOYEE' ? 'cyan' : 'purple'" style="margin-top: 2px">
              {{ PAYEE_TYPE_NAMES[record.payeeType] }}
            </a-tag>
            <a-tag v-if="record.expenseNature !== 'UNKNOWN'" color="geekblue" style="margin-top: 2px">
              {{ EXPENSE_NATURE_NAMES[record.expenseNature] }}
            </a-tag>
          </template>
          <template v-else-if="column.key === 'account'">
            <div class="account">{{ record.account.code }} {{ record.account.name }}</div>
            <a-tag v-if="record.account.overridden" color="green" style="margin-top: 4px">人工</a-tag>
            <a-tag v-else-if="record.account.confidence != null" color="blue" style="margin-top: 4px">
              建议 {{ Math.round(record.account.confidence * 100) }}%
            </a-tag>
          </template>
          <template v-else-if="column.key === 'payment'">
            <a-tag :color="paymentColor(record.paymentStatus)">{{ PAYMENT_STATUS_NAMES[record.paymentStatus] || record.paymentStatus }}</a-tag>
            <div v-if="record.bankTime" class="muted">付 {{ day(record.bankTime) }}</div>
          </template>
          <template v-else-if="column.key === 'invoice'">
            <a-tag :color="record.invoiceStatus === 'MATCHED' ? 'green' : record.invoiceStatus === 'MISSING' ? 'red' : 'orange'">
              {{ INVOICE_STATUS_NAMES[record.invoiceStatus] || record.invoiceStatus }}
            </a-tag>
            <div v-if="record.invoiceNo" class="muted">{{ record.invoiceNo }}</div>
          </template>
          <template v-else-if="column.key === 'match'">
            <a-tag :color="matchColor(record.matchStatus)">{{ MATCH_STATUS_NAMES[record.matchStatus] }}</a-tag>
            <div v-if="record.matchedAmount" class="muted">已勾 {{ money(record.matchedAmount) }}</div>
          </template>
          <template v-else-if="column.key === 'action'">
            <a @click="openDetail(record)">详情</a>
            <a-divider v-if="canMatch && viewTab === 'employee'" type="vertical" />
            <a v-if="canMatch && viewTab === 'employee'" @click="openInvoiceMatch(record)">配票</a>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-drawer v-model:open="detailOpen" title="报销详情" :width="900" destroy-on-close>
      <a-spin :spinning="detailLoading">
        <template v-if="detail">
          <a-descriptions :column="2" size="small" bordered>
            <a-descriptions-item label="事由" :span="2">{{ detail.item }}</a-descriptions-item>
            <a-descriptions-item label="来源">{{ detail.sourceTable }} · {{ detail.sourceNo }}</a-descriptions-item>
            <a-descriptions-item label="日期">{{ day(detail.date) }}</a-descriptions-item>
            <a-descriptions-item label="经手人">{{ detail.handler || '—' }}</a-descriptions-item>
            <a-descriptions-item v-if="detail.payeeType === 'EMPLOYEE'" label="垫资人">{{ detail.advanceName || '—' }}</a-descriptions-item>
            <a-descriptions-item label="付款主体">{{ detail.payerName || '—' }}（{{ detail.payerCode || '—' }}）</a-descriptions-item>
            <a-descriptions-item label="费用主体">{{ detail.expenseEntityName || '—' }}</a-descriptions-item>
            <a-descriptions-item label="归属主体">{{ detail.attributionEntityCode || '—' }} · {{ detail.attributionBasis || '按付款主体' }}</a-descriptions-item>
            <a-descriptions-item label="金额">
              <b>{{ money(detail.amountAbs) }}</b>（{{ REIMB_DIRECTION_NAMES[detail.direction] }}）
            </a-descriptions-item>
            <a-descriptions-item label="发票号">{{ detail.invoiceNo || '—' }}</a-descriptions-item>
            <a-descriptions-item label="销方">{{ detail.sellerName || '—' }}</a-descriptions-item>
            <a-descriptions-item label="来源">
              <a-tag :color="detail.origin === 'MANUAL' ? 'gold' : 'blue'">{{ ORIGIN_NAMES[detail.origin] }}</a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="支付对象">
              {{ detail.payeeName || '待指定' }}
              <a-tag v-if="detail.payeeType !== 'UNKNOWN'" style="margin-left: 6px">{{ PAYEE_TYPE_NAMES[detail.payeeType] }}</a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="费用性质">{{ EXPENSE_NATURE_NAMES[detail.expenseNature] }}</a-descriptions-item>
            <a-descriptions-item label="结算批次">
              <template v-if="detail.settlement">
                {{ day(detail.settlement.date) }} · {{ money(detail.settlement.amount) }} · {{ detail.settlement.bankSerialNo || '无流水号' }}
              </template>
              <span v-else class="muted">未登记结算</span>
            </a-descriptions-item>
            <a-descriptions-item label="备注">{{ detail.remark || '—' }}</a-descriptions-item>
          </a-descriptions>

          <div class="account-editor">
            <div>
              <div class="editor-label">入账科目</div>
              <a-select
                v-model:value="accountCode"
                show-search
                :filter-option="filterAccount"
                style="width: 360px"
                :options="accountOptions"
                :disabled="!canMatch"
                @change="saveAccount"
              />
            </div>
            <a-space wrap>
              <a-tag v-if="detail.account.overridden" color="green">人工指定</a-tag>
              <a-tag v-else color="blue">规则建议</a-tag>
              <a-button v-if="canMatch" ghost @click="openPayee(detail)">设置支付对象</a-button>
              <template v-if="detail.origin === 'MANUAL' && canImport">
                <a-button ghost @click="openEntry(detail)">编辑</a-button>
                <a-button danger ghost @click="removeManual(detail)">删除</a-button>
              </template>
              <a-button v-if="canMatch" type="primary" ghost @click="openMatch('REIMB_BANK')">配银行流水</a-button>
              <a-button v-if="canMatch" type="primary" ghost @click="openMatch('INVOICE_REIMB')">配发票</a-button>
            </a-space>
          </div>

          <a-row :gutter="16" style="margin-top: 18px">
            <a-col :span="12">
              <h4>可能对应的银行流水</h4>
              <a-empty v-if="!detail.bankCandidates?.length" description="近 ±15 天无同额支出" :image-style="{ height: '40px' }" />
              <div v-for="b in detail.bankCandidates" :key="b.id" class="candidate-line">
                <div>
                  <div>{{ day(b.txnDate) }} · {{ b.counterpartyName }}</div>
                  <div class="muted">{{ b.memo || b.txnType || '' }}</div>
                </div>
                <b>{{ money(b.amount) }}</b>
              </div>
            </a-col>
            <a-col :span="12">
              <h4>可能对应的发票</h4>
              <a-empty v-if="!detail.invoiceCandidates?.length" description="近 ±30 天无同额进项票" :image-style="{ height: '40px' }" />
              <div v-for="inv in detail.invoiceCandidates" :key="inv.id" class="candidate-line">
                <div>
                  <div>{{ day(inv.invoiceDate) }} · {{ inv.sellerName }}</div>
                  <div class="muted">{{ inv.invoiceNo }}</div>
                </div>
                <b>{{ money(inv.total) }}</b>
              </div>
            </a-col>
          </a-row>

          <h4 style="margin-top: 20px">已关联勾稽</h4>
          <a-empty v-if="!detail.matchItems?.length" description="暂无勾稽记录" :image-style="{ height: '40px' }" />
          <div v-for="item in detail.matchItems" :key="item.id" class="match-row">
            <span>{{ item.leftType }} → {{ item.rightType }}</span>
            <b>{{ money(item.amount) }}</b>
          </div>
        </template>
      </a-spin>
    </a-drawer>

    <a-modal
      v-model:open="entryOpen"
      :title="entryId ? '编辑手工报销' : '手工录入报销'"
      :confirm-loading="entrySaving"
      width="780px"
      destroy-on-close
      @ok="saveEntry"
    >
      <a-form layout="vertical">
        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="日期" required>
              <a-date-picker v-model:value="entryForm.date" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="金额" required>
              <a-input-number v-model:value="entryForm.amount" :min="0.01" :precision="2" style="width: 100%" prefix="¥" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="收支类型">
              <a-select v-model:value="entryForm.direction">
                <a-select-option value="EXPENSE">支出</a-select-option>
                <a-select-option value="INCOME">收入</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="事由" required>
          <a-input v-model:value="entryForm.item" placeholder="例如：世纪汇门店 11 月保洁费" />
        </a-form-item>
        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="经手人">
              <a-input v-model:value="entryForm.handler" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="付款主体">
              <a-select v-model:value="entryForm.payerCode" allow-clear :options="entityOptions" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="费用主体">
              <a-select v-model:value="entryForm.expenseEntityCode" allow-clear :options="entityOptions" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="费用归属主体" required>
          <a-select v-model:value="entryForm.attributionEntityCode" :options="entityOptions" />
        </a-form-item>

        <a-divider orientation="left" style="margin: 8px 0 12px">支付对象</a-divider>
        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="类型" required>
              <a-radio-group v-model:value="entryForm.payeeType" button-style="solid">
                <a-radio-button value="EMPLOYEE">员工垫资</a-radio-button>
                <a-radio-button value="SUPPLIER">对公供应商</a-radio-button>
              </a-radio-group>
            </a-form-item>
          </a-col>
          <a-col v-if="entryForm.payeeType === 'EMPLOYEE'" :span="16">
            <a-form-item label="垫资员工" required>
              <a-select
                v-model:value="entryForm.payeeUserId"
                show-search
                allow-clear
                option-filter-prop="label"
                :options="employeeOptions"
                placeholder="按姓名搜索"
              />
            </a-form-item>
          </a-col>
          <a-col v-else :span="16">
            <a-form-item label="收款供应商" required>
              <a-select
                v-model:value="entryForm.payeeSupplierId"
                show-search
                allow-clear
                option-filter-prop="label"
                :options="supplierOptions"
                placeholder="按名称搜索"
              />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item v-if="entryForm.payeeType === 'SUPPLIER'" label="费用性质" required>
          <a-radio-group v-model:value="entryForm.expenseNature">
            <a-radio value="EXPENSE">费用化</a-radio>
            <a-radio value="COST">进成本</a-radio>
          </a-radio-group>
        </a-form-item>

        <a-row :gutter="12">
          <a-col :span="8">
            <a-form-item label="发票号">
              <a-input v-model:value="entryForm.invoiceNo" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="销方">
              <a-input v-model:value="entryForm.sellerName" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="入账科目（可空）">
              <a-select
                v-model:value="entryForm.accountCode"
                show-search
                allow-clear
                :filter-option="filterAccount"
                :options="accountOptions"
              />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="备注">
          <a-textarea v-model:value="entryForm.remark" :rows="2" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal
      v-model:open="payeeOpen"
      title="设置支付对象"
      :confirm-loading="payeeSaving"
      width="520px"
      destroy-on-close
      @ok="savePayee"
    >
      <a-form layout="vertical">
        <a-form-item label="支付对象类型" required>
          <a-radio-group v-model:value="payeeForm.payeeType">
            <a-radio value="EMPLOYEE">员工垫资</a-radio>
            <a-radio value="SUPPLIER">对公供应商</a-radio>
            <a-radio value="UNKNOWN">待指定</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="payeeForm.payeeType === 'EMPLOYEE'" label="垫资员工" required>
          <a-select
            v-model:value="payeeForm.payeeUserId"
            show-search
            allow-clear
            option-filter-prop="label"
            :options="employeeOptions"
          />
        </a-form-item>
        <a-form-item v-if="payeeForm.payeeType === 'SUPPLIER'" label="收款供应商" required>
          <a-select
            v-model:value="payeeForm.payeeSupplierId"
            show-search
            allow-clear
            option-filter-prop="label"
            :options="supplierOptions"
          />
        </a-form-item>
        <a-form-item v-if="payeeForm.payeeType === 'SUPPLIER'" label="费用性质" required>
          <a-radio-group v-model:value="payeeForm.expenseNature">
            <a-radio value="EXPENSE">费用化</a-radio>
            <a-radio value="COST">进成本</a-radio>
          </a-radio-group>
        </a-form-item>
      </a-form>
    </a-modal>

    <SettleModal
      v-if="settleState.open"
      v-model:open="settleState.open"
      :groups="employeeSummary.employees"
      :entities="entities"
      :initial-payee="settleState.payee"
      :initial-payer="settleState.payer"
      @changed="onSettled"
    />

    <MatchDrawer
      v-if="matchState.open"
      v-model:open="matchState.open"
      :type="matchState.type"
      left-type="REIMBURSEMENT"
      :left-id="detail?.id || ''"
      @changed="onMatchChanged"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { Modal, message } from 'ant-design-vue'
import {
  EXPENSE_NATURE_NAMES,
  INVOICE_STATUS_NAMES,
  MATCH_STATUS_NAMES,
  ORIGIN_NAMES,
  PAYEE_TYPE_NAMES,
  PAYMENT_STATUS_NAMES,
  REIMB_DIRECTION_NAMES,
  financeGroupApi,
  type FgAccount,
  type FgEmployee,
  type FgEntity,
  type FgSupplier,
  type Reimbursement,
  type ReimbursementDetail,
  type ReimbursementEmployeeSummary,
  type ReimbursementSettlementBatch,
} from '@/api/finance-group'
import { useAuthStore } from '@/stores/auth'
import MatchDrawer from '../components/MatchDrawer.vue'
import SettleModal from './components/SettleModal.vue'

const auth = useAuthStore()
const canMatch = computed(() => auth.hasPerm('finance:group:match'))
const canImport = computed(() => auth.hasPerm('finance:group:import'))
const viewTab = ref<'employee' | 'other' | 'settlements'>('employee')
const loading = ref(false)
const detailLoading = ref(false)
const items = ref<Reimbursement[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const summary = ref({ total: 0, expenseAmount: 0, paid: 0, unpaid: 0, toConfirm: 0, missingInvoice: 0 })
const employeeSummary = ref<ReimbursementEmployeeSummary>({
  totalCount: 0,
  totalAmount: 0,
  missingInvoice: 0,
  employeeCount: 0,
  employees: [],
})
const entities = ref<FgEntity[]>([])
const monthDate = ref<Dayjs | null>(null)
const filters = reactive<{
  entityCode?: string
  paymentStatus?: string
  invoiceStatus?: string
  direction?: string
  origin?: string
  payeeType?: string
  expenseNature?: string
  advanceName?: string
  keyword?: string
  problemOnly: boolean
}>({ problemOnly: false })
const detailOpen = ref(false)
const detail = ref<ReimbursementDetail | null>(null)
const accounts = ref<FgAccount[]>([])
const accountCode = ref<string>()
const matchState = reactive<{ open: boolean; type: string }>({ open: false, type: 'REIMB_BANK' })
const settleState = reactive<{ open: boolean; payee?: string; payer?: string }>({ open: false })
const employees = ref<FgEmployee[]>([])
const suppliers = ref<FgSupplier[]>([])
const entryOpen = ref(false)
const entrySaving = ref(false)
const entryId = ref<string | null>(null)
const entryForm = reactive<any>({})
const payeeOpen = ref(false)
const payeeSaving = ref(false)
const payeeTargetId = ref<string>()
const payeeForm = reactive<any>({})
const settlementLoading = ref(false)
const settlementItems = ref<ReimbursementSettlementBatch[]>([])
const settlementTotal = ref(0)
const settlementPage = ref(1)
const settlementPageSize = ref(20)
const settlementMonthDate = ref<Dayjs | null>(null)
const settlementPayee = ref('')

const subtitle = computed(() => {
  if (viewTab.value === 'employee') return '员工垫资报销：按垫资人汇总待付，批量登记真实银行付款，发票单独勾对'
  if (viewTab.value === 'settlements') return '每次批量付款的批次记录，可展开核对明细并撤销'
  return '对公及其他报销：入账科目、支付状态、银行流水与发票比对'
})

const columns = [
  { title: '日期', key: 'date', width: 100, fixed: 'left' as const },
  { title: '来源', key: 'source', width: 105 },
  { title: '事由 / 经手人', key: 'item', width: 260 },
  { title: '类型', key: 'direction', width: 80 },
  { title: '金额', key: 'amount', width: 140, align: 'right' as const },
  { title: '支付对象', key: 'payee', width: 150 },
  { title: '入账科目', key: 'account', width: 190 },
  { title: '支付', key: 'payment', width: 110 },
  { title: '发票', key: 'invoice', width: 110 },
  { title: '勾稽', key: 'match', width: 105 },
  { title: '操作', key: 'action', width: 110, fixed: 'right' as const },
]
const groupColumns = [
  { title: '垫资人', key: 'name', width: 190 },
  { title: '待付金额', key: 'amount', width: 140, align: 'right' as const },
  { title: '笔数', key: 'count', width: 90 },
  { title: '缺发票', key: 'missingInvoice', width: 100 },
  { title: '未付区间', key: 'range', width: 210 },
  { title: '操作', key: 'action', width: 90, fixed: 'right' as const },
]
const settlementColumns = [
  { title: '支付日期', key: 'date', width: 110 },
  { title: '垫资人 / 付款主体', key: 'payee', width: 200 },
  { title: '笔数', key: 'count', width: 80 },
  { title: '实付金额', key: 'amount', width: 140, align: 'right' as const },
  { title: '银行流水号', key: 'serial', width: 170 },
  { title: '备注', key: 'remark', width: 200 },
  { title: '登记', key: 'created', width: 110 },
  { title: '操作', key: 'action', width: 80, fixed: 'right' as const },
]
const settlementItemColumns = [
  { title: '日期', key: 'date', width: 110 },
  { title: '事由 / 来源', key: 'item', width: 330 },
  { title: '金额', key: 'amount', width: 130, align: 'right' as const },
  { title: '发票', key: 'invoice', width: 100 },
]

const entityOptions = computed(() => entities.value.map((e) => ({ value: e.code, label: `${e.code} · ${e.name}` })))
const advanceOptions = computed(() =>
  employeeSummary.value.employees.map((group) => ({ value: group.name, label: `${group.name} · ${money(group.amount)}` })),
)
const accountOptions = computed(() =>
  accounts.value.map((a) => ({ value: a.code, label: `${a.code} ${a.name}`, name: a.name })),
)
const employeeOptions = computed(() =>
  employees.value.map((e) => ({ value: e.id, label: `${e.name}（${e.username}）${e.phoneMasked ? ' · ' + e.phoneMasked : ''}` })),
)
const supplierOptions = computed(() => suppliers.value.map((s) => ({ value: s.id, label: s.name })))
const groupRow = (record: ReimbursementEmployeeSummary['employees'][number]) => ({
  style: { cursor: canMatch.value ? 'pointer' : 'default' },
  onClick: () => {
    if (canMatch.value) openSettle(record.name, record.payerCodes.length === 1 ? record.payerCodes[0] : undefined)
  },
})

function money(v: number | null | undefined) {
  return `¥${Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function day(v: string) {
  return dayjs(v).format('YYYY-MM-DD')
}
function paymentColor(status: string) {
  return status === 'PAID' ? 'green' : status === 'UNPAID' ? 'red' : status === 'TO_CONFIRM' ? 'orange' : 'default'
}
function matchColor(status: string) {
  return status === 'SETTLED' || status === 'CONFIRMED' ? 'green' : status === 'SUGGESTED' ? 'orange' : 'default'
}
function filterAccount(input: string, option: any) {
  return `${option.label}`.toLowerCase().includes(input.toLowerCase())
}

async function load() {
  loading.value = true
  try {
    const month = monthDate.value?.format('YYYY-MM')
    if (viewTab.value === 'employee') {
      const [list, emp] = await Promise.all([
        financeGroupApi.reimbursements({
          page: page.value,
          pageSize: pageSize.value,
          month,
          scope: 'EMPLOYEE',
          advanceName: filters.advanceName,
          paymentStatus: filters.paymentStatus,
          invoiceStatus: filters.invoiceStatus,
          keyword: filters.keyword,
          problemOnly: filters.problemOnly ? 'true' : undefined,
        }),
        financeGroupApi.reimbursementEmployeeSummary(),
      ])
      items.value = list.items
      total.value = list.total
      employeeSummary.value = emp
    } else {
      const [list, sum] = await Promise.all([
        financeGroupApi.reimbursements({
          page: page.value,
          pageSize: pageSize.value,
          month,
          scope: 'OTHER',
          entityCode: filters.entityCode,
          paymentStatus: filters.paymentStatus,
          invoiceStatus: filters.invoiceStatus,
          direction: filters.direction,
          origin: filters.origin,
          payeeType: filters.payeeType,
          expenseNature: filters.expenseNature,
          keyword: filters.keyword,
          problemOnly: filters.problemOnly ? 'true' : undefined,
        }),
        financeGroupApi.reimbursementSummary(month, 'OTHER'),
      ])
      items.value = list.items
      total.value = list.total
      summary.value = sum
    }
  } finally {
    loading.value = false
  }
}
function search() {
  page.value = 1
  load()
}
function onPageChange(p: number, ps: number) {
  page.value = p
  pageSize.value = ps
  load()
}
function onTabChange(key: string | number) {
  viewTab.value = String(key) as typeof viewTab.value
  if (viewTab.value === 'settlements') {
    loadSettlements()
    return
  }
  if (viewTab.value === 'other') filters.advanceName = undefined
  search()
}
function refreshCurrent() {
  if (viewTab.value === 'settlements') loadSettlements()
  else load()
}

async function loadSettlements() {
  settlementLoading.value = true
  try {
    const result = await financeGroupApi.reimbursementSettlements({
      page: settlementPage.value,
      pageSize: settlementPageSize.value,
      month: settlementMonthDate.value?.format('YYYY-MM'),
      payeeName: settlementPayee.value.trim() || undefined,
    })
    settlementItems.value = result.items
    settlementTotal.value = result.total
  } finally {
    settlementLoading.value = false
  }
}
function searchSettlements() {
  settlementPage.value = 1
  loadSettlements()
}
function onSettlementPageChange(p: number, ps: number) {
  settlementPage.value = p
  settlementPageSize.value = ps
  loadSettlements()
}
function voidSettlement(row: ReimbursementSettlementBatch) {
  Modal.confirm({
    title: '撤销结算批次',
    content: `将把「${row.payeeName}」${row.items.length} 笔报销还原为结算前状态，并删除 ${day(row.date)} · ${money(row.amount)} 的批次记录。`,
    okText: '撤销批次',
    cancelText: '取消',
    okType: 'danger',
    async onOk() {
      await financeGroupApi.voidReimbursementSettlement(row.id)
      message.success('结算批次已撤销，报销状态已还原')
      await loadSettlements()
    },
  })
}

function openSettle(payee?: string, payer?: string) {
  settleState.payee = payee
  settleState.payer = payer
  settleState.open = true
}
async function onSettled() {
  if (viewTab.value === 'settlements') await loadSettlements()
  else await load()
}

async function openDetail(row: Reimbursement, open = true) {
  if (open) detailOpen.value = true
  detail.value = null
  detailLoading.value = true
  try {
    const [data, acc] = await Promise.all([
      financeGroupApi.reimbursementDetail(row.id),
      canMatch.value ? financeGroupApi.accounts('', 200) : Promise.resolve([]),
    ])
    detail.value = data
    accountCode.value = data.account.code
    accounts.value = acc
  } finally {
    detailLoading.value = false
  }
}
async function openInvoiceMatch(row: Reimbursement) {
  await openDetail(row, false)
  openMatch('INVOICE_REIMB')
}

async function saveAccount(code: string) {
  if (!detail.value) return
  await financeGroupApi.updateReimbursementAccount(detail.value.id, code)
  message.success('科目已更新')
  await load()
  detail.value = await financeGroupApi.reimbursementDetail(detail.value.id)
}

function openMatch(type: string) {
  matchState.type = type
  matchState.open = true
}
async function onMatchChanged() {
  await load()
  if (detail.value) detail.value = await financeGroupApi.reimbursementDetail(detail.value.id)
}

function resetEntryForm(row?: Reimbursement) {
  Object.assign(entryForm, {
    date: row ? dayjs(row.date) : dayjs(),
    amount: row ? row.amountAbs : undefined,
    direction: row?.direction === 'INCOME' ? 'INCOME' : 'EXPENSE',
    item: row?.item || '',
    handler: row?.handler || '',
    payerCode: row?.payerCode || undefined,
    expenseEntityCode: row?.expenseEntityCode || undefined,
    attributionEntityCode: row?.attributionEntityCode || undefined,
    payeeType: row?.payeeType === 'SUPPLIER' ? 'SUPPLIER' : 'EMPLOYEE',
    payeeUserId: row?.payeeUserId || undefined,
    payeeSupplierId: row?.payeeSupplierId || undefined,
    expenseNature: row?.expenseNature && row.expenseNature !== 'UNKNOWN' ? row.expenseNature : undefined,
    invoiceNo: row?.invoiceNo || '',
    sellerName: row?.sellerName || '',
    accountCode: row?.account?.overridden ? row.account.code : undefined,
    remark: row?.remark || '',
  })
}

function openEntry(row?: Reimbursement) {
  entryId.value = row?.id || null
  resetEntryForm(row)
  entryOpen.value = true
}

async function saveEntry() {
  if (!entryForm.date || !entryForm.item?.trim() || !entryForm.amount || !entryForm.attributionEntityCode) {
    message.warning('请填写日期、事由、金额和费用归属主体')
    return
  }
  if (entryForm.payeeType === 'EMPLOYEE' && !entryForm.payeeUserId) {
    message.warning('请选择垫资员工')
    return
  }
  if (entryForm.payeeType === 'SUPPLIER' && (!entryForm.payeeSupplierId || !entryForm.expenseNature)) {
    message.warning('对公支付请选择供应商并区分费用化 / 进成本')
    return
  }
  const payload = {
    date: entryForm.date.format('YYYY-MM-DD'),
    amount: Number(entryForm.amount),
    direction: entryForm.direction,
    item: entryForm.item.trim(),
    handler: entryForm.handler || undefined,
    payerCode: entryForm.payerCode || undefined,
    expenseEntityCode: entryForm.expenseEntityCode || undefined,
    attributionEntityCode: entryForm.attributionEntityCode,
    payeeType: entryForm.payeeType,
    payeeUserId: entryForm.payeeType === 'EMPLOYEE' ? entryForm.payeeUserId : undefined,
    payeeSupplierId: entryForm.payeeType === 'SUPPLIER' ? entryForm.payeeSupplierId : undefined,
    expenseNature: entryForm.payeeType === 'SUPPLIER' ? entryForm.expenseNature : undefined,
    invoiceNo: entryForm.invoiceNo || undefined,
    sellerName: entryForm.sellerName || undefined,
    accountCode: entryForm.accountCode || undefined,
    remark: entryForm.remark || undefined,
  }
  entrySaving.value = true
  try {
    if (entryId.value) {
      await financeGroupApi.updateReimbursement(entryId.value, payload)
      message.success('报销已更新')
    } else {
      await financeGroupApi.createReimbursement(payload)
      message.success('手工报销已录入')
    }
    entryOpen.value = false
    await load()
    if (detail.value) detail.value = await financeGroupApi.reimbursementDetail(detail.value.id)
  } finally {
    entrySaving.value = false
  }
}

function removeManual(row: Reimbursement) {
  Modal.confirm({
    title: '删除手工报销',
    content: `${row.item} · ${money(row.amountAbs)}，删除后不可恢复。`,
    okText: '删除',
    okType: 'danger',
    async onOk() {
      await financeGroupApi.deleteReimbursement(row.id)
      message.success('已删除')
      detailOpen.value = false
      await load()
    },
  })
}

function openPayee(row: Reimbursement) {
  payeeTargetId.value = row.id
  Object.assign(payeeForm, {
    payeeType: row.payeeType || 'UNKNOWN',
    payeeUserId: row.payeeUserId || undefined,
    payeeSupplierId: row.payeeSupplierId || undefined,
    expenseNature: row.expenseNature && row.expenseNature !== 'UNKNOWN' ? row.expenseNature : undefined,
  })
  payeeOpen.value = true
}

async function savePayee() {
  if (payeeForm.payeeType === 'EMPLOYEE' && !payeeForm.payeeUserId) {
    message.warning('请选择垫资员工')
    return
  }
  if (payeeForm.payeeType === 'SUPPLIER' && (!payeeForm.payeeSupplierId || !payeeForm.expenseNature)) {
    message.warning('对公支付请选择供应商并区分费用化 / 进成本')
    return
  }
  payeeSaving.value = true
  try {
    await financeGroupApi.updateReimbursementPayee(payeeTargetId.value!, {
      payeeType: payeeForm.payeeType,
      payeeUserId: payeeForm.payeeType === 'EMPLOYEE' ? payeeForm.payeeUserId : undefined,
      payeeSupplierId: payeeForm.payeeType === 'SUPPLIER' ? payeeForm.payeeSupplierId : undefined,
      expenseNature: payeeForm.payeeType === 'SUPPLIER' ? payeeForm.expenseNature : 'UNKNOWN',
    })
    message.success('支付对象已更新')
    payeeOpen.value = false
    await load()
    if (detail.value) detail.value = await financeGroupApi.reimbursementDetail(detail.value.id)
  } finally {
    payeeSaving.value = false
  }
}

onMounted(async () => {
  const [entityRows, employeeRows, supplierRows] = await Promise.all([
    financeGroupApi.entities(),
    financeGroupApi.employees('', 200),
    financeGroupApi.metaSuppliers('', 200),
  ])
  entities.value = entityRows
  employees.value = employeeRows
  suppliers.value = supplierRows
  await load()
})
</script>

<style scoped>
.subtle { color: #8c7a68; font-size: 13px; margin-top: 4px; }
.strong { color: #4b3621; font-weight: 500; }
.muted { color: #9a8a78; font-size: 12px; }
.pending-amount { color: #b03a2e; }
.danger-link { color: #b03a2e; }
.account { color: #4b3621; font-size: 12px; }
.account-editor {
  margin-top: 16px;
  padding: 14px 16px;
  border: 1px solid #efe2d2;
  border-radius: 10px;
  background: #fffdf9;
  display: flex;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  align-items: center;
}
.editor-label { color: #8c7a68; font-size: 12px; margin-bottom: 6px; }
.candidate-line {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed #f1e7da;
  font-size: 13px;
}
.match-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #f1e7da; font-size: 13px; }
</style>