package com.macro.mall.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * 499 联合权益订单（轻疗单收银台）。
 *
 * <p>四项权益分散在 CRM / 在场 / 时叙，本表是购买与退款的唯一入口账本；
 * 各端发放状态见 {@link JointBenefitTask}，本地券明细见 {@link JointBenefitCoupon}。</p>
 */
@Getter
@Setter
@TableName("s_joint_benefit_order")
public class JointBenefitOrder extends BaseEntity {

    public static final String STATE_CREATED = "CREATED";
    public static final String STATE_PAID = "PAID";
    public static final String STATE_ACTIVE = "ACTIVE";
    public static final String STATE_PARTIAL_FAILED = "PARTIAL_FAILED";
    public static final String STATE_REFUNDED = "REFUNDED";

    private String orderSn;
    private Long customerId;
    private String phone;
    private String unionId;
    private BigDecimal amount;
    private Integer paidCents;
    private String state;
    private String merOrdId;
    private String hfSeqId;
    private String partyOrderId;
    private String outTransId;
    private Integer payType;
    private String payChannel;
    private LocalDateTime payTime;
    private String quoteId;
    private String crmCardId;
    private LocalDate crmValidUntil;
    private String refundHfSeqId;
    private Integer refundCents;
    private LocalDateTime refundTime;
    private String refundReason;
    private Long refundOperator;
    private String payError;

    @TableField(value = "update_time", fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
}