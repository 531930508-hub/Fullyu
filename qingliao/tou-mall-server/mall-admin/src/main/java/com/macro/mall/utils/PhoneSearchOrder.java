package com.macro.mall.utils;

import java.util.Collection;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * 手机号模糊搜索排序：尾号命中优先，其余位置包含排后。
 */
public final class PhoneSearchOrder {
    private PhoneSearchOrder() {
    }

    /** 手机号列尾号匹配（LIKE '%关键词'）排在前面，组内保持原有排序 */
    public static String tailFirst(String phoneColumn, String keyword) {
        String kw = keyword == null ? "" : keyword.trim();
        if (kw.isEmpty()) {
            return null;
        }
        return "CASE WHEN " + phoneColumn + " LIKE CONCAT('%', '" + escapeSqlLiteral(kw) + "') THEN 0 ELSE 1 END";
    }

    /** 按客户 ID 关联查询时，命中尾号手机号的客户记录排在前面，组内保持原有排序 */
    public static String tailCustomerFirst(String customerIdColumn, Collection<Long> tailCustomerIds) {
        if (tailCustomerIds == null) {
            return null;
        }
        String ids = tailCustomerIds.stream()
                .filter(Objects::nonNull)
                .map(String::valueOf)
                .collect(Collectors.joining(","));
        if (ids.isEmpty()) {
            return null;
        }
        return "CASE WHEN " + customerIdColumn + " IN (" + ids + ") THEN 0 ELSE 1 END";
    }

    private static String escapeSqlLiteral(String value) {
        return value.replace("\\", "\\\\").replace("'", "''");
    }
}
