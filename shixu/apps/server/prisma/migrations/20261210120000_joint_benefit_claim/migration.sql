-- 联合权益（轻疗 499）待领取：支付后推送、登录时自动发券。
-- 订单号唯一保证重复投递幂等；status: PENDING / CLAIMED / VOID。
-- 仅新增表与索引，不改动既有表。

CREATE TABLE `joint_benefit_claims` (
    `id` VARCHAR(191) NOT NULL,
    `joint_order_no` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `union_id` VARCHAR(191) NULL,
    `kind` VARCHAR(191) NOT NULL DEFAULT 'TEAHOUR_FREE_DRINK',
    `expires_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `customer_id` VARCHAR(191) NULL,
    `coupon_record_id` VARCHAR(191) NULL,
    `claimed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `joint_benefit_claims_joint_order_no_key`(`joint_order_no`),
    INDEX `joint_benefit_claims_phone_status_idx`(`phone`, `status`),
    INDEX `joint_benefit_claims_union_id_status_idx`(`union_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
