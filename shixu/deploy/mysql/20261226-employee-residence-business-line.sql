-- 合作者资料新增住宿方式、常住地址、所属业务三列（additive，先加列再回填存量）。
-- 执行前先备份；本文件不随应用启动自动执行。
ALTER TABLE `employees`
  ADD COLUMN `residence_type` VARCHAR(191) NOT NULL DEFAULT '',
  ADD COLUMN `address` VARCHAR(191) NOT NULL DEFAULT '',
  ADD COLUMN `business_line` VARCHAR(191) NOT NULL DEFAULT 'teahour';

-- 业务口径（2026-12-17 确认）：存量合作者中仅「马丁」「盖瑞」属时叙，其余均为轻疗/非时叙业务。
-- 执行前核对：
-- SELECT id, real_name, nickname, phone FROM employees
--  WHERE nickname IN ('马丁', '盖瑞') OR real_name IN ('马丁', '盖瑞');
UPDATE `employees` SET `business_line` = 'qingliao'
 WHERE `nickname` NOT IN ('马丁', '盖瑞') AND `real_name` NOT IN ('马丁', '盖瑞');
