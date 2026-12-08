# 时叙合作者管理：信息明文显示与名册导出 · 设计文档

- 日期：2026-12-08
- 状态：已获用户确认（2026-12-08 对话：按计划落地并提交代码、发布到测试及生产；本轮生产发布已明确授权）
- 范围：时叙（shixu）后台「组织与权限 → 合作者管理」模块

## 1. 背景与目标

合作者管理（`admin/employees`）是时叙排班、工时与结算的主数据入口。

现状：
- 手机号在名册、详情、邀请列表均为脱敏值（`maskPhone`）。
- 身份证号、银行卡号在库中加密存储；页面只出脱敏值，点「查看明文」需要 `hr:sensitive` 权限且逐次写操作日志。
- 证件照查看、合作资料审核、修改证件号/银行卡均要求 `hr:sensitive`。

目标：
1. 所有能进入合作者管理的人（`hr:view`）在名册、详情、审核抽屉、邀请列表中直接看到手机号、身份证号、银行卡号明文，不再需要点击「查看明文」。
2. 名册支持导出当前筛选结果为 Excel 可直接打开的 CSV，敏感字段为明文；导出包含「鞋码」列。
3. 合作资料增加「鞋码」填写项（自助登记必填、后台可改），与工服尺码并列。

运营口径（用户确认）：合作者管理页面权限只放给超管和总部运营；店长、财务不再有该入口。

## 2. 已确认决策（2026-12-08）

| 编号 | 决策 | 依据 |
|---|---|---|
| D1 | 所有进入者（`hr:view`）直接看到明文，不再逐字段点击查看 | 用户答复 |
| D2 | 内置角色「区域店长」「门店店长」移除 `hr:view`；「总部财务」移除 `hr:view`、`hr:sensitive`；超管、总部运营保留 | 用户答复：店长+财务都移除 |
| D3 | 导出格式 CSV（UTF-8 BOM），不新增前端依赖，不触碰「时叙 React 后台不新增依赖」冻结规则 | 用户答复：CSV 文件 |
| D4 | 导出走服务端接口并写操作日志（方案 A） | 用户答复：按 A 方案执行 |
| D5 | 同时移除店长角色的 `hr:edit`：该权限只服务合作者模块；若保留，店长虽无页面仍可直接调用邀请/改状态等接口，与「店长不参与合作者管理」的口径矛盾。**此项待文档审阅确认** | 设计推导 |
| D6 | 新增「鞋码」字段（枚举 34–47），自助登记必填、后台可改，名册与导出展示 | 用户要求：增加鞋码的填写项 |

## 3. 服务端设计（apps/server）

### 3.1 明文返回

`apps/server/src/employees/employees.service.ts`：
- `mapEmployee`
  - `phone` 直接返回原值（去掉 `maskPhone`）。
  - `sensitive` 由 `{ idNumberMasked, bankAccountMasked, canView }` 改为 `{ idNumber, bankAccount, canView }`，证件/银行卡返回解密后的明文。
  - 解密失败的降级行为保持：该字段返回空串，页面仍可打开。
  - `canView` 保留，仅用于证件照展示与「审核需要敏感信息查看权限」的界面提示（服务端 `hr:sensitive` 门槛不变）。
  - 行数据增加 `shoeSize`（明文，非敏感）。
- `listInvites`、`createInvite` 返回的 `phone` 改明文（邀请抽屉展示「发给 139…」）。
- `logAction` 操作日志中的手机号**保持脱敏**：日志页对 `log:view` 角色开放，受众比合作者管理页更广，不落明文（维持现状）。

### 3.2 删除 reveal

前端不再有逐字段查看动作，删除：
- `POST /admin/employees/:id/reveal` 路由（`apps/server/src/api/employees.controller.ts`）、`revealSchema`；
- `EmployeesService.reveal` 方法及仅为其使用的 `sensitiveFieldLabel`（如无其他引用）。

证件照（`GET :id/documents/:kind`）、审核（`POST :id/approve`）、修改证件号/银行卡（`PATCH :id` 内校验）的 `hr:sensitive` 门槛不变。

### 3.3 导出接口

- 路由：`GET /admin/employees/export`，`@RequirePerm('hr:view')`；**必须声明在 `@Get(':id')` 之前**（Nest 路由按声明顺序匹配）。
- Query 复用名册：`status?`、`storeId?`、`keyword?`（复用 `listSchema`）。
- 行为：复用名册查询与 `mapEmployee`；返回 `{ rows, exportedAt }`；写操作日志：
  - `action`: `导出合作者名册`
  - `detail`: `共 N 人｜状态=…｜门店=…｜关键词=…`，不落证件号/银行卡明文。
- 数据权限：沿用门店范围过滤（`staff.allStores` / `staff.storeIds`）。
- 参数非法沿用现有 `badRequest`。

### 3.4 鞋码字段

沿用「工服尺码」的既有模式：
- 枚举 `SHOE_SIZES = ['34','35','36','37','38','39','40','41','42','43','44','45','46','47']`（`employees.service.ts` 顶部，与 `UNIFORM_SIZES` 并列）。
- `OnboardSubmitInput` 增加 `shoeSize: string`，自助提交校验：不在枚举内 → `badRequest('请选择鞋码')`。
- `EmployeeUpdateInput` 增加 `shoeSize?: string`，`update()` 中的 diff 写法与 `uniformSize` 相同（改动了才计入 `changes`）。
- Prisma `Employee` 模型增加 `shoeSize String @default("") @map("shoe_size")`（位于 `uniformSize` 之后）。
- 迁移：手动增量 SQL `ALTER TABLE employees ADD COLUMN shoe_size VARCHAR(191) NOT NULL DEFAULT '';`（与仓库既有手工附加式迁移口径一致，不跑 `migrate deploy`）。
- 名册行与导出增加该字段；前端自助登记页与后台编辑弹窗增加「鞋码」下拉（必填校验与工服尺码一致）。

## 4. 前端设计（apps/admin）

### 4.1 明文展示

- 名册表格：手机号列随服务端改明文自动生效，表格结构不变。
- 详情抽屉、审核抽屉：身份证号、银行卡号直接显示 `detail.sensitive.idNumber / bankAccount`；删除：
  - 「查看明文（写日志）」按钮与 `reveal()` 状态逻辑；
  - 「敏感信息只显示脱敏值…」「当前账号没有查看身份证号/银行卡与证件照的权限。脱敏值：…」提示文案。
- 证件照区域仍按 `canView` 展示（`hr:sensitive`）。
- 邀请列表、邀请创建抽屉：手机号明文（服务端改后自动生效）。
- 详情抽屉与编辑弹窗展示「鞋码」；自助登记页（`OnboardPage`）与后台编辑弹窗（`EmployeesPage` 编辑弹窗）各加一个「鞋码」下拉。

### 4.2 导出按钮

- 位置：合作者名册工具栏，「生成合作邀请」同级，download 图标，文案「导出 Excel」。
- 行为：带当前筛选（状态/门店/关键词）调 `GET /admin/employees/export` → 客户端拼 CSV → `downloadText` 下载。
- 文件名：`时叙合作者名册_YYYYMMDD.csv`。
- CSV 规格：
  - UTF-8 BOM（`downloadText` 已带）。
  - 19 列：姓名、花名、花名英文、手机号、性别、生日、工服尺码、鞋码、合作门店、登录账号、账号状态、合作状态、加入日期、结束日期、暂停原因、结束原因、身份证号、银行卡号、登记时间。
  - 性别：1→男，2→女，空→空；合作状态沿用页面文案（待审核/合作中/暂停合作/已结束合作/已驳回）；登录账号取 `account.username`（未绑定为空）；账号状态：启用/已停用/未绑定。
  - 手机号、身份证号、银行卡号使用文本锁定写法 `="值"`，避免 Excel 将 18 位身份证号显示为科学计数法。
  - 多门店用「、」连接；普通单元格沿用 `csvCell` 引号转义。
- 交互：查询加载中或导出请求进行中禁用按钮；失败提示错误，不下载空文件。

## 5. 权限模板与数据变更

### 5.1 代码模板（packages/shared/src/permissions.ts）

| 角色 | 变更 |
|---|---|
| r-finance 总部财务 | 移除 `hr:view`、`hr:sensitive` |
| r-region 区域店长 | 移除 `hr:view`、`hr:edit`（见 D5） |
| r-manager 门店店长 | 移除 `hr:view`、`hr:edit`（见 D5） |
| r-ops 总部运营 | 不变（`hr:view`+`hr:edit`+`hr:sensitive`） |
| r-super 超管 | 不变（`*`） |

权限点本身不增不减（仍 41 个），`admin.spec.ts` 的「41 个权限点」数量断言不变；涉及内置角色权限内容的断言需同步更新。

### 5.2 数据库

- 内置角色存于 `roles` 表（`perms_json`），`prisma/seed.ts` 只 create 不更新，且生产/测试角色库已与代码模板存在人工差异（见 `docs/DECISIONS.md` 2026-12-07 r-ops 手工追加 hr 权限记录），**不能直接照抄模板**。
- 部署时对每个目标环境执行（随发布另行授权）：
  1. 先备份/回读实际值：`SELECT id, perms_json FROM roles WHERE id IN ('r-finance','r-region','r-manager');`
  2. 基于实际值去掉相应 hr 权限后 `UPDATE roles SET perms_json='<新数组>' WHERE id='<id>';`
  3. 回读留证，确认这三行不再含 `hr:*`。
- 自定义角色若已授 `hr:view`/`hr:sensitive`，部署后在后台「角色管理」人工核查调整（列入部署检查清单）。
- 结构变更：`ALTER TABLE employees ADD COLUMN shoe_size VARCHAR(191) NOT NULL DEFAULT '';`（测试/生产各执行一次，可重复执行前先 `SHOW COLUMNS` 核验）。

## 6. 不做（边界）

- 不改字段加密与密钥管理；不改证件照、审核、修改证件/银行卡的 `hr:sensitive` 门槛。
- 不做勾选列导出、行选择导出、导出历史管理。
- 不新增前端依赖、不新增页面；不改名册搜索与筛选交互。
- 操作日志不落证件号/银行卡明文（保持现状）。

## 7. 验收标准

1. 超管/总部运营登录后台：名册、详情抽屉、审核抽屉、邀请列表，手机号/身份证号/银行卡号均为明文；页面上无「查看明文」按钮、无脱敏提示。
2. 「导出 Excel」：按当前筛选导出 CSV；Excel/WPS 打开中文不乱码；身份证号 18 位、银行卡号完整显示为文本不变形；导出行数与筛选结果一致；列含「鞋码」。
3. 权限负向：店长、财务账号菜单无「合作者管理」；直接调用 list/detail/export 返回 403。
4. 证件照仍仅 `hr:sensitive` 可看；审核、改证件号、改银行卡权限门槛不变。
5. 「操作日志」出现「导出合作者名册」记录：含人数与筛选摘要，不含证件号/银行卡明文。
6. 服务端全量用例在 MySQL 测试库通过；admin tsc + 构建通过；测试环境浏览器实测留证。
7. 鞋码：自助登记必须选择否则不能提交；后台编辑可修改并落库；名册/详情/导出各出现鞋码。

## 8. 测试计划

- `employees.spec.ts`
  - 现有脱敏断言改为明文断言（邀请列表、详情）。
  - 删除 reveal 用例；新增：
    - `hr:view` 用户 detail 直接返回明文身份证号/银行卡号；
    - 店长（无 `hr:view`）访问 list/detail/export 返回 403；
    - 导出接口：筛选正确、行数正确、`hr:view` 可用、写日志且日志不含明文证件号。
  - 鞋码：自助提交缺省/非法值 → 400；合法值落库并在 detail/list 返回；后台修改鞋码生效。
  - 解密失败降级用例保持。
- `admin.spec.ts`：内置角色权限断言同步。
- 前端：`pnpm --filter @teahour/admin build`（含 tsc）；测试环境浏览器验收。

## 9. 风险与回滚

- 明文面扩大：任何持有 `hr:view` 的账号可见完整证件信息。控制手段：内置角色移除 + 账号发放纪律（只给超管/运营）+ 自定义角色人工核查。
- 导出外流不可完全追踪：以导出操作日志（操作人、人数、筛选、时间）作为最低审计。
- 代码回滚：回滚到上一 commit。
- 数据库回滚（以部署时回读的实际值为准）：
  - r-finance 原值（代码模板）：`dashboard:view,dashboard:profit,finance:view,finance:export,finance:expense,order:view,order:refund:approve,loss:view,loss:approve,approval:view,approval:config,coupon:view,log:view,attendance:view,attendance:approve,attendance:settle,hr:view,hr:sensitive`
  - r-region 原值（代码模板）：`dashboard:view,pos:use,retail:handover,order:view,order:refund,order:refund:request,store:stock,store:device,loss:report,log:view,attendance:clock,attendance:view,attendance:manage,hr:view,hr:edit`
  - r-manager 原值（代码模板）：`dashboard:view,pos:use,retail:handover,order:view,order:refund,order:refund:request,store:stock,store:device,loss:report,log:view,attendance:clock,attendance:view,attendance:manage,hr:view,hr:edit`

## 10. 部署口径

代码完成后合并 main，构建发布产物；先部署测试环境（teahour-test）验收，再部署生产（teahour-api，本轮已授权）。发布包含三部分：后台前端产物、服务端产物（含共享包）、roles 表 DML 与 `shoe_size` 列变更。