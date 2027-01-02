# 轻疗排班看板：门店可配双接待位设计方案

日期：2027-01-02
状态：方案已与用户确认（完整双接待位 + 门店可配默认 1；改接待不换位不做）

## 目标

给大店型门店（首个：西岸云阶店）提供**双接待位**：

- 排班看板床位视图出现两个接待列（接待位1 / 接待位2），两张接待单可同时在两个接待位进行，各占一列、互相不挤。
- 每个接待位都有自己的系统占位接待（接待岗），同一时段有两位疗愈师在接待岗待命。
- 并发两张接待单分别派给不同的疗愈师，复用现有接待队轮牌规则，不改轮次口径。
- 其它门店默认 1 个接待位，行为与现状完全一致。

## 现状要点

- 看板床位视图的「接待」列由 `OrderDetailService.schedulingMap` 合成：固定加一列 `id=0, type=0, name="接待"`，所有 `bed_id` 为空的明细归它。
- 接待单明细（订单 `type=2`，项目为接待项目）不存床位，`bed_id` 为空；开单由 `createReceptionDetail` → `buildReceptionDetailList` 按接待队队序选人（`availableMassagistList` 已排除该时段被占用的人）。
- 系统占位接待由 `ReceptionScheduled.buildReceptionDataNew` 每 15 分钟补：某时段没有重叠的接待明细就补一张 45 分钟占位单；占位也推接待队的一轮（`advanceReceptionTurn`）。
- 真实接待到店时 `releaseReceptionPlaceholders` 收掉时段内重叠占位，并把占位的那位疗愈师派给真实接待。当前判断不区分接待位，会一次收掉所有重叠占位。
- 看板交互：点接待列（`item.type == 0`）的空时段打开 `ReceptionDrawer`；点占位/接待卡片打开接待详情，再走「修改接待」（`UpdReceptionOrderForm` → `pcUpdateOrder`，接待单走重建明细并再次调 `createReceptionDetail`）。接待列拖动本来就是禁用的。
- 门店配置入口在 `ShopForm.vue`（已有 `receptionCapPercent` 接待工时上限等门店级字段）；门店表 `s_shop`。

## 方案

### 1. 数据变更（additive，两条 DDL）

- `s_shop` 加 `reception_slot_count tinyint NOT NULL DEFAULT 1`：门店接待位数，取值 1~3，默认 1。
- `oms_order_detail` 加 `reception_slot tinyint DEFAULT NULL`：该接待明细所在接待位（1..N）；`NULL` 视为 1（历史数据不清洗）。
- `bed_id` 保持现状（接待单仍为空），不把接待位做成 `s_bed` 真床位——避免影响床位冲突、改单校验、`bedLabel` 等既有判定。

### 2. 看板接口与页面

- `schedulingMap` 床位视图：
  - 合成接待列数量 = `max(门店 reception_slot_count, 当天接待明细最大 reception_slot)`，至少 1。门店从 2 改回 1 时，已存在的 slot=2 明细仍能显示，不会「消失」。
  - 单接待位门店与现状完全一致：一列 `id=0, type=0, name="接待"`。
  - 多接待位：列名「接待位1」「接待位2」…；合成 Bed 用 `id = -(slot-1)`（0, -1, -2…），并带一个 transient 字段 `receptionSlot` 下发，前端不猜 id 规律。
  - 分列：接待明细按 `reception_slot`（NULL 当 1）对应列；非接待明细中 `bed_id` 为空的历史数据仍归第 1 列（保持现状）。
  - 合成列排序按接待位序号（仍在所有床位之前）。
- `Board.vue`：
  - 列识别继续用 `item.type == 0`，模板结构基本不动，名称用后端下发的 `item.name`。
  - 点接待列空时段打开 `ReceptionDrawer` 时，`params` 增加 `receptionSlot: item.receptionSlot || 1`。
  - 接待列拖动保持禁用；并发两张接待单分别在不同列，现有列内重叠错位逻辑按列独立生效。
- 疗愈师视图不变（接待单仍显示在相应疗愈师列）。

### 3. 开接待单 / 改接待单

- `ReceptionDrawer` 接收 `receptionSlot`（来自点的列），随 `appointmentReceptionOrder` 提交。
- 后端 `OrderDetailDto` 增加 `receptionSlot`；`createReceptionDetail`：
  - 校验 slot ∈ [1, 门店配置]；未传（小程序等旧入口）默认 1。
  - `releaseReceptionPlaceholders` 增加 slot 过滤（`COALESCE(d.reception_slot, 1) = s`）：在接待位 s 开单只收掉位 s 上重叠的占位，并让该占位人接客；其它位的占位不受影响。
  - 新建明细写入 `reception_slot = s`。
- 并发第二张接待单的选人规则不变：`availableMassagistList` 已排除该时段被占用的人，接待队自动派下一位不同疗愈师。
- 修改接待（`pcUpdateOrder` 接待分支重建明细）：沿用旧明细的 `reception_slot`，不换位；`UpdReceptionOrderForm` 交互不改。
- **改单不换接待位**（用户 2027-01-02 确认不做）：需要换位时取消重开。

### 4. 占位接待（接待岗）双份

- `ReceptionScheduled.buildReceptionDataNew` 按门店接待位数逐位判断：对每个接待位 s，窗口 `[dateTime, dateTime+时长)` 内没有 `slot=s` 的重叠接待明细（占位或真实均算）时，补一张该位的占位单（`receptionSlot = s`）。
- N=2 的店每 45 分钟有两条并行占位链，第二张由接待队自动取到另一位在岗疗愈师（第一张已占用时段内的人）；每张占位仍推接待队一轮，轮次口径不变。
- N=1 的店走同一段逻辑，行为与现在一致。
- 占位识别与统计剔除（订单备注「系统占位接待」、`is_update_sort=0`、`countServedByMassagist`）不依赖 slot，不改。

### 5. 配置入口

- `ShopForm.vue` 增加「接待位数」数字输入（1~3，默认 1），随门店接口读写 `receptionSlotCount`。
- 上线后把西岸云阶店的接待位数配成 2（通过门店编辑或一次性 SQL 更新；目标环境写操作需单独授权）。

## 兼容与边界

- 默认 1 的门店：SQL 默认值兜底，接口/界面/占位/派单与现状等价（合成列 `id=0`、名「接待」）。
- 历史接待明细 `reception_slot IS NULL` 按 1 归列，不回填。
- 旧调用方不传 `receptionSlot` 一律按 1。
- 不涉及排班表、轮牌队序、值班、工时/计薪口径。

## 测试与验收

- 后端单测（仿现有 `ReceptionQueue*Test`）：
  - `schedulingMap` 双列分列、命名与 `receptionSlot` 下发；N=1 与现状等价；NULL slot 归 1。
  - 指定 slot2 开单只收 slot2 占位、slot1 占位保留；并发两张接待（时段重叠）分给两位不同疗愈师。
  - 占位任务 N=2 同窗口补两张（slot1/slot2）；已有 slot1 只补 slot2；N=1 行为不变。
  - `pcUpdateOrder` 改接待时间/换人后 `reception_slot` 保持。
- 前端：构建通过 + 测试环境看板人工验收：双列显示、点接待位2开单、并发两张接待、点占位转真实接待、修改接待留在原位、N=1 门店看板与现在一致。

## 上线与回滚

- DDL：`sql/2027-01-02-reception-dual-slot.sql`（生产版由 `scripts/make-prod-sql.py` 生成，`--check` 必过）；先建列再发码，旧代码不读新列。
- 配置：授权后在目标环境把西岸云阶店 `reception_slot_count` 配成 2。
- 回滚：换回旧 jar / 旧前端即可（新列旧代码不读，无数据破坏）；配置回退 = 接待位数改回 1。

## 非目标（本期不做）

- 已开的接待单改到另一位（取消重开）。
- 接待位做成真床位、或把接待位加入 `s_bed`。
- 支持 3 个以上接待位的界面专门适配（数据层按 N 通用，界面只需验到 2）。
