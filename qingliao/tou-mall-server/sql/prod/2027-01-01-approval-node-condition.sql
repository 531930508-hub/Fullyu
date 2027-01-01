-- 【生产版】由 sql/2027-01-01-approval-node-condition.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2027-01-01 审批流程节点生效条件：节点可按请假当天/申请人是否店长/退款金额等条件决定是否生效
-- 背景：请假「提前→店长；当天/店长本人→店长→总部CEO」原来写死在 ApprovalFlowNodeService.resolveLeaveChain，
--       节点没有生效条件，后台无法直接配置；加 condition_json 后可在「审批设置」按节点配置条件。
-- 口径：condition_json 为 NULL/空 = 无条件生效（存量节点照旧）；格式
--       {"logic":"ALL|OR","items":[{"field":"leave.sameDay","op":"eq","value":true}]}。
--       字段白名单、比较方式与取值在服务端保存时校验，不依赖本列约束。
-- 可重复执行；脚本只在 tou_mall_test 生效，生产版由 scripts/make-prod-sql.py 生成

SET @right_db = IF(DATABASE()<>'', 1, 0);

SET @ddl = (SELECT IF(@right_db = 1 AND COUNT(*) = 0,
    'ALTER TABLE f_approval_flow_node ADD COLUMN condition_json TEXT DEFAULT NULL COMMENT ''节点生效条件JSON；NULL=无条件生效''',
    'SELECT 1')
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'f_approval_flow_node'
      AND COLUMN_NAME = 'condition_json');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 校验：列的注释能对上，避免生产上手工执行成别的语义
SET @check = (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'f_approval_flow_node'
      AND COLUMN_NAME = 'condition_json');
SELECT IF(@right_db = 0 OR @check = 1, 'ok', 'f_approval_flow_node.condition_json 缺失') AS result;
