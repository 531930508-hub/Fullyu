# 时叙员工管理实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在时叙新增「员工管理」：员工主数据 + 手机自助入职（H5 邀请）+ 审核 + 在职状态（在职/暂挂/离职）+ 账号绑定，并让排班、打卡、月报、劳务结算都以员工为准。

**Architecture:** 新增 `employees` 为员工主数据；`User` 退回为纯登录账号，通过 `employee.user_id` 一对一绑定。敏感信息（身份证号、银行卡号）用 AES-256-GCM 加密存 `employee_private`，证件照存私有目录、经权限接口流式读取。排班/工时/结算逐步从 `user_id` 迁到 `employee_id`，旧列保留一版用于回滚；无绑定的账号在读取侧回退到旧口径，保证历史数据不丢。

**Tech Stack:** NestJS 10 + Prisma 5（MySQL）+ zod；React 18 + Vite 5 后台（React 例外按 `docs/DECISIONS.md` 2026-11-23 继续维护）；共享权限包 `@teahour/shared`；Jest + supertest + 每 spec 独立测试库。

---

## 已确认的产品口径（不再讨论）

1. 入职由员工手机自助填写，店长/管理员生成一次性邀请链接（H5）+ 二维码。
2. 入职字段全部必填：真实姓名、两个中文字的花名、花名英文、身份证号、手机号、性别、生日、银行卡号、衣服尺码、身份证正反面照片、同意采集勾选。
3. 花名全品牌唯一（大小写/空格归一）。
4. 提交后进入「待审核」，审核通过才是在职、才参与排班；审核权暂时同时开给管理员和总部运营。
5. 状态：`review`（待审核）/ `active`（在职）/ `suspended`（暂挂，可登录但不能排班打卡）/ `left`（离职，停号）/ `rejected`（未通过）。
6. 员工与登录账号绑定可选；绑定后小程序营业台用该账号，解绑不影响历史。
7. 身份证/银行卡加密存储；列表只出脱敏值；明文需 `hr:sensitive` 权限且写操作日志；证件照只经鉴权接口读取。
8. 离职/暂挂的员工保留历史；排班看板显示为灰行（不在可选名单），历史工时/结算仍可查。

---

## 数据模型（Prisma）

新增：

```prisma
model Employee {
  id            String   @id
  realName      String   @map("real_name")
  nickname      String   @default("")
  nicknameKey   String?  @unique @map("nickname_key")
  nicknameEn    String   @default("") @map("nickname_en")
  phone         String
  gender        Int?
  birthday      String?
  uniformSize   String   @default("") @map("uniform_size")
  status        String   @default("review")
  hireDate      String?  @map("hire_date")
  leaveDate     String?  @map("leave_date")
  leaveReason   String   @default("") @map("leave_reason")
  suspendReason String   @default("") @map("suspend_reason")
  userId        String?  @unique @map("user_id")
  createdBy     String?  @map("created_by")
  createdAt     DateTime @default(now()) @map("created_at")
  updatedAt     DateTime @updatedAt @map("updated_at")
  user          User?    @relation(fields: [userId], references: [id])
  stores        EmployeeStore[]
  privacy       EmployeePrivate?
  documents     EmployeeDocument[]
  invites       EmployeeInvite[]
  shifts        PlannedShift[]
  sessions      WorkSession[]
  settlements   WorkSettlement[]
  restRules     StaffRestRule[]
  @@index([status])
  @@index([phone])
  @@index([realName])
  @@map("employees")
}

model EmployeeStore {
  employeeId String @map("employee_id")
  storeId    String @map("store_id")
  employee   Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)
  store      Store    @relation(fields: [storeId], references: [id], onDelete: Cascade)
  @@id([employeeId, storeId])
  @@map("employee_stores")
}

model EmployeePrivate {
  employeeId     String   @id @map("employee_id")
  idNumberEnc    String   @default("") @map("id_number_enc") @db.Text
  idNumberHash   String   @default("") @map("id_number_hash")
  bankAccountEnc String   @default("") @map("bank_account_enc") @db.Text
  consentAt      DateTime? @map("consent_at")
  consentVersion String   @default("") @map("consent_version")
  employee       Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)
  @@index([idNumberHash])
  @@map("employee_private")
}

model EmployeeDocument {
  id          String   @id
  employeeId  String   @map("employee_id")
  kind        String
  fileKey     String   @map("file_key")
  contentType String   @map("content_type")
  sizeBytes   Int      @map("size_bytes")
  uploadedBy  String?  @map("uploaded_by")
  createdAt   DateTime @default(now()) @map("created_at")
  employee    Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)
  @@index([employeeId, kind])
  @@map("employee_documents")
}

model EmployeeInvite {
  id           String    @id
  tokenHash    String    @unique @map("token_hash")
  phone        String
  storeIdsJson String    @map("store_ids_json") @db.Text
  expiresAt    DateTime  @map("expires_at")
  usedAt       DateTime? @map("used_at")
  employeeId   String?   @unique @map("employee_id")
  createdBy    String?   @map("created_by")
  createdAt    DateTime  @default(now()) @map("created_at")
  employee     Employee? @relation(fields: [employeeId], references: [id])
  @@index([phone])
  @@map("employee_invites")
}
```

存量改造（保留旧列、旧唯一键，新增可空列）：

- `User.employee Employee?`
- `PlannedShift.userId String?` + `employeeId String?` + `@@unique([storeId, employeeId, businessDate])` + `@@index([employeeId, businessDate])`
- `WorkSession.userId String?` + `employeeId String?` + `@@index([employeeId, businessDate])`
- `WorkSettlement.userId String?` + `employeeId String?` + `employeeName String @default("")` + `@@index([employeeId])`
- `StaffRestRule.userId String?` + `employeeId String?` + `@@unique([employeeId, storeId])`

回填（迁移 SQL 内，幂等）：

```sql
INSERT IGNORE INTO employees (id, real_name, nickname, nickname_key, nickname_en, phone, gender,
  birthday, uniform_size, status, hire_date, user_id, created_at, updated_at)
SELECT CONCAT('EMP-', u.id), u.name, '', NULL, '', u.username, NULL, NULL, '',
  CASE WHEN u.active = 1 THEN 'active' ELSE 'left' END,
  DATE_FORMAT(u.created_at, '%Y-%m-%d'), u.id, NOW(), NOW()
FROM users u
WHERE EXISTS (SELECT 1 FROM user_stores us WHERE us.user_id = u.id)
   OR EXISTS (SELECT 1 FROM planned_shifts p WHERE p.user_id = u.id)
   OR EXISTS (SELECT 1 FROM work_sessions w WHERE w.user_id = u.id)
   OR EXISTS (SELECT 1 FROM work_settlements s WHERE s.user_id = u.id);

INSERT IGNORE INTO employee_stores (employee_id, store_id)
SELECT CONCAT('EMP-', us.user_id), us.store_id FROM user_stores us;

UPDATE planned_shifts p JOIN employees e ON e.user_id = p.user_id SET p.employee_id = e.id WHERE p.employee_id IS NULL;
UPDATE work_sessions w JOIN employees e ON e.user_id = w.user_id SET w.employee_id = e.id WHERE w.employee_id IS NULL;
UPDATE work_settlements s JOIN employees e ON e.user_id = s.user_id SET s.employee_id = e.id WHERE s.employee_id IS NULL;
UPDATE work_settlements SET employee_name = (SELECT COALESCE(NULLIF(e.nickname,''), e.real_name) FROM employees e WHERE e.id = work_settlements.employee_id) WHERE employee_name = '';
UPDATE staff_rest_rules r JOIN employees e ON e.user_id = r.user_id SET r.employee_id = e.id WHERE r.employee_id IS NULL;
```

---

## 权限点

`packages/shared/src/permissions.ts` 新增模块 `hr`（员工与入职）：

| code | level | 名称 |
|---|---|---|
| `hr:view` | MENU | 员工名册与入职 |
| `hr:edit` | ACTION | 邀请入职 / 审核 / 状态 / 绑定 |
| `hr:sensitive` | FIELD | 查看证件号与银行卡（敏感） |

角色模板：
- `r-ops`：`hr:view hr:edit hr:sensitive`（审核权暂时同步开给总部运营）
- `r-finance`：`hr:view hr:sensitive`（发工资要看卡号）
- `r-region` / `r-manager`：`hr:view hr:edit`（只邀请/维护，不审核；审核权后续收敛）
- `r-super`：`*` 自动包含
- `r-staff` / `r-audit`：不加

---

## 服务端接口

管理员（`StaffGuard + PermissionsGuard`）：

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/admin/employees?status=&storeId=&keyword=` | hr:view | 名册，手机号脱敏，返回绑定账号、门店、待办数 |
| GET | `/api/admin/employees/:id` | hr:view | 详情（敏感字段只回脱敏值 + canView） |
| POST | `/api/admin/employees/invites` | hr:edit | 生成邀请 `{phone, storeIds, expiresInDays?}` → 返回一次性 token 与路径 |
| GET | `/api/admin/employees/invites?status=pending` | hr:view | 待用/已用邀请 |
| POST | `/api/admin/employees/invites/:id/revoke` | hr:edit | 作废邀请 |
| POST | `/api/admin/employees/:id/approve` | hr:edit + hr:sensitive | 审核通过 `{hireDate?, storeIds?, userId?}` |
| DELETE | `/api/admin/employees/:id` | hr:edit | 仅 review/rejected 可删，删私有文件 |
| PATCH | `/api/admin/employees/:id/status` | hr:edit | `{status:'active'|'suspended'|'left', reason?, clearFutureShifts?}` |
| PATCH | `/api/admin/employees/:id/binding` | hr:edit | `{userId: string|null}` |
| POST | `/api/admin/employees/:id/reveal` | hr:sensitive | `{field:'idNumber'|'bankAccount'}` → 明文 + 审计日志 |
| GET | `/api/admin/employees/:id/documents/:kind` | hr:sensitive | 流式返回证件照（no-store） |

公开（ThrottlerGuard）：

| 方法 | 路径 | 限流 | 说明 |
|---|---|---|---|
| GET | `/api/onboard/:token` | 30/min | 有效则返回手机号后四位、门店、过期时间 |
| POST | `/api/onboard/:token` | 5/min | 提交入职（含两张 base64 照片） |

口径细节：
- 邀请 token：32 字节随机 hex，库里只存 SHA-256；默认 7 天；同一手机号可重发，旧链接不自动作废但只能成功提交一次。
- 提交必须与邀请手机号一致；身份证校验 18 位校验码并在在职/暂挂员工内唯一；花名唯一；照片 jpeg/png/webp、单张 ≤3MB 且校验文件头。
- 审核通过：状态 active、写 hireDate（默认今天）、门店至少一个、可同时绑定账号；账号已绑其他员工则拒绝。
- 离职：绑定账号自动停用并 `tokenVersion+1`；可选删除今天之后的班次；有未闭合工时段时提示先去确认，不硬删工时。
- 列表/日志永不出现身份证号、银行卡号全量；手机号列表脱敏。
- 排班/打卡只认 `active` 员工；`suspended/left` 保留在历史行但不可新增。
- 读侧对历史数据回退：`employeeId ?? 通过 userId 查绑定`，再退到 `userId` 本身，保证迁移前后的工时/结算都不丢。

---

## 文件结构

服务端 `shixu/apps/server/src/`：
- `common/pii.ts`（新）AES-256-GCM 加解密、盲索引、脱敏。
- `config/config.ts`（改）`EMPLOYEE_PII_KEY` 校验，生产必须配置。
- `common/assets.ts`（改）`PRIVATE_UPLOAD_ROOT`。
- `main.ts`（改）启动时创建私有目录（不静态托管）。
- `employees/employees.service.ts`（新）名册/邀请/提交/审核/状态/绑定/敏感读取。
- `employees/employees.controller.ts`（新）管理员接口。
- `employees/onboard.controller.ts`（新）公开接口。
- `employees/employees.module.ts`（新）依赖 Prisma、StaffService。
- `api/api.module.ts`（改）注册模块。
- `attendance/shift.service.ts`（改）员工口径、active 过滤、orphan、`employeeId`。
- `attendance/attendance.service.ts`（改）打卡校验员工状态/门店；看板/我的按员工聚合。
- `attendance/report.service.ts`（改）按员工出月报。
- `attendance/settlement.service.ts`（改）按员工出结算、写 `employeeName` 快照。
- `api/attendance.controller.ts`（改）shift 入参 `employeeId`。
- `prisma/schema.prisma` + `prisma/migrations/20261130120000_employee_management/migration.sql`（新）。
- `prisma/seed-data.ts`（改）给 u-chen/u-su/u-gu 建员工并绑定。
- `src/employees/employees.spec.ts`、`attendance/employee-scope.spec.ts`（新）；更新 `shift.spec.ts`、`report.spec.ts`、`admin.spec.ts`、`settlement.spec.ts`。

后台 `shixu/apps/admin/src/`：
- `pages/EmployeesPage.tsx`（新）名册/邀请/审核/详情/敏感查看/绑定/状态。
- `pages/OnboardPage.tsx`（新）公开 H5 自助入职。
- `App.tsx`（改）新增 `/onboard/:token` 公共路由。
- `pages/AdminApp.tsx`（改）接入员工管理页面、排班/月报列名改员工口径。
- `lib/nav.ts` + `nav.test.ts`（改）「组织与权限」下新增「员工管理」。
- `lib/api.ts`、`lib/types.ts`（改）接口与类型。

文档：
- `docs/DECISIONS.md` 追加 2026-11-30 决定。

---

## 任务清单

### Task 1: 权限与共享类型
- [ ] 在 `permissions.ts` 增加 hr 模块与 3 个权限，更新注释「38」→「41」，角色模板按上表。
- [ ] 更新 `admin.spec.ts` 权限总数断言（41）与角色权限断言。
- [ ] 跑 `pnpm --filter @teahour/server test -- admin.spec`。

### Task 2: Schema + 迁移 + 回填 + 种子
- [ ] 改 `schema.prisma`（新增 5 表、5 处旧表加列与关系、旧的 `userId` 改可空）。
- [ ] 手写 MySQL 迁移 `20261130120000_employee_management/migration.sql`（新表 + 加列 + 回填 + 索引/外键，严格按上节 SQL）。
- [ ] `prisma/seed-data.ts` 为门店账号生成 `EMP-<userId>` 员工、`employee_stores`，并把种子班次/工时/结算/休息规则写 `employeeId`。
- [ ] `pnpm --filter @teahour/server db:generate` + `tsc --noEmit`。
- [ ] 用测试 MySQL 库 `prisma migrate deploy` + `db:seed` 验证回填行数与约束。

### Task 3: PII 加密与私有文件
- [ ] `common/pii.ts`：`encryptPii` / `decryptPii`（AES-256-GCM，随机 IV，格式 `v1:iv:tag:ct`）、`hashPii`（HMAC-SHA256 盲索引）、`maskIdNumber` / `maskBankAccount` / `maskPhone`。
- [ ] `config/config.ts`：`EMPLOYEE_PII_KEY`（32 字节 base64）；生产缺失/格式错直接启动失败；dev 用固定开发键。
- [ ] 单测：加解密往返、篡改报错、脱敏、盲索引稳定。
- [ ] `assets.ts` 加 `PRIVATE_UPLOAD_ROOT`；`main.ts` 建目录；确认没有静态托管。

### Task 4: 员工模块（服务端）
- [ ] `employees.service.ts`：列表/详情（含门店、绑定账号、文档元信息、脱敏字段）、store scope 校验。
- [ ] 邀请：生成/列表/作废；token 生成与哈希；过期判断。
- [ ] 公开：按 token 取信息；提交（全部校验、加密、照片落私有目录、员工/私有/文档/门店在一个事务里、标记邀请已用、幂等）。
- [ ] 审核通过/驳回、状态迁移、绑定/解绑、敏感读取 + 审计、证件流式读取。
- [ ] 控制器 + 模块注册；zod 入参；公开接口限流。
- [ ] `employees.spec.ts`：邀请生命周期、字段/校验、花名唯一、身份证校验码与唯一、加密落库（库里无明文）、脱敏、权限 403、越店 403、状态机、绑定冲突、离职停号、日志无 PII、文档越权。
- [ ] `pnpm --filter @teahour/server test -- employees.spec`。

### Task 5: 排班 / 打卡 / 月报 / 结算接入
- [ ] shift service：名单从 active 员工取；保存/删除/预排按 `employeeId`；非 active 不可新增；orphan 行带状态；`rows[].employeeId`。
- [ ] attendance service：打卡前校验「账号已绑定员工 + 在职 + 该员工属于本店」；session 写 `employeeId`；看板/我的按员工聚合，历史回退。
- [ ] report service：按员工出月报；行键 `employeeId`；orphan 保留；名称花名优先。
- [ ] settlement service：按员工分组出单；`employeeName` 快照；列表优先快照/花名。
- [ ] 更新 controller 入参与返回；更新 `shift.spec` / `report.spec` / `settlement.spec` / `attendance.spec`；新增 `employee-scope.spec`（离职不排班、打卡被拒、历史保留）。
- [ ] 全量 `pnpm --filter @teahour/server test`。

### Task 6: 后台 + H5
- [ ] `types.ts`：Employee/Invite/Onboard 类型；Shift/Report 行 `employeeId`。
- [ ] `api.ts`：管理员员工接口 + 公开 onboard 接口（token 为空）。
- [ ] `EmployeesPage.tsx`：状态/门店/关键字筛选；邀请抽屉（手机号、门店、有效期、链接 + 二维码 + 复制）；待审核区（通过/驳回）；详情抽屉（基本信息、脱敏证件号/卡号 + 查看、证件照预览、绑定账号、状态操作、离职清未来班次）；无权限时隐藏敏感操作。
- [ ] `OnboardPage.tsx`：公开路由，读 token → 表单（全必填、花名两字、身份证校验、照片压缩到 ≤1600px/JPEG、同意勾选）→ 提交 → 成功/过期/已用提示。
- [ ] `App.tsx`、`AdminApp.tsx`、`nav.ts`；更新 `nav.test.ts` 分组断言。
- [ ] 排班/月报页把 `row.userId` 用法改为 `employeeId`（仅标识，不改布局）。
- [ ] `pnpm --filter @teahour/admin test && pnpm --filter @teahour/admin build`。

### Task 7: 验证与收尾
- [ ] 后端全量测试、后台构建、服务端 `tsc --noEmit`。
- [ ] 用测试库跑迁移 + 种子，抽查员工/班次/工时/结算回填与接口。
- [ ] `docs/DECISIONS.md` 记录：员工主数据与账号解耦、敏感信息加密、审核权临时口径。
- [ ] 按「目标环境 | commit | 构建结论 | 探针 | 回滚」汇报；未经授权不部署任何环境。

---

## 关键校验规则

- 真实姓名 1–30 字；花名严格两个汉字 `^[\u4e00-\u9fa5]{2}$`；花名英文 `^[A-Za-z][A-Za-z .'-]{0,29}$`。
- 手机号 `^1[3-9]\d{9}$`，且必须等于邀请手机号。
- 身份证 18 位、出生日期合法、校验码正确；在职/暂挂员工内唯一（左不计）。
- 银行卡 16–19 位数字。
- 生日 `YYYY-MM-DD`，不晚于今天。
- 尺码枚举 `XS S M L XL XXL XXXL`。
- 两张证件照必传；单张 ≤3MB；jpeg/png/webp 且文件头匹配。
- 同意采集必勾，服务端记 `consentAt` 与 `consentVersion=2026-11-30`。

## 常用命令

```bash
cd /Users/th/Desktop/wt-shixu-hr/shixu
pnpm install
pnpm --filter @teahour/server db:generate
pnpm --filter @teahour/server lint
pnpm --filter @teahour/server test
pnpm --filter @teahour/admin test
pnpm --filter @teahour/admin build
```

测试库连接沿用 `TEST_DATABASE_URL`（库名须含 `_test`），无可用库时先跑 `tsc`/构建并在汇报中标注「测试未跑」。