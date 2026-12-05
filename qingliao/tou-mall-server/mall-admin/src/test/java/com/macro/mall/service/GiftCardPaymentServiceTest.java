package com.macro.mall.service;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.GiftCard;
import com.macro.mall.entity.GiftCardPayment;
import com.macro.mall.entity.GiftCardPrepaidLog;
import com.macro.mall.entity.Order;
import com.macro.mall.enums.GiftCardStatus;
import com.macro.mall.mapper.GiftCardMapper;
import com.macro.mall.mapper.GiftCardPaymentMapper;
import com.macro.mall.pay.PayChannel;
import com.macro.mall.pay.PayService;
import com.macro.mall.utils.RedisUtil;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collections;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 礼品卡收款：创建防重、转账校验、回调结算与待核对分流。
 *
 * <p>全部 Mockito 模拟，不启动 Spring、不访问数据库与汇付。</p>
 */
class GiftCardPaymentServiceTest {

    private static final long CARD_ID = 11L;
    private static final long OPERATOR = 7L;
    private static final long PAYMENT_ID = 100L;
    private static final String ORDER_SN = "R202611301200001234";

    private GiftCardPaymentService service;
    private GiftCardPaymentMapper paymentMapper;
    private GiftCardMapper giftCardMapper;
    private GiftCardService giftCardService;
    private PayService payService;
    private MemberCardService memberCardService;
    private RedisUtil redisUtil;

    @BeforeEach
    void setUp() {
        initTableInfo(GiftCard.class);
        initTableInfo(GiftCardPayment.class);
        paymentMapper = mock(GiftCardPaymentMapper.class);
        giftCardMapper = mock(GiftCardMapper.class);
        giftCardService = mock(GiftCardService.class);
        payService = mock(PayService.class);
        memberCardService = mock(MemberCardService.class);
        redisUtil = mock(RedisUtil.class);
        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        when(txManager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));

        service = new GiftCardPaymentService();
        ReflectionTestUtils.setField(service, "paymentMapper", paymentMapper);
        ReflectionTestUtils.setField(service, "giftCardMapper", giftCardMapper);
        ReflectionTestUtils.setField(service, "giftCardService", giftCardService);
        ReflectionTestUtils.setField(service, "payService", payService);
        ReflectionTestUtils.setField(service, "memberCardService", memberCardService);
        ReflectionTestUtils.setField(service, "redisUtil", redisUtil);
        ReflectionTestUtils.setField(service, "transactionManager", txManager);

        when(memberCardService.isTestMode()).thenReturn(true);
        when(paymentMapper.insert(any())).thenAnswer(invocation -> {
            GiftCardPayment record = invocation.getArgument(0);
            record.setId(PAYMENT_ID);
            return 1;
        });
        when(paymentMapper.updateById(any())).thenReturn(1);
    }

    private static void initTableInfo(Class<?> type) {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(),
                "gift-card-payment-test"), type);
    }

    private GiftCard card(int status) {
        GiftCard card = new GiftCard();
        card.setId(CARD_ID);
        card.setCode("CARD0001");
        card.setShopId(8L);
        card.setActivityId(2L);
        card.setAmount(new BigDecimal("300.00"));
        card.setStatus(status);
        return card;
    }

    private GiftCardPayment payment(String state) {
        GiftCardPayment payment = new GiftCardPayment();
        payment.setId(PAYMENT_ID);
        payment.setOrderSn(ORDER_SN);
        payment.setGiftCardId(CARD_ID);
        payment.setCode("CARD0001");
        payment.setShopId(8L);
        payment.setMethod(GiftCardPayment.METHOD_ALIPAY);
        payment.setChannel(PayChannel.A_NATIVE);
        payment.setAmount(new BigDecimal("300.00"));
        payment.setState(state);
        payment.setOperator(OPERATOR);
        return payment;
    }

    private void stubSettle(GiftCardPayment payment, GiftCard card, long otherPaid) {
        when(paymentMapper.selectForUpdateBySn(ORDER_SN)).thenReturn(payment);
        when(giftCardMapper.selectOne(any())).thenReturn(card);
        when(paymentMapper.selectCount(any())).thenReturn(otherPaid);
    }

    // ==================== 创建 ====================

    /** 测试模式下不调汇付，收款单保持 PENDING 并回传 testMode。 */
    @Test
    void createQrInTestModeLeavesPendingWithoutCallingPay() {
        when(giftCardService.lockById(CARD_ID)).thenReturn(card(GiftCardStatus.TO_BE_DISTRIBUTED.getValue()));
        when(paymentMapper.selectCount(any())).thenReturn(0L);
        when(paymentMapper.selectOne(any())).thenReturn(null);

        Map<String, Object> view = service.createQrPayment(CARD_ID, "ALIPAY", new BigDecimal("300"), OPERATOR);

        assertEquals(GiftCardPayment.STATE_PENDING, view.get("state"));
        assertEquals(Boolean.TRUE, view.get("testMode"));
        assertTrue(String.valueOf(view.get("orderSn")).startsWith("R"));
        verify(payService, never()).generatePay(any(), any(), any());
    }

    /** 已失效的卡不允许收款。 */
    @Test
    void createRejectedWhenCardExpired() {
        when(giftCardService.lockById(CARD_ID)).thenReturn(card(GiftCardStatus.EXPIRED.getValue()));
        when(paymentMapper.selectCount(any())).thenReturn(0L);
        when(paymentMapper.selectOne(any())).thenReturn(null);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.createQrPayment(CARD_ID, "ALIPAY", new BigDecimal("300"), OPERATOR));
        assertTrue(ex.getMessage().contains("已失效"));
    }

    /** 已收过款的卡不能重复收款。 */
    @Test
    void createRejectedWhenAlreadyPaid() {
        when(giftCardService.lockById(CARD_ID)).thenReturn(card(GiftCardStatus.TO_BE_RECEIVED.getValue()));
        when(paymentMapper.selectCount(any())).thenReturn(1L);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.createQrPayment(CARD_ID, "ALIPAY", new BigDecimal("300"), OPERATOR));
        assertTrue(ex.getMessage().contains("已收款"));
    }

    /** 重复点击「收款」复用同一张 PENDING 单，不新建。 */
    @Test
    void createResumesExistingPending() {
        when(giftCardService.lockById(CARD_ID)).thenReturn(card(GiftCardStatus.TO_BE_DISTRIBUTED.getValue()));
        when(paymentMapper.selectCount(any())).thenReturn(0L);
        when(paymentMapper.selectOne(any())).thenReturn(null, payment(GiftCardPayment.STATE_PENDING));

        Map<String, Object> view = service.createQrPayment(CARD_ID, "ALIPAY", new BigDecimal("300"), OPERATOR);

        assertEquals(ORDER_SN, view.get("orderSn"));
        assertEquals(Boolean.TRUE, view.get("resumed"));
        verify(paymentMapper, never()).insert(any());
    }

    /** 实际出码与微信落地页支付也只使用总公司商户，不继承礼品卡门店。 */
    @Test
    void syntheticPayOrdersUseHeadOfficeMerchantRoute() {
        when(paymentMapper.selectOne(any())).thenReturn(payment(GiftCardPayment.STATE_PENDING));

        Order qrOrder = service.buildQrPayOrder(ORDER_SN, PayChannel.A_NATIVE);
        Order wxOrder = service.buildWxPayOrder(ORDER_SN);

        assertNull(qrOrder.getShopId());
        assertNull(wxOrder.getShopId());
    }

    /** 金额必须大于 0 且最多两位小数。 */
    @Test
    void createRejectsBadAmount() {
        assertThrows(BusinessException.class,
                () -> service.createQrPayment(CARD_ID, "ALIPAY", BigDecimal.ZERO, OPERATOR));
        assertThrows(BusinessException.class,
                () -> service.createQrPayment(CARD_ID, "ALIPAY", new BigDecimal("1.234"), OPERATOR));
    }

    // ==================== 银行转账 ====================

    /** 转账登记成功：直接 PAID，待发放卡自动发放并记台账。 */
    @Test
    void bankConfirmMarksPaidAndDistributes() {
        GiftCard card = card(GiftCardStatus.TO_BE_DISTRIBUTED.getValue());
        when(giftCardService.lockById(CARD_ID)).thenReturn(card);
        when(paymentMapper.selectCount(any())).thenReturn(0L);
        when(paymentMapper.selectOne(any())).thenReturn(null);

        Map<String, Object> view = service.bankConfirm(CARD_ID, new BigDecimal("300"),
                "2026-11-29", "1号收到", OPERATOR);

        assertEquals(GiftCardPayment.STATE_PAID, view.get("state"));
        assertEquals("2026-11-29", view.get("receivedDate"));
        assertEquals(GiftCardStatus.TO_BE_RECEIVED.getValue(), card.getStatus());
        verify(giftCardService).recordPrepaid(anyList(), eq(GiftCardPrepaidLog.DISTRIBUTE), eq(OPERATOR));
    }

    /** 已发放的卡补记收款：只记资金，不改卡状态、不记台账。 */
    @Test
    void bankConfirmOnDistributedCardOnlyRecordsMoney() {
        GiftCard card = card(GiftCardStatus.TO_BE_RECEIVED.getValue());
        when(giftCardService.lockById(CARD_ID)).thenReturn(card);
        when(paymentMapper.selectCount(any())).thenReturn(0L);
        when(paymentMapper.selectOne(any())).thenReturn(null);

        service.bankConfirm(CARD_ID, new BigDecimal("300"), "2026-11-29", null, OPERATOR);

        assertEquals(GiftCardStatus.TO_BE_RECEIVED.getValue(), card.getStatus());
        verify(giftCardService, never()).recordPrepaid(anyList(), anyString(), any());
    }

    /** 收款日期不能晚于今天。 */
    @Test
    void bankConfirmRejectsFutureDate() {
        String tomorrow = LocalDate.now().plusDays(1).toString();
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.bankConfirm(CARD_ID, new BigDecimal("300"), tomorrow, null, OPERATOR));
        assertTrue(ex.getMessage().contains("不能晚于今天"));
    }

    /** 有未完成的收款码时不允许直接登记转账。 */
    @Test
    void bankConfirmRejectedWhenPendingQrExists() {
        when(giftCardService.lockById(CARD_ID)).thenReturn(card(GiftCardStatus.TO_BE_DISTRIBUTED.getValue()));
        when(paymentMapper.selectCount(any())).thenReturn(0L);
        when(paymentMapper.selectOne(any())).thenReturn(null, payment(GiftCardPayment.STATE_PENDING));

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.bankConfirm(CARD_ID, new BigDecimal("300"), LocalDate.now().toString(), null, OPERATOR));
        assertTrue(ex.getMessage().contains("未完成"));
    }

    // ==================== 汇付回调 ====================

    /** 回调成功：金额一致 → PAID、待发放卡转待领取、记台账、写轮询标记。 */
    @Test
    void callbackSettlesAndDistributes() {
        GiftCardPayment payment = payment(GiftCardPayment.STATE_PENDING);
        GiftCard card = card(GiftCardStatus.TO_BE_DISTRIBUTED.getValue());
        stubSettle(payment, card, 0L);

        service.handlePayCallback(ORDER_SN + "A123", new BigDecimal("300.00"), "HF1", "P1", "O1",
                PayChannel.A_NATIVE);

        assertEquals(GiftCardPayment.STATE_PAID, payment.getState());
        assertEquals("HF1", payment.getHfSeqId());
        assertEquals(LocalDate.now(), payment.getReceivedDate());
        assertEquals(GiftCardStatus.TO_BE_RECEIVED.getValue(), card.getStatus());
        verify(giftCardService).recordPrepaid(anyList(), eq(GiftCardPrepaidLog.DISTRIBUTE), eq(OPERATOR));
        verify(redisUtil).setStringDay(eq("orderPayed:" + ORDER_SN), eq(ORDER_SN), eq(1));
    }

    /** 已发放的卡收到款：结算成功但不改卡状态。 */
    @Test
    void callbackOnDistributedCardOnlyRecordsMoney() {
        GiftCardPayment payment = payment(GiftCardPayment.STATE_PENDING);
        GiftCard card = card(GiftCardStatus.TO_BE_RECEIVED.getValue());
        stubSettle(payment, card, 0L);

        service.handlePayCallback(ORDER_SN, new BigDecimal("300.00"), "HF1", "P1", "O1",
                PayChannel.A_NATIVE);

        assertEquals(GiftCardPayment.STATE_PAID, payment.getState());
        assertEquals(GiftCardStatus.TO_BE_RECEIVED.getValue(), card.getStatus());
        verify(giftCardService, never()).recordPrepaid(anyList(), anyString(), any());
    }

    /** 金额不一致 → 待核对，不自动发卡。 */
    @Test
    void callbackAmountMismatchMarksReview() {
        GiftCardPayment payment = payment(GiftCardPayment.STATE_PENDING);
        when(paymentMapper.selectForUpdateBySn(ORDER_SN)).thenReturn(payment);

        service.handlePayCallback(ORDER_SN, new BigDecimal("299.00"), "HF1", "P1", "O1",
                PayChannel.A_NATIVE);

        assertEquals(GiftCardPayment.STATE_REVIEW, payment.getState());
        assertTrue(payment.getPayError().contains("不一致"));
        verify(giftCardService, never()).recordPrepaid(anyList(), anyString(), any());
    }

    /** 卡已失效 → 待核对，款项需人工退款处理。 */
    @Test
    void callbackOnExpiredCardMarksReview() {
        GiftCardPayment payment = payment(GiftCardPayment.STATE_PENDING);
        stubSettle(payment, card(GiftCardStatus.EXPIRED.getValue()), 0L);

        service.handlePayCallback(ORDER_SN, new BigDecimal("300.00"), "HF1", "P1", "O1",
                PayChannel.A_NATIVE);

        assertEquals(GiftCardPayment.STATE_REVIEW, payment.getState());
        assertTrue(payment.getPayError().contains("失效"));
    }

    /** 同卡已有另一笔 PAID → 重复支付转待核对。 */
    @Test
    void callbackDuplicatePaidMarksReview() {
        GiftCardPayment payment = payment(GiftCardPayment.STATE_PENDING);
        stubSettle(payment, card(GiftCardStatus.TO_BE_DISTRIBUTED.getValue()), 1L);

        service.handlePayCallback(ORDER_SN, new BigDecimal("300.00"), "HF1", "P1", "O1",
                PayChannel.A_NATIVE);

        assertEquals(GiftCardPayment.STATE_REVIEW, payment.getState());
        assertTrue(payment.getPayError().contains("重复支付"));
    }

    /** 重复回调幂等：已 PAID 不再更新。 */
    @Test
    void callbackIsIdempotent() {
        GiftCardPayment payment = payment(GiftCardPayment.STATE_PAID);
        payment.setHfSeqId("HF1");
        when(paymentMapper.selectForUpdateBySn(ORDER_SN)).thenReturn(payment);

        service.handlePayCallback(ORDER_SN, new BigDecimal("300.00"), "HF1", "P1", "O1",
                PayChannel.A_NATIVE);

        verify(paymentMapper, never()).updateById(any());
        verify(giftCardService, never()).recordPrepaid(anyList(), anyString(), any());
    }

    // ==================== 取消 / 作废 / 单号 ====================

    @Test
    void cancelRejectsPaidButCancelsPending() {
        GiftCardPayment paid = payment(GiftCardPayment.STATE_PAID);
        when(paymentMapper.selectForUpdateBySn(ORDER_SN)).thenReturn(paid);
        assertThrows(BusinessException.class, () -> service.cancel(ORDER_SN, OPERATOR));

        GiftCardPayment pending = payment(GiftCardPayment.STATE_PENDING);
        when(paymentMapper.selectForUpdateBySn(ORDER_SN)).thenReturn(pending);
        service.cancel(ORDER_SN, OPERATOR);
        assertEquals(GiftCardPayment.STATE_CANCELED, pending.getState());
    }

    @Test
    void voidReviewOnlyWorksOnReview() {
        GiftCardPayment review = payment(GiftCardPayment.STATE_REVIEW);
        when(paymentMapper.selectForUpdateById(PAYMENT_ID)).thenReturn(review);
        service.voidReview(PAYMENT_ID, "已线下退款", OPERATOR);
        assertEquals(GiftCardPayment.STATE_CANCELED, review.getState());
        assertTrue(review.getRemark().startsWith("作废："));

        GiftCardPayment paid = payment(GiftCardPayment.STATE_PAID);
        when(paymentMapper.selectForUpdateById(PAYMENT_ID)).thenReturn(paid);
        assertThrows(BusinessException.class, () -> service.voidReview(PAYMENT_ID, "误操作", OPERATOR));
    }

    @Test
    void paymentSnRoutingOnlyAcceptsExistingR() {
        assertFalse(service.isPaymentSn("S202611300001"));
        when(paymentMapper.selectCount(any())).thenReturn(1L);
        assertTrue(service.isPaymentSn(ORDER_SN + "A777"));
        assertEquals(ORDER_SN, GiftCardPaymentService.baseOrderSn(ORDER_SN + "A777"));
    }

    /** 测试模式关闭时走汇付出码，保存带 A 后缀的 merOrdId。 */
    @Test
    void createQrCallsPayWhenNotTestMode() {
        when(memberCardService.isTestMode()).thenReturn(false);
        when(giftCardService.lockById(CARD_ID)).thenReturn(card(GiftCardStatus.TO_BE_DISTRIBUTED.getValue()));
        when(paymentMapper.selectCount(any())).thenReturn(0L);
        when(paymentMapper.selectOne(any())).thenReturn(null);
        when(payService.generatePay(any(), any(), anyString())).thenReturn(
                Collections.singletonMap("orderSn", "R202611301200001234A123"));

        Map<String, Object> view = service.createQrPayment(CARD_ID, "WECHAT", new BigDecimal("300"), OPERATOR);

        assertTrue(String.valueOf(view.get("orderSn")).startsWith("R"));
        ArgumentCaptor<Order> payOrderCaptor = ArgumentCaptor.forClass(Order.class);
        verify(payService).generatePay(payOrderCaptor.capture(), any(), anyString());
        assertNull(payOrderCaptor.getValue().getShopId());
        ArgumentCaptor<GiftCardPayment> captor = ArgumentCaptor.forClass(GiftCardPayment.class);
        verify(paymentMapper).updateById(captor.capture());
        GiftCardPayment saved = captor.getValue();
        assertEquals("R202611301200001234A123", saved.getMerOrdId());
        assertNotNull(saved.getOperator());
        assertEquals(GiftCardPayment.METHOD_WECHAT, saved.getMethod());
    }
}
