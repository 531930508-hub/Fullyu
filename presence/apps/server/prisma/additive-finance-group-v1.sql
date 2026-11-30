-- 仅新增 fg_* 表，不改在场业务表。
-- 执行：pnpm --filter @fullyu/server exec prisma db execute --file prisma/additive-finance-group-v1.sql --schema prisma/schema.prisma

CREATE TABLE IF NOT EXISTS `fg_import_batch` (
    `id` VARCHAR(191) NOT NULL,
    `dataset` ENUM('BANK', 'REIMBURSEMENT', 'MAIN_LEDGER', 'REIMB_PAYMENT', 'INVOICE_INPUT', 'INVOICE_OUTPUT', 'COA', 'EXCEPTION') NOT NULL,
    `file_name` VARCHAR(255) NOT NULL,
    `file_hash` VARCHAR(64) NOT NULL,
    `rows_total` INTEGER NOT NULL DEFAULT 0,
    `rows_imported` INTEGER NOT NULL DEFAULT 0,
    `rows_skipped` INTEGER NOT NULL DEFAULT 0,
    `rows_error` INTEGER NOT NULL DEFAULT 0,
    `amount_total` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `status` ENUM('PROCESSING', 'IMPORTED', 'PARTIAL', 'FAILED') NOT NULL,
    `error_json` JSON NULL,
    `meta` JSON NULL,
    `imported_by` VARCHAR(100) NOT NULL,
    `imported_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `fg_import_batch_dataset_imported_at_idx`(`dataset`, `imported_at`),
    INDEX `fg_import_batch_file_hash_idx`(`file_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_entity` (
    `code` VARCHAR(10) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `tax_no` VARCHAR(30) NULL,
    `type` VARCHAR(20) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_store` (
    `id` VARCHAR(191) NOT NULL,
    `entity_code` VARCHAR(10) NOT NULL,
    `name` VARCHAR(100) NOT NULL,

    UNIQUE INDEX `fg_store_entity_code_name_key`(`entity_code`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_account` (
    `code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `level` INTEGER NOT NULL,
    `is_detail` BOOLEAN NOT NULL,
    `direction` VARCHAR(10) NOT NULL,
    `category` VARCHAR(50) NOT NULL,
    `preset_aux` TEXT NULL,
    `suggested_aux` TEXT NULL,
    `required_note` TEXT NULL,
    `usage_note` TEXT NULL,
    `applicable_entity` VARCHAR(100) NULL,
    `fs_item` VARCHAR(100) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_supplier` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `normalized_name` VARCHAR(255) NOT NULL,
    `type` ENUM('RENT', 'PROPERTY', 'LABOR_PLATFORM', 'PLATFORM', 'PROCUREMENT', 'SERVICE', 'LOGISTICS', 'TAX', 'SOCIAL', 'INTERNAL', 'OTHER') NOT NULL DEFAULT 'OTHER',
    `is_related_party` BOOLEAN NOT NULL DEFAULT false,
    `contract_status` ENUM('UNKNOWN', 'MISSING', 'SIGNED') NOT NULL DEFAULT 'UNKNOWN',
    `note` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `fg_supplier_name_key`(`name`),
    INDEX `fg_supplier_normalized_name_idx`(`normalized_name`),
    INDEX `fg_supplier_type_idx`(`type`),
    INDEX `fg_supplier_is_related_party_idx`(`is_related_party`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_bank_txn` (
    `id` VARCHAR(191) NOT NULL,
    `entity_code` VARCHAR(10) NOT NULL,
    `entity_name` VARCHAR(100) NOT NULL,
    `store_name` VARCHAR(100) NULL,
    `account_no` VARCHAR(40) NOT NULL,
    `txn_date` DATE NOT NULL,
    `txn_time` VARCHAR(20) NULL,
    `direction` ENUM('IN', 'OUT') NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `balance` DECIMAL(18, 2) NULL,
    `counterparty_name` VARCHAR(255) NOT NULL,
    `counterparty_account` VARCHAR(60) NULL,
    `counterparty_bank` VARCHAR(255) NULL,
    `txn_type` VARCHAR(100) NULL,
    `memo` TEXT NULL,
    `serial_no` VARCHAR(80) NOT NULL,
    `source_file` VARCHAR(255) NOT NULL,
    `source_row` INTEGER NOT NULL,
    `import_batch_id` VARCHAR(30) NOT NULL,
    `match_status` ENUM('UNMATCHED', 'SUGGESTED', 'CONFIRMED', 'SETTLED', 'DIFF') NOT NULL DEFAULT 'UNMATCHED',
    `matched_amount` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `supplier_id` VARCHAR(30) NULL,
    `category` VARCHAR(50) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `fg_bank_txn_serial_no_key`(`serial_no`),
    INDEX `fg_bank_txn_entity_code_txn_date_idx`(`entity_code`, `txn_date`),
    INDEX `fg_bank_txn_counterparty_name_idx`(`counterparty_name`),
    INDEX `fg_bank_txn_match_status_idx`(`match_status`),
    INDEX `fg_bank_txn_direction_idx`(`direction`),
    INDEX `fg_bank_txn_supplier_id_idx`(`supplier_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_reimbursement` (
    `id` VARCHAR(191) NOT NULL,
    `source_table` VARCHAR(50) NOT NULL,
    `source_no` VARCHAR(50) NOT NULL,
    `date` DATE NOT NULL,
    `month` VARCHAR(7) NOT NULL,
    `item` TEXT NOT NULL,
    `handler` VARCHAR(100) NULL,
    `status_raw` VARCHAR(50) NOT NULL,
    `payer_name` VARCHAR(100) NULL,
    `payer_code` VARCHAR(10) NULL,
    `expense_entity_name` VARCHAR(100) NULL,
    `expense_entity_code` VARCHAR(10) NULL,
    `attribution_entity_code` VARCHAR(10) NULL,
    `attribution_basis` VARCHAR(50) NULL,
    `amount_original` DECIMAL(18, 2) NOT NULL,
    `direction` ENUM('EXPENSE', 'INCOME', 'PAYMENT', 'ZERO') NOT NULL,
    `amount_abs` DECIMAL(18, 2) NOT NULL,
    `invoice_no` VARCHAR(80) NULL,
    `seller_name` VARCHAR(255) NULL,
    `invoice_date` DATE NULL,
    `bank_amount` DECIMAL(18, 2) NULL,
    `bank_time` DATE NULL,
    `bank_counterparty` VARCHAR(255) NULL,
    `remark` TEXT NULL,
    `data_flag` VARCHAR(100) NULL,
    `account_override` VARCHAR(20) NULL,
    `account_suggested` VARCHAR(20) NULL,
    `account_suggested_name` VARCHAR(100) NULL,
    `account_keyword` VARCHAR(50) NULL,
    `account_confidence` DOUBLE NULL,
    `payment_status` ENUM('PAID', 'PARTIAL', 'UNPAID', 'NO_PAYMENT', 'TO_CONFIRM') NOT NULL DEFAULT 'UNPAID',
    `invoice_status` ENUM('MATCHED', 'MISSING', 'PENDING') NOT NULL DEFAULT 'MISSING',
    `match_status` ENUM('UNMATCHED', 'SUGGESTED', 'CONFIRMED', 'SETTLED', 'DIFF') NOT NULL DEFAULT 'UNMATCHED',
    `matched_amount` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `voucher_status` VARCHAR(20) NOT NULL DEFAULT 'NONE',
    `import_batch_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `fg_reimbursement_month_idx`(`month`),
    INDEX `fg_reimbursement_handler_idx`(`handler`),
    INDEX `fg_reimbursement_payer_code_idx`(`payer_code`),
    INDEX `fg_reimbursement_attribution_entity_code_idx`(`attribution_entity_code`),
    INDEX `fg_reimbursement_payment_status_idx`(`payment_status`),
    INDEX `fg_reimbursement_invoice_status_idx`(`invoice_status`),
    INDEX `fg_reimbursement_match_status_idx`(`match_status`),
    UNIQUE INDEX `fg_reimbursement_source_table_source_no_key`(`source_table`, `source_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_reimbursement_payment` (
    `id` VARCHAR(191) NOT NULL,
    `source_table` VARCHAR(50) NOT NULL,
    `source_no` VARCHAR(50) NOT NULL,
    `date` DATE NOT NULL,
    `month` VARCHAR(7) NOT NULL,
    `payer_name` VARCHAR(100) NULL,
    `payer_code` VARCHAR(10) NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `bank_counterparty` VARCHAR(255) NULL,
    `bank_time` DATE NULL,
    `remark` TEXT NULL,
    `match_status` ENUM('UNMATCHED', 'SUGGESTED', 'CONFIRMED', 'SETTLED', 'DIFF') NOT NULL DEFAULT 'UNMATCHED',
    `matched_amount` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `import_batch_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `fg_reimbursement_payment_source_no_key`(`source_no`),
    INDEX `fg_reimbursement_payment_month_idx`(`month`),
    INDEX `fg_reimbursement_payment_payer_code_idx`(`payer_code`),
    INDEX `fg_reimbursement_payment_match_status_idx`(`match_status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_invoice` (
    `id` VARCHAR(191) NOT NULL,
    `kind` ENUM('INPUT', 'OUTPUT') NOT NULL,
    `dedupe_key` VARCHAR(191) NOT NULL,
    `entity_code` VARCHAR(10) NOT NULL,
    `entity_name` VARCHAR(100) NOT NULL,
    `year_month` VARCHAR(7) NOT NULL,
    `invoice_date` DATE NOT NULL,
    `invoice_no` VARCHAR(80) NOT NULL,
    `seller_tax_no` VARCHAR(30) NULL,
    `seller_name` VARCHAR(255) NOT NULL,
    `buyer_tax_no` VARCHAR(30) NULL,
    `buyer_name` VARCHAR(255) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `tax` DECIMAL(18, 2) NOT NULL,
    `total` DECIMAL(18, 2) NOT NULL,
    `tax_rate` DOUBLE NULL,
    `status` VARCHAR(50) NULL,
    `is_positive` BOOLEAN NOT NULL DEFAULT true,
    `invoice_type` VARCHAR(50) NULL,
    `risk_level` VARCHAR(50) NULL,
    `related_party` BOOLEAN NOT NULL DEFAULT false,
    `check_status` VARCHAR(50) NULL,
    `evidence` TEXT NULL,
    `import_batch_id` VARCHAR(30) NOT NULL,
    `match_status` ENUM('UNMATCHED', 'SUGGESTED', 'CONFIRMED', 'SETTLED', 'DIFF') NOT NULL DEFAULT 'UNMATCHED',
    `matched_amount` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `fg_invoice_dedupe_key_key`(`dedupe_key`),
    INDEX `fg_invoice_kind_seller_name_idx`(`kind`, `seller_name`),
    INDEX `fg_invoice_kind_invoice_no_idx`(`kind`, `invoice_no`),
    INDEX `fg_invoice_invoice_date_idx`(`invoice_date`),
    INDEX `fg_invoice_entity_code_idx`(`entity_code`),
    INDEX `fg_invoice_match_status_idx`(`match_status`),
    INDEX `fg_invoice_related_party_idx`(`related_party`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_match_batch` (
    `id` VARCHAR(191) NOT NULL,
    `type` ENUM('REIMB_BANK', 'INVOICE_BANK', 'INVOICE_REIMB', 'SUPPLIER_INVOICE', 'INTERNAL') NOT NULL,
    `status` ENUM('SUGGESTED', 'CONFIRMED', 'REJECTED') NOT NULL DEFAULT 'SUGGESTED',
    `confidence` DOUBLE NULL,
    `note` TEXT NULL,
    `created_by` VARCHAR(100) NOT NULL,
    `confirmed_by` VARCHAR(100) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `fg_match_batch_type_status_idx`(`type`, `status`),
    INDEX `fg_match_batch_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_match_item` (
    `id` VARCHAR(191) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `left_type` VARCHAR(30) NOT NULL,
    `left_id` VARCHAR(30) NOT NULL,
    `right_type` VARCHAR(30) NOT NULL,
    `right_id` VARCHAR(30) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `note` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `fg_match_item_batch_id_idx`(`batch_id`),
    INDEX `fg_match_item_left_type_left_id_idx`(`left_type`, `left_id`),
    INDEX `fg_match_item_right_type_right_id_idx`(`right_type`, `right_id`),
    UNIQUE INDEX `fg_match_item_batch_id_left_type_left_id_right_type_right_id_key`(`batch_id`, `left_type`, `left_id`, `right_type`, `right_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_account_rule` (
    `id` VARCHAR(191) NOT NULL,
    `scope` VARCHAR(30) NOT NULL,
    `keyword` VARCHAR(100) NOT NULL,
    `account_code` VARCHAR(20) NOT NULL,
    `priority` INTEGER NOT NULL DEFAULT 100,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `note` VARCHAR(255) NULL,

    INDEX `fg_account_rule_scope_active_priority_idx`(`scope`, `active`, `priority`),
    UNIQUE INDEX `fg_account_rule_scope_keyword_key`(`scope`, `keyword`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_audit_log` (
    `id` VARCHAR(191) NOT NULL,
    `action` VARCHAR(50) NOT NULL,
    `object_type` VARCHAR(50) NOT NULL,
    `object_id` VARCHAR(50) NOT NULL,
    `before_json` JSON NULL,
    `after_json` JSON NULL,
    `operator_id` VARCHAR(50) NOT NULL,
    `operator_name` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `fg_audit_log_object_type_object_id_idx`(`object_type`, `object_id`),
    INDEX `fg_audit_log_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE IF NOT EXISTS `fg_exception` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(100) NOT NULL,
    `category` VARCHAR(50) NOT NULL,
    `object_type` VARCHAR(50) NULL,
    `object_id` VARCHAR(50) NULL,
    `count` INTEGER NULL,
    `amount` DECIMAL(18, 2) NULL,
    `fact` TEXT NOT NULL,
    `suggestion` TEXT NULL,
    `owner` VARCHAR(100) NULL,
    `due_date` DATE NULL,
    `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `result` TEXT NULL,
    `closed_by` VARCHAR(100) NULL,
    `closed_at` DATETIME(3) NULL,
    `import_batch_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `fg_exception_code_key`(`code`),
    INDEX `fg_exception_status_category_idx`(`status`, `category`),
    INDEX `fg_exception_object_type_object_id_idx`(`object_type`, `object_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;















































































-- 兼容已建表：补充收入方向
ALTER TABLE `fg_reimbursement` MODIFY `direction` ENUM('EXPENSE', 'INCOME', 'PAYMENT', 'ZERO') NOT NULL;

-- 兼容已建表：补充 2025 主账数据集
ALTER TABLE `fg_import_batch` MODIFY `dataset` ENUM('BANK', 'REIMBURSEMENT', 'MAIN_LEDGER', 'REIMB_PAYMENT', 'INVOICE_INPUT', 'INVOICE_OUTPUT', 'COA', 'EXCEPTION') NOT NULL;
