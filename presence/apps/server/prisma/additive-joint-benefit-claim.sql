-- Full愈 · 在场「联合权益待领取」增量迁移（只新增表，不删除、不改动既有数据）
-- 适用：MySQL 8（阿里云 RDS）
-- 执行：npx prisma db execute --file prisma/additive-joint-benefit-claim.sql --schema prisma/schema.prisma
-- 注意：本文件可单独审计；不要用 prisma db push / migrate，避免触及其他人工维护的表。
-- 背景：轻疗 499 联合权益支付成功后按订单号推送；用户首次登录在场时自动发免费上课券。

CREATE TABLE IF NOT EXISTS `joint_benefit_claims` (
  `id` VARCHAR(191) NOT NULL,
  `joint_order_no` VARCHAR(191) NOT NULL,
  `phone` VARCHAR(191) NOT NULL,
  `union_id` VARCHAR(191) NULL,
  `kind` VARCHAR(64) NOT NULL DEFAULT 'PRESENCE_FREE_CLASS',
  `applicable_all` BOOLEAN NOT NULL DEFAULT true,
  `applicable_course_ids` JSON NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
  `user_id` VARCHAR(191) NULL,
  `voucher_id` VARCHAR(191) NULL,
  `claimed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `joint_benefit_claims_joint_order_no_key` (`joint_order_no`),
  INDEX `joint_benefit_claims_phone_status_idx` (`phone`, `status`),
  INDEX `joint_benefit_claims_union_id_status_idx` (`union_id`, `status`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;