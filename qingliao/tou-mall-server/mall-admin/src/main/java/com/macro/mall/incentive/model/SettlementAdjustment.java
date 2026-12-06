package com.macro.mall.incentive.model;

import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 结算单里的人工调整明细。金额保留录入时的正数，signedAmount 用于直接核对汇总。
 */
@Data
public class SettlementAdjustment {

    private Long id;

    /** 0 减少、1 增加。 */
    private Integer type;

    private BigDecimal amount;

    private BigDecimal signedAmount;

    private String title;

    private String content;

    private String operatorName;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    private LocalDateTime createTime;
}