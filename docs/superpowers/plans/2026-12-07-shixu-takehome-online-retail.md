# 时叙「带回家」线上零售（到店提货 + 快递到家）实施计划

> 设计稿：`docs/superpowers/specs/2026-12-07-shixu-takehome-online-retail-design.md`
> 分支：`feat/shixu-takehome-shipping-20261207`（worktree `/Users/th/Desktop/wt-shixu-retail-20261207`）
> 执行方式：主代理直接实现，按任务小步提交、每步验证；部署只发测试环境，生产零接触。

**目标：** 时叙小程序「带回家」支持快递到家；后台（时叙既有零售页）可发货；不新增小程序、不新增依赖。

**核心事实（已核对代码）：**
- 零售订单已落 `storeId='brand'`（`orders.service.ts` createUnpaidOrder），Order.storeId 无外键。
- 零售库存目前只在 `deliverRetail`（到店核销）扣减，下单不占库存 → 快递单必须在下单时占用品牌仓库存。
- 支付/退款/财务（`storeId='brand'`）链路已完整，本次只补运费与履约字段。
- 提货队列 `storeQueue`、`retailLookup`、`deliverRetail` 必须按 `fulfillment='pickup'` 过滤，避免快递单混入。
- `catalog.listStores()` 目前返回全部门店 → 必须隐藏 `brand`。
- 测试库由 `db push --force-reset` + seed 构建（不跑 SQL migration）→ 品牌仓 Store 行必须同时写进 seed。

---

## Task 1：Prisma schema + 迁移 + 种子

**文件：**
- 改 `shixu/apps/server/prisma/schema.prisma`
- 新增 `shixu/apps/server/prisma/migrations/20261208090000_retail_shipping/migration.sql`
- 改 `shixu/apps/server/prisma/seed.ts`（stores 循环后补 brand 行）

Schema 变更：
- `Product` 增加 `shipEnabled Boolean @default(false) @map("ship_enabled")`。
- `Order` 增加：
  - `fulfillment String @default("pickup")`（pickup | ship）
  - `receiverName String? @map("receiver_name")`
  - `receiverPhone String? @map("receiver_phone")`
  - `receiverAddress String? @db.Text @map("receiver_address")`
  - `shippingFeeCents Int @default(0) @map("shipping_fee_cents")`
  - `shippingCompany String? @map("shipping_company")`
  - `shippingNo String? @map("shipping_no")`
  - `shippedAt DateTime? @map("shipped_at")`
  - 索引 `@@index([fulfillment, status, createdAt])`

迁移 SQL（MySQL）：
```sql
ALTER TABLE products ADD COLUMN ship_enabled TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE orders
  ADD COLUMN fulfillment VARCHAR(16) NOT NULL DEFAULT 'pickup',
  ADD COLUMN receiver_name VARCHAR(60) NULL,
  ADD COLUMN receiver_phone VARCHAR(32) NULL,
  ADD COLUMN receiver_address TEXT NULL,
  ADD COLUMN shipping_fee_cents INT NOT NULL DEFAULT 0,
  ADD COLUMN shipping_company VARCHAR(60) NULL,
  ADD COLUMN shipping_no VARCHAR(64) NULL,
  ADD COLUMN shipped_at DATETIME(3) NULL;
CREATE INDEX orders_fulfillment_status_created_at_idx ON orders (fulfillment, status, created_at);
INSERT INTO stores (id, city, city_en, name, name_en, short, address, address_en, lat, lng, open, retail_pickup, hours, printer_status, channels_json, positions_json, wait_minutes, labor_rate_per_min_cents)
VALUES ('brand','上海','Shanghai','品牌仓（快递）','Brand Warehouse','brand','线上发货仓','Online warehouse',31.166780,121.461834,0,0,'—','offline','{}','[]',0,220)
ON DUPLICATE KEY UPDATE id = id;
```
Seed：`main()` 的门店循环后同样 `upsert` brand 行（open:false, retailPickup:false, hours:'—', printerStatus:'offline', channelsJson:'{}', positionsJson:'[]', waitMinutes:0）。

**验证：**
```bash
cd shixu/apps/server && pnpm db:generate && pnpm lint
```
期望：generate 成功、tsc 通过（此时先不跑测试，旧测试仍绿）。

---

## Task 2：共享权限

**文件：** `shixu/packages/shared/src/permissions.ts`

- `PERMISSIONS` 增加：
  - `{ code: 'retail:ship', name: '零售发货', module: 'order', level: 'ACTION' }`
  - `{ code: 'retail:settings', name: '零售配送设置', module: 'order', level: 'ACTION' }`
- `ROLE_TEMPLATES`：`r-ops`（总部运营）perms 增加 `retail:ship`、`retail:settings`；`r-super` 已 `['*']` 不动；门店角色不加。

**验证：** `pnpm --filter @teahour/shared lint`（若有）+ server tsc。

---

## Task 3：配送策略 + 后台设置接口

**新增** `shixu/apps/server/src/orders/retail-shipping.policy.ts`（参照 `byo-cup.policy.ts`）：
- key `retail.shipping`；形状 `{ flatFeeCents: number; freeThresholdCents: number }`；默认 `{0,0}`（包邮），clamp 0–100000 元分。
- `loadRetailShippingPolicy(db)` / `normalizeRetailShippingPolicy(json)`。

**改** `shixu/apps/server/src/api/admin.controller.ts` + `shixu/apps/server/src/admin/admin.service.ts`：
- `GET /admin/retail-shipping`（`@RequirePerm('retail:settings')`）→ `{ policy }`
- `PUT /admin/retail-shipping` → 校验整数、保存 Setting `retail.shipping`、`logAction('零售配送设置')`。
- 商品侧（Task 6 一并）：`productSchema` 增加 `shipEnabled: z.boolean().optional()`、`shipStock: z.number().int().min(0).max(100000).optional()`。

**验证：** tsc；`GET/PUT` 权限负例交给 Task 11 测试。

---

## Task 4：下单与支付生命周期（orders.service.ts）

**文件：** `shixu/apps/server/src/orders/orders.service.ts`

1. `CreateOrderInput` 增加 `fulfillment?: 'pickup' | 'ship'; receiver?: { name: string; phone: string; address: string }`。
2. `fingerprintOf` 纳入 `fulfillment` 与 `receiver`（排序后 JSON），保证同幂等键换收货信息 → 409。
3. `createOrder` 校验：
   - `fulfillment==='ship'` 仅允许 `business==='retail'` 且 `channel==='mini'`；否则 `badRequest`。
   - 收货人：name 1–30、phone 6–20（去空格）、address 5–200；缺失 `badRequest('请填写收货信息')`。
   - 逐行商品必须 `shipEnabled`，否则 `badRequest('该商品不支持快递')`。
4. `prepareLines` 之后（createOrder 内）计算运费：
   - `policy = loadRetailShippingPolicy(this.prisma)`；
   - `fee = goodsNet >= freeThresholdCents && freeThresholdCents > 0 ? 0 : flatFeeCents`（goodsNet = prepareLines 返回 totalCents，券后；券基数不含运费，天然满足）。
   - `shippingFeeCents = fulfillment==='ship' ? fee : 0`；`totalCents += shippingFeeCents`。
   - 传 `prepared.shippingFeeCents` 进 `createUnpaidOrder`。
5. `createUnpaidOrder`：
   - `order.create` data 写入 `fulfillment`、receiver 三字段、`shippingFeeCents`。
   - ship 单在事务内逐行条件扣品牌仓库存：
     ```ts
     const res = await tx.stock.updateMany({
       where: { storeId: 'brand', productId: item.productId, grams: { gte: item.qty } },
       data: { grams: { decrement: item.qty } }
     });
     if (res.count === 0) throw badRequest(`「${item.name}」快递库存不足`);
     ```
6. `markPaid`：`pickupCode` 仅在 `business==='retail' && fulfillment!=='ship'` 时生成；ship 单 `pickupCode=null`。
7. `markPaymentFailed` / `cancelUnpaidOrder` / `cancelUnpaidByStaff`：ship 单回补品牌仓库存（与 fresh 回补同事务；`increment qty`，缺失行则 create）。
8. 支付回查/回调无需改（按订单现有金额）。

**验证：** `pnpm --filter @teahour/server lint`；Task 11 单测。

---

## Task 5：队列、捡码、目录、映射

**文件：**
- `orders.service.ts`：`storeQueue` retail 查询加 `fulfillment: 'pickup'`；`retailLookup` 加 `fulfillment: 'pickup'`；`deliverRetail` 若 `order.fulfillment!=='pickup'` → `badRequest('快递订单请使用发货操作')`；`listOrders` 门店可见性不受影响（brand 单 pickupStoreId 为 null 时所有门店可见——保持）。
- `catalog.service.ts`：
  - `listStores()` 加 `where: { id: { not: 'brand' } }`。
  - `retailAvailability()`：`totalStock` 只统计非 brand 门店库存；新增 `shipStock`（brand 行 grams，soldOut 容错为 0）；返回 `shipEnabled: true/false`（shipStock 单独给）。
- `common/mappers.ts`：`mapProduct` 加 `shipEnabled`；`mapOrder` 加 `fulfillment/receiverName/receiverPhone/receiverAddress/shippingFeeCents/shippingCompany/shippingNo/shippedAt`。

**验证：** tsc；catalog 既有 spec 仍绿。

---

## Task 6：发货/确认收货接口 + 商品快递配置

**orders.service.ts 新增：**
- `listShipments(statusFilter)`：retail + `fulfillment:'ship'` + status in（`awaiting` 默认 / `shipped` / 全部非取消退款）；按 createdAt asc；mapOrder 返回。
- `shipOrder(orderId, staffId, { company, trackingNo })`：校验存在、retail、ship、`paymentStatus='paid'`、`status='awaiting'`；`updateMany where status='awaiting'`（防并发）写 `status='shipped'`、company、no、`shippedAt`；log `'快递发货'`（含单号）。
- `confirmReceipt(customerId, orderId)`：`customerOrder` 校验归属；要求 ship + `status='shipped'`；更新 `status='delivered'`、`deliveredAt`；log `'顾客确认收货'`。

**customer.controller.ts：**
- `orderSchema` 增 `fulfillment: z.enum(['pickup','ship']).optional()`、`receiver: z.object({ name, phone, address }).optional()`，透传。
- 新增 `POST /customer/orders/:id/confirm-receipt`（CustomerGuard）→ 返回 mapOrder。

**store.controller.ts：**
- `GET /store/retail/shipments?status=`（`@RequirePerm('retail:ship')`）。
- `POST /store/retail/:id/ship`（`@RequirePerm('retail:ship')`，body：company 1–40、trackingNo 1–60）。
- 品牌仓级操作，不走 `assertStoreAccess`。

**admin.service.ts：**
- `ProductInput` 增 `shipEnabled?/shipStock?`；`updateProduct` 写 `shipEnabled`，`shipStock` 时 upsert `Stock(storeId:'brand')`。
- `listProducts`/`findProduct` 返回 `shipStock`（brand 行 grams）。

**验证：** tsc；Task 11 测试（发货状态机、权限负例）。

---

## Task 7：退款口径

**文件：** `orders.service.ts`（`quoteRefund` / `requestRefund` / `confirmRefund`）

- `quoteRefund`：ship 单且 `status==='awaiting'`（未发货）且本次退款覆盖**全部剩余商品数量**时，`amount += order.shippingFeeCents`；部分退款不含运费。已发货（shipped/delivered）只退商品行。
- `confirmRefund`：
  - 发货前退款：按行回补品牌仓库存（与 fresh 未出餐退款同位置）。
  - `fully` 判定：`refunded >= totalCents` **或**（retail 单所有行 `refundedQty >= qty` 且剩余仅运费）→ 状态 `refunded`。运费保留部分不退时也把订单关上，货物已全部退。
- 财务分录保持 `storeId='brand'` 与实退金额（自动覆盖运费）。

**验证：** refund 相关 spec 仍绿 + 新增用例。

---

## Task 8：后台（StoreApp 零售页 + nav + api.ts）

**文件：**
- `apps/admin/src/lib/nav.ts`：`OpsNavItem.perm` 支持 `string | string[]`；`store/retail` 的 perm 改 `['retail:handover','retail:ship']`；`visibleNav` 任一命中即显示。
- `apps/admin/src/pages/StoreApp.tsx`：
  - Section 权限加 OR 逻辑（retail 段）；`retail` 页内分两块：
    - 提货核验（仅 `can('retail:handover')`）：现有内容不动。
    - 快递发货（仅 `can('retail:ship')`）：状态筛选「待发货/已发货」、列表（订单号/收货人/电话/地址/商品/时间）、「发货」弹窗（快递公司 + 单号，必填）、成功后刷新；顶部提示「品牌仓操作，与当前门店无关」。
  - 门店选择器对发货块不生效。
- `apps/admin/src/lib/api.ts` 新增：`adminRetailShipping()/adminSaveRetailShipping()/storeShipments()/storeShipOrder()`。
- `apps/admin/src/lib/types.ts`：Order 加新字段；Product 加 `shipEnabled/shipStock`。

**验证：** `pnpm --filter @teahour/admin build`（tsc + vite）。

---

## Task 9：后台（AdminApp 商品页）

**文件：** `apps/admin/src/pages/AdminApp.tsx`（ProductsPage）
- 商品编辑弹窗：`支持快递` 开关 + `快递库存（件）` 数字输入（仅 retail/bottle 可开；保存走 PATCH `/admin/products/:id`）。
- 商品列表行加「可快递」小标。
- 页头「零售配送设置」按钮（`can('retail:settings')`）：弹窗编辑 `运费（分）/满额包邮阈值（分）`，保存 GET/PUT。

**验证：** admin build；手工查看页面（本地 dev + 截图）。

---

## Task 10：小程序（逻辑 + UI + 双语）

**逻辑文件：**
- `src/store/index.js`：
  - `submitOrder('retail')`：新增参数 `fulfillment`、`receiver`；ship 模式不要求 `state.store`，body 不传 storeId；pickup 保持原样。
  - 新增 `retailShipping` state（来自 bootstrap，默认 `{flatFeeCents:0, freeThresholdCents:0}`）。
  - 计算 `retailShipFeeCents(goodsAfterCoupon)`。
- `src/api/index.js`：新增 `confirmReceipt(orderId)`。
- `src/lib/pickupOrders.js`：`isPickupOrder/isReadyPickup` 排除 `fulfillment==='ship'`。
- `src/lib/retailShipping.js`（新）：运费计算 + 表单校验（姓名/手机/地址），纯函数便于测试。

**UI（`src/pages/index/index.vue`）：**
- 「带回家」商品行：`shipEnabled` 显示「可快递」标签（中英 `tt`）。
- 结算页：当购物车全部商品 `shipEnabled` 时显示「到店自提 / 快递到家」切换；快递模式显示收货人表单（`uni.chooseAddress` 一键填入 + 可编辑）+ 运费行（满额包邮显示已免）；合计 = 商品 − 券 + 运费；不显示门店卡。
- 支付：ship 模式校验收货信息后直接进入支付（跳过门店确认或确认弹窗展示收货摘要）。
- 收据/订单卡：ship 单不显示提货码；状态文案 待发货/已发货/已收货；已发货展示「快递公司 + 单号」；按钮「确认收货」（`confirmReceipt` → 刷新）；帮助文案对 ship 单改为「订单问题请联系店员/客服」。
- 订单列表 meta：ship 单显示「快递到家」。
- 所有新文案 zh/en 双语。

**验证：** `pnpm --filter @teahour/miniprogram test`（如有）+ `build:mp-weixin`（走 mp-release-gate，只构建不传）；H5 本地起服务点通全流程（仅测试数据）。

---

## Task 11：测试

**新增** `shixu/apps/server/src/orders/shipping.spec.ts`（复用 `testing/harness`）：
- 快递下单：必填收货信息；非 shipEnabled 商品拒绝；总价 = 商品 − 券 + 运费；券基数不含运费。
- 库存：下单占用 brand 库存；库存不足 400；未支付取消/支付失败回补；并发两单只成功一单。
- 支付：ship 单支付成功 `awaiting` 且无 pickupCode；队列/捡码看不到 ship 单；deliverRetail 拒绝 ship 单。
- 发货：`awaiting → shipped` 写 company/no/shippedAt；非 paid/非 awaiting 拒绝；权限负例（店员无 retail:ship → 403）。
- 确认收货：仅本人、仅 shipped；重复确认幂等/拒绝。
- 退款：未发货全退含运费并回补品牌库存；未发货部分退不含运费；已发货全退只退商品、运费不退、状态关闭；已发货部分退正常。
- 设置：GET/PUT 权限与 clamp。
- 商品：shipEnabled/shipStock 保存与品牌库存 upsert。

**MP 单测：** `src/lib/*.spec.js` 或现有 vitest 位置：运费计算、pickupOrders 排除 ship、收货信息校验。
**Admin：** 现有 vitest 回归。

**验证：**
```bash
cd shixu && pnpm --filter @teahour/server test
pnpm --filter @teahour/admin build
pnpm --filter @teahour/miniprogram build:mp-weixin
```

---

## Task 12：提交 / 推送 / 部署状态

- 每任务一小提交；分支 `feat/shixu-takehome-shipping-20261207`。
- 推送远端；**不部署**（时叙测试环境部署需单独授权；生产零接触）。
- 收尾报告：部署状态（仅本地未构建/需发布）、迁移 SQL 清单、验证命令与结果、回滚方式（分支 revert / 部署时备份）。

## 开放项（实现中给默认值，上线前用户确认）
- 运费默认 0（包邮）；满额包邮阈值默认 0（不启用）。上线前在后台设置。
- 品牌仓库存初始为 0，由后台商品弹窗录入。
- 椅子等大件不进 v1（小红书店铺人工）。