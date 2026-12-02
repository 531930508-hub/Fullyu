package com.macro.mall.service.job;

import com.macro.mall.service.GiftCouponMonthlyService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 月度自动赠券定时任务
 *
 * @author fullyu
 * @date 2026/12/02
 */
@Slf4j
@Component
public class GiftCouponMonthlyScheduled {

    @Autowired
    GiftCouponMonthlyService giftCouponMonthlyService;

    /**
     * 每小时 :05 检查一次：1 号 00:05 首次发放；
     * 服务器当机漏跑或单条失败，会在当月后续整点自动补发。
     */
    @Scheduled(cron = "0 5 * * * ?", zone = "Asia/Shanghai")
    public void monthlyGiftCouponScheduled() {
        try {
            giftCouponMonthlyService.issueCurrentMonth();
        } catch (Exception e) {
            log.error("月度赠券定时任务执行失败", e);
        }
    }
}