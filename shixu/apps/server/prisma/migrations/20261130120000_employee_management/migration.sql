-- 员工管理：员工从「登录账号」里拆出来，成为排班/工时/结算的主数据。
-- 账号只负责登录；员工负责「这个人」。旧 user_id 列全部保留（改为可空），
-- 新记录以 employee_id 为准，回滚时旧列仍能读。

CREATE TABLE `employees` (
    `id` VARCHAR(191) NOT NULL,
    `real_name` VARCHAR(191) NOT NULL,
    `nickname` VARCHAR(191) NOT NULL DEFAULT '',
    `nickname_key` VARCHAR(191) NULL,
    `nickname_en` VARCHAR(191) NOT NULL DEFAULT '',
    `phone` VARCHAR(191) NOT NULL,
    `gender` INTEGER NULL,
    `birthday` VARCHAR(191) NULL,
    `uniform_size` VARCHAR(191) NOT NULL DEFAULT '',
    `status` VARCHAR(191) NOT NULL DEFAULT 'review',
    `hire_date` VARCHAR(191) NULL,
    `leave_date` VARCHAR(191) NULL,
    `leave_reason` VARCHAR(191) NOT NULL DEFAULT '',
    `suspend_reason` VARCHAR(191) NOT NULL DEFAULT '',
    `user_id` VARCHAR(191) NULL,
    `created_by` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `employees_nickname_key_key`(`nickname_key`),
    UNIQUE INDEX `employees_user_id_key`(`user_id`),
    INDEX `employees_status_idx`(`status`),
    INDEX `employees_phone_idx`(`phone`),
    INDEX `employees_real_name_idx`(`real_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `employees`
    ADD CONSTRAINT `employees_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE `employee_stores` (
    `employee_id` VARCHAR(191) NOT NULL,
    `store_id` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`employee_id`, `store_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `employee_stores`
    ADD CONSTRAINT `employee_stores_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `employee_stores`
    ADD CONSTRAINT `employee_stores_store_id_fkey` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE `employee_private` (
    `employee_id` VARCHAR(191) NOT NULL,
    `id_number_enc` TEXT NOT NULL,
    `id_number_hash` VARCHAR(191) NOT NULL DEFAULT '',
    `bank_account_enc` TEXT NOT NULL,
    `consent_at` DATETIME(3) NULL,
    `consent_version` VARCHAR(191) NOT NULL DEFAULT '',

    INDEX `employee_private_id_number_hash_idx`(`id_number_hash`),
    PRIMARY KEY (`employee_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `employee_private`
    ADD CONSTRAINT `employee_private_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE `employee_documents` (
    `id` VARCHAR(191) NOT NULL,
    `employee_id` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(191) NOT NULL,
    `file_key` VARCHAR(191) NOT NULL,
    `content_type` VARCHAR(191) NOT NULL,
    `size_bytes` INTEGER NOT NULL,
    `uploaded_by` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `employee_documents_employee_id_kind_idx`(`employee_id`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `employee_documents`
    ADD CONSTRAINT `employee_documents_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE `employee_invites` (
    `id` VARCHAR(191) NOT NULL,
    `token_hash` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `store_ids_json` TEXT NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `employee_id` VARCHAR(191) NULL,
    `created_by` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `employee_invites_token_hash_key`(`token_hash`),
    UNIQUE INDEX `employee_invites_employee_id_key`(`employee_id`),
    INDEX `employee_invites_phone_idx`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `employee_invites`
    ADD CONSTRAINT `employee_invites_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 旧表加 employee_id。user_id 改为可空：新员工可以没有登录账号。
ALTER TABLE `planned_shifts`
    MODIFY `user_id` VARCHAR(191) NULL,
    ADD COLUMN `employee_id` VARCHAR(191) NULL;

CREATE UNIQUE INDEX `planned_shifts_store_id_employee_id_business_date_key` ON `planned_shifts`(`store_id`, `employee_id`, `business_date`);
CREATE INDEX `planned_shifts_employee_id_business_date_idx` ON `planned_shifts`(`employee_id`, `business_date`);

ALTER TABLE `planned_shifts`
    ADD CONSTRAINT `planned_shifts_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `work_sessions`
    MODIFY `user_id` VARCHAR(191) NULL,
    ADD COLUMN `employee_id` VARCHAR(191) NULL;

CREATE INDEX `work_sessions_employee_id_business_date_idx` ON `work_sessions`(`employee_id`, `business_date`);

ALTER TABLE `work_sessions`
    ADD CONSTRAINT `work_sessions_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `work_settlements`
    MODIFY `user_id` VARCHAR(191) NULL,
    ADD COLUMN `employee_id` VARCHAR(191) NULL,
    ADD COLUMN `employee_name` VARCHAR(191) NOT NULL DEFAULT '';

CREATE INDEX `work_settlements_employee_id_idx` ON `work_settlements`(`employee_id`);

ALTER TABLE `work_settlements`
    ADD CONSTRAINT `work_settlements_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `staff_rest_rules`
    MODIFY `user_id` VARCHAR(191) NULL,
    ADD COLUMN `employee_id` VARCHAR(191) NULL;

CREATE UNIQUE INDEX `staff_rest_rules_employee_id_store_id_key` ON `staff_rest_rules`(`employee_id`, `store_id`);

ALTER TABLE `staff_rest_rules`
    ADD CONSTRAINT `staff_rest_rules_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 存量回填：每个有门店/班次/工时/结算的账号生成一名员工，id 固定为 EMP-<userId>，
-- 迁移可重复执行时不会重复插入；账号停用的员工标为 left（保留历史，不参与排班）。
INSERT IGNORE INTO `employees` (
    `id`, `real_name`, `nickname`, `nickname_key`, `nickname_en`, `phone`, `gender`,
    `birthday`, `uniform_size`, `status`, `hire_date`, `user_id`, `created_at`, `updated_at`
)
SELECT
    CONCAT('EMP-', u.`id`), u.`name`, '', NULL, '', u.`username`, NULL,
    NULL, '', CASE WHEN u.`active` = 1 THEN 'active' ELSE 'left' END,
    DATE_FORMAT(u.`created_at`, '%Y-%m-%d'), u.`id`, NOW(3), NOW(3)
FROM `users` u
WHERE EXISTS (SELECT 1 FROM `user_stores` us WHERE us.`user_id` = u.`id`)
   OR EXISTS (SELECT 1 FROM `planned_shifts` p WHERE p.`user_id` = u.`id`)
   OR EXISTS (SELECT 1 FROM `work_sessions` w WHERE w.`user_id` = u.`id`)
   OR EXISTS (SELECT 1 FROM `work_settlements` s WHERE s.`user_id` = u.`id`);

INSERT IGNORE INTO `employee_stores` (`employee_id`, `store_id`)
SELECT e.`id`, us.`store_id`
FROM `user_stores` us
JOIN `employees` e ON e.`user_id` = us.`user_id`;

UPDATE `planned_shifts` p
JOIN `employees` e ON e.`user_id` = p.`user_id`
SET p.`employee_id` = e.`id`
WHERE p.`employee_id` IS NULL;

UPDATE `work_sessions` w
JOIN `employees` e ON e.`user_id` = w.`user_id`
SET w.`employee_id` = e.`id`
WHERE w.`employee_id` IS NULL;

UPDATE `work_settlements` s
JOIN `employees` e ON e.`user_id` = s.`user_id`
SET s.`employee_id` = e.`id`,
    s.`employee_name` = COALESCE(NULLIF(e.`nickname`, ''), e.`real_name`)
WHERE s.`employee_id` IS NULL OR s.`employee_name` = '';

UPDATE `staff_rest_rules` r
JOIN `employees` e ON e.`user_id` = r.`user_id`
SET r.`employee_id` = e.`id`
WHERE r.`employee_id` IS NULL;