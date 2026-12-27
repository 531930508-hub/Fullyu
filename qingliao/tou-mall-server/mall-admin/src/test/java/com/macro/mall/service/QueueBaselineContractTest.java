package com.macro.mall.service;

import com.macro.mall.controller.RoundScheduleController;
import com.macro.mall.entity.ReceptionQueue;
import com.macro.mall.entity.ShopQueueBaseline;
import com.macro.mall.entity.ShopQueueCursor;
import com.macro.mall.entity.ShopQueueDayOrder;
import com.macro.mall.enums.ReceptionQueueAction;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 轮牌基准顺序迁移契约：SQL 守卫/幂等、生产版生成、实体列与接口对齐。
 */
class QueueBaselineContractTest {

    private String read(String... path) throws Exception {
        return new String(Files.readAllBytes(Paths.get("..", path)), StandardCharsets.UTF_8);
    }

    @Test
    void entitiesMatchNewColumnsAndTables() throws Exception {
        assertEquals(Long.class, ReceptionQueue.class.getDeclaredField("baseSeq").getType());
        assertEquals(Long.class, ShopQueueBaseline.class.getDeclaredField("shopId").getType());
        assertEquals(Integer.class, ShopQueueBaseline.class.getDeclaredField("position").getType());
        assertEquals(LocalDate.class, ShopQueueBaseline.class.getDeclaredField("effectiveFrom").getType());
        assertEquals(Long.class, ShopQueueCursor.class.getDeclaredField("lastStartMassagistId").getType());
        assertEquals(LocalDate.class, ShopQueueCursor.class.getDeclaredField("lastStartDate").getType());
        assertEquals(Long.class, ShopQueueDayOrder.class.getDeclaredField("shopId").getType());
        assertEquals(LocalDate.class, ShopQueueDayOrder.class.getDeclaredField("day").getType());
        assertEquals(Long.class, ShopQueueDayOrder.class.getDeclaredField("massagistId").getType());
        assertEquals(Integer.class, ShopQueueDayOrder.class.getDeclaredField("position").getType());
    }

    @Test
    void migrationIsIdempotentAndGuarded() throws Exception {
        String sql = read("sql", "2026-12-24-queue-baseline.sql");
        assertTrue(sql.replace(" ", "").contains("DATABASE()='tou_mall_test'"));
        assertTrue(sql.contains("s_shop_queue_baseline"));
        assertTrue(sql.contains("s_shop_queue_cursor"));
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS"));
        assertTrue(sql.contains("information_schema.COLUMNS"));
        assertTrue(sql.contains("s_reception_queue ADD COLUMN base_seq"));
        assertFalse(sql.replace("tou_mall_test", "").contains("tou_mall_current"));
    }

    @Test
    void prodVersionRunsUnconditionallyAndCheckedIn() throws Exception {
        Path prod = Paths.get("..", "sql", "prod", "2026-12-24-queue-baseline.sql");
        assertTrue(Files.exists(prod), "生产版应由 scripts/make-prod-sql.py 生成");
        String sql = new String(Files.readAllBytes(prod), StandardCharsets.UTF_8);
        assertTrue(sql.contains("IF(DATABASE()<>'', 1, 0)"));
        assertFalse(sql.contains("DATABASE()='tou_mall_test'"));
        assertTrue(sql.contains("s_shop_queue_baseline"));
        assertTrue(sql.contains("ADD COLUMN base_seq"));
    }

    @Test
    void endpointsAndAuditActionsExist() throws Exception {
        String controller = read("mall-admin", "src", "main", "java", "com", "macro", "mall",
                "controller", "RoundScheduleController.java");
        assertTrue(controller.contains("/queue/reorder"));
        assertTrue(controller.contains("/queue/baseline"));
        assertTrue(controller.contains("/queue/restore"));
        assertNotNull(RoundScheduleController.class);
        assertTrue(Arrays.stream(ReceptionQueueAction.values()).anyMatch(a -> "REORDER".equals(a.getValue())));
        assertTrue(Arrays.stream(ReceptionQueueAction.values()).anyMatch(a -> "RESTORE".equals(a.getValue())));
    }

    @Test
    void massagistSaveNoLongerRewritesGlobalSequence() throws Exception {
        String service = read("mall-admin", "src", "main", "java", "com", "macro", "mall",
                "service", "MassagistService.java");
        assertFalse(service.contains("setSequence(100)"), "新人/调店不再写 sequence=100 触发全员重排");
        assertTrue(service.contains("appendMember"), "新人走基准末尾追加");
        assertTrue(service.contains("transferMember"), "永久调店写目标店基准");
    }

    @Test
    void dailyChainMigrationAndProdVersionExist() throws Exception {
        String sql = read("sql", "2026-12-27-queue-daily-chain.sql");
        assertTrue(sql.replace(" ", "").contains("DATABASE()='tou_mall_test'"));
        assertTrue(sql.contains("s_shop_queue_day_order"));
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS"));
        Path prod = Paths.get("..", "sql", "prod", "2026-12-27-queue-daily-chain.sql");
        assertTrue(Files.exists(prod));
        String prodSql = new String(Files.readAllBytes(prod), StandardCharsets.UTF_8);
        assertTrue(prodSql.contains("IF(DATABASE()<>'', 1, 0)"));
        assertTrue(prodSql.contains("s_shop_queue_day_order"));
    }
}
