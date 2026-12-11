-- 员工报销批量结算登记
-- 只新增表，不修改、不删除存量数据。
-- 执行前先备份目标库；执行一次即可（CREATE TABLE IF NOT EXISTS）。

CREATE TABLE IF NOT EXISTS `fg_reimbursement_settlement` (
    `id` VARCHAR(191) NOT NULL,
    `date` DATE NOT NULL,
    `month` VARCHAR(7) NOT NULL,
    `payer_code` VARCHAR(10) NULL,
    `payer_name` VARCHAR(100) NULL,
    `payee_user_id` VARCHAR(30) NULL,
    `payee_name` VARCHAR(100) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `bank_serial_no` VARCHAR(80) NULL,
    `remark` TEXT NULL,
    `created_by` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `fg_reimbursement_settlement_date_idx`(`date`),
    INDEX `fg_reimbursement_settlement_payee_name_idx`(`payee_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_reimbursement_settlement_item` (
    `id` VARCHAR(191) NOT NULL,
    `settlement_id` VARCHAR(30) NOT NULL,
    `reimbursement_id` VARCHAR(30) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `prev_snapshot` JSON NULL,

    UNIQUE INDEX `fg_reimbursement_settlement_item_reimbursement_id_key`(`reimbursement_id`),
    INDEX `fg_reimbursement_settlement_item_settlement_id_idx`(`settlement_id`),
    CONSTRAINT `fg_reimbursement_settlement_item_settlement_id_fkey`
        FOREIGN KEY (`settlement_id`) REFERENCES `fg_reimbursement_settlement`(`id`)
        ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;