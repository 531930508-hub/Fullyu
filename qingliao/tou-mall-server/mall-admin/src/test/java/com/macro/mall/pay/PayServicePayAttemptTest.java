package com.macro.mall.pay;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.macro.mall.entity.Order;
import com.macro.mall.mapper.OrderMapper;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/**
 * 支付尝试单号登记只属于真正在汇付下过单的渠道；
 * 本地 wx.html 扫码不能覆盖上一笔真实汇付尝试的单号。
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PayServicePayAttemptTest {

    @Mock
    private OrderMapper orderMapper;

    private PayService payService;

    @BeforeEach
    void setUp() {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), ""), Order.class);
        payService = new PayService();
        ReflectionTestUtils.setField(payService, "orderMapper", orderMapper);
    }

    private Order mallOrder() {
        Order order = new Order();
        order.setId(57864L);
        order.setCode("S202612270057864");
        order.setMerOrdId("S202612270057864A301");
        return order;
    }

    @Test
    @DisplayName("本地 wx.html 扫码尝试不登记单号，不覆盖上一笔汇付尝试")
    void wxWapScanDoesNotOverwriteMerOrdId() {
        Order order = mallOrder();

        payService.registerPayAttemptForChannel(order, "S202612270057864A893", PayChannel.WX_WAP_SCAN);

        verify(orderMapper, never()).update(any(), any());
        assertEquals("S202612270057864A301", order.getMerOrdId());
    }

    @Test
    @DisplayName("支付宝正扫在汇付下过单，正常登记新尝试单号")
    void aNativeRegistersMerOrdId() {
        Order order = mallOrder();
        order.setMerOrdId(null);

        payService.registerPayAttemptForChannel(order, "S202612270057864A301", PayChannel.A_NATIVE);

        verify(orderMapper).update(any(), any());
        assertEquals("S202612270057864A301", order.getMerOrdId());
    }

    @Test
    @DisplayName("非商城单（R 开头）不登记，保持原逻辑")
    void nonMallOrderNotRegistered() {
        Order order = new Order();
        order.setId(1L);
        order.setCode("R202612270000001");

        payService.registerPayAttemptForChannel(order, "R202612270000001A001", PayChannel.WX_MINI);

        verify(orderMapper, never()).update(any(), any());
        assertNull(order.getMerOrdId());
    }
}
