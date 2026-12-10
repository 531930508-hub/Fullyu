-- Full愈 · 在场课程结算设置与按月出账（只新增表/列，不删除、不改动既有数据）
-- 适用：MySQL 8（阿里云 RDS）
-- 执行：npx prisma db execute --file prisma/additive-course-settlement.sql --schema prisma/schema.prisma
-- 说明：
--   1) courses 增加结算设置：默认 HOURLY（按小时），可改 SHARE（分成）；
--      时薪以分存储，分成比例为万分比（5000 = 50%）。出账统一为次月 3 号，不再逐条配置。
--   2) course_settlement_changes 记录每次结算设置变更（谁、何时、改成什么），后台可查历史。
--   3) course_settlement_costs 保存课程按月直接成本；未确认时该课程当月分成挂起。
--   4) teacher_fee_items 增加 locked：人工调整后锁定，不再被最新规则重算覆盖。

ALTER TABLE `courses`
    ADD COLUMN `settlement_mode` VARCHAR(191) NOT NULL DEFAULT 'HOURLY',
    ADD COLUMN `settlement_hourly_rate_fen` INTEGER NULL,
    ADD COLUMN `settlement_share_bps` INTEGER NOT NULL DEFAULT 5000,
    ADD COLUMN `settlement_updated_by` VARCHAR(191) NULL;

CREATE TABLE `course_settlement_changes` (
    `id` VARCHAR(191) NOT NULL,
    `course_id` VARCHAR(191) NOT NULL,
    `mode` VARCHAR(191) NOT NULL,
    `hourly_rate_fen` INTEGER NULL,
    `share_bps` INTEGER NOT NULL,
    `operator_id` VARCHAR(191) NOT NULL,
    `operator_name` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `course_settlement_changes_course_id_created_at_idx`(`course_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `course_settlement_costs` (
    `id` VARCHAR(191) NOT NULL,
    `course_id` VARCHAR(191) NOT NULL,
    `month` VARCHAR(7) NOT NULL,
    `items` JSON NOT NULL,
    `amount_fen` INTEGER NOT NULL,
    `confirmed` BOOLEAN NOT NULL DEFAULT false,
    `updated_by` VARCHAR(191) NOT NULL,
    `history` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `course_settlement_costs_course_id_month_key`(`course_id`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `teacher_fee_items`
    ADD COLUMN `locked` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `locked_at` DATETIME(3) NULL,
    ADD COLUMN `locked_by` VARCHAR(191) NULL;

-- 存量课程补充默认时薪（元→分）：导师资料时薪优先，缺失时回落导师等级时薪；只补空值，不覆盖人工设置
UPDATE `courses` c
JOIN `trainer_profiles` tp ON tp.`id` = c.`trainer_id`
SET c.`settlement_hourly_rate_fen` = ROUND(tp.`hourly_rate` * 100)
WHERE c.`settlement_hourly_rate_fen` IS NULL AND tp.`hourly_rate` > 0;

UPDATE `courses` c
JOIN `trainer_profiles` tp ON tp.`id` = c.`trainer_id`
JOIN `trainer_levels` tl ON tl.`level` = tp.`level`
SET c.`settlement_hourly_rate_fen` = ROUND(tl.`hourly_rate` * 100)
WHERE c.`settlement_hourly_rate_fen` IS NULL AND tl.`hourly_rate` > 0;

-- 出账日全局统一为次月 3 号（代码不再读取 settlementDay，保留字段仅兼容旧配置结构）
INSERT INTO system_configs (`key`, value, updated_at) VALUES
('teacher_fee_defaults', '{"shareBps":5000,"channelBps":2000,"settlementDay":3}', NOW(3))
ON DUPLICATE KEY UPDATE value = JSON_SET(value, '$.settlementDay', 3), updated_at = NOW(3);