-- 【生产版】由 sql/2026-11-30-gift-card-payment.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- Full愈礼品卡收款单。sql/ 版本只在测试库执行；生产版由 scripts/make-prod-sql.py 生成。
-- 二维码收款走汇付（R 前缀单号），银行转账人工登记；一张卡只成功收款一次。
-- 结算成功时卡待发放则自动转待领取并记预收台账（DISTRIBUTE），已发放/已领取的卡只记资金。
-- 禁止 mysql --force。
SET @ddl = IF(DATABASE()<>'',
  'CREATE TABLE IF NOT EXISTS `s_gift_card_payment` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `order_sn` VARCHAR(64) NOT NULL COMMENT ''R 前缀收款单号'',
    `gift_card_id` BIGINT NOT NULL COMMENT ''礼品卡id'',
    `code` VARCHAR(255) DEFAULT NULL COMMENT ''礼品卡code快照'',
    `shop_id` BIGINT DEFAULT NULL,
    `activity_id` BIGINT DEFAULT NULL,
    `method` VARCHAR(16) NOT NULL COMMENT ''ALIPAY/WECHAT/BANK'',
    `channel` VARCHAR(32) DEFAULT NULL COMMENT ''实际渠道 a_native/wx_wap_scan/BANK'',
    `amount` DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT ''本次应收（实收）金额'',
    `mer_ord_id` VARCHAR(64) DEFAULT NULL COMMENT ''汇付出码单号（含A后缀）'',
    `hf_seq_id` VARCHAR(64) DEFAULT NULL COMMENT ''汇付流水号'',
    `party_order_id` VARCHAR(64) DEFAULT NULL,
    `out_trans_id` VARCHAR(64) DEFAULT NULL,
    `state` VARCHAR(16) NOT NULL COMMENT ''PENDING/PAID/CANCELED/REVIEW'',
    `received_date` DATE DEFAULT NULL COMMENT ''收款日期：二维码=支付日；转账=选的到账日'',
    `pay_time` DATETIME DEFAULT NULL COMMENT ''结算/登记时间'',
    `remark` VARCHAR(255) DEFAULT NULL COMMENT ''转账备注/取消或作废原因'',
    `pay_error` VARCHAR(255) DEFAULT NULL COMMENT ''待核对原因'',
    `operator` BIGINT DEFAULT NULL COMMENT ''发起收款的后台账号'',
    `create_time` DATETIME NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_gift_card_payment_sn` (`order_sn`),
    KEY `idx_gift_card_payment_card` (`gift_card_id`),
    KEY `idx_gift_card_payment_state` (`state`),
    KEY `idx_gift_card_payment_date` (`received_date`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=''礼品卡收款单''',
  'SELECT * FROM fullyu_gift_card_payment_migration_requires_tou_mall_test');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
