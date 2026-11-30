# 轻疗礼品卡「收款」· 设计规格

- 日期：2026-11-30
- 状态：待用户评审
- 范围：`qingliao/tou-mall-server`（Java 接口 + 汇付回调路由）、`qingliao/tou-mall-admin-web`（礼品卡列表、收款弹窗、预收台账）
- 目标环境：测试服 `mall-test`（库 `tou_mall_test`）。本文所有落地动作只到测试环境；生产零接触，另行授权。

## 1. 目标

在轻疗后台「营销 → 礼品卡」列表的操作列增加「收款」：

1. 收款金额人工填写，默认带出面值。
2. 收款方式：支付宝二维码、微信二维码、银行转账。
3. 支付宝/微信：后台生成收款码，客户扫码支付后页面自动刷新为已收款；链路与常规服务订单的二维码收款一致（`QrCodePayDialog` + 汇付出码 + Redis 轮询）。
4. 银行转账：人工登记，必须填「收款日期」（默认今天，可补选过去，不可选未来）。
5. 收款成功后礼品卡自动变为「待领取」，等同发放；每张卡只收一次。
6. 已发放但没有任何收款记录的旧卡，允许「补记收款」：只登记资金，不改变卡状态、不重复发放。
7. 列表能看到收款状态/实收金额/收款方式/收款日期；预收台账能查到收款记录。

## 2. 非目标

- 不做退款入口。金额不符、重复支付等异常只标记「待核对」，退款在汇付商户端人工完成后再作废记录。
- 不把礼品卡收款塞进 `s_order`，不影响商城订单列表、统计与对账。
- 不改预收台账的既有口径（发放按面值记正向、作废冲减、领取不记账）。
- 不改礼品卡导出 Excel 的列。
- 不新增“部分收款/多次收款/分期”能力。
- 不改小程序端礼品卡领取流程。

## 3. 已确认口径（2026-11-30）

| 决策 | 内容 |
|---|---|
| 收款即发放 | 收款成功后卡自动 `待发放 → 待领取`，发放时间/发放人取收款结算时间/发起收款的后台账号 |
| 金额 | 默认面值、可改；只收一次；实收可以与面值不同 |
| 银行转账备注 | 备注即「收款日期」；默认今天，可补选过去日期，禁止未来 |
| 老卡 | 已发放（待领取/已领取）但没有收款记录的卡，允许补记收款，只记资金 |
| 展示 | 列表加列；台账可查收款记录 |
| 设计方向 | 独立收款单表 + 复用汇付出码/回调，不改造商城订单 |

## 4. 方案：独立收款单

礼品卡没有订单也可以存在，且一张卡只能收一次，与 `s_order` 的生命周期、退款、商品统计都不同。因此新建 `s_gift_card_payment` 收款单：

- 单号 `R` 前缀（R + `yyyyMMddHHmmss` + 4 位随机数），与商城 `S/E/H/X`、品牌卡 `C`、合并支付 `G` 区分。
- 一张卡一单：业务上用卡行锁保证，不建“多笔收款”模型。
- 二维码收款复用 `PayService.generatePay`、`DyPayController /pay/code`、微信落地页 `wx.html`、Redis `ORDER_PAYED` 轮询。
- 结算逻辑对齐 `BrandCardPaymentService`：金额校验、幂等、重复支付/金额不符只记「待核对」。

## 5. 数据模型

### 5.1 新表 `s_gift_card_payment`

```sql
CREATE TABLE `s_gift_card_payment` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `order_sn` VARCHAR(40) NOT NULL COMMENT 'R 前缀收款单号',
  `gift_card_id` BIGINT NOT NULL,
  `code` VARCHAR(64) DEFAULT NULL COMMENT '礼品卡编码快照',
  `shop_id` BIGINT DEFAULT NULL,
  `activity_id` BIGINT DEFAULT NULL,
  `method` VARCHAR(16) NOT NULL COMMENT 'ALIPAY/WECHAT/BANK，结算后按实际渠道回写',
  `channel` VARCHAR(16) DEFAULT NULL COMMENT 'A_NATIVE/WX_WAP_SCAN/BANK',
  `amount` DECIMAL(10,2) NOT NULL COMMENT '本次应收金额',
  `mer_ord_id` VARCHAR(64) DEFAULT NULL COMMENT '汇付出码返回单号（含 A 后缀）',
  `hf_seq_id` VARCHAR(64) DEFAULT NULL,
  `party_order_id` VARCHAR(64) DEFAULT NULL,
  `out_trans_id` VARCHAR(64) DEFAULT NULL,
  `state` VARCHAR(16) NOT NULL COMMENT 'PENDING/PAID/CANCELED/REVIEW',
  `received_date` DATE DEFAULT NULL COMMENT '收款日期：二维码=支付日；转账=选的到账日',
  `pay_time` DATETIME DEFAULT NULL COMMENT '结算/登记时间',
  `remark` VARCHAR(255) DEFAULT NULL COMMENT '转账备注/取消或作废原因',
  `pay_error` VARCHAR(255) DEFAULT NULL COMMENT '待核对原因',
  `operator` BIGINT DEFAULT NULL COMMENT '发起收款的后台账号',
  `create_time` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_gift_card_payment_sn` (`order_sn`),
  KEY `idx_gift_card_payment_card` (`gift_card_id`),
  KEY `idx_gift_card_payment_state` (`state`),
  KEY `idx_gift_card_payment_received` (`received_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='礼品卡收款单';
```

迁移脚本 `qingliao/tou-mall-server/sql/2026-11-30-gift-card-payment.sql`，写法同 `2026-11-08-gift-card-prepaid-log.sql`：`DATABASE()='tou_mall_test'` 守卫，非测试库执行直接报错；`CREATE TABLE IF NOT EXISTS`，可重复执行。**本轮不建生产表。**

### 5.2 实体与查询

- `GiftCardPayment extends BaseEntity`（id/ createTime 复用现有基类）。
- `GiftCardPaymentMapper`：`selectForUpdateBySn`、`selectPaidByCardId`（取该卡唯一 PAID）、`selectActiveByCardId`（PENDING/REVIEW）、`selectLatestByCardIds`（列表批量回填）、分页/汇总 SQL。
- `GiftCard` 增加若干 `@TableField(exist = false)` 字段用于列表展示：`paymentState`、`payAmount`、`payMethod`、`receivedDate`、`payTime`（只回填最新一条有意义的收款，不落库）。
- 列表回填在 `GiftCardService.pageInfo` 内批量完成：一次取当前页所有卡的收款记录，按 `REVIEW > PAID > PENDING > CANCELED` 优先级选一条，避免 N+1。优先暴露 REVIEW 是为了让重复支付/金额不符一定被看见；此时实收金额仍取该卡的 PAID 单。

## 6. 收款单状态机

```
PENDING --结算成功--> PAID
PENDING --关闭弹窗/取消--> CANCELED
PENDING/CANCELED --迟到的支付成功回调--> PAID（钱已到账，照常发卡）
PENDING --金额不符/卡已失效/同卡已有 PAID--> REVIEW
REVIEW --人工确认已在汇付退款--> CANCELED（需填原因）
PAID：终态，本功能不提供退款
```

卡片联动（在结算事务内）：

| 结算时卡状态 | 卡片动作 | 台账动作 |
|---|---|---|
| 1 待发放 | 改 2 待领取，写 `distribution_time=now`、`distribution_user=收款发起人` | 记 `DISTRIBUTE`（面值正向） |
| 2 待领取 / 3 已领取 | 不变（补记收款） | 不记账（发放时已记） |
| 0 已失效 | 不变，收款单转 REVIEW | 不记账 |

## 7. 后端流程

### 7.1 创建二维码收款

`POST /giftCard/pay/create`，参数 `giftCardId`、`method=ALIPAY|WECHAT`、`amount`。

1. 取当前管理员（`SecurityContextHolder → AdminUserDetails → UmsAdmin.id`）作为 `operator`，缺失直接 403。
2. `SELECT ... FOR UPDATE` 锁卡；校验状态 ∈ {1,2,3}，`amount > 0` 且最多两位小数（同时不超过 `DECIMAL(10,2)` 上限）。
3. 同卡已有 `PAID` → 拒绝「该卡已收款」；已有 `REVIEW` → 拒绝「有款项待核对」；已有 `PENDING` → 直接返回该单（幂等续接，不新建）。
4. 落 `PENDING` 收款单，单号 `R + 时间戳 + 4 位随机数`。
5. 用收款单构造一个**不落库的临时 `Order`**（`id=收款单id`、`code=orderSn`、`payAmount=amount`、`payType=0`、`shopId=卡门店`、`productTitle=“礼品卡-<code>”`），调 `payService.generatePay(..., null, title)`；`ALIPAY` 用 `A_NATIVE`，`WECHAT` 用 `WX_WAP_SCAN`。
6. 保存返回的 `merOrdId`；失败则把收款单置 `CANCELED` 并回写原因后报错。
7. 测试模式（`MemberCardService.isTestMode()`）：不调汇付，返回 `testMode=true`，收款单保持 `PENDING`，供前端走「模拟支付」。

返回：`{orderSn, amount, method, testMode}`。

### 7.2 出码与微信落地页（`DyPayController`）

新增 R 分支，**商城订单路径不动**：

- `GET /admin/open/dgpay/pay/code?orderSn=R...&payChannel=...`：识别 R 单后加载收款单，校验 `PENDING`，构造临时 `Order`，沿用现有 `allowChannel`、同步锁、Redis 出码缓存与 zxing 出图；测试模式直接拒绝（前端不会走这里）。
- `GET /admin/open/dgpay/order/info`：R 单返回 `{orderInfo:{code: orderSn, ...}, openId}`，供 `wx.html` 继续走公众号授权。
- `POST /admin/open/dgpay/wxWapPay`：R 单构造临时 `Order`（`WX_WAP_PAY`）后调 `generatePay`，返回公众号支付参数。
- `handleFormNotify` / JSON 旧回调：在品牌卡分支之后增加 `giftCardPaymentService.isPaymentSn(merOrdId)` 分支；退款通知（`org_req_seq_id` 为 R 单）只记日志，本功能不发起退款。
- 单号清洗复用现有 `cleanOrderSn`（去掉 `A` 后缀）。
- R 单仅在 `PENDING` 时出码/建单；`CANCELED` 后拒绝新的扫码流程。但支付宝码在创建时已在渠道侧生成，关闭弹窗后客户仍可能完成支付，这类迟到回调按 §7.4 正常结算。

微信扫码二维码仍指向现有生产落地页 `https://cityretreat.fullyu.cn/wxWapPay/wx.html`（`DouGongPayClient.genWxPayQrCode` 现状），测试环境不生成真实码。

### 7.3 轮询

- 结算成功时写 Redis `ORDER_PAYED + 基础单号`（1 天，同商城订单）。
- 前端轮询复用 `GET /order/payed/info?orderCode=R...`，无需新接口；同时提供 `GET /giftCard/pay/status?orderSn=` 返回收款单状态，用于区分 `PAID / REVIEW / CANCELED`。

### 7.4 回调结算（核心）

`GiftCardPaymentService.handlePayCallback(merOrdId, transAmount, hfSeqId, partyOrderId, outTransId, channel)`，`TransactionTemplate` 包裹：

1. 基础单号查收款单并 `FOR UPDATE`；不存在则记日志返回。
2. 已 `PAID`：同一 `hfSeqId` 幂等返回；不同流水号只记错误日志（同单双流水），不改状态。
3. `REVIEW` 状态：不再自动结算，记日志返回；只能走人工作废出口（§7.7）。
4. 金额 `compareTo` 不等 → `REVIEW`，`pay_error` 写明应收/实收，保存流水号后返回。
5. 锁卡：
   - 卡状态 0 → `REVIEW`（“礼品卡已失效，款项需核对退款”）；
   - 同卡已有其他 `PAID` → `REVIEW`（“重复支付”），保存流水号；
   - 卡状态 1 → 置 2、写发放时间/发放人、`recordPrepaid(DISTRIBUTE)`；
   - 卡状态 2/3 → 只记资金。
6. 置 `PAID`：`channel` 回写、`method` 按渠道映射（`A_NATIVE→ALIPAY`、`WX_WAP_SCAN→WECHAT`）、`received_date=当天`、`pay_time=now`、流水号落库。
7. 写 Redis `ORDER_PAYED`。

事务失败（如台账写入异常）回滚并抛出，让汇付重试；不在失败事务里留半截状态。

### 7.5 银行转账

`POST /giftCard/pay/bank`，参数 `giftCardId`、`amount`、`receiveDate`、`remark`。

1. 锁卡，校验状态 ∈ {1,2,3}；已有 `PAID` 拒绝；已有 `PENDING`/`REVIEW` 拒绝，提示先取消/核对。
2. `receiveDate` 必填，格式 `yyyy-MM-dd`，`<= 今天`（服务端再校验一次，不只靠前端）。
3. 直接落 `PAID`：`method=channel=BANK`、`received_date=receiveDate`、`pay_time=now`、`remark`、`operator`。
4. 卡状态 1 时同事务改为待领取并记 `DISTRIBUTE`；状态 2/3 只记资金。

### 7.6 补记收款

不单独做接口：只要卡状态是 2/3 且无 `PAID`，二维码或银行转账都能走，结算时按 §6 表格「只记资金」。前端按钮文案改为「补记收款」，弹窗顶部提示“该卡已发放，本次只登记收款，不改变卡状态”。

### 7.7 取消、待核对与作废

- `POST /giftCard/pay/cancel?orderSn=`：仅 `PENDING` 可取消，置 `CANCELED`，`remark` 记“关闭收款码”。已 `PAID` 拒绝。
- `POST /giftCard/payment/void`：仅 `REVIEW` 可作废，参数 `id`、`reason`（必填）。置 `CANCELED` 并写原因；前端二次确认文案明确“请确认已在汇付商户端完成退款”。这是人工对账出口，不调用退款接口。
- `CANCELED` 后迟到的支付回调仍按 §7.4 正常结算（钱到账就发卡）。

### 7.8 防护

- 卡存在 `PENDING` 收款时，单卡/批量「失效」拒绝，提示先取消收款码；「发放」不拦（先给卡后收钱是合法路径，结算只记资金）。
- 以上校验在服务端做，前端隐藏按钮只是辅助。

### 7.9 收款记录查询

`GET /giftCard/payment/page`，参数 `pageNum/pageSize/startTime/endTime/state/code/method`：

- 日期筛选口径：有收款日期按 `received_date`，未收款按发起日期；用于“几号收的”核对。
- 汇总：`summary.paidAmount`（PAID 实收合计）、`summary.reviewAmount`（REVIEW 金额）、`summary.paidCount`。
- 行字段：收款日期、登记/结算时间、卡编码、活动名、实收金额、方式、状态、操作人、备注、流水号。

## 8. 前端

### 8.1 列表（`views/promotion/giftCard/index.vue`）

新增四列（放“状态”之后）：收款状态（未收款/待支付/已收款/待核对）、实收金额、收款方式、收款日期。

操作列按行显示：

| 卡状态 | 收款情况 | 操作 |
|---|---|---|
| 1 待发放 | 无记录 | 「收款」 |
| 1 待发放 | PENDING | 「继续收款」 |
| 1 待发放 | PAID | —（理论上已变 2） |
| 2/3 | 无记录 | 「补记收款」 |
| 2/3 | PAID | 文本「已收款」 |
| 任意 | REVIEW | 红色「待核对」，不可再收 |
| 0 已失效 | 任意 | 不显示收款 |

同一张卡既有 `PAID` 又有 `REVIEW`（重复支付）时，收款状态显示「待核对」，实收金额仍显示已收金额。

### 8.2 收款弹窗（新增 `GiftCardPayDialog.vue`）

参照 `QrCodePayDialog.vue`，分四段：

1. 表单：卡编码/面值（只读）、收款金额（默认面值、可改、两位小数）、方式单选（支付宝/微信/银行转账）。金额与面值不一致时二次确认。
2. 二维码：生成后金额锁定；沿用支付宝/微信切换、blob 出码、1.5 秒轮询、成功 4 秒倒计时；测试模式不显示二维码，显示提示条 + 「模拟支付成功」按钮。
3. 银行转账：到账日期（默认今天、禁选未来）、备注（可选）；提交前二次确认金额与日期。
4. 结果：成功显示“已收款”，刷新列表；`REVIEW` 显示红色提示“款项已到账但未自动发卡，请到收款记录核对”。

关闭规则：`PENDING` 关闭时调取消接口；`PAID`/`REVIEW` 不取消；`REVIEW` 必须提示后再关。

### 8.3 预收台账（`PrepaidLedgerDialog.vue`）

改为两个 tab，原有 tab 原样保留：

- 「预收台账」：现有按面值的发放/作废/净额，不动。
- 「收款记录」：新 tab，数据来自 `/giftCard/payment/page`，筛选日期/状态/编码/方式，汇总实收合计、待核对金额、笔数；`REVIEW` 行提供「作废」入口（填原因、二次确认）。

> 设计细化：原方案是“台账每行加实收列”。评审时改为同弹窗新增 tab——一张卡可能同时有发放行和作废行，逐行挂同一笔收款会重复显示，且“入账日期”和“收款日期”两个时间口径混在一张表里容易误读。预收台账本身不动，收款单独成表更清楚。

### 8.4 接口封装（`api/promotion/giftCard.js`）

新增：`payCreate`、`payStatus`、`payCancel`、`payMock`、`bankPay`、`paymentPage`、`paymentVoid`；二维码图片继续复用 `orderApi.getPayCode`，轮询复用 `orderApi.payedInfo`。

常量：`constant.js` 增加收款方式、收款状态映射。

## 9. 账务口径

- **预收台账 = 面值口径**：发放（含收款发放、导入即发放）记面值，作废冲减，领取不记。既有数据不回填、不改写。
- **收款记录 = 实收口径**：实际到账金额，可能高于/低于面值；只统计 `PAID`。
- 两个口径并列展示，不互相覆盖。差额（实收 ≠ 面值）由收款记录体现，预收台账仍按面值。
- 老卡补记收款会形成“台账有发放、收款记录有实收”的正常组合；不会重复发放。

## 10. 异常边界

| 场景 | 处理 |
|---|---|
| 生成二维码后关闭弹窗，客户随后支付 | 回调照常结算并发卡；列表下次刷新可见 |
| 先手工发放，后收款 | 收款只记资金，不重复记台账 |
| 收款前卡被失效 | 回调转 REVIEW，提示人工退款 |
| 同一张卡两笔都付了 | 先到账的 PAID；后到账的转 REVIEW，人工退款后作废 |
| 回调金额与填写金额不一致 | REVIEW，不发卡，人工核对 |
| 回调重复推送 | 同 `hfSeqId` 幂等；同单不同流水只记日志 |
| 出码失败/渠道异常 | 收款单 CANCELED + 原因，可重新发起 |
| 测试环境 | 不发起真实支付，只能模拟；真实小额演练需单独授权并临时关闭测试模式 |
| 微信扫码落在生产落地页 | 复用现有 `wx.html`；测试环境不生成真实码，无影响 |

## 11. 测试与验收

### 11.1 后端单测（JUnit，`mall-admin/src/test`）

- 创建校验：状态/金额/重复 PAID/已有 PENDING 幂等返回/已有 REVIEW 拒绝。
- 结算：状态 1 → 2 + 台账一次；状态 2/3 只记资金；重复回调幂等；金额不符 → REVIEW；卡已失效 → REVIEW；同卡第二笔 PAID → REVIEW；取消后迟到回调仍结算。
- 银行转账：未来日期拒绝；日期落库正确；状态 3 补记不改卡。
- 失效拦截：有 PENDING 时单卡/批量失效拒绝。

### 11.2 前端单测（`node --test tests/*.test.mjs`）

- 操作列按钮显示规则（对照 §8.1 表）。
- 金额/日期参数构造；未来日期前端禁用。
- 收款状态映射与汇总展示。

### 11.3 测试环境端到端（默认验收路径）

1. 执行迁移脚本，确认新表存在。
2. 部署新 jar + 后台前端到 `mall-test`（带 `-Dfullyu.test-mode=true`）。
3. 待发放卡 → 收款 → 测试模式提示 → 模拟支付 → 弹窗自动成功 → 卡变待领取 → 列表列显示已收款 → 预收台账新增发放行（面值）→ 收款记录 tab 新增实收行。
4. 待领取旧卡 → 补记收款 → 卡状态不变、无新台账行、收款记录有实收。
5. 银行转账：选过去日期 → 提交 → 列表/记录显示该日期；选未来日期被拒。
6. 关闭二维码弹窗 → 记录 CANCELED → 可重新收款。
7. 重复收款被拒。

### 11.4 真实小额扫码（可选，单独授权）

需临时以非 test-mode 启动测试后端，支付宝/微信各付一笔最小金额，核对回调结算与列表状态；演练完恢复 test-mode。默认不做。

## 12. 发布与回滚

- **本轮只发测试环境**：测试库执行 DDL → 构建 jar（本机 JDK17，`-Dbuild.commit` 必传）→ 部署 `mall-test` → 后台前端 `build:test` 后按测试服发布流程落盘。
- 生产零接触：不建表、不部署、不改配置。生产上线需单独授权，届时另跑 DDL + jar + 后台前端，并打 `prod-qingliao-<时间>` tag。
- 回滚：jar 与后台前端恢复到上一版备份目录；新表保留（无代码引用即无影响），不删表、不清数据。

## 13. 风险与待确认

1. 台账 tab 的细化（见 §8.3）是否认可。
2. REVIEW 的人工出口是「确认已退款后作废」，不提供退款按钮（见 §7.7），是否认可。
3. 有未完成二维码收款时禁止「失效」（见 §7.8），是否认可。
4. 测试环境默认只能模拟支付，真实扫码需要单独授权并临时关闭 test-mode。
5. 微信扫码落地页沿用现有生产 `wx.html`；若后续要把测试环境也做成可真实扫码，需要单独改造落地页域名，不在本次范围。
