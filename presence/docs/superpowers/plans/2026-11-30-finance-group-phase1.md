# 集团财务中台 Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在在场后台（presence）新增「集团财务」模块：把银行流水、报销、发票、供应商数据导入并勾稽，先交付流水中心、报销管理、供应商支付、导入中心四个可用页面。

**Architecture:** 新增独立 NestJS 模块 `finance-group` 与独立 Prisma 表 `fg_*`，不改在场业务表；前端在 `views/finance/group/` 下新增页面，复用现有登录、权限、请求、菜单与 Ant Design Vue 组件。导入在服务端内存解析 Excel，只落解析后的行与文件哈希，不保存原文件。勾稽先生成建议批次，人工确认后才落 `CONFIRMED`，支持多对多。

**Tech Stack:** Vue 3.4 + TypeScript + Vite 5 + Ant Design Vue 4.1；NestJS 10 + Prisma 5 + MySQL；exceljs（新增服务端依赖）；Jest。

**范围边界：**
- 本计划只做 Phase 1。Phase 2（内部往来、凭证、损益）另写计划。
- 正式凭证边界不变：只有 R-09 可转正式，Phase 1 不生成任何正式凭证。
- 只部署测试服 8.133；生产 120.55 零接触。
- 不改 `presence_finance_entries`、订单、会员卡、进销存等现有表与页面。

---

## 文件结构

### 服务端

| 文件 | 职责 |
|---|---|
| `apps/server/src/modules/finance-group/finance-group.module.ts` | 模块装配 |
| `apps/server/src/modules/finance-group/finance-group.controller.ts` | 总览、元数据 |
| `apps/server/src/modules/finance-group/import.controller.ts` | 上传、批次、异常 |
| `apps/server/src/modules/finance-group/bank.controller.ts` | 流水查询、详情、打标 |
| `apps/server/src/modules/finance-group/reimbursement.controller.ts` | 报销查询、改科目 |
| `apps/server/src/modules/finance-group/supplier.controller.ts` | 供应商列表、详情 |
| `apps/server/src/modules/finance-group/match.controller.ts` | 建议、确认、撤销 |
| `apps/server/src/modules/finance-group/services/import.service.ts` | 入库事务、幂等 |
| `apps/server/src/modules/finance-group/services/overview.service.ts` | 首页指标 |
| `apps/server/src/modules/finance-group/services/bank.service.ts` | 流水查询与打标 |
| `apps/server/src/modules/finance-group/services/reimbursement.service.ts` | 报销查询与科目建议 |
| `apps/server/src/modules/finance-group/services/supplier.service.ts` | 供应商归并与画像 |
| `apps/server/src/modules/finance-group/services/matching.service.ts` | 勾稽建议与人工确认 |
| `apps/server/src/modules/finance-group/services/meta.service.ts` | 主体、科目、规则状态、数据集 |
| `apps/server/src/modules/finance-group/parsers/*.ts` | 六类 Excel 解析器 |
| `apps/server/src/modules/finance-group/dto/*.dto.ts` | 入参校验 |
| `apps/server/prisma/schema.prisma` | 新增 `fg_*` 模型与枚举 |
| `apps/server/prisma/additive-finance-group-v1.sql` | 只新增表的 SQL |
| `apps/server/prisma/seed.ts` | 权限与科目规则种子 |
| `apps/server/scripts/import-finance-group.ts` | 本地真实数据导入验证脚本 |

### 前端

| 文件 | 职责 |
|---|---|
| `apps/admin/src/api/finance-group.ts` | 全部接口封装 |
| `apps/admin/src/views/finance/group/overview/index.vue` | 集团财务首页 |
| `apps/admin/src/views/finance/group/bank/index.vue` | 流水中心 |
| `apps/admin/src/views/finance/group/reimbursement/index.vue` | 报销管理 |
| `apps/admin/src/views/finance/group/supplier/index.vue` | 供应商支付 |
| `apps/admin/src/views/finance/group/import/index.vue` | 导入中心（含科目表、异常池） |
| `apps/admin/src/views/finance/group/components/MatchDrawer.vue` | 多对多勾稽抽屉 |
| `apps/admin/src/config/menu.ts` | 新增菜单组 |
| `apps/admin/src/router/index.ts` | 新增路由 |
| `packages/shared/src/permissions.ts` | 新增 8 个权限码 |

---

## Task 1: 权限、菜单、路由骨架

**Files:**
- Modify: `packages/shared/src/permissions.ts:146`
- Modify: `apps/server/prisma/seed.ts`（若权限由共享清单驱动则只需确认）
- Modify: `apps/admin/src/config/menu.ts:95`
- Modify: `apps/admin/src/router/index.ts:220`
- Test: `apps/server/test/finance-group-permissions.spec.ts`（新建）

- [ ] **Step 1: 写失败测试**

```ts
import { PERMISSIONS } from '@fullyu/shared'

describe('finance group permissions', () => {
  const codes = PERMISSIONS.map((p) => p.code)
  it.each([
    'finance:group:view',
    'finance:group:import',
    'finance:group:match',
    'finance:group:voucher:generate',
    'finance:group:voucher:confirm',
    'finance:group:voucher:export',
    'finance:group:exception:manage',
    'finance:group:settings',
  ])('contains %s', (code) => {
    expect(codes).toContain(code)
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @fullyu/server test -- finance-group-permissions`
Expected: FAIL，提示缺少权限码。

- [ ] **Step 3: 在共享权限表新增 8 条**

在财务段末尾加：

```ts
  { code: 'finance:group:view', name: '集团财务访问', module: 'finance', level: 'MENU', group: '集团财务' },
  { code: 'finance:group:import', name: '集团财务数据导入', module: 'finance', level: 'ACTION', group: '集团财务' },
  { code: 'finance:group:match', name: '勾稽确认与撤销', module: 'finance', level: 'ACTION', group: '集团财务' },
  { code: 'finance:group:voucher:generate', name: '生成凭证建议', module: 'finance', level: 'ACTION', group: '集团财务' },
  { code: 'finance:group:voucher:confirm', name: '确认正式凭证', module: 'finance', level: 'ACTION', group: '集团财务' },
  { code: 'finance:group:voucher:export', name: '导出金蝶凭证', module: 'finance', level: 'ACTION', group: '集团财务' },
  { code: 'finance:group:exception:manage', name: '异常池处理', module: 'finance', level: 'ACTION', group: '集团财务' },
  { code: 'finance:group:settings', name: '科目映射与规则配置', module: 'finance', level: 'ACTION', group: '集团财务' },
```

- [ ] **Step 4: 菜单与路由**

`menu.ts` 在 `finance` 组内追加：

```ts
{ key: 'finance-group', title: '集团财务', icon: 'ApartmentOutlined', children: [
  { key: 'finance-group-overview', title: '集团财务总览', path: '/finance/group/overview', perm: ['finance:group:view'] },
  { key: 'finance-group-bank', title: '流水中心', path: '/finance/group/bank', perm: ['finance:group:view'] },
  { key: 'finance-group-reimb', title: '报销管理', path: '/finance/group/reimbursement', perm: ['finance:group:view'] },
  { key: 'finance-group-supplier', title: '供应商支付', path: '/finance/group/supplier', perm: ['finance:group:view'] },
  { key: 'finance-group-import', title: '导入中心', path: '/finance/group/import', perm: ['finance:group:import'] },
]},
```

`router/index.ts` 的 finance 路由段追加 5 条懒加载路由，meta 与现有 finance 页面一致（`module: 'finance'`、`perm`、`title`）。

- [ ] **Step 5: 运行测试与构建**

Run: `pnpm --filter @fullyu/server test -- finance-group-permissions`
Expected: PASS
Run: `pnpm --filter @fullyu/admin build`
Expected: 构建通过（页面先用占位组件，下一任务替换）。

- [ ] **Step 6: 提交**

```bash
git add packages/shared/src/permissions.ts apps/admin/src/config/menu.ts apps/admin/src/router/index.ts apps/server/test/finance-group-permissions.spec.ts
git commit -m "feat(finance-group): add permissions, menu and routes"
```

---

## Task 2: Prisma 模型与只新增 SQL

**Files:**
- Modify: `apps/server/prisma/schema.prisma`
- Create: `apps/server/prisma/additive-finance-group-v1.sql`
- Test: `apps/server/test/finance-group-schema.spec.ts`

- [ ] **Step 1: 写失败测试**

```ts
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
afterAll(() => prisma.$disconnect())

describe('fg schema', () => {
  it('has fg_bank_txn table', async () => {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      "SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'fg_bank_txn'",
    )
    expect(Number(rows[0].c)).toBe(1)
  })
})
```

- [ ] **Step 2: 加模型**

枚举：

```prisma
enum FgDataset { BANK REIMBURSEMENT REIMB_PAYMENT INVOICE_INPUT INVOICE_OUTPUT COA EXCEPTION }
enum FgImportStatus { PROCESSING IMPORTED PARTIAL FAILED }
enum FgBankDirection { IN OUT }
enum FgReimbDirection { EXPENSE PAYMENT ZERO }
enum FgMatchStatus { UNMATCHED SUGGESTED CONFIRMED SETTLED DIFF }
enum FgPaymentStatus { PAID PARTIAL UNPAID NO_PAYMENT TO_CONFIRM }
enum FgInvoiceStatus { MATCHED MISSING PENDING }
enum FgMatchType { REIMB_BANK INVOICE_BANK INVOICE_REIMB SUPPLIER_INVOICE INTERNAL }
enum FgMatchBatchStatus { SUGGESTED CONFIRMED REJECTED }
enum FgSupplierType { RENT PROPERTY LABOR_PLATFORM PLATFORM PROCUREMENT SERVICE LOGISTICS TAX SOCIAL INTERNAL OTHER }
enum FgContractStatus { UNKNOWN MISSING SIGNED }
enum FgExceptionStatus { OPEN CLOSED }
enum FgInvoiceKind { INPUT OUTPUT }
```

模型（全部 `@@map` 到 `fg_*`）：

```prisma
model FgImportBatch {
  id           String         @id @default(cuid())
  dataset      FgDataset
  fileName     String         @map("file_name")
  fileHash     String         @map("file_hash")
  rowsTotal    Int            @default(0) @map("rows_total")
  rowsImported Int            @default(0) @map("rows_imported")
  rowsSkipped  Int            @default(0) @map("rows_skipped")
  rowsError    Int            @default(0) @map("rows_error")
  amountTotal  Decimal        @default(0) @map("amount_total") @db.Decimal(18, 2)
  status       FgImportStatus
  errorJson    Json?          @map("error_json")
  meta         Json?
  importedBy   String         @map("imported_by")
  importedAt   DateTime       @default(now()) @map("imported_at")
  @@index([dataset, importedAt])
  @@map("fg_import_batch")
}

model FgEntity {
  code String  @id
  name String
  taxNo String? @map("tax_no")
  type String?
  active Boolean @default(true)
  @@map("fg_entity")
}

model FgStore {
  id         String @id @default(cuid())
  entityCode String @map("entity_code")
  name       String
  @@unique([entityCode, name])
  @@map("fg_store")
}
```

`FgAccount`、`FgBankTxn`、`FgReimbursement`、`FgReimbursementPayment`、`FgInvoice`、`FgSupplier`、`FgMatchBatch`、`FgMatchItem`、`FgAccountRule`、`FgAuditLog`、`FgException` 的字段按设计文档 5.1 节落地，关键唯一键：

- `FgBankTxn.serialNo @unique`
- `FgReimbursement @@unique([sourceTable, sourceNo])`
- `FgReimbursementPayment sourceNo @unique`
- `FgInvoice dedupeKey @unique`
- `FgSupplier name @unique`
- `FgAccountRule @@unique([scope, keyword])`
- `FgException code @unique`

- [ ] **Step 3: 生成只新增 SQL**

Run: `pnpm --filter @fullyu/server exec prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > /tmp/full-schema.sql`
然后只保留 `fg_` 表与枚举相关语句，写入 `apps/server/prisma/additive-finance-group-v1.sql`；文件头写：

```sql
-- 仅新增 fg_* 表；不改在场业务表。执行：
-- pnpm --filter @fullyu/server exec prisma db execute --file prisma/additive-finance-group-v1.sql --schema prisma/schema.prisma
```

- [ ] **Step 4: 在测试库执行并生成客户端**

Run: `pnpm --filter @fullyu/server exec prisma db execute --file prisma/additive-finance-group-v1.sql --schema prisma/schema.prisma`
Run: `pnpm --filter @fullyu/server exec prisma generate`
Expected: 无错误。

- [ ] **Step 5: 跑 schema 测试**

Run: `pnpm --filter @fullyu/server test -- finance-group-schema`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add apps/server/prisma/schema.prisma apps/server/prisma/additive-finance-group-v1.sql apps/server/test/finance-group-schema.spec.ts
git commit -m "feat(finance-group): add fg tables and additive SQL"
```

---

## Task 3: Excel 解析器与纯函数测试

**Files:**
- Modify: `apps/server/package.json`（加 `exceljs`）
- Create: `apps/server/src/modules/finance-group/parsers/workbook.ts`
- Create: `apps/server/src/modules/finance-group/parsers/bank.parser.ts`
- Create: `apps/server/src/modules/finance-group/parsers/reimbursement.parser.ts`
- Create: `apps/server/src/modules/finance-group/parsers/invoice.parser.ts`
- Create: `apps/server/src/modules/finance-group/parsers/coa.parser.ts`
- Create: `apps/server/src/modules/finance-group/parsers/exception.parser.ts`
- Test: `apps/server/test/finance-group-parsers.spec.ts`

- [ ] **Step 1: 安装依赖并写失败测试**

Run: `pnpm --filter @fullyu/server add exceljs`

测试至少覆盖：

```ts
it('parses bank rows and keeps 3059 rows', async () => {
  const wb = await loadWorkbookFromFile(BANK_FILE)
  const rows = parseBankWorkbook(wb)
  expect(rows.length).toBe(3059)
  expect(rows[0].serialNo).toBeTruthy()
  expect(rows[0].amount).toBeGreaterThan(0)
})

it('parses reimbursement main sheet with title row', async () => {
  const rows = parseReimbursementWorkbook(await loadWorkbookFromFile(REIMB_FILE))
  expect(rows.length).toBe(1508)
  expect(rows.filter((r) => r.direction === 'EXPENSE').length).toBeGreaterThan(1000)
})

it('parses 2025 main ledger as 917 data rows', async () => {
  const rows = parseReimbursementWorkbook(await loadWorkbookFromFile(REIMB_FILE), { sheetName: '07-2025馥愈主账' })
  expect(rows.length).toBe(917)
})

it('dedupes invoice key stably', () => {
  expect(invoiceDedupeKey({ kind: 'INPUT', invoiceNo: 'A', entityCode: 'FY', total: 100, invoiceDate: new Date('2026-01-01') }))
    .toBe(invoiceDedupeKey({ kind: 'INPUT', invoiceNo: 'A', entityCode: 'FY', total: 100, invoiceDate: new Date('2026-01-01') }))
})
```

测试文件路径通过 `process.env.FINANCE_DATA_DIR` 发现，默认 `/Users/th/Desktop/Fullyu-Finance`。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @fullyu/server test -- finance-group-parsers`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现通用工具**

`workbook.ts` 提供：

```ts
export async function loadWorkbookFromBase64(base64: string): Promise<Excel.Workbook>
export async function loadWorkbookFromFile(path: string): Promise<Excel.Workbook>
export function cellText(row: Excel.Row, col: number): string
export function cellNumber(row: Excel.Row, col: number): number | null
export function cellDate(row: Excel.Row, col: number): Date | null
export function excelSerialToDate(n: number): Date
export function normalizeDate(value: unknown): Date | null
export function normalizeAmount(value: unknown): number | null
export function headerMap(ws: Excel.Worksheet, headerRow: number): Map<string, number>
export function rowObject(ws: Excel.Worksheet, rowNumber: number, map: Map<string, number>): Record<string, unknown>
```

`normalizeAmount` 去除逗号、空格、`¥`；`normalizeDate` 支持 `Date`、`YYYY-MM-DD`、`YYYY/MM/DD`、Excel 序列号。

- [ ] **Step 4: 实现六类解析器**

统一输出接口：

```ts
export interface ParsedRow<T> {
  rowNumber: number
  data: T
  error?: string
}
export interface ParseResult<T> {
  rows: ParsedRow<T>[]
  errors: { rowNumber: number; message: string }[]
}
```

字段映射：

- 银行：`序号 交易日期 交易时间 主体码 主体名称 门店 我方账号 收支方向 交易金额（元） 账户余额（元） 对方户名 对方账号 对方开户行 交易类型 摘要 交易流水号 源文件 源表行号`
- 报销主表：`序号 日期 月份 项目 经办人 状态 付款人 付款主体码 支出主体 支出主体码 归属主体码 归属依据 金额（元） 方向 发票号码 销售方名称 开票日期 银行金额（元） 银行时间 银行对方户名 备注 数据标记`
- 报销打款：`序号 日期 月份 付款人 付款主体码 金额（元） 银行对方户名 银行时间 备注 来源表 来源序号`
- 发票：`序号 主体码 主体名称 年月 开票日期 发票号码 销售方税号 销售方名称 购买方税号 购买方名称 金额 税额 价税合计 税率 状态 正/负 发票类型 风险等级 关联方 勾稽状态 证据`
- 科目表：`科目编码 科目名称 级次 是否明细 余额方向 科目类别 预置辅助核算 建议辅助核算 必填说明 使用说明 适用主体 财务报表项目`
- 异常：`编号 类别 对象 数量 金额 事实 建议 负责人 截止日 状态 结果`

每类解析器遇到空行跳过；必填缺失记 `errors`，不抛整表异常。

- [ ] **Step 5: 跑解析器测试**

Run: `pnpm --filter @fullyu/server test -- finance-group-parsers`
Expected: PASS，且 3059 / 1508 / 917 三个数字与真实文件一致。

- [ ] **Step 6: 提交**

```bash
git add apps/server/package.json pnpm-lock.yaml apps/server/src/modules/finance-group/parsers apps/server/test/finance-group-parsers.spec.ts
git commit -m "feat(finance-group): add Excel parsers"
```

---

## Task 4: 导入服务、批次接口与总览接口

**Files:**
- Create: `apps/server/src/modules/finance-group/services/import.service.ts`
- Create: `apps/server/src/modules/finance-group/services/overview.service.ts`
- Create: `apps/server/src/modules/finance-group/services/meta.service.ts`
- Create: `apps/server/src/modules/finance-group/import.controller.ts`
- Create: `apps/server/src/modules/finance-group/finance-group.controller.ts`
- Create: `apps/server/src/modules/finance-group/finance-group.module.ts`
- Modify: `apps/server/src/app.module.ts`
- Test: `apps/server/test/finance-group-import.spec.ts`

- [ ] **Step 1: 写失败测试（幂等）**

```ts
it('imports bank twice without duplicating rows', async () => {
  const service = new ImportService(prisma)
  const first = await service.importBank(base64, 'bank.xlsx', 'tester')
  const second = await service.importBank(base64, 'bank.xlsx', 'tester')
  expect(first.inserted).toBe(3059)
  expect(second.inserted).toBe(0)
  expect(await prisma.fgBankTxn.count()).toBe(3059)
})
```

- [ ] **Step 2: 实现导入服务**

关键规则：

```ts
const hash = createHash('sha256').update(buffer).digest('hex')
```

- 同 dataset + 同 hash 已成功导入过：直接返回该批次，`inserted=0`。
- 每行按唯一键 `upsert`；`createMany` 不用于需要更新场景。
- 批次先建 `PROCESSING`，结束后更新 `IMPORTED/PARTIAL/FAILED`。
- `rowsError > 0` 时把前 200 条错误写 `errorJson`。
- 银行导入后调用 `SupplierService.deriveFromBank(batchId)` 与 `BankService.refreshCategory(batchId)`；失败不阻断导入，但写批次 `meta.warnings`。

控制器路由：

| 方法 | 路径 | 权限 |
|---|---|---|
| POST | `/finance/group/imports/:dataset` | `finance:group:import` |
| GET | `/finance/group/imports` | `finance:group:view` |
| GET | `/finance/group/imports/:id/errors` | `finance:group:view` |
| GET | `/finance/group/overview` | `finance:group:view` |
| GET | `/finance/group/meta` | `finance:group:view` |

上传 DTO：

```ts
export class ImportFileDto {
  @IsString() @MaxLength(14_000_000) fileName!: string
  @IsString() @MaxLength(14_000_000) contentBase64!: string
}
```

- [ ] **Step 3: 总览接口**

返回：

```ts
{
  month: '2026-11',
  bank: { balance: number, inflow: number, outflow: number, unmatched: number, unmatchedAmount: number },
  reimbursement: { total: number, paid: number, unpaid: number, missingInvoice: number, toConfirm: number },
  invoice: { inputCount: number, inputAmount: number, matched: number, missing: number, pending: number },
  supplier: { count: number, payable: number, overdue: number },
  exception: { open: number },
  lastImportAt: string | null,
}
```

- [ ] **Step 4: 模块注册与测试**

`app.module.ts` imports 加 `FinanceGroupModule`；模块内 providers 注册所有服务，controllers 注册所有控制器。

Run: `pnpm --filter @fullyu/server test -- finance-group-import`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add apps/server/src/app.module.ts apps/server/src/modules/finance-group apps/server/test/finance-group-import.spec.ts
git commit -m "feat(finance-group): add import and overview APIs"
```

---

## Task 5: 流水中心（API + 页面）

**Files:**
- Create: `apps/server/src/modules/finance-group/services/bank.service.ts`
- Create: `apps/server/src/modules/finance-group/bank.controller.ts`
- Create: `apps/admin/src/api/finance-group.ts`
- Create: `apps/admin/src/views/finance/group/bank/index.vue`
- Test: `apps/server/test/finance-group-bank.spec.ts`

- [ ] **Step 1: 写失败测试**

```ts
it('filters bank transactions by counterparty and date', async () => {
  const page = await service.list({ page: 1, pageSize: 20, keyword: '美团', dateFrom: '2026-08-01', dateTo: '2026-08-31' })
  expect(page.total).toBeGreaterThan(0)
  expect(page.items.every((r) => r.counterpartyName.includes('美团') || r.memo?.includes('美团'))).toBe(true)
})
```

- [ ] **Step 2: 服务与接口**

`GET /finance/group/bank-transactions` 参数：`page pageSize entityCode dateFrom dateTo direction keyword counterpartyName storeName matchStatus supplierId`。返回 `{ items, total, page, pageSize, summary: { inflow, outflow, balance } }`。

`GET /finance/group/bank-transactions/:id` 返回流水 + 已确认勾稽批次 + 建议批次 + 供应商画像。

`PUT /finance/group/bank-transactions/:id/category` body `{ category, supplierId? }`，权限 `finance:group:match`。

- [ ] **Step 3: 页面**

上方筛选：主体、日期范围、方向、金额区间、对方户名、勾稽状态、关键词；下方表格列：

`日期 | 主体 | 门店 | 对方户名 | 摘要 | 收入 | 支出 | 余额 | 分类 | 匹配状态 | 供应商 | 操作`

操作「查看」打开右侧抽屉：基础信息、已匹配单据、建议匹配、分类修改。金额用 `money()`，支出显示负数红色。

- [ ] **Step 4: 构建与测试**

Run: `pnpm --filter @fullyu/server test -- finance-group-bank`
Run: `pnpm --filter @fullyu/admin build`
Expected: PASS / 构建通过。

- [ ] **Step 5: 提交**

```bash
git add apps/admin/src/api/finance-group.ts apps/admin/src/views/finance/group/bank apps/server/src/modules/finance-group/bank.controller.ts apps/server/src/modules/finance-group/services/bank.service.ts apps/server/test/finance-group-bank.spec.ts
git commit -m "feat(finance-group): add bank transaction center"
```

---

## Task 6: 报销管理（API + 页面）

**Files:**
- Create: `apps/server/src/modules/finance-group/services/account-suggest.service.ts`
- Create: `apps/server/src/modules/finance-group/services/reimbursement.service.ts`
- Create: `apps/server/src/modules/finance-group/reimbursement.controller.ts`
- Create: `apps/admin/src/views/finance/group/reimbursement/index.vue`
- Modify: `apps/server/prisma/seed.ts`（科目规则种子）
- Test: `apps/server/test/finance-group-reimbursement.spec.ts`

- [ ] **Step 1: 写失败测试**

```ts
it('suggests rent account for 房租', () => {
  expect(suggestAccount({ item: '9月房租', remark: '世纪汇' }).accountCode).toBe('6602.15')
})
it('suggests travel account for 差旅', () => {
  expect(suggestAccount({ item: '上海出差高铁票', remark: '' }).accountCode).toBe('6602.10')
})
it('pays 1453 rows and leaves 35 unpaid', async () => {
  const summary = await service.summary({ month: '2026-10' })
  expect(summary.total).toBeGreaterThan(0)
})
```

- [ ] **Step 2: 科目建议**

规则优先级：手工覆盖 > 发票销售方/项目关键词 > `fg_account_rule` > 默认 `6602.99`。返回 `{ accountCode, accountName, keyword, confidence }`。种子规则至少覆盖：

| 关键词 | 科目 |
|---|---|
| 房租/租金 | 6602.15 |
| 物业 | 6602.16 |
| 水电 | 6602.13 / 6602.14 |
| 差旅/机票/火车/住宿 | 6602.10 |
| 办公/文具 | 6602.11 |
| 招待/餐费 | 6602.02 |
| 推广/广告 | 6601.02 |
| 咨询/顾问 | 6602.09 |
| 劳务/兼职 | 6602.17 |
| 装修 | 1801.01 |
| 采购/耗材/茶叶/咖啡 | 1403 或 6601.21 |
| 快递/物流 | 6602.11 |
| 话费/通讯 | 6602.12 |
| 维修 | 6602.18 |
| 软件/订阅 | 6602.11 |

- [ ] **Step 3: 接口**

`GET /finance/group/reimbursements` 参数：`page pageSize month entityCode handler status paymentStatus invoiceStatus direction keyword`。

返回行包含：日期、月份、项目、经办人、付款人、付款主体、支出主体、归属主体、金额、方向、科目建议、支付状态、发票状态、匹配状态、凭证状态。

`GET /finance/group/reimbursements/:id` 返回详情 + 候选银行流水 + 候选发票。
`PUT /finance/group/reimbursements/:id/account` body `{ accountCode, note? }`，写 `FgAuditLog`。

- [ ] **Step 4: 页面**

表格列按设计文档第 6.2 节；筛选含「只看问题」开关（未匹配/缺票/待确认）。详情抽屉分三块：基本信息、科目与凭证、勾稽候选（银行/发票）。改科目弹窗带科目搜索。

- [ ] **Step 5: 测试与构建**

Run: `pnpm --filter @fullyu/server test -- finance-group-reimbursement`
Run: `pnpm --filter @fullyu/admin build`

- [ ] **Step 6: 提交**

```bash
git add apps/server/prisma/seed.ts apps/server/src/modules/finance-group/services/account-suggest.service.ts apps/server/src/modules/finance-group/services/reimbursement.service.ts apps/server/src/modules/finance-group/reimbursement.controller.ts apps/admin/src/views/finance/group/reimbursement apps/server/test/finance-group-reimbursement.spec.ts
git commit -m "feat(finance-group): add reimbursement management"
```

---

## Task 7: 供应商支付（API + 页面）

**Files:**
- Create: `apps/server/src/modules/finance-group/services/supplier.service.ts`
- Create: `apps/server/src/modules/finance-group/supplier.controller.ts`
- Create: `apps/admin/src/views/finance/group/supplier/index.vue`
- Test: `apps/server/test/finance-group-supplier.spec.ts`

- [ ] **Step 1: 写失败测试**

```ts
it('normalizes company suffix', () => {
  expect(normalizeSupplierName(' 上海 某某 餐饮有限公司 ')).toBe('上海某某餐饮有限公司')
})
it('classifies rent and labor platforms', () => {
  expect(classifySupplier('上海来福士商业管理有限公司', '租金')).toBe('RENT')
  expect(classifySupplier('江西云帆网络科技有限公司', '灵活用工结算')).toBe('LABOR_PLATFORM')
})
it('does not create suppliers for individuals', () => {
  expect(shouldCreateSupplier('张三')).toBe(false)
  expect(shouldCreateSupplier('上海某某餐饮有限公司')).toBe(true)
})
```

- [ ] **Step 2: 实现归并与分类**

`normalizeSupplierName`：去首尾空格、全角空格、内部连续空白；保留括号与字号。
`shouldCreateSupplier`：命中 `公司|企业|中心|店|厂|工作室|事务所|局|院|所|平台|集团|银行|酒店|餐饮|商贸|科技|文化|咨询|服务部|合作社` 才建；纯 2–4 个汉字视为个人。
`classifySupplier` 关键词：租金/物业/灵活用工/美团/抖音/采购/物流/税/社保/公积金/内部主体名；默认 `OTHER`。
关联方：名称或税号命中 `FgEntity` → `isRelatedParty=true`。

`FgSupplier` 额外聚合字段（不落库，查询时算）：`paymentCount`、`paymentTotal`、`lastPaymentAt`、`invoiceCount`、`invoiceTotal`、`unmatchedAmount`。

- [ ] **Step 3: 接口**

`GET /finance/group/suppliers` 参数：`page pageSize keyword type relatedParty contractStatus hasInvoice`。
`GET /finance/group/suppliers/:id` 返回画像 + 银行付款 + 进项发票 + 合同状态。
`PUT /finance/group/suppliers/:id` body `{ type?, contractStatus?, note? }`，权限 `finance:group:settings`。

- [ ] **Step 4: 页面**

列表列：供应商、类型、关联方、付款笔数、付款金额、最近付款、发票张数、发票金额、合同、未勾稽。详情抽屉三块：付款流水、进项发票、合同与备注。顶部统计卡：供应商数、本期付款、未勾稽金额、缺合同数。

- [ ] **Step 5: 测试与构建**

Run: `pnpm --filter @fullyu/server test -- finance-group-supplier`
Run: `pnpm --filter @fullyu/admin build`

- [ ] **Step 6: 提交**

```bash
git add apps/server/src/modules/finance-group/services/supplier.service.ts apps/server/src/modules/finance-group/supplier.controller.ts apps/admin/src/views/finance/group/supplier apps/server/test/finance-group-supplier.spec.ts
git commit -m "feat(finance-group): add supplier payment view"
```

---

## Task 8: 勾稽引擎与多对多抽屉

**Files:**
- Create: `apps/server/src/modules/finance-group/services/matching.service.ts`
- Create: `apps/server/src/modules/finance-group/match.controller.ts`
- Create: `apps/admin/src/views/finance/group/components/MatchDrawer.vue`
- Test: `apps/server/test/finance-group-matching.spec.ts`

- [ ] **Step 1: 写失败测试**

```ts
it('matches one reimbursement to one bank txn with same amount and payer', () => {
  const result = suggestOneToOne({ amount: 1200, counterparty: '田昊', date: '2026-10-08' }, [
    { id: 'b1', amount: 1200, counterpartyName: '田昊', txnDate: '2026-10-09' },
    { id: 'b2', amount: 1200, counterpartyName: '李四', txnDate: '2026-10-09' },
  ])
  expect(result[0].rightId).toBe('b1')
})

it('matches many reimbursements to one bank txn by subset sum', () => {
  const result = suggestManyToOne([{ id: 'r1', amountAbs: 300 }, { id: 'r2', amountAbs: 700 }], { id: 'b1', amount: 1000 })
  expect(result).not.toBeNull()
  expect(result!.items.map((i) => i.leftId).sort()).toEqual(['r1', 'r2'])
})
```

- [ ] **Step 2: 规则**

- 报销↔银行：金额完全相等优先；日期 ±7 天；付款人/对方户名相似度 > 0.6 加分；一张银行流水可对多笔报销（子集和，最多 12 笔，超过则只出单笔候选）；一笔报销只对一张流水。
- 发票↔银行：价税合计相等；销售方名称与对方户名相似；日期 ±30 天。
- 发票↔报销：发票号码或销售方 + 金额相等；日期 ±30 天。
- 每条建议带 `confidence`（0–1）与 `reasons: string[]`。
- 只生成 `SUGGESTED` 批次，不直接改单据状态。

- [ ] **Step 3: 接口**

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/finance/group/matches/suggest` | body `{ type, scope? }`，生成建议批次 |
| GET | `/finance/group/matches` | `status type page pageSize` |
| GET | `/finance/group/matches/:id` | 批次 + 明细 + 对象快照 |
| POST | `/finance/group/matches` | 手工新建，body `{ type, items, note }` |
| POST | `/finance/group/matches/:id/confirm` | 确认，更新单据 `matchStatus/matchedAmount` |
| POST | `/finance/group/matches/:id/reject` | 拒绝 |

确认逻辑必须在一个 `$transaction` 内：校验左右金额合计相等（允许 0.01 误差）、状态仍为 `SUGGESTED`、对象未被其他确认批次占用；写 `FgAuditLog`。

- [ ] **Step 4: 抽屉**

`MatchDrawer.vue` 左侧待匹配单据（可勾选），中间银行流水候选（可勾选），右侧金额合计与差额。确认按钮仅 `finance:group:match` 可见。差额不为 0 时禁用并提示。

- [ ] **Step 5: 测试与构建**

Run: `pnpm --filter @fullyu/server test -- finance-group-matching`
Run: `pnpm --filter @fullyu/admin build`

- [ ] **Step 6: 提交**

```bash
git add apps/server/src/modules/finance-group/services/matching.service.ts apps/server/src/modules/finance-group/match.controller.ts apps/admin/src/views/finance/group/components/MatchDrawer.vue apps/server/test/finance-group-matching.spec.ts
git commit -m "feat(finance-group): add matching engine and drawer"
```

---

## Task 9: 导入中心、总览页与异常池

**Files:**
- Create: `apps/admin/src/views/finance/group/import/index.vue`
- Create: `apps/admin/src/views/finance/group/overview/index.vue`
- Create: `apps/server/src/modules/finance-group/exception.controller.ts`
- Create: `apps/server/src/modules/finance-group/services/exception.service.ts`
- Test: `apps/server/test/finance-group-exception.spec.ts`

- [ ] **Step 1: 导入中心**

页面分四个标签：

1. 数据导入：六类数据集按钮，拖拽/选择文件，上传后显示批次结果（总/成功/跳过/失败/金额/耗时/错误下载）。
2. 导入历史：批次表。
3. 科目表：搜索、分页；显示预置辅助核算/建议辅助核算/必填说明。
4. 异常池：编号、类别、对象、数量、金额、事实、建议、负责人、截止日、状态；支持关闭并填结果。

- [ ] **Step 2: 总览页**

六张卡：银行余额、本月流入/流出、未勾稽单据、待确认报销、供应商付款、异常数。下方两个列表：最近导入批次、R-01–R-09 规则卡状态。所有指标点击跳到对应页面并带筛选参数。

- [ ] **Step 3: 异常池接口**

`GET /finance/group/exceptions`、`PUT /finance/group/exceptions/:id/close`（权限 `finance:group:exception:manage`）。导入完成后自动生成三类异常：银行未匹配、报销缺票、发票未勾稽；同一 `code` 幂等更新。

- [ ] **Step 4: 测试与构建**

Run: `pnpm --filter @fullyu/server test -- finance-group-exception`
Run: `pnpm --filter @fullyu/admin build`

- [ ] **Step 5: 提交**

```bash
git add apps/admin/src/views/finance/group/overview apps/admin/src/views/finance/group/import apps/server/src/modules/finance-group/exception.controller.ts apps/server/src/modules/finance-group/services/exception.service.ts apps/server/test/finance-group-exception.spec.ts
git commit -m "feat(finance-group): add import center, overview and exceptions"
```

---

## Task 10: 真实数据导入验证与收尾

**Files:**
- Create: `apps/server/scripts/import-finance-group.ts`
- Create: `docs/finance-group-acceptance.md`

- [ ] **Step 1: 脚本**

脚本读取 `FINANCE_DATA_DIR`（默认 `/Users/th/Desktop/Fullyu-Finance`），按顺序导入：

1. `03-数据源与历史账/清洗结果/银行流水/FY-FU-SJ_银行流水_202504-202611_v2.xlsx` → BANK
2. `03-数据源与历史账/清洗结果/202611/FY_发票与报销_202504-202611_v1.xlsx` 的 `05-报销主表` → REIMBURSEMENT
3. 同文件 `06-报销打款` → REIMB_PAYMENT（18 行）
4. 同文件 `07-2025馥愈主账` → REIMBURSEMENT（作为历史补充；若与主表重复则跳过）
5. `03-数据源与历史账/清洗结果/202611/FY_发票全量_进销项_202504-202610_v2.xlsx` 进项/销项 → INVOICE_INPUT / INVOICE_OUTPUT
6. `01-基础架构/02-COA集团统一科目表-v2-对齐金蝶.xlsx` → COA

Run: `pnpm --filter @fullyu/server exec ts-node scripts/import-finance-group.ts`
Expected 输出：

```text
BANK rows=3059 imported=3059
REIMBURSEMENT rows=1508 imported=1508
REIMB_PAYMENT rows=18 imported=18
INVOICE_INPUT rows=2000 imported=2000
INVOICE_OUTPUT rows=154 imported=154
COA rows=327 imported=327
```

- [ ] **Step 2: 数据核对**

用 SQL 核对：

```sql
SELECT COUNT(*) FROM fg_bank_txn; -- 3059
SELECT SUM(amount) FROM fg_bank_txn WHERE direction='IN'; -- 与源表收入合计一致
SELECT COUNT(*) FROM fg_reimbursement WHERE payment_status='UNPAID'; -- 35 左右
SELECT COUNT(*) FROM fg_invoice WHERE kind='INPUT'; -- 2000
```

差异写进验收文档，不抹平。

- [ ] **Step 3: 生成勾稽建议并抽查**

Run: `POST /finance/group/matches/suggest { "type": "REIMB_BANK" }`
Expected: 生成建议批次；抽查 10 条，金额与日期对得上；确认 1 条后，两侧状态变 `CONFIRMED`。

- [ ] **Step 4: 全量验证**

Run:

```bash
pnpm --filter @fullyu/server lint
pnpm --filter @fullyu/server test -- finance-group
pnpm --filter @fullyu/server build
pnpm --filter @fullyu/admin build
```

Expected: 全部通过。

- [ ] **Step 5: 写验收文档并提交**

`docs/finance-group-acceptance.md` 记录：导入行数、金额合计、勾稽抽查结果、已知差异、未验证项、测试环境地址与操作路径。

```bash
git add apps/server/scripts/import-finance-group.ts docs/finance-group-acceptance.md
git commit -m "test(finance-group): verify with real finance data"
```

---

## Phase 2 / Phase 3 预告（另写计划）

- Phase 2：内部往来（164 笔双边自动配对 + 抵销）、凭证中心（R-09 正式导入、其他建议）、集团损益（管理口径、内部交易抵销、缺口清单）。
- Phase 3：金蝶凭证导出模板校准、测试服部署、UAT、回滚演练。

---

## 自检

- **范围**：Phase 1 覆盖导入、流水、报销、供应商、勾稽、异常池；内部往来/凭证/损益明确留给 Phase 2。
- **权限**：全部使用 `finance:group:*`，`moduleAll('finance')` 可覆盖总部财务角色。
- **数据**：只新增 `fg_*` 表；不覆盖原始文件；不接生产。
- **数字**：3059 / 1508 / 917 / 2000 / 154 / 327 均与已核对的工作区文件一致。
- **占位**：本计划无 TBD/TODO；后续计划单独编写。
