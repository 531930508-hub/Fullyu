package com.macro.mall.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Getter;
import lombok.Setter;

/**
 * 联合权益本地券发放明细：记录每张已发客户券，重试按条数幂等，退款按明细撤销。
 */
@Getter
@Setter
@TableName("s_joint_benefit_coupon")
public class JointBenefitCoupon extends BaseEntity {

    private String orderSn;
    private Long customerId;
    private Long customerCouponId;
    private Long couponId;
}