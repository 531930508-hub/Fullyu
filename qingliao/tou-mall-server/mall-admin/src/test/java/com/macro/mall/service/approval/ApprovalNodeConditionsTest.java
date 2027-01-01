package com.macro.mall.service.approval;

import com.alibaba.fastjson2.JSON;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.dto.ApprovalNodeCondition;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 审批节点生效条件：保存校验白名单与提交时求值。
 *
 * @author Full愈
 * @date 2027/01/01
 */
class ApprovalNodeConditionsTest {

    private ApprovalNodeCondition.Item item(String field, String op, Object value) {
        ApprovalNodeCondition.Item item = new ApprovalNodeCondition.Item();
        item.setField(field);
        item.setOp(op);
        item.setValue(value);
        return item;
    }

    private ApprovalNodeCondition condition(String logic, ApprovalNodeCondition.Item... items) {
        ApprovalNodeCondition condition = new ApprovalNodeCondition();
        condition.setLogic(logic);
        condition.setItems(Arrays.asList(items));
        return condition;
    }

    @Test void emptyConditionMeansAlwaysActive() {
        assertNull(ApprovalNodeConditions.normalize(null, "askForLeave"));
        assertNull(ApprovalNodeConditions.normalize(condition("ALL"), "askForLeave"));
        assertTrue(ApprovalNodeConditions.matches(null, Collections.emptyMap()));
        assertTrue(ApprovalNodeConditions.matches(condition("ALL"), Collections.emptyMap()));
    }

    @Test void jsonRoundTripKeepsTypeAndCanonicalForm() {
        ApprovalNodeCondition normalized = ApprovalNodeConditions.normalize(
                condition(null, item("leave.sameDay", null, true)), "askForLeave");
        assertEquals(ApprovalNodeCondition.LOGIC_ALL, normalized.getLogic());
        String json = JSON.toJSONString(normalized);
        ApprovalNodeCondition parsed = ApprovalNodeConditions.parse(json);
        assertTrue(ApprovalNodeConditions.matches(parsed, Collections.singletonMap("leave.sameDay", true)));
        assertFalse(ApprovalNodeConditions.matches(parsed, Collections.singletonMap("leave.sameDay", false)));
    }

    @Test void malformedJsonIsRejectedWithReadableError() {
        BusinessException e = assertThrows(BusinessException.class,
                () -> ApprovalNodeConditions.parse("{not-json"));
        assertTrue(e.getMessage().contains("格式有误"));
        assertNull(ApprovalNodeConditions.parse("   "));
    }

    @Test void categoryWhitelistRejectsUnsupportedFieldsAndCategories() {
        ApprovalNodeCondition leaveCondition = condition("ALL", item("leave.sameDay", "eq", true));
        BusinessException unsupported = assertThrows(BusinessException.class,
                () -> ApprovalNodeConditions.normalize(leaveCondition, "lowRating"));
        assertTrue(unsupported.getMessage().contains("不支持"));

        BusinessException wrongField = assertThrows(BusinessException.class,
                () -> ApprovalNodeConditions.normalize(condition("ALL", item("refund.amount", "gt", 10)), "askForLeave"));
        assertTrue(wrongField.getMessage().contains("refund.amount"));

        BusinessException unknownField = assertThrows(BusinessException.class,
                () -> ApprovalNodeConditions.normalize(condition("ALL", item("foo.bar", "eq", true)), "askForLeave"));
        assertTrue(unknownField.getMessage().contains("foo.bar"));
    }

    @Test void valueTypeRulesAreEnforced() {
        assertThrows(BusinessException.class, () -> ApprovalNodeConditions.normalize(
                condition("ALL", item("leave.sameDay", "gt", true)), "askForLeave"));
        assertThrows(BusinessException.class, () -> ApprovalNodeConditions.normalize(
                condition("ALL", item("leave.sameDay", "eq", "maybe")), "askForLeave"));
        assertThrows(BusinessException.class, () -> ApprovalNodeConditions.normalize(
                condition("ALL", item("refund.amount", "eq", "abc")), "refund"));
        assertThrows(BusinessException.class, () -> ApprovalNodeConditions.normalize(
                condition("ALL", item("refund.amount", "like", 1)), "refund"));
        assertThrows(BusinessException.class, () -> ApprovalNodeConditions.normalize(
                condition("ANY", item("leave.sameDay", "eq", true)), "askForLeave"));
    }

    @Test void logicAllRequiresEveryItemWhileLogicOrRequiresAny() {
        Map<String, Object> ctx = new HashMap<>();
        ctx.put("leave.sameDay", true);
        ctx.put("requester.shopManager", false);
        ApprovalNodeCondition all = condition("ALL",
                item("leave.sameDay", "eq", true), item("requester.shopManager", "eq", true));
        ApprovalNodeCondition or = condition("OR",
                item("leave.sameDay", "eq", true), item("requester.shopManager", "eq", true));
        assertFalse(ApprovalNodeConditions.matches(all, ctx));
        assertTrue(ApprovalNodeConditions.matches(or, ctx));
    }

    @Test void numericComparisonUsesDecimalAndMissingContextIsFalse() {
        ApprovalNodeCondition gt = condition("ALL", item("refund.amount", "gt", new BigDecimal("500")));
        assertTrue(ApprovalNodeConditions.matches(gt, Collections.singletonMap("refund.amount", new BigDecimal("500.01"))));
        assertFalse(ApprovalNodeConditions.matches(gt, Collections.singletonMap("refund.amount", new BigDecimal("500"))));
        assertFalse(ApprovalNodeConditions.matches(gt, Collections.emptyMap()));
        ApprovalNodeCondition gte = condition("ALL", item("refund.amount", "gte", 500));
        assertTrue(ApprovalNodeConditions.matches(gte, Collections.singletonMap("refund.amount", 500)));
        ApprovalNodeCondition lte = condition("ALL", item("refund.amount", "lte", 500));
        assertTrue(ApprovalNodeConditions.matches(lte, Collections.singletonMap("refund.amount", 0)));
        ApprovalNodeCondition lt = condition("ALL", item("refund.amount", "lt", 100));
        assertFalse(ApprovalNodeConditions.matches(lt, Collections.singletonMap("refund.amount", 100)));
        ApprovalNodeCondition eq = condition("ALL", item("refund.amount", "eq", 100));
        assertTrue(ApprovalNodeConditions.matches(eq, Collections.singletonMap("refund.amount", new BigDecimal("100.00"))));
    }
}
