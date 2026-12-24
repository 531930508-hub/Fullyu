-- 【生产版】由 sql/2026-12-24-queue-baseline.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2026-12-24 轮牌顺序改为「版本化基准 + 人员锚定游标」
-- 背景：旧口径把 s_massagist.sequence 按日历天模当前在职人数循环移位，名单一变相位全变：
--       新人加入打乱全员顺序，休假/回岗也改变队序，手工调序轮末被冲掉。
-- 口径：
--   1. s_shop_queue_baseline 存门店基准顺序版本（effective_from 生效日），新版本只追加不覆盖历史；
--      新人在当前版本末尾追加、休假不改基准/不改队列行槽位、设为基准默认次日生效。
--   2. s_shop_queue_cursor 记上次轮牌起点的那个人（不是日历天相位），名单变化不改变既有相对顺序。
--   3. s_reception_queue.base_seq 是当天目标顺序快照，轮末归一回到 base_seq；seq 仍是实时队序。
-- 可重复执行；脚本只在 tou_mall_test 生效，生产版由 scripts/make-prod-sql.py 生成；禁止 mysql --force。

SET @right_db = IF(DATABASE()<>'', 1, 0);

-- 1. 门店基准顺序版本表
SET @ddl = IF(@right_db = 1,
  'CREATE TABLE IF NOT EXISTS `s_shop_queue_baseline` (
    `id` bigint NOT NULL AUTO_INCREMENT,
    `shop_id` bigint NOT NULL COMMENT ''门店id'',
    `effective_from` date NOT NULL COMMENT ''生效日期（含当天）'',
    `massagist_id` bigint NOT NULL COMMENT ''疗愈师id'',
    `position` int NOT NULL COMMENT ''基准顺序 1..n'',
    `create_time` datetime DEFAULT NULL,
    `update_time` datetime DEFAULT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_shop_effective_massagist` (`shop_id`,`effective_from`,`massagist_id`),
    KEY `idx_shop_effective_position` (`shop_id`,`effective_from`,`position`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=''门店轮牌基准顺序（版本化）''',
  'SELECT * FROM fullyu_queue_baseline_migration_requires_tou_mall_test');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. 门店游标表：last_start_massagist_id = 当天队首开始的那个人
SET @ddl = IF(@right_db = 1,
  'CREATE TABLE IF NOT EXISTS `s_shop_queue_cursor` (
    `shop_id` bigint NOT NULL COMMENT ''门店id'',
    `last_start_massagist_id` bigint DEFAULT NULL COMMENT ''最近一次轮牌起点疗愈师id'',
    `last_start_date` date DEFAULT NULL COMMENT ''最近一次起点对应日期'',
    `create_time` datetime DEFAULT NULL,
    `update_time` datetime DEFAULT NULL,
    PRIMARY KEY (`shop_id`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=''门店轮牌游标（按人锚定）''',
  'SELECT * FROM fullyu_queue_baseline_migration_requires_tou_mall_test');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. 当天基准顺序快照列
SET @ddl = (SELECT IF(@right_db = 1 AND COUNT(*) = 0,
    'ALTER TABLE s_reception_queue ADD COLUMN base_seq bigint DEFAULT NULL COMMENT ''当天基准顺序快照，轮末归一用''',
    'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 's_reception_queue'
      AND COLUMN_NAME = 'base_seq');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 自检：两张新表应各返回 1 行；base_seq 列应返回 1 行
SELECT TABLE_NAME
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('s_shop_queue_baseline', 's_shop_queue_cursor');

SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 's_reception_queue'
  AND COLUMN_NAME = 'base_seq';
