-- 预排来源：auto 可被重排覆盖，manual 永久保留。存量行默认 manual（上线后第一次重排不碰老数据）。
ALTER TABLE `planned_shifts` ADD COLUMN `source` VARCHAR(191) NOT NULL DEFAULT 'manual';

-- 门店营业时间：排班的事实源，一店 7 行。Store.hours 仍是门店页展示文案，两者互不覆盖。
CREATE TABLE `store_business_hours` (
    `id` VARCHAR(191) NOT NULL,
    `store_id` VARCHAR(191) NOT NULL,
    `weekday` INTEGER NOT NULL,
    `open_min` INTEGER NOT NULL,
    `close_min` INTEGER NOT NULL,
    `closed` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `store_business_hours_store_id_weekday_key`(`store_id`, `weekday`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `store_business_hours`
    ADD CONSTRAINT `store_business_hours_store_id_fkey` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- 每人每周休息配额：只存「休几天」，具体休哪天由预排决定。
CREATE TABLE `staff_rest_rules` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `store_id` VARCHAR(191) NOT NULL,
    `rest_days_per_week` INTEGER NOT NULL DEFAULT 1,
    `max_consecutive_days` INTEGER NOT NULL DEFAULT 6,

    UNIQUE INDEX `staff_rest_rules_user_id_store_id_key`(`user_id`, `store_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `staff_rest_rules`
    ADD CONSTRAINT `staff_rest_rules_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `staff_rest_rules`
    ADD CONSTRAINT `staff_rest_rules_store_id_fkey` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;