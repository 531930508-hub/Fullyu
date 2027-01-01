-- 【生产版】由 sql/2027-01-01-approval-leave-node-seed.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2027-01-01 请假旧内置规则落成流程节点配置（规则不变，只是改成后台可配）
-- 背景：请假「提前→店长；当天请假/店长本人→店长→总部CEO」原来由代码内置链实现；
--       节点支持生效条件后，把现有无节点的请假配置一次性按原规则生成两条节点，
--       以后管理员在「审批设置 → 请假」直接改节点与条件即可。
-- 两条节点与原内置规则等价：
--   节点1 店长审批：岗位店长（本店，或签）；条件 申请人本人是本店店长 = 否（店长本人请假跳过）
--   节点2 总部CEO审批：指定人=原 second_approver_admin_id（或签）；
--         条件 请假日期含今天 = 是 或 申请人本人是本店店长 = 是
-- 只处理「无任何流程节点且已指定二级审批人」的请假配置；已有自定义节点、未指定二审人的不碰。
-- 依赖：先执行 2027-01-01-approval-node-condition.sql（加 condition_json 列）并换上新后端。
-- 注意：本脚本生成节点后，旧后端不认 condition_json 会把两条节点无条件串起来（提前请假也会多一级 CEO），
--       所以必须在换上新后缀后再执行；回滚到旧后端前先删除这些 seed 出来的节点（条件 sort_order IN (0,1) 且节点名匹配）。
-- 只执行一次：按「该审批类型还没有节点」跳过；重复执行不会重复插入。
-- 只在 tou_mall_test 生效，生产版由 scripts/make-prod-sql.py 生成。

SET @right_db = IF(DATABASE()<>'', 1, 0);

SET @seed = IF(@right_db = 1,
  'INSERT INTO f_approval_flow_node (category_id, node_name, approve_mode, targets_json, condition_json, sort_order)
   SELECT c.id, t.node_name, ''ANY'',
          CASE WHEN t.sort_order = 1
               THEN CONCAT(''[{"type":"USER","adminId":'', c.second_approver_admin_id, ''}]'')
               ELSE ''[{"type":"IDENTITY","code":"SHOP_MANAGER","scope":"SHOP"}]'' END,
          t.condition_json, t.sort_order
   FROM f_approval_category c
   CROSS JOIN (
     SELECT 0 AS sort_order, ''店长审批'' AS node_name,
            ''{"logic":"ALL","items":[{"field":"requester.shopManager","op":"eq","value":false}]}'' AS condition_json
     UNION ALL
     SELECT 1, ''总部CEO审批'',
            ''{"logic":"OR","items":[{"field":"leave.sameDay","op":"eq","value":true},{"field":"requester.shopManager","op":"eq","value":true}]}''
   ) t
   WHERE c.code = ''askForLeave''
     AND c.second_approver_admin_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM f_approval_flow_node n WHERE n.category_id = c.id)',
  'SELECT ''skipped: 非测试库不执行''');
PREPARE stmt FROM @seed;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 核对：还有多少已指定二审人的请假配置没有节点（应为 0；>0 说明需要人工到「审批设置 → 请假」补配置）
SELECT IF(@right_db = 0, 'skipped', CONCAT('askForLeave_without_nodes=',
  (SELECT COUNT(*) FROM f_approval_category c
   WHERE c.code = 'askForLeave'
     AND c.second_approver_admin_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM f_approval_flow_node n WHERE n.category_id = c.id)))) AS result;
