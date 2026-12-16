package com.macro.mall.service.job;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.macro.mall.entity.Order;
import com.macro.mall.enums.OrderState;
import com.macro.mall.enums.RefundState;
import com.macro.mall.service.OrderService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 退款结果对账：退款请求不带 notify_url，事件通知又不可验签，
 * 通知整体丢失时订单会永远停在「退款中」。定时把渠道已受理的退款
 * 主动查单收口，状态仍以汇付查单结果为准。
 *
 * @author zkl
 */
@Component
@Slf4j
public class RefundReconcileScheduled {
    @Autowired
    OrderService orderService;

    @Scheduled(cron = "0 0/3 * * * ?", zone = "Asia/Shanghai")
    public void reconcile() {
        // 测试环境没有支付证书，发起不了退款，自然也没有需要收口的退款单
        if (Boolean.parseBoolean(System.getProperty("fullyu.test-mode", "false"))) {
            return;
        }
        List<Order> orders = orderService.list(new LambdaQueryWrapper<Order>()
                .eq(Order::getState, OrderState.REFUNDING.getValue())
                .eq(Order::getRefundState, RefundState.DOING.getValue())
                .isNotNull(Order::getRefundHfSeqId)
                .ge(Order::getPayTime, LocalDateTime.now().minusDays(3))
                .orderByDesc(Order::getId)
                .last("limit 50"));
        if (orders.isEmpty()) {
            return;
        }
        for (Order order : orders) {
            try {
                orderService.settleRefundByQuery(order, order.getRefundHfSeqId());
            } catch (Exception e) {
                log.warn("退款对账查单失败 orderId={} reason={}", order.getId(), e.getMessage());
            }
        }
    }
}
