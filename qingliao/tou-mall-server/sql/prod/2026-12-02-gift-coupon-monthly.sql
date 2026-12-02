-- 【生产版】由 sql/2026-12-02-gift-coupon-monthly.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2026-12-02 月度自动赠券（免审批）
-- 背景：每月 1 号自动给指定手机号发放若干张「仅当月有效」的赠券。
-- 口径：有效期=当月 1 日至月末；单券价值可配；名单后台维护、逐个手机号唯一；
--       发放不走送券审批流，直接写客户券账本（sms_customer_coupon，type=3 普通赠券）。
-- 幂等：发放记录以 (phone, period) 唯一，重复执行不会重复发券。
-- 只在 tou_mall_test 生效；生产由 scripts/make-prod-sql.py 生成。

SET @right_db = IF(DATABASE()<>'', 1, 0);

SET @ddl := IF(@right_db = 1,
  'CREATE TABLE IF NOT EXISTS s_gift_coupon_monthly_rule (
     id BIGINT NOT NULL AUTO_INCREMENT COMMENT ''主键'',
     phone VARCHAR(20) NOT NULL COMMENT ''客户手机号'',
     coupon_number INT NOT NULL DEFAULT 1 COMMENT ''每月发放张数'',
     coupon_id BIGINT NOT NULL DEFAULT 1 COMMENT ''券模板ID（固定送券模板）'',
     coupon_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 COMMENT ''单券价值（元）'',
     enabled TINYINT NOT NULL DEFAULT 1 COMMENT ''1启用 0停用'',
     create_user BIGINT NULL COMMENT ''创建人后台账号ID'',
     create_time DATETIME NULL COMMENT ''创建时间'',
     update_time DATETIME NULL COMMENT ''更新时间'',
     PRIMARY KEY (id),
     UNIQUE KEY uk_monthly_rule_phone (phone)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT=''月度自动赠券规则''',
  'SELECT * FROM fullyu_gift_coupon_monthly_migration_requires_tou_mall_test');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(@right_db = 1,
  'CREATE TABLE IF NOT EXISTS s_gift_coupon_monthly_issue (
     id BIGINT NOT NULL AUTO_INCREMENT COMMENT ''主键'',
     rule_id BIGINT NOT NULL COMMENT ''规则ID'',
     phone VARCHAR(20) NOT NULL COMMENT ''客户手机号'',
     period CHAR(7) NOT NULL COMMENT ''发放月份 yyyy-MM'',
     customer_id BIGINT NULL COMMENT ''客户ID（失败记录可能为空）'',
     coupon_number INT NOT NULL COMMENT ''发放张数'',
     coupon_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 COMMENT ''单券价值（元）'',
     start_time DATE NOT NULL COMMENT ''有效期起（当月1日）'',
     end_time DATE NOT NULL COMMENT ''有效期止（当月月末）'',
     state TINYINT NOT NULL DEFAULT 0 COMMENT ''1成功 0失败'',
     attempts INT NOT NULL DEFAULT 1 COMMENT ''尝试次数'',
     error_message VARCHAR(500) NULL COMMENT ''失败原因'',
     create_time DATETIME NULL COMMENT ''创建时间'',
     update_time DATETIME NULL COMMENT ''更新时间'',
     PRIMARY KEY (id),
     UNIQUE KEY uk_monthly_issue_phone_period (phone, period),
     KEY idx_monthly_issue_period (period),
     KEY idx_monthly_issue_rule (rule_id)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT=''月度自动赠券发放记录''',
  'SELECT * FROM fullyu_gift_coupon_monthly_migration_requires_tou_mall_test');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 自检
SELECT TABLE_NAME, TABLE_COLLATION
FROM information_schema.TABLES
WHERE TABLE_SCHEMA=DATABASE()
  AND TABLE_NAME IN ('s_gift_coupon_monthly_rule','s_gift_coupon_monthly_issue');

-- 回滚（两张表为新增表，旧 jar 不使用；确需回退时执行）
-- DROP TABLE IF EXISTS s_gift_coupon_monthly_issue;
-- DROP TABLE IF EXISTS s_gift_coupon_monthly_rule;