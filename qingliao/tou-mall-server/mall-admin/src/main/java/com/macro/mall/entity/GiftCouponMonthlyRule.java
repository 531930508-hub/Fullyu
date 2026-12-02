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
import java.time.LocalDateTime;

/**
 * 月度自动赠券规则（免审批，每月 1 号直发）
 *
 * @author fullyu
 * @date 2026/12/02
 */
@Getter
@Setter
@TableName("s_gift_coupon_monthly_rule")
@ApiModel(value = "GiftCouponMonthlyRule对象", description = "月度自动赠券规则")
public class GiftCouponMonthlyRule extends BaseEntity {

    @ApiModelProperty("客户手机号")
    private String phone;

    @ApiModelProperty("每月发放张数")
    private Integer couponNumber;

    @ApiModelProperty("券模板ID（固定送券模板）")
    private Long couponId;

    @ApiModelProperty("单券价值（元）")
    private BigDecimal couponAmount;

    @ApiModelProperty("1启用 0停用")
    private Integer enabled;

    @ApiModelProperty(hidden = true)
    private Long createUser;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @TableField(value = "update_time", fill = FieldFill.UPDATE)
    @ApiModelProperty(hidden = true)
    private LocalDateTime updateTime;

}