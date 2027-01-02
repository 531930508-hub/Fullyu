package com.macro.mall.utils;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.Collections;

import static org.junit.jupiter.api.Assertions.*;

class PhoneSearchOrderTest {

    @Test
    void tailFirstMatchesPhoneSuffix() {
        assertEquals("CASE WHEN phone LIKE CONCAT('%', '7229') THEN 0 ELSE 1 END",
                PhoneSearchOrder.tailFirst("phone", " 7229 "));
    }

    @Test
    void tailFirstIsSkippedForBlankKeyword() {
        assertNull(PhoneSearchOrder.tailFirst("phone", "  "));
        assertNull(PhoneSearchOrder.tailFirst("phone", null));
    }

    @Test
    void tailFirstEscapesSqlLiteral() {
        assertEquals("CASE WHEN phone LIKE CONCAT('%', '1''2\\\\3') THEN 0 ELSE 1 END",
                PhoneSearchOrder.tailFirst("phone", "1'2\\3"));
    }

    @Test
    void tailCustomerFirstUsesCustomerIds() {
        assertEquals("CASE WHEN customer_id IN (11,12) THEN 0 ELSE 1 END",
                PhoneSearchOrder.tailCustomerFirst("customer_id", Arrays.asList(11L, 12L, null)));
        assertNull(PhoneSearchOrder.tailCustomerFirst("customer_id", Collections.emptyList()));
        assertNull(PhoneSearchOrder.tailCustomerFirst("customer_id", null));
    }
}
