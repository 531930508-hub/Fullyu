-- 集团财务 Phase 2：报销支付对象、月结明细、异常模板、总账与金蝶快照
-- 只新增列/表与枚举扩展，不修改、不删除任何存量数据。
-- 执行前先备份目标库；每个 ALTER 只执行一次。

ALTER TABLE `fg_import_batch`
    MODIFY `dataset` ENUM(
        'BANK', 'REIMBURSEMENT', 'MAIN_LEDGER', 'REIMB_PAYMENT',
        'INVOICE_INPUT', 'INVOICE_OUTPUT', 'COA', 'EXCEPTION', 'MONTHLY_DETAIL'
    ) NOT NULL;

ALTER TABLE `fg_reimbursement`
    MODIFY `import_batch_id` VARCHAR(30) NULL,
    ADD COLUMN `origin` ENUM('IMPORT', 'MANUAL') NOT NULL DEFAULT 'IMPORT',
    ADD COLUMN `payee_type` ENUM('UNKNOWN', 'EMPLOYEE', 'SUPPLIER') NOT NULL DEFAULT 'UNKNOWN',
    ADD COLUMN `payee_user_id` VARCHAR(30) NULL,
    ADD COLUMN `payee_name` VARCHAR(100) NULL,
    ADD COLUMN `payee_supplier_id` VARCHAR(30) NULL,
    ADD COLUMN `expense_nature` ENUM('UNKNOWN', 'EXPENSE', 'COST') NOT NULL DEFAULT 'UNKNOWN',
    ADD COLUMN `attachments` JSON NULL,
    ADD INDEX `fg_reimbursement_origin_idx`(`origin`),
    ADD INDEX `fg_reimbursement_payee_type_idx`(`payee_type`),
    ADD INDEX `fg_reimbursement_payee_user_id_idx`(`payee_user_id`),
    ADD INDEX `fg_reimbursement_payee_supplier_id_idx`(`payee_supplier_id`);

ALTER TABLE `fg_supplier`
    ADD COLUMN `settlement_mode` ENUM('OTHER', 'PER_ORDER', 'MONTHLY') NOT NULL DEFAULT 'OTHER',
    ADD COLUMN `settlement_day` INTEGER NULL,
    ADD COLUMN `billing_cycle` VARCHAR(30) NULL,
    ADD COLUMN `default_expense_nature` ENUM('UNKNOWN', 'EXPENSE', 'COST') NULL,
    ADD INDEX `fg_supplier_settlement_mode_idx`(`settlement_mode`);

ALTER TABLE `fg_exception`
    MODIFY `status` ENUM('OPEN', 'IN_PROGRESS', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    ADD COLUMN `period` VARCHAR(7) NULL,
    ADD COLUMN `detail` TEXT NULL,
    ADD COLUMN `evidence_json` JSON NULL,
    ADD COLUMN `suggestion_json` JSON NULL,
    ADD COLUMN `handling_method` ENUM('UNSET', 'MANUAL_VOUCHER', 'NO_ACCOUNTING', 'DATA_FIX', 'WAIT_EVIDENCE') NOT NULL DEFAULT 'UNSET',
    ADD COLUMN `voucher_id` VARCHAR(30) NULL,
    ADD INDEX `fg_exception_handling_method_idx`(`handling_method`);

CREATE TABLE IF NOT EXISTS `fg_monthly_detail` (
    `id` VARCHAR(191) NOT NULL,
    `dedupe_key` VARCHAR(191) NOT NULL,
    `supplier_id` VARCHAR(30) NULL,
    `supplier_name` VARCHAR(255) NOT NULL,
    `entity_code` VARCHAR(10) NULL,
    `period` VARCHAR(7) NOT NULL,
    `business_line` VARCHAR(50) NULL,
    `detail_no` VARCHAR(80) NOT NULL,
    `detail_date` DATE NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `tax_amount` DECIMAL(18, 2) NULL,
    `category` VARCHAR(50) NULL,
    `user_ref` VARCHAR(100) NULL,
    `store_name` VARCHAR(100) NULL,
    `remark` TEXT NULL,
    `raw_json` JSON NULL,
    `source_file` VARCHAR(255) NOT NULL,
    `source_row` INTEGER NOT NULL,
    `import_batch_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `fg_monthly_detail_dedupe_key_key`(`dedupe_key`),
    INDEX `fg_monthly_detail_supplier_id_period_idx`(`supplier_id`, `period`),
    INDEX `fg_monthly_detail_period_idx`(`period`),
    INDEX `fg_monthly_detail_import_batch_id_idx`(`import_batch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_exception_template` (
    `code` VARCHAR(20) NOT NULL,
    `category` VARCHAR(50) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `detail_template` TEXT NULL,
    `suggestion_json` JSON NULL,
    `default_handling` ENUM('UNSET', 'MANUAL_VOUCHER', 'NO_ACCOUNTING', 'DATA_FIX', 'WAIT_EVIDENCE') NOT NULL DEFAULT 'WAIT_EVIDENCE',
    `owner_role` VARCHAR(50) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sort_order` INTEGER NOT NULL DEFAULT 100,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `fg_exception_template_category_active_idx`(`category`, `active`),
    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_gl_voucher` (
    `id` VARCHAR(191) NOT NULL,
    `voucher_no` VARCHAR(30) NOT NULL,
    `voucher_word` VARCHAR(10) NOT NULL DEFAULT '记',
    `book_code` VARCHAR(30) NOT NULL DEFAULT '01',
    `entity_code` VARCHAR(10) NOT NULL,
    `period` VARCHAR(7) NOT NULL,
    `voucher_date` DATE NOT NULL,
    `currency` VARCHAR(20) NOT NULL DEFAULT 'CNY',
    `exchange_rate` DECIMAL(18, 6) NOT NULL DEFAULT 1,
    `status` ENUM('DRAFT', 'CONFIRMED', 'EXPORTED', 'FAILED') NOT NULL DEFAULT 'DRAFT',
    `source_type` ENUM('MANUAL', 'EXCEPTION') NOT NULL DEFAULT 'MANUAL',
    `source_id` VARCHAR(30) NULL,
    `remark` TEXT NULL,
    `total_debit` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `total_credit` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `kingdee_voucher_no` VARCHAR(50) NULL,
    `kingdee_voucher_id` VARCHAR(50) NULL,
    `exported_at` DATETIME(3) NULL,
    `export_error` TEXT NULL,
    `created_by` VARCHAR(100) NOT NULL,
    `confirmed_by` VARCHAR(100) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `fg_gl_voucher_voucher_no_key`(`voucher_no`),
    INDEX `fg_gl_voucher_period_status_idx`(`period`, `status`),
    INDEX `fg_gl_voucher_entity_code_period_idx`(`entity_code`, `period`),
    INDEX `fg_gl_voucher_source_type_source_id_idx`(`source_type`, `source_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_gl_voucher_entry` (
    `id` VARCHAR(191) NOT NULL,
    `voucher_id` VARCHAR(30) NOT NULL,
    `line_no` INTEGER NOT NULL,
    `summary` VARCHAR(255) NOT NULL,
    `account_code` VARCHAR(20) NOT NULL,
    `account_name` VARCHAR(100) NOT NULL,
    `debit` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `credit` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `aux_json` JSON NULL,

    UNIQUE INDEX `fg_gl_voucher_entry_voucher_id_line_no_key`(`voucher_id`, `line_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_kingdee_snapshot` (
    `id` VARCHAR(191) NOT NULL,
    `period` VARCHAR(7) NOT NULL,
    `book_code` VARCHAR(30) NOT NULL DEFAULT '01',
    `payload` JSON NOT NULL,
    `created_by` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `fg_kingdee_snapshot_period_book_code_idx`(`period`, `book_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;