package com.macro.mall.incentive.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 激励中心结算调整列表项。
 */
@Data
public class IncentiveAdjustmentView {

    private Long id;

    private String monthCode;

    private Long shopId;

    private String shopName;

    private Long massagistId;

    private String massagistName;

    private Integer type;

    private BigDecimal amount;

    private BigDecimal signedAmount;

    private String title;

    private String content;

    private Long createUser;

    private String operatorName;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    private LocalDateTime createTime;
}