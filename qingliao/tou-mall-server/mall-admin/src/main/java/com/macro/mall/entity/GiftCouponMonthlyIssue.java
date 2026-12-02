package com.macro.mall.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.annotations.ApiModel;
import io.swagger.annotations.ApiModelProperty;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * 月度自动赠券发放记录（phone + period 唯一，防重复发放）
 *
 * @author fullyu
 * @date 2026/12/02
 */
@Getter
@Setter
@TableName("s_gift_coupon_monthly_issue")
@ApiModel(value = "GiftCouponMonthlyIssue对象", description = "月度自动赠券发放记录")
public class GiftCouponMonthlyIssue extends BaseEntity {

    @ApiModelProperty("规则ID")
    private Long ruleId;

    @ApiModelProperty("客户手机号")
    private String phone;

    @ApiModelProperty("发放月份 yyyy-MM")
    private String period;

    @ApiModelProperty("客户ID")
    private Long customerId;

    @ApiModelProperty("发放张数")
    private Integer couponNumber;

    @ApiModelProperty("单券价值（元）")
    private BigDecimal couponAmount;

    @JsonFormat(pattern = "yyyy-MM-dd")
    @ApiModelProperty("有效期起（当月1日）")
    private LocalDate startTime;

    @JsonFormat(pattern = "yyyy-MM-dd")
    @ApiModelProperty("有效期止（当月月末）")
    private LocalDate endTime;

    @ApiModelProperty("1成功 0失败")
    private Integer state;

    @ApiModelProperty("尝试次数")
    private Integer attempts;

    @ApiModelProperty("失败原因")
    private String errorMessage;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @TableField(value = "update_time", fill = FieldFill.UPDATE)
    @ApiModelProperty(hidden = true)
    private LocalDateTime updateTime;

}