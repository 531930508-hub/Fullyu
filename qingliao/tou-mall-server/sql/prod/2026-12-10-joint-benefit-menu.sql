-- 【生产版】由 sql/2026-12-10-joint-benefit-menu.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2026-12-10 后台新增「联合权益」二级菜单（挂在「客户与营销」下，礼品卡之后）
-- 背景：499 联合权益在轻疗单收银台售卖，后台需要订单分页、退款试算、整单退款与失败补发入口。
-- 授权：沿用「已有礼品卡权限的角色」自动授权；只读角色「疗愈师」不开放退款入口。
-- 依赖：必须先执行过 2026-11-11-admin-menu-tabs.sql（客户与营销 = growth）
-- 可重复执行；脚本只在 tou_mall_test 生效，生产版由 scripts/make-prod-sql.py 生成

SET @right_db = IF(DATABASE()<>'', 1, 0);

-- 1) 父级按 name 取「客户与营销」，不写死 id
SET @parent_id = (SELECT id FROM ums_menu WHERE name = 'growth' AND @right_db = 1 LIMIT 1);

-- 2) 组内排序：客户列表 80 / 商品列表 79 / 礼品卡 78 / 活动与折扣 77，联合权益放在活动与折扣之后
INSERT INTO ums_menu (parent_id, create_time, title, level, sort, name, icon, hidden)
SELECT @parent_id, NOW(), '联合权益', 1, 76, 'jointBenefit', 'room', 0
FROM DUAL
WHERE @right_db = 1
  AND @parent_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM ums_menu WHERE name = 'jointBenefit');

-- 3) 授予已有「礼品卡」权限的角色（疗愈师无退款/财务入口）
INSERT INTO ums_role_menu_relation (role_id, menu_id)
SELECT DISTINCT rm.role_id, jb_menu.id
FROM ums_role_menu_relation rm
         JOIN ums_menu gift_menu ON gift_menu.id = rm.menu_id AND gift_menu.name = 'giftCard'
         JOIN ums_menu jb_menu ON jb_menu.name = 'jointBenefit'
         LEFT JOIN ums_role r ON r.id = rm.role_id
WHERE @right_db = 1
  AND (r.name IS NULL OR r.name <> '疗愈师')
  AND NOT EXISTS (
    SELECT 1 FROM ums_role_menu_relation x WHERE x.role_id = rm.role_id AND x.menu_id = jb_menu.id
);

-- 4) 自检：菜单行 + 授权角色
SELECT id, parent_id, title, level, sort, name, icon, hidden FROM ums_menu WHERE name = 'jointBenefit';
SELECT rm.role_id, r.name AS role_name
FROM ums_role_menu_relation rm
         JOIN ums_menu m ON m.id = rm.menu_id AND m.name = 'jointBenefit'
         LEFT JOIN ums_role r ON r.id = rm.role_id
ORDER BY rm.role_id;