package com.macro.mall.controller.open;

import com.macro.mall.common.exception.ApiException;
import com.macro.mall.common.service.RedisService;
import com.macro.mall.entity.Order;
import com.macro.mall.enums.OrderState;
import com.macro.mall.pay.PayChannel;
import com.macro.mall.pay.PayService;
import com.macro.mall.service.BrandCardPaymentService;
import com.macro.mall.service.GiftCardPaymentService;
import com.macro.mall.service.JointBenefitService;
import com.macro.mall.service.OrderService;
import com.macro.mall.service.PayGroupService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.mock.web.MockHttpServletResponse;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 收银台二维码生成：缓存按支付渠道分开写，且换码前先收口上一笔尝试；
 * 汇付通知按 trade_type 还原真实支付渠道。
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class DyPayControllerTest {

    private static final String ORDER_SN = "S202612270057864";
    private static final BigDecimal PAY_AMOUNT = new BigDecimal("555.00");
    private static final String WX_URL = "https://cityretreat.fullyu.cn/wxWapPay/wx.html?orderSn=S202612270057864A893";

    @Mock
    private OrderService orderService;
    @Mock
    private BrandCardPaymentService brandCardPaymentService;
    @Mock
    private PayService payService;
    @Mock
    private com.macro.mall.utils.RedisUtil redisUtil;
    @Mock
    private RedisService redisService;
    @Mock
    private PayGroupService payGroupService;
    @Mock
    private GiftCardPaymentService giftCardPaymentService;
    @Mock
    private JointBenefitService jointBenefitService;
    @Mock
    private com.macro.mall.pay.DouGongPayClient douGongPayClient;

    @InjectMocks
    private DyPayController controller;

    private Order order() {
        Order order = new Order();
        order.setId(57864L);
        order.setCode(ORDER_SN);
        order.setShopId(8L);
        order.setState(OrderState.NOT_PAY.getValue());
        order.setPayAmount(PAY_AMOUNT);
        order.setMerOrdId(ORDER_SN + "A301");
        order.setProductTitle("Full愈券包");
        return order;
    }

    @Test
    @DisplayName("wx_wap_scan 二维码缓存写到 wx_wap_scan 键，不覆盖 a_native")
    void wxWapScanCacheUsesOwnChannelKey() throws Exception {
        Order order = order();
        when(giftCardPaymentService.isPaymentSn(ORDER_SN)).thenReturn(false);
        when(orderService.getDougongWapPayOrder(ORDER_SN)).thenReturn(order);
        when(orderService.settlePreviousPayAttempt(order)).thenReturn(false);
        when(redisService.get(anyString())).thenReturn(null);
        Map<String, String> params = new HashMap<>();
        params.put("qrcode", WX_URL);
        when(payService.generatePay(any(Order.class), isNull(), anyString())).thenReturn(params);

        MockHttpServletResponse response = new MockHttpServletResponse();
        controller.genAliNativePay(ORDER_SN, PayChannel.WX_WAP_SCAN, response);

        verify(redisService).set(eq("wx_wap_scan:" + ORDER_SN + "+555.00"), eq(WX_URL), eq(3600L));
        verify(redisService, never()).set(eq("a_native:" + ORDER_SN + "+555.00"), any(), eq(3600L));
        assertTrue(response.getContentAsByteArray().length > 0);
    }

    @Test
    @DisplayName("上一笔支付查单确认成功：不再生成新码，直接提示已入账")
    void previousPaidAttemptBlocksNewQr() {
        Order order = order();
        when(giftCardPaymentService.isPaymentSn(ORDER_SN)).thenReturn(false);
        when(orderService.getDougongWapPayOrder(ORDER_SN)).thenReturn(order);
        when(orderService.settlePreviousPayAttempt(order)).thenReturn(true);

        MockHttpServletResponse response = new MockHttpServletResponse();
        ApiException ex = assertThrows(ApiException.class,
                () -> controller.genAliNativePay(ORDER_SN, PayChannel.A_NATIVE, response));

        assertEquals("上一笔支付已确认成功，订单已入账，请刷新查看", ex.getMessage());
        verify(payService, never()).generatePay(any(Order.class), any(), anyString());
    }

    @Test
    @DisplayName("汇付 trade_type 还原支付渠道：支付宝正扫不再记成微信扫码")
    void tradeTypeMapsToPayChannel() {
        assertEquals(PayChannel.A_NATIVE, DyPayController.payChannelForTradeType("A_NATIVE"));
        assertEquals(PayChannel.WX_MINI, DyPayController.payChannelForTradeType("T_MINIAPP"));
        assertEquals(PayChannel.WX_WAP_SCAN, DyPayController.payChannelForTradeType("T_JSAPI"));
        assertEquals(0, DyPayController.payTypeForTradeType("A_NATIVE"));
        assertEquals(1, DyPayController.payTypeForTradeType("T_MINIAPP"));
    }
}
