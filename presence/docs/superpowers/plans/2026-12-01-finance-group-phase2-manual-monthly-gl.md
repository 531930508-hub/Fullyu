# 集团财务 Phase 2 Implementation Plan — 报销增强、月结对账、异常处置闭环、总账与金蝶

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在既有集团财务模块上补齐四件事：报销手工录入与支付对象/费用性质、月结供应商三方对账、异常处置到手工凭证的闭环、按金蝶维度录入总账凭证并只能写入金蝶测试账套。

**Architecture:** 全部为增量改动。`fg_reimbursement`/`fg_supplier`/`fg_exception` 增列；新增月结明细表 `fg_monthly_detail`、异常码模板表 `fg_exception_template`、总账凭证 `fg_gl_voucher`/`fg_gl_voucher_entry`、金蝶写前快照 `fg_kingdee_snapshot`；新数据集 `MONTHLY_DETAIL`。总账模块只做凭证草稿、确认与导出，不维护余额表，不替代金蝶总账；金蝶是唯一法定账。金蝶适配层集中在一个 service：`/kapi/oauth2/getToken` 取 token（缓存到过期前）、`/kapi/v2/gl/gl_voucher/save` 写暂存、`voucherQuery`/`voucherListQuery` 写前快照；不做 submit/audit。字段映射集中在单一映射文件，连接参数只从环境变量读取。

**Tech Stack:** 现有 Vue 3.4 + Ant Design Vue 4.1，NestJS 10 + Prisma 5 + MySQL，exceljs，Jest。

**已确认口径（2026-12-01，18:xx 更新）:**
- 金蝶：连接**苍穹 OpenAPI**（`fullyu.kdgalaxy.com`、`/kapi/*`，与云星空 SaaS 是两套产品），允许连**生产正式账套**；凭据在 `~/.fullyu-secrets/kingdee.env`，不进仓库、不回显。所有写入逐张凭证确认，写前先查当期凭证做快照。
- 系统发布目标：presence **生产环境 120.55**；发布动作本身仍需执行前单独确认，按 `docs/deploy/发布标准流程.md` 做备份与回滚准备。
- 月结：美团打车、美团用餐、美团外卖、京东京采、顺丰快递、跨越速运六条业务线为大头，账单稍后提供；本期先做标准版通用明细导入，其余小供应商手工导入。
- 垫资员工：绑定在场用户 `User.id`，同时保存姓名快照；没有在场账号的人无法录入为员工垫资，进异常池待补。
- 正式凭证：手工凭证与异常生成凭证由田昊逐张确认；规则凭证仍只有 R-09 可转正式，其余保持建议（R-09 生成在后续凭证中心任务，不在本计划）。
- 异常账务：按异常码预置模板（E-01～E-16 来自现有例外台账），新场景通过模板目录新增，不改代码；账务建议是"建议草稿"，必须人工确认后才生成凭证，不猜科目、不猜税率。

**范围边界:**
- 只改 `fg_*` 新表/新列与集团财务新页面；不改任何在场业务表、订单、会员卡、进销存、`presence_finance_*`。
- 总账模块不含：自动记账规则、余额表、结账/反结账、报表、内部往来、管理损益。
- 金蝶接口只做"凭证暂存（Save）"，不做自动提交/审核；审核仍在金蝶内由人完成。
- 月结本期只做明细/发票/付款三方对账，不自动生成月结计提凭证。
- 发布目标 presence 生产；测试服 8.133 可先验收。真正的生产发布、生产库变更、金蝶生产写入都在执行前单独确认。
- 金蝶凭据只配置在目标服务器环境变量；测试环境默认不配置生产凭据，避免误写。

---

## 数据模型变更

### 1. `fg_reimbursement` 增列

```prisma
enum FgReimbOrigin {
  IMPORT
  MANUAL
}

enum FgPayeeType {
  UNKNOWN
  EMPLOYEE
  SUPPLIER
}

enum FgExpenseNature {
  UNKNOWN
  EXPENSE
  COST
}
```

| 列 | 类型 | 说明 |
|---|---|---|
| `origin` | `FgReimbOrigin @default(IMPORT)` | 手工录入行 `MANUAL`，`sourceTable='MANUAL'`，`sourceNo='MR-YYYYMM-###'` |
| `payeeType` | `FgPayeeType @default(UNKNOWN)` | 员工垫资 / 对公直付 / 待认领 |
| `payeeUserId` | `String? @db.VarChar(30)` | 绑定 `users.id`，仅员工垫资 |
| `payeeName` | `String? @db.VarChar(100)` | 姓名快照（`nickname`） |
| `payeeSupplierId` | `String? @db.VarChar(30)` | 对公直付时指向 `fg_supplier.id` |
| `expenseNature` | `FgExpenseNature @default(UNKNOWN)` | 费用化 / 进成本；对公直付必填 |
| `attachments` | `Json?` | 手工录入的附件说明/链接（可选） |

索引：`@@index([payeeType])`、`@@index([payeeUserId])`、`@@index([payeeSupplierId])`、`@@index([origin])`。

导入行不回填猜测：支付对象一律 `UNKNOWN`，界面提供「支付对象=经办人」一键设置（经办人需能匹配到在场用户，匹配不到则要求手工选择）。

### 2. `fg_supplier` 增列

```prisma
enum FgSettlementMode {
  OTHER
  PER_ORDER
  MONTHLY
}
```

| 列 | 类型 | 说明 |
|---|---|---|
| `settlementMode` | `FgSettlementMode @default(OTHER)` | 月结供应商标记 |
| `settlementDay` | `Int?` | 月结日（1–31） |
| `billingCycle` | `String? @db.VarChar(30)` | 账期说明，如 "自然月"、"次月 15 日" |
| `defaultExpenseNature` | `FgExpenseNature?` | 该供应商直付默认费用/成本，仅作默认值 |

### 3. 新表 `fg_monthly_detail`（月结账单明细）

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | `String @id` | |
| `dedupeKey` | `String @unique @db.VarChar(191)` | `sha256(供应商|账期|明细单号|日期|金额)` |
| `supplierId` | `String?` | 可空，导入时按名称归并 |
| `supplierName` | `String @db.VarChar(255)` | |
| `entityCode` | `String? @db.VarChar(10)` | 归属主体，可空 |
| `period` | `String @db.VarChar(7)` | `YYYY-MM` |
| `detailNo` | `String @db.VarChar(80)` | 行程单/订单/运单号 |
| `detailDate` | `DateTime @db.Date` | |
| `amount` | `Decimal(18,2)` | |
| `taxAmount` | `Decimal(18,2)?` | |
| `businessLine` | `String? @db.VarChar(50)` | 业务线：美团打车/美团用餐/美团外卖/京东京采/顺丰快递/跨越速运，其他可自由填 |
| `category` | `String? @db.VarChar(50)` | 打车/餐饮/快递/采购等 |
| `userRef` | `String? @db.VarChar(100)` | 使用人原文 |
| `storeName` | `String? @db.VarChar(100)` | |
| `remark` | `String? @db.Text` | |
| `rawJson` | `Json?` | 原始行，用于定位 |
| `sourceFile` | `String @db.VarChar(255)` | |
| `sourceRow` | `Int` | |
| `importBatchId` | `String @db.VarChar(30)` | |
| `createdAt` | `DateTime` | |

索引：`[supplierId, period]`、`[period]`、`[importBatchId]`。

### 4. `fg_exception` 增列/枚举扩展

```prisma
enum FgExceptionStatus {
  OPEN
  IN_PROGRESS
  CLOSED
}

enum FgHandlingMethod {
  UNSET
  MANUAL_VOUCHER
  NO_ACCOUNTING
  DATA_FIX
  WAIT_EVIDENCE
}
```

| 列 | 类型 | 说明 |
|---|---|---|
| `period` | `String? @db.VarChar(7)` | 涉及期间，便于定位 |
| `detail` | `String? @db.Text` | 更细的事实描述（定位到文件/行/对象） |
| `evidenceJson` | `Json?` | 关联样本：`[{type,id,label,amount,date}]`，详情接口实时构建 |
| `suggestionJson` | `Json?` | 账务建议：`{note, lines:[{summary,accountCode,accountName,debit,credit,aux}]}`，可编辑 |
| `handlingMethod` | `FgHandlingMethod @default(UNSET)` | |
| `voucherId` | `String? @db.VarChar(30)` | 关联总账凭证 |

关闭规则（服务端强制）：
- `MANUAL_VOUCHER`：`voucherId` 必须指向已确认凭证，凭证确认后自动关闭异常。
- `NO_ACCOUNTING` / `DATA_FIX`：允许关闭，但 `result` 必填。
- `WAIT_EVIDENCE`：只能 `IN_PROGRESS`，不能关闭。

### 4b. 新表 `fg_exception_template`（异常码模板，可扩展）

| 列 | 类型 | 说明 |
|---|---|---|
| `code` | `String @id @db.VarChar(20)` | 异常码，如 `E-01`；新场景直接新增行 |
| `category` | `String @db.VarChar(50)` | 如 `E01 缺票` |
| `title` | `String @db.VarChar(200)` | 简短标题 |
| `detailTemplate` | `String? @db.Text` | 详细说明模板（占位符后续替换） |
| `suggestionJson` | `Json?` | 账务建议草稿（分录行/说明/需确认标记） |
| `defaultHandling` | `FgHandlingMethod` | 默认处理方式 |
| `ownerRole` | `String? @db.VarChar(50)` | 建议责任角色 |
| `active` | `Boolean @default(true)` | |
| `sortOrder` | `Int @default(100)` | |
| `updatedAt` | `DateTime @updatedAt` | |

种子：按现有 E-01～E-16 写入；建议内容标注"建议口径，需确认"。新增异常码通过页面（`finance:group:settings`）或种子扩展，不改代码逻辑。月结六条业务线作为业务线预置项（前端下拉常量 + 明细自由文本），不单独建表。

### 5. 总账凭证

```prisma
enum FgVoucherStatus {
  DRAFT
  CONFIRMED
  EXPORTED
  FAILED
}

enum FgVoucherSource {
  MANUAL
  EXCEPTION
}
```

`fg_gl_voucher`：

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | `String @id` | |
| `voucherNo` | `String @unique @db.VarChar(30)` | 内部号 `FG-YYYYMM-####` |
| `voucherWord` | `String @db.VarChar(10)` | 记/收/付/转，默认记 |
| `bookCode` | `String @db.VarChar(30)` | 金蝶账簿/账套编码 |
| `entityCode` | `String @db.VarChar(10)` | 记账主体 |
| `period` | `String @db.VarChar(7)` | |
| `voucherDate` | `DateTime @db.Date` | |
| `currency` | `String @default("CNY")` | |
| `exchangeRate` | `Decimal(18,6) @default(1)` | |
| `status` | `FgVoucherStatus @default(DRAFT)` | |
| `sourceType` | `FgVoucherSource @default(MANUAL)` | |
| `sourceId` | `String? @db.VarChar(30)` | 异常 id 等 |
| `remark` | `String? @db.Text` | |
| `totalDebit` / `totalCredit` | `Decimal(18,2)` | |
| `kingdeeVoucherNo` | `String? @db.VarChar(50)` | |
| `exportedAt` | `DateTime?` | |
| `exportError` | `String? @db.Text` | |
| `createdBy/confirmedBy` | `String @db.VarChar(100)` | |
| `confirmedAt` | `DateTime?` | |

`fg_gl_voucher_entry`：`voucherId`、`lineNo`、`summary`、`accountCode`、`accountName`、`debit`、`credit`、`auxJson`（按金蝶维度存：`supplier/customer/employee/department/project/material/bankAccount/cashflow`），唯一 `[voucherId, lineNo]`。

`fg_kingdee_snapshot`：`period`、`bookCode`、`payload Json`、`createdBy`、`createdAt`，每次金蝶写操作前保存当期凭证查询结果，作为回滚证据。

### 6. 只新增 SQL

新增 `apps/server/prisma/additive-finance-group-v2.sql`：新枚举值用 `MODIFY COLUMN`，新表 `CREATE TABLE IF NOT EXISTS`，不写任何 `DROP`/`UPDATE` 存量数据。

---

## 服务端接口

### 报销

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | `/finance-group/reimbursements` | `finance:group:import` | 手工录入，生成 `MR-YYYYMM-###`，校验支付对象 |
| PATCH | `/finance-group/reimbursements/:id` | `finance:group:import` | 仅 `origin=MANUAL` 且无已确认勾稽/凭证时可改 |
| DELETE | `/finance-group/reimbursements/:id` | `finance:group:import` | 仅手工行且无勾稽/凭证 |
| PATCH | `/finance-group/reimbursements/:id/payee` | `finance:group:import` | 设置支付对象、费用性质（导入行也可用） |
| GET | `/finance-group/employees?keyword=` | `finance:group:view` | 在场用户选择器，返回 `id/nickname/phoneMasked`，最多 20 条 |

校验：
- 手工录入必填：日期、事项、金额（>0）、支付对象类型；`SUPPLIER` 必须有 `payeeSupplierId` 且 `expenseNature` ∈ `EXPENSE|COST`；`EMPLOYEE` 必须有 `payeeUserId`。
- 金额修改在已有 `CONFIRMED/SETTLED` 勾稽时拒绝。
- 所有写操作记 `fg_audit_log`。

### 供应商与月结

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| PATCH | `/finance-group/suppliers/:id` | `finance:group:settings` 或 `finance:group:import` | 增加 `settlementMode/settlementDay/billingCycle/defaultExpenseNature` |
| GET | `/finance-group/suppliers/monthly?period=&keyword=` | `finance:group:view` | 月结台账：供应商 × 账期汇总 |
| GET | `/finance-group/suppliers/:id/monthly?period=` | `finance:group:view` | 明细 / 进项票 / 付款流水三组数据 + 差异 |
| GET | `/finance-group/suppliers/direct-pay?period=&keyword=` | `finance:group:view` | 报销直付（`payeeType=SUPPLIER`）按月汇总 |

月结计算：
- 明细合计 = `fg_monthly_detail` 按 supplier+period 求和；
- 发票合计 = `fg_invoice(kind=INPUT)` 按 `sellerName` 匹配供应商名；
- 付款合计 = `fg_bank_txn(direction=OUT, supplierId)`；
- 差异 = 发票合计 − 付款合计；状态：`NO_DETAIL / MISSING_INVOICE / MISSING_PAYMENT / DIFF / MATCHED`。
- 发票↔流水确认复用现有勾稽抽屉（`INVOICE_BANK`），不新增勾稽类型。

### 月结明细导入

- `FgDataset.MONTHLY_DETAIL`；上传前必须选供应商和账期（请求 meta：`{supplierId, period}`）。
- 解析器 `parsers/monthly-detail.parser.ts`：取首个非空工作表，表头别名匹配（单号/订单号/运单号；日期；金额；税额；车型/品类；使用人；门店），必填：日期、金额、单号（缺失时用文件+行号合成并告警）。
- 每行存 `rawJson`；`dedupeKey` 唯一防重复导入；文件哈希重复直接跳过。

### 异常处置

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/finance-group/exceptions/:id` | `finance:group:view` | 事实、明细定位样本、账务建议 |
| PATCH | `/finance-group/exceptions/:id/plan` | `finance:exception:manage` | 选处理方式、保存建议、转 `IN_PROGRESS` |
| POST | `/finance-group/exceptions/:id/voucher-draft` | `finance:voucher:generate` | 由建议生成总账草稿并回填 `voucherId` |
| PATCH | `/finance-group/exceptions/:id`（关闭） | `finance:exception:manage` | 按上述关闭规则校验 |

`evidenceJson` 由 `exception-evidence.service.ts` 实时构建：按异常码/类别查关联数据（如 E-01 缺票取未勾票报销样本、E-04 缺流水取未勾流水发票样本），最多 20 条，带 id/类型/金额/日期，前端可跳转。账务建议按异常码给初始模板，人工可改；不自动入账。

### 总账

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/finance-group/gl/vouchers` | `finance:group:view` | 列表（period/status/source/keyword） |
| GET | `/finance-group/gl/vouchers/:id` | `finance:group:view` | 详情含分录 |
| POST | `/finance-group/gl/vouchers` | `finance:voucher:generate` | 创建草稿，借贷必平 |
| PATCH | `/finance-group/gl/vouchers/:id` | `finance:voucher:generate` | 仅 `DRAFT` 可改 |
| POST | `/finance-group/gl/vouchers/:id/confirm` | `finance:voucher:confirm` | 确认后不可改；触发关联异常关闭 |
| POST | `/finance-group/gl/vouchers/:id/export` | `finance:voucher:export` | 导出金蝶引入文件（不写金蝶） |
| POST | `/finance-group/gl/vouchers/:id/kingdee` | `finance:voucher:export` | 逐张确认后写金蝶测试账套（Save 暂存） |
| GET | `/finance-group/gl/accounts?keyword=` | `finance:group:view` | 明细科目选择器 |
| GET | `/finance-group/gl/meta` | `finance:group:view` | 账簿、凭证字、维度项、环境状态（是否配置金蝶） |

校验：至少两行、每行只有借或贷、金额>0、借贷合计相等且>0、科目存在且为明细、期间与日期一致、确认后不可变。
金蝶写流程：查询当期凭证存 `fg_kingdee_snapshot` → 调用 Save（`GL_VOUCHER`）→ 成功记 `EXPORTED` + `kingdeeVoucherNo`，失败记 `FAILED` + `exportError`。查询备份失败则禁止写入。

---

## 前端页面

1. **报销管理**：新增「手工录入」按钮与抽屉表单（含支付对象、费用性质、员工选择器）；列表增加支付对象/费用性质列与筛选（待认领、员工垫资、对公直付）；详情抽屉可改支付对象、一键取经办人。
2. **供应商支付**：改为三个页签——供应商 / 月结对账 / 对公直付。月结对账含账期选择、三方合计与差异、抽屉明细列表、发票↔流水勾稽入口；对公直付列报销直付记录（含费用/成本标记）。
3. **导入中心**：新增「月结明细」卡片（先选供应商+账期再上传）；异常区块改为摘要 + 跳转「异常处置」。
4. **异常处置**（新页面 `/finance/group/exceptions`）：列表 + 详情抽屉，展示定位样本、账务建议行、处理方式；「生成手工凭证」跳总账草稿；关闭动作按规则校验。
5. **总账凭证**（新页面 `/finance/group/gl`）：凭证列表 + 编辑器（表头：账簿/主体/凭证字/期间/日期/币别/汇率；分录：摘要/科目/借/贷/辅助核算维度）；草稿保存、确认、导出、录入金蝶（测试账套，逐张确认并提示已做快照）。
6. **菜单/路由**：集团财务下新增「异常处置」「总账凭证」；权限沿用现有码，不新增权限码。

---

## 实施任务

### Task 1: 数据模型与 SQL

**Files:**
- Modify: `apps/server/prisma/schema.prisma`
- Create: `apps/server/prisma/additive-finance-group-v2.sql`
- Test: `apps/server/test/finance-group-schema.spec.ts`

- [ ] 增加枚举、列、三张新表与索引；SQL 只新增/扩枚举。
- [ ] `prisma generate` 后跑 schema 测试，确认新枚举与新表存在。

### Task 2: 报销手工录入与支付对象

**Files:**
- Modify: `apps/server/src/modules/finance-group/services/reimbursement.service.ts`
- Modify: `apps/server/src/modules/finance-group/reimbursement.controller.ts`
- Modify: `apps/server/src/modules/finance-group/parsers/reimbursement.parser.ts`（默认值）
- Create: `apps/server/src/modules/finance-group/services/employee.service.ts` + controller（选择器）
- Test: `apps/server/test/finance-group-reimbursement.spec.ts`

- [ ] 手工录入/编辑/删除/支付对象接口与校验、审计日志。
- [ ] 员工选择器：`User` 关键字查询，手机号脱敏。
- [ ] 单测：金额校验、直付必填费用性质、有勾稽时禁改、手工单号唯一。

### Task 3: 月结供应商与明细导入

**Files:**
- Modify: `apps/server/src/modules/finance-group/services/supplier.service.ts`
- Create: `apps/server/src/modules/finance-group/services/monthly.service.ts`
- Create: `apps/server/src/modules/finance-group/parsers/monthly-detail.parser.ts`
- Modify: `import.service.ts`（dataset 分发 + meta 透传）
- Modify: `supplier.controller.ts`、`finance-group.controller.ts`、`import.controller.ts`（如存在）
- Test: `apps/server/test/finance-group-monthly.spec.ts`

- [ ] 供应商月结属性编辑。
- [ ] 月结明细解析、去重、入库与导入中心数据集。
- [ ] 月结台账、三方汇总、直付汇总接口；单测覆盖差异状态。

### Task 4: 异常处置闭环

**Files:**
- Modify: `apps/server/src/modules/finance-group/services/exception.service.ts`
- Create: `apps/server/src/modules/finance-group/services/exception-evidence.service.ts`
- Modify: `exception.controller.ts`
- Test: `apps/server/test/finance-group-exception.spec.ts`

- [ ] 详情接口 + 实时定位样本 + 账务建议结构。
- [ ] 处理计划、草稿生成、关闭规则校验。
- [ ] 单测：WAIT_EVIDENCE 不可关闭、MANUAL_VOUCHER 未确认不可关闭、NO_ACCOUNTING 必填原因。

### Task 5: 总账与金蝶适配

**Files:**
- Create: `apps/server/src/modules/finance-group/services/gl.service.ts`
- Create: `apps/server/src/modules/finance-group/services/kingdee.service.ts`
- Create: `apps/server/src/modules/finance-group/kingdee.mapping.ts`（字段映射集中处）
- Create: `apps/server/src/modules/finance-group/gl.controller.ts`
- Test: `apps/server/test/finance-group-gl.spec.ts`

- [ ] 凭证 CRUD、状态机、平衡与科目校验、确认后不可变。
- [ ] 异常凭证联动：确认凭证后自动关闭关联异常。
- [ ] 导出金蝶引入 Excel；接口 Save 封装；写前快照；环境未配置时明确报错不静默。
- [ ] 单测：借贷不平拒绝、确认后禁改、快照失败禁写、映射函数覆盖空维度。

### Task 6: 前端页面

**Files:**
- Modify: `apps/admin/src/views/finance/group/reimbursement/index.vue`
- Modify: `apps/admin/src/views/finance/group/supplier/index.vue`
- Modify: `apps/admin/src/views/finance/group/import/index.vue`
- Create: `apps/admin/src/views/finance/group/exceptions/index.vue`
- Create: `apps/admin/src/views/finance/group/gl/index.vue`
- Modify: `apps/admin/src/api/finance-group.ts`
- Modify: `apps/admin/src/config/menu.ts`、`apps/admin/src/router/index.ts`

- [ ] 按上述页面改造，复用现有抽屉/表格风格。
- [ ] 权限按钮：录入=`finance:group:import`，草稿=`finance:voucher:generate`，确认=`finance:voucher:confirm`，导出/金蝶=`finance:voucher:export`，异常=`finance:exception:manage`。
- [ ] `pnpm --filter @fullyu/admin build` 通过。

### Task 7: 联调与验收

- [ ] 单元测试全绿（除已知课程提醒时间 flake）。
- [ ] 测试库：手工报销→直付页可见；月结明细导入→三方汇总；异常→建议→草稿→确认→自动关闭；凭证导出/写测试账套（逐张确认、快照存在）。
- [ ] 浏览器走查两个新页面与三个改造页；记录截图/文本证据。
- [ ] 未配置金蝶 env 时按钮提示"未配置"，不产生写操作。

### Task 8: 测试服发布（另行确认后执行）

- [ ] 重建 `packages/shared` → 生成 Prisma → 执行 additive v2 SQL → seed。
- [ ] 仅发 8.133；金蝶测试账套 env 由你在服务器配置，终端不回显。
- [ ] 发布后探针：登录、五个旧页面、异常页、总账页、月结接口。
- [ ] 生产 120.55 与本计划无关，零接触。

---

## 验收标准

1. 手工报销可录入，支付对象要么是在场用户（员工垫资），要么是供应商（对公直付+费用/成本），列表可筛选。
2. 对公直付记录出现在供应商页「对公直付」页签；月结供应商可按账期看到明细/发票/付款三方金额与差异，明细可追溯到原始行。
3. 异常详情能定位到具体数据样本，账务建议按行展示；`MANUAL_VOUCHER` 未确认凭证不能关闭异常，`NO_ACCOUNTING` 必须写原因。
4. 总账可录入金蝶维度的手工凭证，借贷不平/科目不存在/确认后修改均被拒绝；导出文件可下载；测试账套 Save 成功并留快照。
5. 权限隔离符合既定分工：冯芝倩可录入/生成草稿，不能确认；田昊可确认与导出。
6. 测试服可用，生产 120.55 与生产金蝶账套零接触。

## 待你提供/确认（实施时）

1. 金蝶测试账套连接参数与基础资料编码：账簿编码、凭证字编码、科目编码是否与 `fg_account` 一致、辅助核算维度项编码（供应商/员工/部门/项目/银行账户）。参数只配到服务器环境变量，不进仓库、不发聊天。
2. 美团/顺丰/京东账单各一份样例文件，用于确认表头别名；解析不识别时按行报错，不猜列。
3. 月结供应商首批清单（哪些供应商标记 `MONTHLY`）与账期规则。
4. 异常账务建议模板是否按异常码预置；预置内容会标注"建议，需确认"。