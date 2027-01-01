package com.macro.mall.entity;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 审批节点生效条件的迁移契约：condition_json 列 + 请假旧规则落成节点配置。
 *
 * <p>只改代码不跑加列脚本，MyBatis-Plus 会把 condition_json 拼进每条节点查询，审批设置整页 Unknown column；
 * 请假 seed 脚本又必须在新后端上线后执行（旧后端不认条件会把两条节点无条件串起来）。
 * 生产 SQL 由 scripts/make-prod-sql.py 自动生成，两边必须同步。</p>
 *
 * @author Full愈
 * @date 2027/01/01
 */
class ApprovalNodeConditionContractTest {

    private String read(String... path) throws Exception {
        return new String(Files.readAllBytes(Paths.get("..", path)), StandardCharsets.UTF_8);
    }

    @Test
    void entityStoresConditionJson() throws Exception {
        assertEquals(String.class, ApprovalFlowNode.class.getDeclaredField("conditionJson").getType());
        assertEquals(String.class, com.macro.mall.dto.ApprovalNodeCondition.Item.class.getDeclaredField("field").getType());
    }

    @Test
    void ddlIsIdempotentAndTestDatabaseOnly() throws Exception {
        String sql = read("sql", "2027-01-01-approval-node-condition.sql");
        assertTrue(sql.replace(" ", "").contains("DATABASE()='tou_mall_test'"));
        assertTrue(sql.contains("information_schema.COLUMNS"));
        assertTrue(sql.contains("ADD COLUMN condition_json"));
        assertFalse(sql.replace("tou_mall_test", "").contains("tou_mall_current"));
        assertFalse(sql.replace("tou_mall_test", "").contains("tou_mall_demo"));
    }

    @Test
    void leaveSeedOnlyTouchesUnconfiguredLeaveCategoriesWithSecondApprover() throws Exception {
        String sql = read("sql", "2027-01-01-approval-leave-node-seed.sql");
        assertTrue(sql.replace(" ", "").contains("DATABASE()='tou_mall_test'"));
        assertTrue(sql.contains("c.code = ''askForLeave''"));
        assertTrue(sql.contains("second_approver_admin_id IS NOT NULL"));
        assertTrue(sql.contains("NOT EXISTS (SELECT 1 FROM f_approval_flow_node"));
        assertTrue(sql.contains("requester.shopManager"));
        assertTrue(sql.contains("leave.sameDay"));
        assertTrue(sql.contains("SHOP_MANAGER"));
    }

    @Test
    void prodVersionsRunUnconditionally() throws Exception {
        Path ddl = Paths.get("..", "sql", "prod", "2027-01-01-approval-node-condition.sql");
        Path seed = Paths.get("..", "sql", "prod", "2027-01-01-approval-leave-node-seed.sql");
        assertTrue(Files.exists(ddl), "生产版 DDL 应由 scripts/make-prod-sql.py 生成");
        assertTrue(Files.exists(seed), "生产版 seed 应由 scripts/make-prod-sql.py 生成");
        String ddlSql = new String(Files.readAllBytes(ddl), StandardCharsets.UTF_8);
        String seedSql = new String(Files.readAllBytes(seed), StandardCharsets.UTF_8);
        assertTrue(ddlSql.contains("IF(DATABASE()<>'', 1, 0)"));
        assertTrue(seedSql.contains("IF(DATABASE()<>'', 1, 0)"));
        assertFalse(ddlSql.contains("IF(DATABASE() = 'tou_mall_test'"));
        assertFalse(seedSql.contains("IF(DATABASE() = 'tou_mall_test'"));
    }

    @Test
    void prodSqlGeneratorCoversYear2027Scripts() throws Exception {
        String script = read("scripts", "make-prod-sql.py");
        assertTrue(script.contains("20??-*.sql"), "生成脚本必须覆盖 2027 年及以后的迁移脚本");
        String apply = read("scripts", "apply-pending-sql.sh");
        assertTrue(apply.contains("/20??-*.sql"), "迁移台账执行器必须覆盖 2027 年及以后的迁移脚本");
    }
}
