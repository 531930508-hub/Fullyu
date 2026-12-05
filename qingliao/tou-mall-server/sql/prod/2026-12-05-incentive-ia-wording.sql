-- 【生产版】由 sql/2026-12-05-incentive-ia-wording.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2026-12-05 激励中心统一入口与用词（后台菜单）
-- 背景：服务费人工调整已并入激励中心「结算调整」，激励中心成为结算唯一入口；
--       原「劳务服务费明细 / 劳务服务费设置」下线（保留路由与历史数据，仅隐藏侧栏）；
--       激励中心的参数、门店目标、统计排除拆成独立页「激励设置」，挂在同一分组。
-- 范围：菜单标题、隐藏状态、新增菜单与授权；不改数据表结构。
-- 依赖：2026-11-11-admin-menu-tabs.sql（一级分组 103=数据与劳务服务费、131/132/133 为组内入口）。
-- 可重复执行；生产库执行前请先备份 ums_menu / ums_role_menu_relation，生产版由 scripts/make-prod-sql.py 生成。

-- 1) 备份（首次执行留存，重复执行不覆盖）
CREATE TABLE IF NOT EXISTS ums_menu_bak_20261205 LIKE ums_menu;
SET @menubak_empty_20261205 := (SELECT COUNT(*) = 0 FROM ums_menu_bak_20261205);
INSERT INTO ums_menu_bak_20261205 SELECT m.* FROM ums_menu m WHERE @menubak_empty_20261205;
CREATE TABLE IF NOT EXISTS ums_role_menu_relation_bak_20261205 LIKE ums_role_menu_relation;
SET @relbak_empty_20261205 := (SELECT COUNT(*) = 0 FROM ums_role_menu_relation_bak_20261205);
INSERT INTO ums_role_menu_relation_bak_20261205 SELECT r.* FROM ums_role_menu_relation r WHERE @relbak_empty_20261205;

-- 2) 一级分组改名：数据与劳务服务费 → 数据与激励
UPDATE ums_menu
SET title = '数据与激励'
WHERE name = 'analysis' AND parent_id = 0;

-- 3) 下线两个劳务服务费入口：只隐藏侧栏，保留路由与权限供财务按 URL 查历史
UPDATE ums_menu
SET hidden = 1
WHERE name IN ('salaryDetail', 'salarySet') AND parent_id <> 0;

-- 4) 新增「激励设置」二级菜单（奖励参数 / 门店目标 / 统计排除）
--    侧栏按 sort 倒序：经营数据 80 → 劳务服务费明细 79 → 劳务服务费设置 78 → 激励中心 77 → 激励设置 76。
SET @analysis_id = (SELECT id FROM ums_menu WHERE name = 'analysis' AND parent_id = 0 LIMIT 1);
SET @has_settings = (SELECT COUNT(*) FROM ums_menu WHERE name = 'incentiveSettings');

INSERT INTO ums_menu (parent_id, create_time, title, level, sort, name, icon, hidden)
SELECT @analysis_id, NOW(), '激励设置', 1, 76, 'incentiveSettings', 'salarySet', 0
FROM DUAL
WHERE @analysis_id IS NOT NULL
  AND @has_settings = 0;

-- 5) 授权：能看到「激励中心」的角色，一并看到「激励设置」
INSERT INTO ums_role_menu_relation (role_id, menu_id)
SELECT DISTINCT rm.role_id, settings_menu.id
FROM ums_role_menu_relation rm
         JOIN ums_menu center_menu ON center_menu.id = rm.menu_id AND center_menu.name = 'incentiveCenter'
         JOIN ums_menu settings_menu ON settings_menu.name = 'incentiveSettings'
WHERE NOT EXISTS (
    SELECT 1
    FROM ums_role_menu_relation x
    WHERE x.role_id = rm.role_id
      AND x.menu_id = settings_menu.id
);

-- 6) 自检：分组标题、隐藏状态、新菜单与授权
SELECT id, parent_id, title, level, sort, name, hidden
FROM ums_menu
WHERE name IN ('analysis', 'salaryDetail', 'salarySet', 'incentiveCenter', 'incentiveSettings')
ORDER BY id;
SELECT rm.role_id, r.name AS role_name, m.name AS menu_name
FROM ums_role_menu_relation rm
         JOIN ums_menu m ON m.id = rm.menu_id AND m.name = 'incentiveSettings'
         LEFT JOIN ums_role r ON r.id = rm.role_id
ORDER BY rm.role_id;

-- 回滚：
--   UPDATE ums_menu SET title = '数据与劳务服务费' WHERE name = 'analysis' AND parent_id = 0;
--   UPDATE ums_menu SET hidden = 0 WHERE name IN ('salaryDetail', 'salarySet') AND parent_id <> 0;
--   DELETE FROM ums_role_menu_relation WHERE menu_id = (SELECT id FROM (SELECT id FROM ums_menu WHERE name = 'incentiveSettings' LIMIT 1) t);
--   DELETE FROM ums_menu WHERE name = 'incentiveSettings';