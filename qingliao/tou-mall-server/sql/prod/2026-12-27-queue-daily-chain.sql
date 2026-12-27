-- 【生产版】由 sql/2026-12-27-queue-daily-chain.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2026-12-27 轮牌顺序改为「门店固定槽位顺序环 + 每日顺序快照」
-- 口径：
--   1. s_shop_queue_baseline 的最新一版作为门店顺序环（含休假/调出保留槽位的人），
--      不再按日历天模人数移位，也不再使用 s_shop_queue_cursor 游标（旧表保留兼容回滚）。
--   2. s_shop_queue_day_order 存每天服务队基准顺序快照，次日从当天头排下一位沿环轮转；
--      手动调整当天顺序同时改写当天快照与顺序环中在场人的槽位。
--   3. 未来日期只读推算预览，不因未来日期起队修改其他日期顺序。
-- 可重复执行；脚本只在 tou_mall_test 生效，生产版由 scripts/make-prod-sql.py 生成；禁止 mysql --force。

SET @right_db = IF(DATABASE()<>'', 1, 0);

-- 1. 每日顺序快照表
SET @ddl = IF(@right_db = 1,
  'CREATE TABLE IF NOT EXISTS `s_shop_queue_day_order` (
    `id` bigint NOT NULL AUTO_INCREMENT,
    `shop_id` bigint NOT NULL COMMENT ''门店id'',
    `day` date NOT NULL COMMENT ''排班日期'',
    `massagist_id` bigint NOT NULL COMMENT ''疗愈师id'',
    `position` int NOT NULL COMMENT ''当天基准顺序 1..n'',
    `create_time` datetime DEFAULT NULL,
    `update_time` datetime DEFAULT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_day_shop_massagist` (`shop_id`,`day`,`massagist_id`),
    KEY `idx_day_shop_position` (`shop_id`,`day`,`position`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=''门店每日轮牌顺序快照''',
  'SELECT * FROM fullyu_queue_day_order_migration_requires_tou_mall_test');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 自检：新表应返回 1 行
SELECT TABLE_NAME
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 's_shop_queue_day_order';
