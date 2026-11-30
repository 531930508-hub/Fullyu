package com.macro.mall.entity;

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
 * 礼品卡收款单：一张卡一单，二维码收款走汇付，银行转账人工登记。
 * 结算成功后若卡处于待发放，则自动发放并记预收台账；补记收款只记资金。
 */
@Getter
@Setter
@TableName("s_gift_card_payment")
@ApiModel(value = "GiftCardPayment对象", description = "礼品卡收款单")
public class GiftCardPayment extends BaseEntity {
    public static final String STATE_PENDING = "PENDING";
    public static final String STATE_PAID = "PAID";
    public static final String STATE_CANCELED = "CANCELED";
    public static final String STATE_REVIEW = "REVIEW";

    public static final String METHOD_ALIPAY = "ALIPAY";
    public static final String METHOD_WECHAT = "WECHAT";
    public static final String METHOD_BANK = "BANK";

    @ApiModelProperty("R 前缀收款单号")
    private String orderSn;

    @ApiModelProperty("礼品卡id")
    private Long giftCardId;

    @ApiModelProperty("礼品卡编码快照")
    private String code;

    @ApiModelProperty("门店id")
    private Long shopId;

    @ApiModelProperty("活动id")
    private Long activityId;

    @ApiModelProperty("收款方式：ALIPAY/WECHAT/BANK")
    private String method;

    @ApiModelProperty("实际支付渠道：a_native/wx_wap_scan/BANK")
    private String channel;

    @ApiModelProperty("本次应收金额")
    private BigDecimal amount;

    @ApiModelProperty("汇付出码返回单号（含 A 后缀）")
    private String merOrdId;

    @ApiModelProperty("汇付流水号")
    private String hfSeqId;

    @ApiModelProperty("渠道侧订单号")
    private String partyOrderId;

    @ApiModelProperty("渠道侧交易号")
    private String outTransId;

    @ApiModelProperty("状态：PENDING/PAID/CANCELED/REVIEW")
    private String state;

    @ApiModelProperty("收款日期：二维码=支付日；转账=选的到账日")
    @JsonFormat(pattern = "yyyy-MM-dd")
    private LocalDate receivedDate;

    @ApiModelProperty("结算/登记时间")
    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    private LocalDateTime payTime;

    @ApiModelProperty("转账备注/取消或作废原因")
    private String remark;

    @ApiModelProperty("待核对原因")
    private String payError;

    @ApiModelProperty("发起收款的后台账号")
    private Long operator;
}
