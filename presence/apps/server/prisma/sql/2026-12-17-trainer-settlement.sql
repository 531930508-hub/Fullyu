-- 导师结算信息（增量，纯新增列，不改动既有表数据）
-- 背景：入驻申请拆分「花名（对外展示）」与「真实姓名（仅结算）」，
--       结算信息随入驻采集，审核通过后落到 trainer_profiles 的 settle_* 列。
-- 说明：本库与 schema.prisma 存在历史漂移，不使用 prisma db push，只执行本文件的增量 DDL。
-- 顺序要求：必须先于新代码发布执行（CI 的 migrate diff 守卫会因缺列中止部署）。

ALTER TABLE `trainer_profiles`
  ADD COLUMN `settle_real_name` VARCHAR(191) NULL,
  ADD COLUMN `settle_id_type` VARCHAR(191) NULL,
  ADD COLUMN `settle_id_no` VARCHAR(64) NULL,
  ADD COLUMN `settle_bank_name` VARCHAR(191) NULL,
  ADD COLUMN `settle_account_name` VARCHAR(191) NULL,
  ADD COLUMN `settle_account_no` VARCHAR(64) NULL;
