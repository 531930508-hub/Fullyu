# 时叙合作者管理：明文显示 + 鞋码 + 名册导出 实施计划

> **执行方式：** 主代理直接实施（用户已确认「按计划落地并提交代码和发布到测试及生产」），按任务顺序小步提交。

**目标：** 合作者管理对 `hr:view` 全员明文展示证件/银行卡/手机号；新增鞋码字段；名册按筛选导出 CSV（19 列，含鞋码）；内置角色收回 hr 权限。

**架构：** 服务端去掉响应脱敏与 reveal 接口，新增 `GET /admin/employees/export`（写操作日志）；前端 CSV 客户端拼装（UTF-8 BOM + `="…"` 文本锁），不新增依赖；鞋码沿用 `uniformSize` 模式（枚举 → 校验 → Prisma 字段 → 页面下拉）。

**技术栈：** NestJS + Prisma(MySQL) / React + Vite / pnpm workspace / Jest(supertest) / MySQL 测试库。

**规格：** `docs/superpowers/specs/2026-12-08-shixu-hr-plaintext-export-design.md`（已含 D6 鞋码）。

---

## 任务 1：共享权限模板（shixu/packages/shared/src/permissions.ts）

- r-finance：从 perms 数组删除 `'hr:view', 'hr:sensitive'`。
- r-region：删除 `'hr:view', 'hr:edit'`。
- r-manager：删除 `'hr:view', 'hr:edit'`。
- r-ops / r-super 不变；权限点总数保持 43。

验证：`cd shixu && pnpm --filter @teahour/shared build`（shared 无 test 脚本，靠 server/admin 类型检查兜底）。

## 任务 2：Prisma 字段与迁移 SQL

- `shixu/apps/server/prisma/schema.prisma`：Employee 模型 `uniformSize` 之后加
  `shoeSize String @default("") @map("shoe_size")`。
- 新增 `shixu/apps/server/prisma/migrations/20261208100000_employee_shoe_size/migration.sql`：
  `ALTER TABLE employees ADD COLUMN shoe_size VARCHAR(191) NOT NULL DEFAULT '';`
- 本地测试库（MySQL，ssh 隧道 3307）手工执行同一 ALTER。

验证：`pnpm --filter @teahour/server db:generate`；`mysql ... -e "SHOW COLUMNS FROM employees LIKE 'shoe_size'"` 有行。

## 任务 3：服务端 employees.service.ts

1. 顶部：`const SHOE_SIZES = ['34','35','36','37','38','39','40','41','42','43','44','45','46','47'];`
2. `OnboardSubmitInput` 加 `shoeSize: string;`；`EmployeeUpdateInput` 加 `shoeSize?: string;`。
3. `mapEmployee`：
   - `phone: maskPhone(row.phone)` → `phone: row.phone`；
   - `uniformSize: row.uniformSize,` 后加 `shoeSize: row.shoeSize,`；
   - `sensitive` → `{ idNumber, bankAccount, canView: hasPerm(staff, 'hr:sensitive') }`。
4. `createInvite` 返回 `phone: phone`（去掉 mask）；`listInvites` 行 `phone: row.phone`；两处 `logAction` 保持 `maskPhone`。
5. `onboardSubmit`：`uniformSize` 校验后加
   ```ts
   const shoeSize = input.shoeSize.trim();
   if (!SHOE_SIZES.includes(shoeSize)) throw badRequest('请选择鞋码');
   ```
   `tx.employee.create` 的 data 加 `shoeSize,`。
6. `update()`：`uniformSize` 块后加同构块
   ```ts
   const shoeSize = input.shoeSize?.trim();
   if (shoeSize !== undefined) {
     if (!SHOE_SIZES.includes(shoeSize)) throw badRequest('请选择鞋码');
     if (shoeSize !== row.shoeSize) {
       data.shoeSize = shoeSize;
       changes.push('鞋码');
     }
   }
   ```
7. 删除 `reveal()` 方法；`sensitiveFieldLabel` 若无其他引用则删除 import（先 grep 确认）。
8. 新增导出：
   ```ts
   async exportRows(staff: StaffContext, input: { status?: string; storeId?: string; keyword?: string }) {
     const result = await this.list(staff, input);
     await logAction(this.prisma, {
       actorId: staff.id,
       actorName: staff.name,
       action: '导出合作者名册',
       detail: `共 ${result.rows.length} 人｜状态=${input.status || '全部'}｜门店=${input.storeId || '全部'}｜关键词=${(input.keyword || '').trim() || '无'}`
     });
     return { rows: result.rows, exportedAt: Date.now() };
   }
   ```

## 任务 4：服务端控制器 employees.controller.ts

- `updateSchema` 加 `shoeSize: z.string().trim().optional()`。
- 删除 `revealSchema`、`@Post(':id/reveal')` 路由、未用的 `Body` 也不删（approve 仍在用）。
- 在 `@Get(':id')` **之前**加：
  ```ts
  @Get('export')
  @RequirePerm('hr:view')
  exportRows(@Staff() staff: StaffContext, @Query() query: unknown) {
    return this.employees.exportRows(staff, parseInput(listSchema, query));
  }
  ```

## 任务 5：服务端测试 employees.spec.ts（重写）

- `onboardBody` 加 `shoeSize: '42'`。
- 所有原先用 `managerToken`/`financeToken` 的**正向**流程改用 `superToken`（审核、状态、详情、绑定、编辑）；`financeToken` 仅保留「无 hr:edit → PATCH 403」等负向断言。
- 明文断言：邀请列表 `phone === '13922223333'` 风格（按用例实际号码）、详情 `phone` 明文、`sensitive.idNumber === ID_NUMBER`、`sensitive.bankAccount` 明文；删除 reveal 用例与 reveal 断言；证件照仍用 `financeToken` 取 200（r-finance 不再有 hr:sensitive → 改用 superToken），并补 403：manager/region/finance 对 list/detail/export。
- 新增：缺鞋码 → 400；非法鞋码 → 400；提交后 `employee.shoeSize === '42'`；`PATCH` 改鞋码 `'43'` 生效；名册行含 `shoeSize`。
- 新增导出用例：
  ```ts
  const exp = await h.api('get', '/admin/employees/export', superToken);
  expect(exp.status).toBe(200);
  expect(exp.body.rows.length).toBeGreaterThan(0);
  expect(exp.body.rows[0]).toHaveProperty('shoeSize');
  const denied = await h.api('get', '/admin/employees/export', managerToken);
  expect(denied.status).toBe(403);
  const logs = await h.api('get', '/admin/logs?type=hr', superToken); // 按实际日志接口能力取最后一条「导出合作者名册」，detail 含人数且不含证件号
  ```
- 依赖顺序注意：绑定用例先于离职用例，避免账号被停用导致后续 403。

## 任务 6：admin 类型与请求层

- `types.ts`：`EmployeeRow` 注释改为「手机号为明文」；加 `shoeSize: string;`；`sensitive: { idNumber: string; bankAccount: string; canView: boolean }`。
- `api.ts`：删除 `adminRevealEmployee`；`adminUpdateEmployee` body 加 `shoeSize?: string`；`onboardSubmit` body 加 `shoeSize: string`；新增
  ```ts
  adminEmployeesExport: (query: { status?: string; storeId?: string; keyword?: string } = {}) =>
    request<{ rows: import('./types').EmployeeRow[]; exportedAt: number }>('/admin/employees/export', { query }),
  ```
- `format.ts`：新增
  ```ts
  export function csvLocked(value: unknown) {
    return `="${String(value ?? '').replace(/"/g, '""')}"`;
  }
  ```

## 任务 7：admin EmployeesPage.tsx

- 常量：加 `SHOE_SIZES`；`EmployeeEditBody` 加 `shoeSize?`。
- 导入：`csvCell, csvLocked, downloadText` + `EmployeeRow` 已导入。
- 工具栏：`actions` 内改为 `<>导出按钮 + 邀请按钮</>`；导出按钮（所有 hr:view 可见）：
  ```tsx
  <button type="button" className="btn btn-sm" disabled={exporting} onClick={exportCsv}>
    <Icon name="download" size={14} /> {exporting ? '导出中…' : '导出 Excel'}
  </button>
  ```
  组件内新增 `const [exporting, setExporting] = useState(false);` 与 `exportCsv`：调 `api.adminEmployeesExport({...当前筛选})`，按 19 列拼 CSV（姓名、花名、花名英文、手机号、性别、生日、工服尺码、鞋码、门店、登录账号、账号状态、合作状态、加入日期、结束日期、暂停原因、结束原因、身份证号、银行卡号、登记时间），`csvLocked` 用于手机号/身份证/银行卡，`downloadText(`时叙合作者名册_${todayText().replaceAll('-', '')}.csv`, lines)`，失败 `notify(..., 'danger')`，finally 复位。
- Panel description 改为「手机号、身份证号、银行卡号为明文；导出与查看证件照会写操作日志。」。
- ProfileSection：删除 `revealed/revealError/reveal()` 与 effect 里的 `setRevealed({})`；敏感信息区不再按 canSensitive 分叉——直接展示 `detail.sensitive.idNumber || '—'`、`detail.sensitive.bankAccount || '—'`；证件照块保持 `canSensitive` 门槛（无权限时提示「证件照需要「敏感信息查看」权限」）；删除 revealError 渲染。
- ReviewForm：删除 reveal 状态/函数/按钮；身份证/银行卡改为明文只读（不依赖 canSensitive）；证件照与「审核通过」按钮保持 `canSensitive` 门槛；`setRevealed({})` 删除。
- EmployeeEditModal：draft 加 `shoeSize: detail.shoeSize || ''`；submit 加 `if (form.shoeSize && form.shoeSize !== detail.shoeSize) body.shoeSize = form.shoeSize;`；衣服尺码后加鞋码下拉（`SHOE_SIZES`，首项「不修改」）；敏感信息 placeholder 从 `idNumberMasked/bankAccountMasked` 改为 `'留空不修改'` 或明文值（用 `detail.sensitive.idNumber`）。
- 详情/审核「衣服尺码」旁各加「鞋码」Field。

## 任务 8：admin OnboardPage.tsx

- `SHOE_SIZES` 常量；EMPTY_FORM 加 `shoeSize: ''`；校验 `if (!form.shoeSize) return setError('请选择鞋码');`（放在衣服尺码之后）；payload 加 `shoeSize: form.shoeSize`；衣服尺码 select 后加鞋码 select。

## 任务 9：验证

```bash
# 1. 测试库隧道（若未开）
ssh -f -N -L 3307:127.0.0.1:3306 root@8.133.6.18
# 2. 共享包构建（server typecheck 依赖）
cd shixu && pnpm --filter @teahour/shared build && pnpm --filter @teahour/integrations build
# 3. 服务端全量测试（MySQL 测试库）
cd shixu/apps/server && TEST_DATABASE_URL='mysql://teahour_test:***@127.0.0.1:3307/teahour_test' pnpm test
# 4. admin 类型检查 + 构建
cd shixu && pnpm --filter @teahour/admin build
# 5. 发布门禁（合 main 后）
scripts/release-check.sh --project shixu
```

预期：全部通过；失败按 systematic-debugging 处理，不放宽断言。

## 任务 10：提交、合并、发布产物

- 分支内小步提交（shared / prisma+server / tests / admin）。
- 合并到 `main`（ff 或 --no-ff 按仓库惯例），从 main 构建：`pnpm --filter @teahour/shared build && pnpm --filter @teahour/integrations build && pnpm --filter @teahour/server build && pnpm --filter @teahour/admin build`。
- 打 tag 前先部署验收。

## 任务 11：部署（本轮生产已授权）

环境事实：测试 `root@8.133.6.18:/opt/teahour-test`（systemctl teahour-test，PM2 名 teahour-test）；生产 `root@121.40.119.57:/opt/teahour/app`（systemctl teahour-api）。每台先备份 `server/dist`、`admin/dist`、`packages/shared/dist` 为 tar 存入 `/root/backups/`，生产另做 mysqldump（`--skip-lock-tables --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF`）。

每台顺序：备份 → `SHOW COLUMNS` 确认无 shoe_size 后执行 ALTER → roles 表：先 `SELECT id, perms_json` 回读实际值，仅对 r-finance/r-region/r-manager 去除对应 hr 权限（r-ops 不动，自定义角色含 hr 权限的列出）→ 上传 dist（rsync 不带 --delete）→ `prisma generate`（/opt/node20/bin）→ 重启 → 探针：health 200、`/admin/employees/export` 无 token 401、admin 首页 hash 变化、登录后导出 200 且 CSV 首行含「鞋码」。
先测试环境全验，再生产同样操作。

## 任务 12：收尾

- 发布记录 `shixu/docs/release-2026-12-08-合作者明文与导出.md`（commit、指纹、探针前后值、回滚命令）。
- `git tag prod-shixu-<timestamp>`（生产验收后）并推送 tag。
- `docs/DECISIONS.md` 追加 2026-12-08 决定：合作者明文仅限 hr:view（超管/运营）；店长财务移除 hr 权限；导出 CSV 方案 A；鞋码字段。
- 最终报告五项：做了什么 / 文件清单 / 验证证据 / 风险与未做 / 回滚方式。

## 回滚

- 代码：revert 合并 commit，重新构建部署上一版 dist（备份 tar 可秒回）。
- DB：`shoe_size` 列保留无副作用（旧代码忽略）；roles 按部署前回读的 perms_json 原样恢复。