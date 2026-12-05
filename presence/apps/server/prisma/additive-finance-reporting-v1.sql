-- 财务报表模块一期：轻疗事实、门店别名、报表映射、现金流分类、报销凭证关联、往来抵销、快照与导出审计
-- 只扩展枚举并新增表，不修改、不删除存量数据。
-- 执行前先备份目标库；每个 ALTER 只执行一次。

ALTER TABLE `fg_import_batch`
    MODIFY `dataset` ENUM(
        'BANK', 'REIMBURSEMENT', 'MAIN_LEDGER', 'REIMB_PAYMENT',
        'INVOICE_INPUT', 'INVOICE_OUTPUT', 'COA', 'EXCEPTION', 'MONTHLY_DETAIL',
        'INTERNAL_TRANSFER', 'R09_VOUCHER', 'QINGLIAO_OPERATING', 'QINGLIAO_LABOR'
    ) NOT NULL;

CREATE TABLE IF NOT EXISTS `fg_qingliao_operating` (
    `id` VARCHAR(191) NOT NULL,
    `dedupe_key` VARCHAR(191) NOT NULL,
    `period` VARCHAR(7) NOT NULL,
    `entity_code` VARCHAR(10) NULL,
    `store_name` VARCHAR(100) NULL,
    `category` VARCHAR(100) NOT NULL,
    `channel` VARCHAR(100) NOT NULL,
    `order_count` INTEGER NOT NULL DEFAULT 0,
    `amount` DECIMAL(18, 2) NOT NULL,
    `refund` DECIMAL(18, 2) NOT NULL,
    `net_amount` DECIMAL(18, 2) NOT NULL,
    `source_file` VARCHAR(255) NOT NULL,
    `source_sheet` VARCHAR(100) NOT NULL,
    `source_row` INTEGER NOT NULL,
    `import_batch_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `fg_qingliao_operating_dedupe_key_key`(`dedupe_key`),
    INDEX `fg_qingliao_operating_period_import_batch_id_idx`(`period`, `import_batch_id`),
    INDEX `fg_qingliao_operating_entity_code_store_name_period_idx`(`entity_code`, `store_name`, `period`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_qingliao_labor` (
    `id` VARCHAR(191) NOT NULL,
    `dedupe_key` VARCHAR(191) NOT NULL,
    `period` VARCHAR(7) NOT NULL,
    `entity_code` VARCHAR(10) NULL,
    `store_name` VARCHAR(100) NULL,
    `therapist` VARCHAR(100) NOT NULL,
    `duration` DECIMAL(18, 2) NOT NULL,
    `coefficient` DECIMAL(18, 4) NOT NULL,
    `pay_amount` DECIMAL(18, 2) NOT NULL,
    `adjustment` DECIMAL(18, 2) NOT NULL,
    `pretax_amount` DECIMAL(18, 2) NOT NULL,
    `tax_withheld` DECIMAL(18, 2) NOT NULL,
    `net_pay` DECIMAL(18, 2) NOT NULL,
    `source_file` VARCHAR(255) NOT NULL,
    `source_sheet` VARCHAR(100) NOT NULL,
    `source_row` INTEGER NOT NULL,
    `import_batch_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `fg_qingliao_labor_dedupe_key_key`(`dedupe_key`),
    INDEX `fg_qingliao_labor_period_import_batch_id_idx`(`period`, `import_batch_id`),
    INDEX `fg_qingliao_labor_entity_code_store_name_period_idx`(`entity_code`, `store_name`, `period`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_store_alias` (
    `id` VARCHAR(191) NOT NULL,
    `alias` VARCHAR(100) NOT NULL,
    `normalized_alias` VARCHAR(100) NOT NULL,
    `entity_code` VARCHAR(10) NOT NULL,
    `store_name` VARCHAR(100) NOT NULL,
    `source` VARCHAR(30) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `fg_store_alias_alias_key`(`alias`),
    UNIQUE INDEX `fg_store_alias_normalized_alias_key`(`normalized_alias`),
    INDEX `fg_store_alias_entity_code_store_name_idx`(`entity_code`, `store_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_report_line_map` (
    `id` VARCHAR(191) NOT NULL,
    `report_type` VARCHAR(30) NOT NULL,
    `scope` VARCHAR(20) NOT NULL,
    `account_prefix` VARCHAR(20) NOT NULL,
    `line_key` VARCHAR(50) NOT NULL,
    `priority` INTEGER NOT NULL DEFAULT 100,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `note` VARCHAR(255) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `fg_report_line_map_report_type_scope_account_prefix_key`(`report_type`, `scope`, `account_prefix`),
    INDEX `fg_report_line_map_report_type_scope_active_priority_idx`(`report_type`, `scope`, `active`, `priority`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_cash_flow_classification` (
    `id` VARCHAR(191) NOT NULL,
    `bank_txn_id` VARCHAR(30) NOT NULL,
    `category` VARCHAR(20) NOT NULL,
    `subcategory` VARCHAR(50) NULL,
    `source` VARCHAR(20) NOT NULL,
    `rule_code` VARCHAR(50) NULL,
    `note` VARCHAR(255) NULL,
    `confirmed_by` VARCHAR(100) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `fg_cash_flow_classification_bank_txn_id_key`(`bank_txn_id`),
    INDEX `fg_cash_flow_classification_category_idx`(`category`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_reimbursement_voucher_link` (
    `id` VARCHAR(191) NOT NULL,
    `reimbursement_id` VARCHAR(30) NOT NULL,
    `voucher_id` VARCHAR(30) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `link_type` VARCHAR(20) NOT NULL,
    `created_by` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `fg_reimbursement_voucher_link_reimbursement_id_voucher_id_key`(`reimbursement_id`, `voucher_id`),
    INDEX `fg_reimbursement_voucher_link_voucher_id_idx`(`voucher_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_intercompany_elimination` (
    `id` VARCHAR(191) NOT NULL,
    `period` VARCHAR(7) NOT NULL,
    `line_key` VARCHAR(50) NOT NULL,
    `from_entity_code` VARCHAR(10) NOT NULL,
    `to_entity_code` VARCHAR(10) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `left_entry_id` VARCHAR(30) NOT NULL,
    `right_entry_id` VARCHAR(30) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PROPOSED',
    `note` VARCHAR(255) NULL,
    `confirmed_by` VARCHAR(100) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `fg_intercompany_elimination_period_line_key_left_entry_id_right_entry_id_key`(`period`, `line_key`, `left_entry_id`, `right_entry_id`),
    INDEX `fg_intercompany_elimination_period_status_idx`(`period`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_report_snapshot` (
    `id` VARCHAR(191) NOT NULL,
    `report_type` VARCHAR(30) NOT NULL,
    `period` VARCHAR(7) NOT NULL,
    `scope_key` VARCHAR(191) NOT NULL,
    `payload` JSON NOT NULL,
    `source_fingerprint` VARCHAR(64) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `created_by` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finalized_by` VARCHAR(100) NULL,
    `finalized_at` DATETIME(3) NULL,

    INDEX `fg_report_snapshot_report_type_period_scope_key_created_at_idx`(`report_type`, `period`, `scope_key`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fg_report_export` (
    `id` VARCHAR(191) NOT NULL,
    `snapshot_id` VARCHAR(30) NULL,
    `report_type` VARCHAR(30) NOT NULL,
    `period` VARCHAR(7) NOT NULL,
    `scope_key` VARCHAR(191) NOT NULL,
    `file_name` VARCHAR(255) NOT NULL,
    `file_hash` VARCHAR(64) NOT NULL,
    `row_count` INTEGER NOT NULL,
    `exported_by` VARCHAR(100) NOT NULL,
    `exported_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `meta` JSON NULL,

    INDEX `fg_report_export_report_type_period_exported_at_idx`(`report_type`, `period`, `exported_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;