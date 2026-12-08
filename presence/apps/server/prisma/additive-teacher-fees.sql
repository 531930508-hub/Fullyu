-- TEST ONLY. Execute with mysql (without --force), after a verified backup.
SET @teacher_fee_guard = IF(DATABASE() = 'fullyu_test', 'SELECT DATABASE() AS verified_database', 'STOP_ONLY_FULLYU_TEST');
PREPARE teacher_fee_guard FROM @teacher_fee_guard;
EXECUTE teacher_fee_guard;
DEALLOCATE PREPARE teacher_fee_guard;

-- AlterTable
ALTER TABLE `reviews` ADD COLUMN `dimension_scores` JSON NULL,
    ADD COLUMN `dimension_version` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `teacher_fee_rules` (
    `id` VARCHAR(191) NOT NULL,
    `scope_key` VARCHAR(100) NOT NULL,
    `effective_at` DATETIME(3) NOT NULL,
    `policy` JSON NOT NULL,
    `created_by` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `teacher_fee_rules_scope_key_effective_at_idx`(`scope_key`, `effective_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `teacher_sessions` (
    `id` VARCHAR(191) NOT NULL,
    `course_id` VARCHAR(191) NOT NULL,
    `trainer_id` VARCHAR(191) NOT NULL,
    `ordinal` INTEGER NOT NULL,
    `start_at` DATETIME(3) NOT NULL,
    `end_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'SCHEDULED',
    `policy_snapshot` JSON NOT NULL,
    `costs` JSON NULL,
    `costs_confirmed` BOOLEAN NOT NULL DEFAULT false,
    `cost_revision` INTEGER NOT NULL DEFAULT 0,
    `cost_history` JSON NULL,
    `completed_at` DATETIME(3) NULL,
    `updated_by` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `teacher_sessions_trainer_id_end_at_idx`(`trainer_id`, `end_at`),
    UNIQUE INDEX `teacher_sessions_course_id_ordinal_key`(`course_id`, `ordinal`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `teacher_invites` (
    `trainer_id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `teacher_invites_code_key`(`code`),
    PRIMARY KEY (`trainer_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `teacher_referrals` (
    `student_user_id` VARCHAR(191) NOT NULL,
    `trainer_id` VARCHAR(191) NOT NULL,
    `invite_code` VARCHAR(191) NOT NULL,
    `registered_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `first_order_id` VARCHAR(191) NULL,
    `first_paid_at` DATETIME(3) NULL,
    `policy_snapshot` JSON NULL,

    UNIQUE INDEX `teacher_referrals_first_order_id_key`(`first_order_id`),
    INDEX `teacher_referrals_trainer_id_idx`(`trainer_id`),
    PRIMARY KEY (`student_user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `teacher_order_allocations` (
    `id` VARCHAR(191) NOT NULL,
    `order_id` VARCHAR(191) NOT NULL,
    `session_id` VARCHAR(191) NOT NULL,
    `paid_fen` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `teacher_order_allocations_session_id_idx`(`session_id`),
    UNIQUE INDEX `teacher_order_allocations_order_id_session_id_key`(`order_id`, `session_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `teacher_fee_items` (
    `id` VARCHAR(191) NOT NULL,
    `business_key` VARCHAR(120) NOT NULL,
    `trainer_id` VARCHAR(191) NOT NULL,
    `course_id` VARCHAR(191) NULL,
    `session_id` VARCHAR(191) NULL,
    `order_id` VARCHAR(191) NULL,
    `kind` VARCHAR(191) NOT NULL,
    `service_month` VARCHAR(7) NOT NULL,
    `amount_fen` INTEGER NOT NULL DEFAULT 0,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `held_reason` VARCHAR(191) NULL,
    `snapshot` JSON NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `teacher_fee_items_business_key_key`(`business_key`),
    INDEX `teacher_fee_items_trainer_id_service_month_idx`(`trainer_id`, `service_month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `teacher_fee_entries` (
    `id` VARCHAR(191) NOT NULL,
    `item_id` VARCHAR(191) NOT NULL,
    `revision` INTEGER NOT NULL,
    `trainer_id` VARCHAR(191) NOT NULL,
    `course_id` VARCHAR(191) NULL,
    `org_id` VARCHAR(191) NULL,
    `kind` VARCHAR(191) NOT NULL,
    `month` VARCHAR(7) NOT NULL,
    `service_month` VARCHAR(7) NOT NULL,
    `amount_fen` INTEGER NOT NULL,
    `due_at` DATETIME(3) NOT NULL,
    `batch_id` VARCHAR(191) NULL,
    `snapshot` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `teacher_fee_entries_month_trainer_id_idx`(`month`, `trainer_id`),
    INDEX `teacher_fee_entries_batch_id_idx`(`batch_id`),
    UNIQUE INDEX `teacher_fee_entries_item_id_revision_key`(`item_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `teacher_settlement_batches` (
    `id` VARCHAR(191) NOT NULL,
    `trainer_id` VARCHAR(191) NOT NULL,
    `month` VARCHAR(7) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'READY',
    `amount_fen` INTEGER NOT NULL,
    `due_at` DATETIME(3) NOT NULL,
    `confirmed_at` DATETIME(3) NULL,
    `confirmed_by` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `teacher_settlement_batches_trainer_id_month_key`(`trainer_id`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `review_dimension_versions` (
    `id` VARCHAR(191) NOT NULL,
    `dimensions` JSON NOT NULL,
    `created_by` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO system_configs (`key`, value, updated_at) VALUES
('teacher_fee_defaults', '{"shareBps":5000,"channelBps":2000,"settlementDay":15,"minFixedFen":20000,"maxFixedFen":30000}', NOW(3))
ON DUPLICATE KEY UPDATE `key`=VALUES(`key`);
INSERT INTO review_dimension_versions (id, dimensions, created_by) VALUES
('teacher-fees-initial-20261207', '[{"key":"teaching","label":"教学质量"},{"key":"content","label":"课程内容"},{"key":"environment","label":"环境体验"},{"key":"service","label":"服务态度"}]', 'MIGRATION:20261207');

-- Teacher fee ledger and irreversible attribution guard
ALTER TABLE presence_finance_entries ADD COLUMN teacher_fee_kind VARCHAR(20) NULL;
DELIMITER //
CREATE TRIGGER teacher_referral_immutable BEFORE UPDATE ON teacher_referrals FOR EACH ROW
BEGIN
  IF NOT (NEW.trainer_id <=> OLD.trainer_id) OR NOT (NEW.student_user_id <=> OLD.student_user_id) OR NOT (NEW.invite_code <=> OLD.invite_code)
    OR (OLD.first_order_id IS NOT NULL AND (NOT (NEW.first_order_id <=> OLD.first_order_id) OR NOT (NEW.first_paid_at <=> OLD.first_paid_at) OR NOT (NEW.policy_snapshot <=> OLD.policy_snapshot))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Teacher referral attribution and first paid order are immutable';
  END IF;
END//
DELIMITER ;

