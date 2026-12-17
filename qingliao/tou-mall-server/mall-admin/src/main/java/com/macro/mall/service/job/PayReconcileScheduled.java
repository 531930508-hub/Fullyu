package com.macro.mall.service.job;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.macro.mall.entity.Order;
import com.macro.mall.enums.OrderState;
import com.macro.mall.service.OrderService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 支付结果对账：异步通知可能整体丢失（验签失败、报文异常、通道静默），
 * 客户端也没轮询时订单会停在未付款而客户已被扣款（2026-12-17 生产事故）。
 * 对近期发起过支付（下单时登记了带随机码单号）的未付款/超时/取消订单主动查单：
 * 未付款与超时单查实后补结算；取消单（客户取消后才完成支付）查实后自动原路退款。
 * 是否入账/退款仍以汇付查单结果为准。
 *
 * @author zkl
 */
@Component
@Slf4j
public class PayReconcileScheduled {
    /** 同一订单两次查单的最小间隔，避免每轮都重复查询汇付 */
    private static final long RECHECK_INTERVAL_MS = 10 * 60 * 1000L;
    private static final long PURGE_AFTER_MS = 26 * 60 * 60 * 1000L;

    @Autowired
    OrderService orderService;

    private final Map<Long, Long> lastCheckAt = new ConcurrentHashMap<>();

    @Scheduled(cron = "30 0/3 * * * ?", zone = "Asia/Shanghai")
    public void reconcile() {
        // 测试环境没有支付证书、发不起真实支付，也没有需要收口的支付单
        if (Boolean.parseBoolean(System.getProperty("fullyu.test-mode", "false"))) {
            return;
        }
        long now = System.currentTimeMillis();
        List<Order> orders = orderService.list(new LambdaQueryWrapper<Order>()
                .in(Order::getState, OrderState.NOT_PAY.getValue(), OrderState.TIMEOUT.getValue())
                .isNotNull(Order::getMerOrdId)
                .ge(Order::getCreateTime, LocalDateTime.now().minusHours(24))
                .orderByDesc(Order::getId)
                .last("limit 50"));
        for (Order order : orders) {
            if (!shouldCheck(order, now)) {
                continue;
            }
            try {
                if (orderService.reconcilePendingPay(order)) {
                    log.info("支付对账补结算成功 orderId={} merOrdId={}", order.getId(), order.getMerOrdId());
                }
            } catch (Exception e) {
                log.warn("支付对账查单失败 orderId={} reason={}", order.getId(), e.getMessage());
            }
        }
        List<Order> canceled = orderService.list(new LambdaQueryWrapper<Order>()
                .eq(Order::getState, OrderState.CANCELED.getValue())
                .isNotNull(Order::getMerOrdId)
                .ge(Order::getCreateTime, LocalDateTime.now().minusHours(24))
                .orderByDesc(Order::getId)
                .last("limit 50"));
        for (Order order : canceled) {
            if (!shouldCheck(order, now)) {
                continue;
            }
            try {
                if (orderService.reconcileCanceledPay(order)) {
                    log.warn("取消单到账自动退款已发起 orderId={} merOrdId={}", order.getId(), order.getMerOrdId());
                }
            } catch (Exception e) {
                log.warn("取消单到账核查失败 orderId={} reason={}", order.getId(), e.getMessage());
            }
        }
        if (lastCheckAt.size() > 500) {
            lastCheckAt.entrySet().removeIf(entry -> now - entry.getValue() > PURGE_AFTER_MS);
        }
    }

    private boolean shouldCheck(Order order, long now) {
        String merOrdId = order.getMerOrdId();
        if (merOrdId == null || !merOrdId.contains("A")) {
            return false;
        }
        Long last = lastCheckAt.get(order.getId());
        if (last != null && now - last < RECHECK_INTERVAL_MS) {
            return false;
        }
        lastCheckAt.put(order.getId(), now);
        return true;
    }
}