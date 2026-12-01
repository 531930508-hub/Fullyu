package com.macro.mall.incentive.dto;

import lombok.Data;

import java.math.BigDecimal;

/**
 * 全部门店视图下每店一行的目标达成进度，店长奖励按当前实际值预演。
 */
@Data
public class ShopTargetProgress {

    private Long shopId;

    private String shopName;

    private Long managerMassagistId;

    private String managerName;

    /** 0=业绩目标（整店实收），1=复购目标（当月复购金额）。 */
    private Integer metricType;

    /** 生效的目标月份；早于看板月份说明沿用了之前最近一次设置。 */
    private String targetMonth;

    private BigDecimal targetRevenue = BigDecimal.ZERO;

    /** 按指标取整店实收或当月复购金额。 */
    private BigDecimal actualRevenue = BigDecimal.ZERO;

    private BigDecimal achievementRate = BigDecimal.ZERO;

    /** 距目标还差多少；已达成时为 0。 */
    private BigDecimal gap = BigDecimal.ZERO;

    private BigDecimal commissionRate = BigDecimal.ZERO;

    private Boolean achieved = false;

    /** 当前应发店长奖励：未达成时为 0。 */
    private BigDecimal amount = BigDecimal.ZERO;

    /** 达成后按全部实际值 × 提点可发的奖励，用于显示“还差多少能拿多少”。 */
    private BigDecimal potentialAmount = BigDecimal.ZERO;
}