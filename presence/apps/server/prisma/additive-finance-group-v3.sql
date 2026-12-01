-- 集团财务原方案二期：内部往来、R-09 美团平台正式凭证
-- 只扩展枚举并新增表，不修改、不删除存量数据。
-- 执行前先备份目标库；每个 ALTER 只执行一次。

ALTER TABLE `fg_import_batch`
    MODIFY `dataset` ENUM(
        'BANK', 'REIMBURSEMENT', 'MAIN_LEDGER', 'REIMB_PAYMENT',
        'INVOICE_INPUT', 'INVOICE_OUTPUT', 'COA', 'EXCEPTION', 'MONTHLY_DETAIL',
        'INTERNAL_TRANSFER', 'R09_VOUCHER'
    ) NOT NULL;

ALTER TABLE `fg_gl_voucher`
    MODIFY `source_type` ENUM('MANUAL', 'EXCEPTION', 'R09') NOT NULL DEFAULT 'MANUAL';

CREATE TABLE IF NOT EXISTS `fg_internal_transfer` (
    `id` VARCHAR(191) NOT NULL,
    `period` VARCHAR(7) NOT NULL,
    `txn_date` DATE NOT NULL,
    `from_entity_code` VARCHAR(10) NOT NULL,
    `to_entity_code` VARCHAR(10) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `payer_serial_no` VARCHAR(80) NULL,
    `payee_serial_no` VARCHAR(80) NULL,
    `both_sides` BOOLEAN NOT NULL DEFAULT false,
    `memo` TEXT NULL,
    `source_file` VARCHAR(255) NOT NULL,
    `source_row` INTEGER NOT NULL,
    `dedupe_key` VARCHAR(191) NOT NULL,
    `import_batch_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `fg_internal_transfer_dedupe_key_key`(`dedupe_key`),
    INDEX `fg_internal_transfer_period_from_entity_code_to_entity_code_idx`(`period`, `from_entity_code`, `to_entity_code`),
    INDEX `fg_internal_transfer_import_batch_id_idx`(`import_batch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;