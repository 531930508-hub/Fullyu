-- 【生产版】由 sql/2026-12-01-salary-set-grant-assistant.sql 自动生成（scripts/make-prod-sql.py）。
-- 改动仅一处：把「仅测试库执行 / 非测试库就报错」的守卫改为无条件执行。
-- 执行前请备份；执行后跑 ./scripts/sql-audit.py 校验结构。
-- 2026-12-01 「劳务服务费设置」菜单授权给「总助」
-- 背景：2026-11-11 菜单归并后，劳务服务费设置（人工金额调整、系数、导入）只剩财务与超级管理员可见；
--       总助需要为疗愈师做人工金额调整（对应结算单「其他调整」），本次补授权。
-- 范围：只补「总助」角色的菜单可见性（菜单 name=salarySet，页面 /salary/config），不改其他角色授权。
-- 依赖：必须先执行过 2026-11-11-admin-menu-tabs.sql（该脚本会重建 ums_menu）。
-- 可重复执行；脚本只在 tou_mall_test 生效，生产版由 scripts/make-prod-sql.py 生成。

SET @right_db = IF(DATABASE()<>'', 1, 0);

INSERT INTO ums_role_menu_relation (role_id, menu_id)
SELECT r.id, m.id
FROM ums_role r
         JOIN ums_menu m ON m.name = 'salarySet' AND m.parent_id <> 0
WHERE @right_db = 1
  AND r.name = '总助'
  AND NOT EXISTS (
    SELECT 1 FROM ums_role_menu_relation x WHERE x.role_id = r.id AND x.menu_id = m.id
);

-- 自检：应返回总助与「劳务服务费设置」的绑定行；没有总助角色时返回空集
SELECT r.id AS role_id, r.name AS role_name, m.id AS menu_id, m.title AS menu_title
FROM ums_role r
JOIN ums_role_menu_relation rm ON rm.role_id = r.id
JOIN ums_menu m ON m.id = rm.menu_id
WHERE r.name = '总助' AND m.name = 'salarySet';