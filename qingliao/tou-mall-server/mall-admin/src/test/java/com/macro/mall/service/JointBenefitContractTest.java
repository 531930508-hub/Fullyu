package com.macro.mall.service;

import com.macro.mall.entity.JointBenefitOrder;
import com.macro.mall.entity.JointBenefitTask;
import com.macro.mall.joint.JointBenefitHookClient;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 499 联合权益的迁移与跨端契约：三张表、任务状态、生产版与跨端路径。
 */
class JointBenefitContractTest {

    private String read(String... path) throws Exception {
        return new String(Files.readAllBytes(Paths.get("..", path)), StandardCharsets.UTF_8);
    }

    @Test
    void migrationIsIdempotentAndTestDatabaseOnly() throws Exception {
        String sql = read("sql", "2026-12-10-joint-benefit.sql");
        assertTrue(sql.replace(" ", "").contains("DATABASE()='tou_mall_test'"));
        assertTrue(sql.contains("s_joint_benefit_order"));
        assertTrue(sql.contains("s_joint_benefit_task"));
        assertTrue(sql.contains("s_joint_benefit_coupon"));
        assertTrue(sql.replace(" ", "").contains(
                "UNIQUEKEY`uk_joint_benefit_task_order_type`(`order_sn`,`task_type`)"));
        assertTrue(sql.replace(" ", "").contains(
                "UNIQUEKEY`uk_joint_benefit_coupon_cc`(`customer_coupon_id`)"));
        assertTrue(sql.contains("fullyu_joint_benefit_migration_requires_tou_mall_test"));
        assertFalse(sql.replace("tou_mall_test", "").contains("tou_mall_current"));
        assertFalse(sql.replace("tou_mall_test", "").contains("tou_mall_demo"));
    }

    @Test
    void prodVersionRunsUnconditionally() throws Exception {
        Path prod = Paths.get("..", "sql", "prod", "2026-12-10-joint-benefit.sql");
        assertTrue(Files.exists(prod), "生产版应由 scripts/make-prod-sql.py 生成");
        String sql = new String(Files.readAllBytes(prod), StandardCharsets.UTF_8);
        assertTrue(sql.contains("IF(DATABASE()<>''"));
        assertFalse(sql.contains("IF(DATABASE() = 'tou_mall_test'"));
        assertTrue(sql.contains("s_joint_benefit_order"));
    }

    @Test
    void adminMenuSqlRegistersJointBenefitUnderGrowth() throws Exception {
        String sql = read("sql", "2026-12-10-joint-benefit-menu.sql");
        assertTrue(sql.replace(" ", "").contains("DATABASE()='tou_mall_test'"));
        assertTrue(sql.contains("'growth'"));
        assertTrue(sql.contains("'联合权益'"));
        assertTrue(sql.contains("'jointBenefit'"));
        // 授权沿用礼品卡角色的权限关系，且排除只读的疗愈师
        assertTrue(sql.contains("giftCard"));
        assertTrue(sql.contains("疗愈师"));
        Path prod = Paths.get("..", "sql", "prod", "2026-12-10-joint-benefit-menu.sql");
        assertTrue(Files.exists(prod), "生产版菜单 SQL 需随生成器一并产出");
        String prodSql = new String(Files.readAllBytes(prod), StandardCharsets.UTF_8);
        assertTrue(prodSql.contains("IF(DATABASE()<>''"));
    }

    @Test
    void orderStateMachineConstantsAreStable() {
        assertEquals("CREATED", JointBenefitOrder.STATE_CREATED);
        assertEquals("PAID", JointBenefitOrder.STATE_PAID);
        assertEquals("ACTIVE", JointBenefitOrder.STATE_ACTIVE);
        assertEquals("PARTIAL_FAILED", JointBenefitOrder.STATE_PARTIAL_FAILED);
        assertEquals("REFUNDED", JointBenefitOrder.STATE_REFUNDED);
    }

    @Test
    void taskTypesMatchDispatchOrder() throws Exception {
        assertEquals("LOCAL_COUPONS", JointBenefitTask.LOCAL_COUPONS);
        assertEquals("CRM_CARD", JointBenefitTask.CRM_CARD);
        assertEquals("PUSH_PRESENCE", JointBenefitTask.PUSH_PRESENCE);
        assertEquals("PUSH_SHIXU", JointBenefitTask.PUSH_SHIXU);
        assertNotNull(JointBenefitOrder.class.getDeclaredField("orderSn"));
        assertNotNull(JointBenefitTask.class.getDeclaredField("nextRetryAt"));
    }

    @Test
    void hookPathsMatchPresenceAndShixuContracts() {
        assertEquals("/api/v1/hooks/joint-benefit", JointBenefitHookClient.PRESENCE_PUSH_PATH);
        assertEquals("/api/v1/hooks/joint-benefit/revoke", JointBenefitHookClient.PRESENCE_REVOKE_PATH);
        assertEquals("/api/hooks/joint-benefit", JointBenefitHookClient.SHIXU_PUSH_PATH);
        assertEquals("/api/hooks/joint-benefit/revoke", JointBenefitHookClient.SHIXU_REVOKE_PATH);
    }
}