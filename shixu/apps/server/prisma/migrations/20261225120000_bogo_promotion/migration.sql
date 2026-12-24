-- 时叙买一送一活动：支付成功后按杯发放等额无门槛券（券面额=该杯实付）。
-- 仅新增表、可空列与索引，不改动既有数据；历史券 amount_cents 为空时回落到模板面额。

CREATE TABLE `promotions` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `coupon_id` VARCHAR(191) NOT NULL,
    `valid_days` INTEGER NOT NULL DEFAULT 7,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `note` VARCHAR(191) NOT NULL DEFAULT '',
    `created_by` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `promotions_coupon_id_key`(`coupon_id`),
    INDEX `promotions_enabled_starts_at_ends_at_idx`(`enabled`, `starts_at`, `ends_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `promotion_products` (
    `promotion_id` VARCHAR(191) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,

    INDEX `promotion_products_product_id_idx`(`product_id`),
    PRIMARY KEY (`promotion_id`, `product_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `promotions`
    ADD CONSTRAINT `promotions_coupon_id_fkey` FOREIGN KEY (`coupon_id`) REFERENCES `coupons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `promotion_products`
    ADD CONSTRAINT `promotion_products_promotion_id_fkey` FOREIGN KEY (`promotion_id`) REFERENCES `promotions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT `promotion_products_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `customer_coupons`
    ADD COLUMN `amount_cents` INTEGER NULL,
    ADD COLUMN `promotion_id` VARCHAR(191) NULL,
    ADD COLUMN `grant_order_id` VARCHAR(191) NULL,
    ADD COLUMN `grant_order_item_id` VARCHAR(191) NULL,
    ADD COLUMN `grant_seq` INTEGER NULL;

CREATE UNIQUE INDEX `customer_coupons_grant_order_item_id_grant_seq_key` ON `customer_coupons`(`grant_order_item_id`, `grant_seq`);
CREATE INDEX `customer_coupons_grant_order_id_idx` ON `customer_coupons`(`grant_order_id`);

ALTER TABLE `customer_coupons`
    ADD CONSTRAINT `customer_coupons_promotion_id_fkey` FOREIGN KEY (`promotion_id`) REFERENCES `promotions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
