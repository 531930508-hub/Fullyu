package com.macro.mall.service;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.macro.mall.entity.Order;
import com.macro.mall.entity.OrderDetail;
import com.macro.mall.enums.AppointmentState;
import com.macro.mall.enums.OrderPayType;
import com.macro.mall.enums.OrderState;
import com.macro.mall.enums.OrderType;
import com.macro.mall.enums.RefundState;
import com.macro.mall.enums.RefundType;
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
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 仅退款后订单回到未付款，订单上仍留着上一笔支付流水：
 * 旧交易的通知重放、查单补结算都不能再次入账；真正新发起的支付仍要能正常补结算。
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class OrderPaymentReplayTest {

    private static final long ORDER_ID = 9201L;
    private static final String ORDER_SN = "T202612250057558";
    private static final String NEW_MER_ORD_ID = "T202612250057558A999";
    private static final String OLD_MER_ORD_ID = "T202612250057558A665";
    private static final String OLD_HF_SEQ = "002900HS12A261225172702P8000a4f25ed00000";
    private static final String OLD_OUT_TRANS = "4500000646202612252350989828";
    private static final String NEW_HF_SEQ = "002900HS12A261225190000P8000a4f25ed00001";
    private static final BigDecimal PAY_AMOUNT = new BigDecimal("299.00");
    private static final LocalDateTime OLD_PAY_TIME = LocalDateTime.of(2026, 12, 25, 17, 27, 8);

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

    private Order refundedOrder() {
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
        order.setPayTime(OLD_PAY_TIME);
        order.setHfSeqId(OLD_HF_SEQ);
        order.setOutTransId(OLD_OUT_TRANS);
        order.setRefundState(RefundState.SUCCESS.getValue());
        order.setHasRefundAmount(PAY_AMOUNT);
        order.setRefundHfSeqId("003100HS12A261225173042P8800a4f242900000");
        order.setMerOrdId(OLD_MER_ORD_ID);
        return order;
    }

    private void stubOrder(Order order) {
        when(orderMapper.selectById(ORDER_ID)).thenReturn(order);
        when(orderMapper.selectOne(any(), anyBoolean())).thenReturn(order);
        lenient().when(orderMapper.selectList(any())).thenReturn(Collections.singletonList(order));
    }

    private Map<String, Object> queryResp(String hfSeqId, String outTransId) {
        Map<String, Object> resp = new HashMap<>();
        resp.put("trans_stat", "S");
        resp.put("trans_amt", "299.00");
        resp.put("org_hf_seq_id", hfSeqId);
        resp.put("out_trans_id", outTransId);
        return resp;
    }

    @Test
    @DisplayName("仅退款后查单仍是上一笔交易：对账补结算不得把订单重新打回已付款")
    void reconcileIgnoresPreviousSettledTransaction() {
        Order order = refundedOrder();
        stubOrder(order);
        when(douGongPayClient.queryTransStat(any(Order.class), eq(OLD_MER_ORD_ID), anyString()))
                .thenReturn(queryResp(OLD_HF_SEQ, OLD_OUT_TRANS));

        boolean settled = service.reconcilePendingPay(order);

        assertFalse(settled, "旧交易不能再算作补结算成功");
        assertEquals(OrderState.NOT_PAY.getValue(), order.getState(), "订单应保持未付款");
        assertEquals(RefundState.SUCCESS.getValue(), order.getRefundState(), "上一轮退款痕迹不能被清掉");
        assertEquals(0, PAY_AMOUNT.compareTo(order.getHasRefundAmount()));
        verify(orderMapper, never()).update(any(), any());
    }

    @Test
    @DisplayName("仅退款后客户端查单问付没付：旧交易不能回成已付款")
    void checkPaidIgnoresPreviousSettledTransaction() {
        Order order = refundedOrder();
        stubOrder(order);
        when(douGongPayClient.queryTransStat(any(Order.class), eq(OLD_MER_ORD_ID), anyString()))
                .thenReturn(queryResp(OLD_HF_SEQ, OLD_OUT_TRANS));

        boolean paid = service.checkPaid(6683L, OLD_MER_ORD_ID);

        assertFalse(paid);
        assertEquals(OrderState.NOT_PAY.getValue(), order.getState());
        assertEquals(RefundState.SUCCESS.getValue(), order.getRefundState());
        verify(orderMapper, never()).update(any(), any());
    }

    @Test
    @DisplayName("旧交易通知重放：handlePaySuccess 直接忽略，不改状态也不清退款痕迹")
    void handlePaySuccessIgnoresPreviousSettledTransaction() {
        Order order = refundedOrder();
        stubOrder(order);
        order.setMerOrdId(OLD_MER_ORD_ID);
        Map<String, Object> dataMap = new HashMap<>();
        dataMap.put("mchOrderNo", OLD_MER_ORD_ID);
        dataMap.put("merOrdId", OLD_MER_ORD_ID);
        dataMap.put("amount", "29900");
        dataMap.put("hfSeqId", OLD_HF_SEQ);
        dataMap.put("outTransId", OLD_OUT_TRANS);
        dataMap.put("payType", OrderPayType.WECHAT.getValue());

        boolean settled = service.handlePaySuccess(dataMap);

        assertFalse(settled);
        assertEquals(OrderState.NOT_PAY.getValue(), order.getState());
        assertEquals(RefundState.SUCCESS.getValue(), order.getRefundState());
        assertEquals(0, PAY_AMOUNT.compareTo(order.getHasRefundAmount()));
        verify(orderMapper, never()).update(any(), any());
    }

    @Test
    @DisplayName("仅退款后真正重新付款：新交易查单确认后正常入账并清掉上一轮退款痕迹")
    void reconcileSettlesGenuineNewPayment() {
        Order order = refundedOrder();
        order.setMerOrdId(NEW_MER_ORD_ID);
        stubOrder(order);
        when(douGongPayClient.queryTransStat(any(Order.class), eq(NEW_MER_ORD_ID), anyString()))
                .thenReturn(queryResp(NEW_HF_SEQ, "4500000646202612252350989999"));

        boolean settled = service.reconcilePendingPay(order);

        assertTrue(settled, "新支付流水应正常补结算");
        assertEquals(OrderState.PAID_NOT_COMMENT.getValue(), order.getState());
        assertEquals(NEW_HF_SEQ, order.getHfSeqId());
        assertNotEquals(OLD_PAY_TIME, order.getPayTime());
        assertNull(order.getRefundState(), "重新付款后应清掉上一轮退款状态");
        assertEquals(0, BigDecimal.ZERO.compareTo(order.getHasRefundAmount()));
        verify(orderMapper, atLeastOnce()).update(any(), any());
    }

    @Test
    @DisplayName("仅退款后新支付直接回调：新流水正常入账")
    void handlePaySuccessSettlesGenuineNewPayment() {
        Order order = refundedOrder();
        stubOrder(order);
        Map<String, Object> dataMap = new HashMap<>();
        dataMap.put("mchOrderNo", NEW_MER_ORD_ID);
        dataMap.put("merOrdId", NEW_MER_ORD_ID);
        dataMap.put("amount", "29900");
        dataMap.put("hfSeqId", NEW_HF_SEQ);
        dataMap.put("outTransId", "4500000646202612252350989999");
        dataMap.put("payType", OrderPayType.WECHAT.getValue());

        boolean settled = service.handlePaySuccess(dataMap);

        assertTrue(settled);
        assertEquals(OrderState.PAID_NOT_COMMENT.getValue(), order.getState());
        assertEquals(NEW_HF_SEQ, order.getHfSeqId());
        assertNull(order.getRefundState());
        assertEquals(0, BigDecimal.ZERO.compareTo(order.getHasRefundAmount()));
    }
}
