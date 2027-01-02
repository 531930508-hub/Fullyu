-- 【生产版】由 sql/2027-01-02-reception-dual-slot.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2027-01-02 排班看板双接待位：大店型门店（如西岸云阶店）需要两个接待位并发接待
-- 背景：看板接待列原为固定单列（合成 id=0），接待单 bed_id 恒空；大店型需可配置多个接待位
-- 口径：
--   s_shop.reception_slot_count 门店接待位数，默认 1（老门店行为不变），范围 1~3；
--   oms_order_detail.reception_slot 接待位序号（仅接待单使用），NULL 视为 1，历史数据不清洗；
--   接待位不进 s_bed，bed_id 仍为空。
-- 可重复执行；脚本只在 tou_mall_test 生效，生产版由 scripts/make-prod-sql.py 生成

SET @right_db = IF(DATABASE()<>'', 1, 0);

SET @ddl = (SELECT IF(@right_db = 1 AND COUNT(*) = 0,
    'ALTER TABLE s_shop ADD COLUMN reception_slot_count TINYINT NOT NULL DEFAULT 1 COMMENT ''接待位数（排班看板接待列数量），默认1''',
    'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 's_shop'
      AND COLUMN_NAME = 'reception_slot_count');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = (SELECT IF(@right_db = 1 AND COUNT(*) = 0,
    'ALTER TABLE oms_order_detail ADD COLUMN reception_slot TINYINT DEFAULT NULL COMMENT ''接待位序号（仅接待单，NULL视为1）''',
    'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'oms_order_detail'
      AND COLUMN_NAME = 'reception_slot');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 校验：两列都在，避免生产上手工执行成别的语义
SET @check1 = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 's_shop'
      AND COLUMN_NAME = 'reception_slot_count');
SET @check2 = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'oms_order_detail'
      AND COLUMN_NAME = 'reception_slot');
SELECT IF(@right_db = 0 OR (@check1 = 1 AND @check2 = 1), 'ok', 's_shop.reception_slot_count / oms_order_detail.reception_slot 缺失') AS result;
