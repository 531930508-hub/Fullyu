-- 【生产版】由 sql/2026-12-29-shift-tab-permissions.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2026-12-29 排班与请假拆页签权限：疗愈师只保留请假，排班操作留给店长/管理角色
-- 背景：排班与请假（shiftCenter）合并页里，拥有页面权限的疗愈师会同时看到「疗愈师排班」页签，
--       页签内是添加、调店、清除未来排班等门店排班操作。后端虽已拒绝纯疗愈师写排班，
--       但入口不应出现在疗愈师账号里；请假仍由本人自助提交和撤销。
-- 做法：复用现有页签级权限机制，给页面补两条隐藏页签菜单行（shiftCenter:schedules /
--       shiftCenter:leave）。角色授权落在 ums_role_menu_relation，之后由管理员在
--       「账号权限 · 角色权限 · 分配菜单」里勾选页签，代码不按角色名写死。
-- 初始化：疗愈师只给 leave；原本已有「排班与请假」的其它角色保留两个页签。
-- 依赖：先执行 2026-11-11-admin-menu-tabs.sql（「排班与请假」= shiftCenter）
-- 只执行一次：初始化完成后整段跳过，避免重放覆盖后台手工调整过的角色授权。
-- 只在 tou_mall_test 生效，生产版由 scripts/make-prod-sql.py 生成。
-- 回滚：删除 shiftCenter:schedules / shiftCenter:leave 两条菜单行及其授权，
--       再按原口径给疗愈师补回 shiftCenter 页面授权

SET @right_db = IF(DATABASE()<>'', 1, 0);

DELIMITER $$
DROP PROCEDURE IF EXISTS _mig_20261229_shift_tabs$$
CREATE PROCEDURE _mig_20261229_shift_tabs()
BEGIN
  IF @right_db = 0 THEN
    SELECT 'skipped: 非测试库不执行' AS result;
  ELSEIF (SELECT COUNT(*) FROM ums_menu
          WHERE name IN ('shiftCenter:schedules', 'shiftCenter:leave')) >= 2 THEN
    SELECT 'skipped: 排班与请假页签权限已初始化，保留后台当前角色授权' AS result;
  ELSE
    START TRANSACTION;

    SET @page_id = (SELECT id FROM ums_menu WHERE name = 'shiftCenter' LIMIT 1);

    IF @page_id IS NOT NULL THEN
      -- 1) 页签行：隐藏，只在「分配菜单」里作为页面下的叶子出现
      INSERT INTO ums_menu (parent_id, create_time, title, level, sort, name, icon, hidden)
      SELECT @page_id, NOW(), '疗愈师排班', 2, 2, 'shiftCenter:schedules', NULL, 1
      FROM DUAL
      WHERE NOT EXISTS (SELECT 1 FROM ums_menu WHERE name = 'shiftCenter:schedules');

      INSERT INTO ums_menu (parent_id, create_time, title, level, sort, name, icon, hidden)
      SELECT @page_id, NOW(), '疗愈师请假', 2, 1, 'shiftCenter:leave', NULL, 1
      FROM DUAL
      WHERE NOT EXISTS (SELECT 1 FROM ums_menu WHERE name = 'shiftCenter:leave');

      -- 2) 疗愈师：只拿请假页签，回收此前可能已经存在的排班页签授权
      DELETE rm FROM ums_role_menu_relation rm
      JOIN ums_role r ON r.id = rm.role_id
      JOIN ums_menu m ON m.id = rm.menu_id
      WHERE TRIM(r.name) = '疗愈师'
        AND m.name = 'shiftCenter:schedules';

      INSERT INTO ums_role_menu_relation (role_id, menu_id)
      SELECT r.id, m.id
      FROM ums_role r
      JOIN ums_menu m ON m.name IN ('shiftCenter', 'shiftCenter:leave')
      WHERE TRIM(r.name) = '疗愈师'
        AND NOT EXISTS (
          SELECT 1 FROM ums_role_menu_relation x WHERE x.role_id = r.id AND x.menu_id = m.id
        );

      -- 3) 原本已有「排班与请假」的其它角色：保留排班 + 请假两个页签
      INSERT INTO ums_role_menu_relation (role_id, menu_id)
      SELECT DISTINCT rm.role_id, m.id
      FROM ums_role_menu_relation rm
      JOIN ums_menu page_menu ON page_menu.id = rm.menu_id AND page_menu.name = 'shiftCenter'
      LEFT JOIN ums_role r ON r.id = rm.role_id
      JOIN ums_menu m ON m.name IN ('shiftCenter:schedules', 'shiftCenter:leave')
      WHERE (r.name IS NULL OR TRIM(r.name) <> '疗愈师')
        AND NOT EXISTS (
          SELECT 1 FROM ums_role_menu_relation x WHERE x.role_id = rm.role_id AND x.menu_id = m.id
        );
    END IF;

    COMMIT;

    -- 4) 自检：页签行 + 各角色拿到的页签
    SELECT id, parent_id, title, level, sort, name, hidden
    FROM ums_menu
    WHERE name IN ('shiftCenter', 'shiftCenter:schedules', 'shiftCenter:leave')
    ORDER BY id;

    SELECT r.name AS role_name, m.name AS menu_name
    FROM ums_role_menu_relation rm
    JOIN ums_role r ON r.id = rm.role_id
    JOIN ums_menu m ON m.id = rm.menu_id
    WHERE m.name IN ('shiftCenter:schedules', 'shiftCenter:leave')
    ORDER BY r.name, m.name;
  END IF;
END$$
DELIMITER ;
CALL _mig_20261229_shift_tabs();
DROP PROCEDURE IF EXISTS _mig_20261229_shift_tabs;
