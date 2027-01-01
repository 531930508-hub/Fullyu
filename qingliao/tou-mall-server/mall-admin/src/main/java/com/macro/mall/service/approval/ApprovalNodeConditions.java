package com.macro.mall.service.approval;

import cn.hutool.core.util.StrUtil;
import com.alibaba.fastjson2.JSON;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.dto.ApprovalNodeCondition;
import com.macro.mall.enums.approval.FlowCategoryCode;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 审批节点生效条件的字段口径、保存校验和提交时求值。
 *
 * <p>字段按审批类别开放：请假看「当天请假」「申请人本人是店长」；退款看「退款金额（元）」。
 * 没配条件（null/空列表）的节点一律生效，兼容存量节点。</p>
 *
 * @author Full愈
 * @date 2027/01/01
 */
public final class ApprovalNodeConditions {

    public static final String FIELD_LEAVE_SAME_DAY = "leave.sameDay";
    public static final String FIELD_REQUESTER_SHOP_MANAGER = "requester.shopManager";
    public static final String FIELD_REFUND_AMOUNT = "refund.amount";

    public static final String OP_EQ = "eq";
    public static final String OP_GT = "gt";
    public static final String OP_GTE = "gte";
    public static final String OP_LT = "lt";
    public static final String OP_LTE = "lte";

    private static final List<String> NUMBER_OPS = Arrays.asList(OP_EQ, OP_GT, OP_GTE, OP_LT, OP_LTE);

    private enum ValueType {BOOL, NUMBER}

    private static final class FieldDef {
        final String code;
        final ValueType type;

        FieldDef(String code, ValueType type) {
            this.code = code;
            this.type = type;
        }
    }

    private static final Map<String, List<FieldDef>> FIELDS = new HashMap<>();

    static {
        FIELDS.put(FlowCategoryCode.ASK_FOR_LEAVE.getCode(), Arrays.asList(
                new FieldDef(FIELD_LEAVE_SAME_DAY, ValueType.BOOL),
                new FieldDef(FIELD_REQUESTER_SHOP_MANAGER, ValueType.BOOL)));
        FIELDS.put(FlowCategoryCode.REFUND.getCode(), Collections.singletonList(
                new FieldDef(FIELD_REFUND_AMOUNT, ValueType.NUMBER)));
    }

    private ApprovalNodeConditions() {
    }

    public static ApprovalNodeCondition parse(String json) {
        if (StrUtil.isBlank(json)) return null;
        try {
            ApprovalNodeCondition condition = JSON.parseObject(json, ApprovalNodeCondition.class);
            if (condition == null || condition.getItems() == null || condition.getItems().isEmpty()) return null;
            return condition;
        } catch (Exception e) {
            throw new BusinessException("审批节点生效条件格式有误，请重新配置");
        }
    }

    /**
     * 保存前归一化并校验：未知字段、字段与类别不匹配、比较方式或取值不合法都直接拒绝。
     *
     * @return null 表示无条件生效
     */
    public static ApprovalNodeCondition normalize(ApprovalNodeCondition input, String categoryCode) {
        if (input == null || input.getItems() == null || input.getItems().isEmpty()) return null;
        List<FieldDef> fields = FIELDS.getOrDefault(categoryCode, Collections.emptyList());
        if (fields.isEmpty()) throw new BusinessException("该审批类别暂不支持配置节点生效条件");
        String logic = StrUtil.isBlank(input.getLogic())
                ? ApprovalNodeCondition.LOGIC_ALL : input.getLogic().trim().toUpperCase(Locale.ROOT);
        if (!ApprovalNodeCondition.LOGIC_ALL.equals(logic) && !ApprovalNodeCondition.LOGIC_OR.equals(logic))
            throw new BusinessException("条件组合方式只能选择满足全部或满足任一");
        List<ApprovalNodeCondition.Item> items = new ArrayList<>();
        for (ApprovalNodeCondition.Item raw : input.getItems()) {
            if (raw == null) continue;
            FieldDef def = fields.stream().filter(f -> f.code.equals(raw.getField())).findFirst()
                    .orElseThrow(() -> new BusinessException("该审批类别不支持条件字段：" + raw.getField()));
            String op = StrUtil.isBlank(raw.getOp()) ? OP_EQ : raw.getOp().trim().toLowerCase(Locale.ROOT);
            ApprovalNodeCondition.Item item = new ApprovalNodeCondition.Item();
            item.setField(def.code);
            if (def.type == ValueType.BOOL) {
                if (!OP_EQ.equals(op)) throw new BusinessException("是/否类条件只支持等于判断");
                Boolean bool = toBoolean(raw.getValue());
                if (bool == null) throw new BusinessException("是/否类条件请选择是或否");
                item.setOp(OP_EQ);
                item.setValue(bool);
            } else {
                if (!NUMBER_OPS.contains(op)) throw new BusinessException("数值类条件只支持大于、大于等于、小于、小于等于、等于");
                BigDecimal number = toDecimal(raw.getValue());
                if (number == null) throw new BusinessException("数值类条件请填写数字");
                item.setOp(op);
                item.setValue(number);
            }
            items.add(item);
        }
        if (items.isEmpty()) return null;
        ApprovalNodeCondition condition = new ApprovalNodeCondition();
        condition.setLogic(logic);
        condition.setItems(items);
        return condition;
    }

    /** 求值：无条件一律生效；上下文字段缺失视为不满足该条条件。 */
    public static boolean matches(ApprovalNodeCondition condition, Map<String, Object> context) {
        if (condition == null || condition.getItems() == null || condition.getItems().isEmpty()) return true;
        boolean any = ApprovalNodeCondition.LOGIC_OR.equalsIgnoreCase(condition.getLogic());
        Map<String, Object> ctx = context == null ? Collections.emptyMap() : context;
        for (ApprovalNodeCondition.Item item : condition.getItems()) {
            if (item == null) continue;
            boolean matched = itemMatches(item, ctx.get(item.getField()));
            if (any && matched) return true;
            if (!any && !matched) return false;
        }
        return !any;
    }

    private static boolean itemMatches(ApprovalNodeCondition.Item item, Object ctxValue) {
        if (ctxValue == null) return false;
        Boolean expectedBool = toBoolean(item.getValue());
        if (expectedBool != null) {
            Boolean actual = toBoolean(ctxValue);
            return actual != null && actual.equals(expectedBool);
        }
        BigDecimal expected = toDecimal(item.getValue());
        BigDecimal actual = toDecimal(ctxValue);
        if (expected == null || actual == null) return false;
        int cmp = actual.compareTo(expected);
        String op = item.getOp() == null ? OP_EQ : item.getOp().trim().toLowerCase(Locale.ROOT);
        switch (op) {
            case OP_GT: return cmp > 0;
            case OP_GTE: return cmp >= 0;
            case OP_LT: return cmp < 0;
            case OP_LTE: return cmp <= 0;
            default: return cmp == 0;
        }
    }

    private static Boolean toBoolean(Object value) {
        if (value instanceof Boolean) return (Boolean) value;
        if (value instanceof String) {
            String text = ((String) value).trim();
            if ("true".equalsIgnoreCase(text) || "false".equalsIgnoreCase(text)) return Boolean.valueOf(text);
        }
        return null;
    }

    private static BigDecimal toDecimal(Object value) {
        if (value == null) return null;
        if (value instanceof BigDecimal) return (BigDecimal) value;
        if (value instanceof Number) return new BigDecimal(value.toString());
        if (value instanceof String) {
            String text = ((String) value).trim();
            if (text.isEmpty()) return null;
            try {
                return new BigDecimal(text);
            } catch (Exception e) {
                return null;
            }
        }
        return null;
    }
}
