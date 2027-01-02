package com.macro.mall.service;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.macro.mall.entity.Customer;
import com.macro.mall.entity.GiftCard;
import com.macro.mall.entity.Order;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PhoneTailOrderServiceTest {

    @Test
    void customerWrapperSortsTailPhoneFirst() {
        CustomerService service = mock(CustomerService.class, CALLS_REAL_METHODS);
        Map<String, Object> params = new HashMap<>();
        params.put("phone", "7229");
        String sql = service.buildWrapper(params, new QueryWrapper<Customer>()).getSqlSegment();
        assertTrue(sql.contains("ORDER BY CASE WHEN phone LIKE CONCAT('%', '7229') THEN 0 ELSE 1 END"), sql);
    }

    @Test
    void customerWrapperSkipsTailOrderWithoutPhone() {
        CustomerService service = mock(CustomerService.class, CALLS_REAL_METHODS);
        String sql = service.buildWrapper(new HashMap<>(), new QueryWrapper<Customer>()).getSqlSegment();
        assertFalse(sql.contains("CASE WHEN"), sql);
    }

    @Test
    void orderWrapperSortsTailCustomerFirst() {
        OrderService service = mock(OrderService.class, CALLS_REAL_METHODS);
        CustomerService customers = mock(CustomerService.class);
        ReflectionTestUtils.setField(service, "customerService", customers);
        when(customers.findTailIdListByPhone("7229")).thenReturn(Arrays.asList(11L, 12L));
        Map<String, Object> params = new HashMap<>();
        params.put("phone", "7229");
        params.put("customer_id", "11,12,13");
        String sql = service.buildWrapper(params, new QueryWrapper<Order>()).getSqlSegment();
        assertTrue(sql.contains("ORDER BY CASE WHEN customer_id IN (11,12) THEN 0 ELSE 1 END"), sql);
    }

    @Test
    void orderWrapperKeepsDefaultWhenNoTailCustomer() {
        OrderService service = mock(OrderService.class, CALLS_REAL_METHODS);
        CustomerService customers = mock(CustomerService.class);
        ReflectionTestUtils.setField(service, "customerService", customers);
        when(customers.findTailIdListByPhone("王")).thenReturn(Collections.emptyList());
        Map<String, Object> params = new HashMap<>();
        params.put("phone", "王");
        String sql = service.buildWrapper(params, new QueryWrapper<Order>()).getSqlSegment();
        assertFalse(sql.contains("CASE WHEN"), sql);
    }

    @Test
    void giftCardWrapperSortsTailCustomerFirst() {
        GiftCardService service = mock(GiftCardService.class, CALLS_REAL_METHODS);
        CustomerService customers = mock(CustomerService.class);
        ReflectionTestUtils.setField(service, "customerService", customers);
        when(customers.findTailIdListByPhone("7229")).thenReturn(Arrays.asList(21L));
        Map<String, Object> params = new HashMap<>();
        params.put("phone", "7229");
        String sql = service.buildWrapper(params, new QueryWrapper<GiftCard>()).getSqlSegment();
        assertTrue(sql.contains("ORDER BY CASE WHEN customer_id IN (21) THEN 0 ELSE 1 END"), sql);
    }
}
