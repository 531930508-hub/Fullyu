package com.macro.mall.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.macro.mall.entity.Customer;
import com.macro.mall.entity.Order;
import com.macro.mall.entity.RefundApply;
import com.macro.mall.service.approval.RefundApplyService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RefundApplyDetailTest {

    private static final long APPROVAL_ID = 8801L;
    private static final long ORDER_ID = 9101L;
    private static final long CUSTOMER_ID = 6601L;

    @Mock
    private OrderService orderService;
    @Mock
    private CustomerService customerService;
    @Spy
    @InjectMocks
    private RefundApplyService service;

    private final ObjectMapper objectMapper = new ObjectMapper()
            .findAndRegisterModules()
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

    private void stubRefundApply(RefundApply refundApply) {
        doReturn(refundApply).when(service).getOnlyOne(any(LambdaQueryWrapper.class));
    }

    @Test
    void detailReturnsOrderAndCustomerInformationForApproval() {
        RefundApply refundApply = new RefundApply();
        refundApply.setOrderId(ORDER_ID);
        refundApply.setCustomerId(CUSTOMER_ID);
        refundApply.setRefundAmount(new BigDecimal("50.00"));
        stubRefundApply(refundApply);

        Order order = new Order();
        order.setCode("T20261215000001");
        order.setCustomerId(CUSTOMER_ID);
        order.setPayAmount(new BigDecimal("299.00"));
        order.setCreateTime(LocalDateTime.of(2026, 12, 15, 10, 30));
        when(orderService.getById(ORDER_ID)).thenReturn(order);

        Customer customer = new Customer();
        customer.setId(CUSTOMER_ID);
        customer.setPhone("13800138000");
        customer.setNickname("小王");
        lenient().when(customerService.getById(CUSTOMER_ID)).thenReturn(customer);
        lenient().when(customerService.findCustomerNickname(customer)).thenReturn("王女士");

        JsonNode detail = objectMapper.valueToTree(service.detail(APPROVAL_ID));

        assertEquals("T20261215000001", detail.path("orderCode").asText());
        assertEquals("13800138000", detail.path("customerPhone").asText());
        assertEquals("王女士", detail.path("customerNickname").asText());
        assertEquals("2026-12-15", detail.path("orderDate").asText());
        assertEquals(0, new BigDecimal("299.00").compareTo(detail.path("orderPayAmount").decimalValue()));
    }

    @Test
    void detailKeepsRefundInformationWhenRelatedRecordsAreMissing() {
        RefundApply refundApply = new RefundApply();
        refundApply.setOrderId(ORDER_ID);
        refundApply.setCustomerId(CUSTOMER_ID);
        refundApply.setRefundAmount(new BigDecimal("50.00"));
        stubRefundApply(refundApply);
        when(orderService.getById(ORDER_ID)).thenReturn(null);
        when(customerService.getById(CUSTOMER_ID)).thenReturn(null);

        JsonNode detail = objectMapper.valueToTree(service.detail(APPROVAL_ID));

        assertEquals(0, new BigDecimal("50.00").compareTo(detail.path("refundAmount").decimalValue()));
        assertTrue(detail.path("orderCode").isMissingNode() || detail.path("orderCode").isNull());
        assertTrue(detail.path("customerPhone").isMissingNode() || detail.path("customerPhone").isNull());
        assertTrue(detail.path("customerNickname").isMissingNode() || detail.path("customerNickname").isNull());
    }
}
