# 时叙「带回家」线上零售（快递到家）设计

- 日期：2026-12-07
- 状态：草案（待评审）
- 范围：时叙小程序「带回家」+ 时叙服务端 + 时叙后台
- 约束：不新增小程序、不新增后端框架

## 1. 背景与目标

时叙小程序已有完整零售模块「带回家」，当前只支持到店提货（提货码 + 后台「零售提取/待交付」）。业务需要把茶包、精油等小件商品做成线上可售、快递到家；微信老客在时叙小程序内完成浏览、下单、支付、收货、售后。小红书渠道继续用小红书店铺成交，不依赖本系统。

已确认决策：

- 店铺前台：时叙小程序「带回家」，不新增小程序。
- 履约：一期以小件快递为主；椅子等大件走小红书店铺 + 人工，不进系统。
- 管理端：发货补在时叙后台既有零售页（用户明确认可为「时叙 React 后台冻结」规则的一次例外；退出条件：零售后台继续变重时，整体评估迁 CRM 平台）。
- 支付：复用时叙现有订单预支付与汇付通道；上线前须完成小额真扣与退款演练。

## 2. 现状（代码事实）

- 商品/分类/库存：`Product(kind=tea|retail|bottle)`、`Category`、`Stock(storeId,productId)`；后台商品页可维护商品与图片。
- 顾客端：`GET /customer/retail` 返回零售商品；小程序 `store/index.js` 有 `retailCart`、`submitOrder('retail')`；底部导航含「带回家」（`shixu/apps/miniprogram/src/pages/index/index.vue:1693`）。
- 订单：`Order.business=fresh|retail`、`type=dine|takeaway|delivery|retail`，零售单有 `pickupCode/pickupStoreId`；`storeId` 允许 `'brand'`（品牌零售，无外键）。
- 支付：订单 `prepay` 与支付状态回查已有；汇付网关有真实支付/退款实现（品牌卡已走真实扣款）。
- 优惠券：零售单可用券（下单核验、支付成功后核销）。
- 财务：`FinanceEntry` 按 `storeId` 记账，支持 `'brand'`。
- 后台：`StoreApp` 有「零售提取/待交付」；`AdminApp` 有商品（ProductsPage）与门店管理，无总部订单页。

缺口：收货地址、运费、物流单号、发货/收货状态、售后入口、快递商品的品牌仓库存来源。

## 3. 数据模型变更（Prisma）

- `Product` 增加 `shipEnabled Boolean @default(false)`：是否支持快递。
- `Order` 增加：
  - `fulfillment String @default("pickup")`：`pickup | ship`
  - `receiverName String?`、`receiverPhone String?`、`receiverAddress String? @db.Text`
  - `shippingFeeCents Int @default(0)`
  - `shippingCompany String?`、`shippingNo String?`、`shippedAt DateTime?`
- `Store` 增加一条虚拟门店 `id='brand'`（品牌仓，`open=false`，不出现在顾客门店选择，仅后台可见）。库存复用 `Stock`：快递商品库存 = `Stock(storeId='brand')`。
- `Setting` 增加键 `retail.shipping`：`{ "flatFeeCents": 0, "freeThresholdCents": 0 }`（默认值待定，后台可配）。
- 历史订单：`fulfillment` 默认 `pickup`，无需回填。

## 4. 订单状态机与金额口径

状态（retail/ship）：`unpaid` → `awaiting`（已支付、待发货）→ `shipped` → `delivered`（已收货）；`unpaid` 可取消 → `cancelled`；退款 → `refunded`。

- 下单即占用品牌仓库存；未支付取消/关单回补（复用现有逻辑）。
- 运费计入 `totalCents`；优惠券与会员立减只作用于商品金额，不抵扣运费（服务端校验）。
- 退款：
  - 未发货整单取消/退款：商品 + 运费全退。
  - 已发货：只退商品行金额，运费不退；按行退款沿用现有 `refundedQty/pendingRefundQty` 与渠道退款。
- 确认收货：顾客手动确认；发货后自动确认列为二期。

## 5. 接口（草案）

顾客端：

- `GET /customer/retail`：返回 `shipEnabled`；快递可售库存摘要（品牌仓）。
- `POST /customer/orders`：retail 单新增 `fulfillment='ship'` 与 `receiver{name,phone,address}`；服务端校验 `shipEnabled`、运费与品牌仓库存；快递单服务端落 `storeId='brand'`。
- `POST /customer/orders/:id/confirm-receipt`。
- 售后：一期为订单详情「联系客服」入口；自助售后申请单列为二期。

管理端：

- `PATCH /admin/orders/:id/ship`：录物流公司 + 单号，状态 `awaiting → shipped`。
- 零售订单列表增加 `fulfillment/status` 筛选（复用现有后台订单接口）。
- `PATCH /admin/products/:id`：`shipEnabled`。
- `GET/PUT /admin/settings/retail-shipping`。
- 权限：新增 `retail:ship`、`retail:settings`。

## 6. 小程序端

- 「带回家」列表：可快递商品标「可快递」，可加入购物袋。
- 结算：选择「到店自提 / 快递到家」；快递时展示地址（微信地址导入 + 可编辑）与运费；快递单不要求选门店（自提仍按门店）。
- 订单：快递单显示 待发货/已发货/已完成、物流公司 + 单号、确认收货、联系客服。
- 组件化：结算与订单块抽成组件，避免继续膨胀 `index.vue`。
- 发布：小程序版本递增，走 `mp-release-gate`；真机验收。

## 7. 管理后台（时叙）

- `StoreApp` 品牌仓的「零售」区：新增「待发货」列表与「发货」弹窗（公司 + 单号）；既有门店自提流程不变。
- `AdminApp` 商品页：`可快递` 开关；「零售配送设置」弹窗（运费/包邮门槛）。
- 权限按 §5 挂到总部角色。

## 8. 测试与验收

- 服务端（MySQL 测试库）：下单/运费/优惠券边界、库存占用与并发不超卖、取消回补、发货状态迁移、退款规则（未发/已发）、权限负向。
- 小程序：购物袋/结算逻辑单测；测试环境真机全流程（mock 或测试商户）。
- 支付上线前：商户号与证书、回调验签幂等、对账、小额真扣 + 退款演练（按 Full愈支付可靠性总卡）。
- 后台：发货/退款操作手测 + 现有 vitest 回归。

## 9. 发布与回滚

- 分支：`feat/shixu-takehome-shipping-20261207`（从 `origin/main` 建）。
- 测试环境：服务端 + 后台先发测试环境；小程序开发者工具上传体验版。
- 生产：仅在用户当轮明确授权后发布；按项目发布规范打 tag、备份。
- 回滚：服务端/后台回上一版产物；小程序回上一版本。

## 10. 待确认（不阻塞设计）

1. 运费默认值：建议「全场统一运费，满额包邮」，具体金额待定。
2. 售后一期范围：客服入口 + 后台退款（推荐）；自助售后单列二期。
3. 品牌仓库存初始化：线上快递库存从 0 起手工录入，还是从现有门店库存划一部分。
4. 收款主体与商户：确认时叙快递订单使用的商户号（建议复用总公司主体），并准备开通资料。
5. 椅子确认不进一期系统（继续小红书店铺 + 人工成交）。