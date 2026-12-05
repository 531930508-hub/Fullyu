package com.macro.mall.incentive.dto;

import lombok.Data;

import java.math.BigDecimal;

/**
 * 新增薪资调整。门店以疗愈师档案为准，请求里的 shopId 只用于前端回显校验。
 */
@Data
public class IncentiveAdjustmentSaveRequest {

    private String monthCode;

    private Long shopId;

    private Long massagistId;

    private Integer type;

    private BigDecimal amount;

    private String title;

    private String content;
}