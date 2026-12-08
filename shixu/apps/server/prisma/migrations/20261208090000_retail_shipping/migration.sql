-- 零售快递到家：商品可快递开关、订单履约/收货/物流字段、品牌仓（store_id='brand'）。
-- 历史订单一律 fulfillment='pickup'；品牌仓是虚拟门店，open=0 不给顾客展示。

ALTER TABLE `products` ADD COLUMN `ship_enabled` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `orders`
    ADD COLUMN `fulfillment` VARCHAR(191) NOT NULL DEFAULT 'pickup',
    ADD COLUMN `receiver_name` VARCHAR(191) NULL,
    ADD COLUMN `receiver_phone` VARCHAR(191) NULL,
    ADD COLUMN `receiver_address` TEXT NULL,
    ADD COLUMN `shipping_fee_cents` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `shipping_company` VARCHAR(191) NULL,
    ADD COLUMN `shipping_no` VARCHAR(191) NULL,
    ADD COLUMN `shipped_at` DATETIME(3) NULL;

CREATE INDEX `orders_fulfillment_status_created_at_idx` ON `orders` (`fulfillment`, `status`, `created_at`);

-- 品牌仓：线上发货仓，不对外营业、不参与到店提货；库存由后台商品弹窗录入。
INSERT INTO `stores` (`id`, `city`, `city_en`, `name`, `name_en`, `short`, `address`, `address_en`, `lat`, `lng`, `open`, `retail_pickup`, `hours`, `printer_status`, `channels_json`, `positions_json`, `wait_minutes`, `labor_rate_per_min_cents`)
VALUES ('brand', '上海', 'Shanghai', '品牌仓（快递）', 'Brand Warehouse', 'brand', '线上发货仓', 'Online warehouse', 31.16678, 121.461834, false, false, '—', 'offline', '{}', '[]', 0, 220)
ON DUPLICATE KEY UPDATE `id` = `id`;