package com.macro.mall.service;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.macro.mall.entity.Order;
import com.macro.mall.entity.OrderDetail;
import com.macro.mall.enums.AppointmentState;
import com.macro.mall.enums.OrderPayType;
import com.macro.mall.enums.OrderState;
import com.macro.mall.enums.OrderType;
import com.macro.mall.mapper.OrderDetailMapper;
import com.macro.mall.mapper.OrderMapper;
import com.macro.mall.pay.DouGongPayClient;
import com.macro.mall.pay.PayService;
import com.macro.mall.service.approval.RefundApplyService;
import com.macro.mall.utils.RedisUtil;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 换新支付尝试单号前先收口上一笔：
 * 上一笔汇付已收款时必须先补结算，不能直接覆盖 mer_ord_id；
 * 上一笔仍未支付或属于已退款轮次时，不拦截新支付。
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class OrderPayAttemptSettlementTest {

    private static final long ORDER_ID = 57864L;
    private static final String ORDER_SN = "S202612270057864";
    private static final String PREV_MER_ORD_ID = "S202612270057864A301";
    private static final String PREV_HF_SEQ = "002900TOP3B261227164632P159ac136c9f00000";
    private static final BigDecimal PAY_AMOUNT = new BigDecimal("555.00");

    @Mock
    private OrderMapper orderMapper;
    @Mock
    private OrderDetailMapper orderDetailMapper;
    @Mock
    private PayService payService;
    @Mock
    private RefundApplyService refundApplyService;
    @Mock
    private CustomerCouponService customerCouponService;
    @Mock
    private IntegrationService integrationService;
    @Mock
    private OrderDetailService orderDetailService;
    @Mock
    private ProductService productService;
    @Mock
    private DouGongPayClient douGongPayClient;
    @Mock
    private RedisUtil redisUtil;

    @InjectMocks
    private OrderService service;

    @BeforeEach
    void setUp() {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), ""), Order.class);
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), ""), OrderDetail.class);
        ReflectionTestUtils.setField(service, "baseMapper", orderMapper);
        lenient().when(orderMapper.updateById(any())).thenReturn(1);
        lenient().when(orderMapper.update(any(), any())).thenReturn(1);
        lenient().when(orderDetailService.getBaseMapper()).thenReturn(orderDetailMapper);
        lenient().when(orderDetailMapper.selectList(any())).thenReturn(Collections.emptyList());
        lenient().when(orderDetailService.listByOrderId(anyLong())).thenReturn(Collections.emptyList());
    }

    private Order unpaidOrder() {
        Order order = new Order();
        order.setId(ORDER_ID);
        order.setCode(ORDER_SN);
        order.setType(OrderType.PRODUCT.getValue());
        order.setState(OrderState.NOT_PAY.getValue());
        order.setPayType(OrderPayType.WECHAT.getValue());
        order.setPayAmount(PAY_AMOUNT);
        order.setTotalAmount(PAY_AMOUNT);
        order.setIntegrationAmount(BigDecimal.ZERO);
        order.setAppointmentState(AppointmentState.WAITING.getValue());
        order.setMerOrdId(PREV_MER_ORD_ID);
        return order;
    }

    private void stubOrder(Order order) {
        when(orderMapper.selectById(ORDER_ID)).thenReturn(order);
        when(orderMapper.selectOne(any(), anyBoolean())).thenReturn(order);
        lenient().when(orderMapper.selectList(any())).thenReturn(Collections.singletonList(order));
    }

    private Map<String, Object> queryResp(String transStat, String hfSeqId) {
        Map<String, Object> resp = new HashMap<>();
        resp.put("trans_stat", transStat);
        resp.put("trans_amt", "555.00");
        if (hfSeqId != null) {
            resp.put("org_hf_seq_id", hfSeqId);
        }
        return resp;
    }

    @Test
    @DisplayName("上一笔汇付已收款：先补结算并入账，返回 true")
    void settlesPreviousPaidAttempt() {
        Order order = unpaidOrder();
        stubOrder(order);
        when(douGongPayClient.queryTransStat(any(Order.class), eq(PREV_MER_ORD_ID), anyString()))
                .thenReturn(queryResp("S", PREV_HF_SEQ));

        boolean settled = service.settlePreviousPayAttempt(order);

        assertTrue(settled);
        assertEquals(OrderState.PAID_NOT_COMMENT.getValue(), order.getState());
        assertEquals(PREV_HF_SEQ, order.getHfSeqId());
        assertEquals(PREV_MER_ORD_ID, order.getMerOrdId());
    }

    @Test
    @DisplayName("上一笔仍未支付（P）：不拦截新支付，返回 false")
    void doesNotBlockWhenPreviousUnpaid() {
        Order order = unpaidOrder();
        stubOrder(order);
        when(douGongPayClient.queryTransStat(any(Order.class), eq(PREV_MER_ORD_ID), anyString()))
                .thenReturn(queryResp("P", null));

        boolean settled = service.settlePreviousPayAttempt(order);

        assertFalse(settled);
        assertEquals(OrderState.NOT_PAY.getValue(), order.getState());
    }

    @Test
    @DisplayName("已退款回到未付款的轮回单：按旧单号查到的是已退交易，不重复入账")
    void refundedRoundOrderNotSettled() {
        Order order = unpaidOrder();
        order.setPayTime(LocalDateTime.of(2026, 12, 27, 16, 50, 0));
        order.setHasRefundAmount(PAY_AMOUNT);
        stubOrder(order);

        boolean settled = service.settlePreviousPayAttempt(order);

        assertFalse(settled);
        verify(douGongPayClient, never()).queryTransStat(any(Order.class), anyString(), anyString());
        assertEquals(OrderState.NOT_PAY.getValue(), order.getState());
    }

    @Test
    @DisplayName("没有带随机码的上一笔单号：不查单，返回 false")
    void noPreviousAttemptSkipsQuery() {
        Order order = unpaidOrder();
        order.setMerOrdId("S202612270057864");
        stubOrder(order);

        boolean settled = service.settlePreviousPayAttempt(order);

        assertFalse(settled);
        verify(douGongPayClient, never()).queryTransStat(any(Order.class), anyString(), anyString());
    }
}
