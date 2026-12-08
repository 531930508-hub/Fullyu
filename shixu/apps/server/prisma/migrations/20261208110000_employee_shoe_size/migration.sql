-- 合作者资料新增鞋码；与工服尺码相同，空串表示未填写（存量行安全）。
ALTER TABLE `employees` ADD COLUMN `shoe_size` VARCHAR(191) NOT NULL DEFAULT '';