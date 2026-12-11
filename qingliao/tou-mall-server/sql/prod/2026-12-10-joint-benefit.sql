-- 【生产版】由 sql/2026-12-10-joint-benefit.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 499 联合权益（轻疗单收银台）订单账本、发放任务与本地券发放明细。
-- sql/ 版本只在测试库执行；生产版由 scripts/make-prod-sql.py 生成。
-- 订单号 J 前缀走汇付小程序支付；支付成功后按任务表向 CRM/在场/时叙发放，失败自动重试。
-- 禁止 mysql --force。
SET @ddl = IF(DATABASE()<>'',
  'CREATE TABLE IF NOT EXISTS `s_joint_benefit_order` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `order_sn` VARCHAR(64) NOT NULL COMMENT ''J 前缀联合权益订单号'',
    `customer_id` BIGINT NOT NULL COMMENT ''买家客户id'',
    `phone` VARCHAR(20) NOT NULL COMMENT ''下单手机号快照，用于跨端待领取匹配'',
    `union_id` VARCHAR(64) DEFAULT NULL COMMENT ''微信 unionId，可空'',
    `amount` DECIMAL(10,2) NOT NULL COMMENT ''应付金额（元）'',
    `paid_cents` INT NOT NULL COMMENT ''应付金额（分），回调按实付核对'',
    `state` VARCHAR(16) NOT NULL DEFAULT ''CREATED'' COMMENT ''CREATED/PAID/ACTIVE/PARTIAL_FAILED/REFUNDED'',
    `mer_ord_id` VARCHAR(64) DEFAULT NULL COMMENT ''汇付出码单号（含A后缀）'',
    `hf_seq_id` VARCHAR(64) DEFAULT NULL COMMENT ''汇付支付流水号'',
    `party_order_id` VARCHAR(64) DEFAULT NULL,
    `out_trans_id` VARCHAR(64) DEFAULT NULL,
    `pay_type` INT DEFAULT NULL,
    `pay_channel` VARCHAR(32) DEFAULT NULL,
    `pay_time` DATETIME DEFAULT NULL,
    `quote_id` VARCHAR(64) DEFAULT NULL COMMENT ''CRM 最近一次报价id'',
    `crm_card_id` VARCHAR(64) DEFAULT NULL COMMENT ''CRM 品牌卡id'',
    `crm_valid_until` DATE DEFAULT NULL COMMENT ''CRM 卡期止（投影展示）'',
    `refund_hf_seq_id` VARCHAR(64) DEFAULT NULL COMMENT ''汇付退款流水号'',
    `refund_cents` INT DEFAULT NULL,
    `refund_time` DATETIME DEFAULT NULL,
    `refund_reason` VARCHAR(255) DEFAULT NULL,
    `refund_operator` BIGINT DEFAULT NULL,
    `pay_error` VARCHAR(255) DEFAULT NULL,
    `create_time` DATETIME NOT NULL,
    `update_time` DATETIME NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_joint_benefit_order_sn` (`order_sn`),
    KEY `idx_joint_benefit_order_customer` (`customer_id`),
    KEY `idx_joint_benefit_order_state` (`state`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=''联合权益订单''',
  'SELECT * FROM fullyu_joint_benefit_migration_requires_tou_mall_test');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = IF(DATABASE()<>'',
  'CREATE TABLE IF NOT EXISTS `s_joint_benefit_task` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `order_sn` VARCHAR(64) NOT NULL,
    `task_type` VARCHAR(32) NOT NULL COMMENT ''LOCAL_COUPONS/CRM_CARD/PUSH_PRESENCE/PUSH_SHIXU'',
    `status` VARCHAR(16) NOT NULL DEFAULT ''PENDING'' COMMENT ''PENDING/RUNNING/SUCCESS/FAILED/CANCELED'',
    `attempts` INT NOT NULL DEFAULT 0,
    `last_error` VARCHAR(255) DEFAULT NULL,
    `next_retry_at` DATETIME DEFAULT NULL COMMENT ''RUNNING 时作为租约到期时间'',
    `create_time` DATETIME NOT NULL,
    `update_time` DATETIME NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_joint_benefit_task_order_type` (`order_sn`, `task_type`),
    KEY `idx_joint_benefit_task_due` (`status`, `next_retry_at`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=''联合权益发放/撤销任务''',
  'SELECT * FROM fullyu_joint_benefit_migration_requires_tou_mall_test');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = IF(DATABASE()<>'',
  'CREATE TABLE IF NOT EXISTS `s_joint_benefit_coupon` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `order_sn` VARCHAR(64) NOT NULL,
    `customer_id` BIGINT NOT NULL,
    `customer_coupon_id` BIGINT NOT NULL COMMENT ''sms_customer_coupon.id'',
    `coupon_id` BIGINT NOT NULL COMMENT ''券模板id快照'',
    `create_time` DATETIME NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_joint_benefit_coupon_cc` (`customer_coupon_id`),
    KEY `idx_joint_benefit_coupon_order` (`order_sn`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=''联合权益本地券发放明细（幂等/撤销依据）''',
  'SELECT * FROM fullyu_joint_benefit_migration_requires_tou_mall_test');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;