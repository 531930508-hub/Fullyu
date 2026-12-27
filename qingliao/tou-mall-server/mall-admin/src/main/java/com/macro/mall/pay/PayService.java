package com.macro.mall.pay;

import com.alibaba.fastjson.JSONObject;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.macro.mall.common.exception.ApiException;
import com.macro.mall.entity.Order;
import com.macro.mall.enums.OrderState;
import com.macro.mall.mapper.OrderMapper;
import com.macro.mall.utils.RedisUtil;
import lombok.extern.slf4j.Slf4j;
import me.chanjar.weixin.common.api.WxConsts;
import me.chanjar.weixin.common.bean.oauth2.WxOAuth2AccessToken;
import me.chanjar.weixin.common.bean.oauth2.WxOAuth2AccessToken;
import me.chanjar.weixin.common.error.WxErrorException;
import me.chanjar.weixin.common.service.WxOAuth2Service;
import me.chanjar.weixin.mp.api.WxMpService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Random;

/**
 * Created by oahnus on 2025/6/13
 *
 * @author oahnus
 */
@Slf4j
@Service
public class PayService {
    private static Random random = new Random();

    /*@Autowired
    private DouGongPayClient douGongPayClient;*/

    @Autowired
    private WxMpService wxMpService;
    @Autowired
    private RedisUtil redisUtil;
    @Autowired
    private OrderMapper orderMapper;

    /**
     * 发起支付
     *
     * @param order     订单
     * @param payOpenId 小程序openId
     * @return
     */
    public Map<String, String> generatePay(Order order, String payOpenId, String productName) {
        // 测试环境严禁发起真实支付，避免测试操作产生实际扣款
        if (Boolean.parseBoolean(System.getProperty("fullyu.test-mode", "false"))) {
            throw new ApiException("当前为测试环境，不发起真实支付");
        }
        // 证书初始化改的是 SDK 全局状态，「切商户 → 发请求」必须在同一把锁内完成，
        // 否则多门店并发时请求可能被别的线程切换后的证书签名（表现为偶发支付失败）
        synchronized (DouGongPayClient.MERCHANT_LOCK) {
            DouGongPayClient douGongPayClient=new DouGongPayClient();
            String PayCertsysId3="";
            try{
                //正式上线需要添加以前的订单使用之前的商户号-------------------------------------------------------luxin---------支付退款
                if(order.getShopId()!=null&&order.getShopId()==8){
                    douGongPayClient.doInit3();
                    PayCertsysId3=PayCert.sysId3;
                }
                else if(order.getShopId()!=null&&order.getShopId()==1){
                    douGongPayClient.doInit2();
                    PayCertsysId3=PayCert.sysId2;
                }else{
                    douGongPayClient.doInit1();
                    PayCertsysId3=PayCert.sysId1;
                }
            }catch (Exception e){
                log.error("支付初始化失败 orderId={} shopId={} reason={}", order.getId(), order.getShopId(), e.getMessage(), e);
                throw new ApiException("支付失败: 系统异常");
            }

            Integer payType = order.getPayType();
            String orderSn = order.getCode();
            BigDecimal payAmount = order.getPayAmount();

            if (payAmount.compareTo(BigDecimal.valueOf(0.01)) < 0) {
                throw new ApiException("支付失败: 支付金额不能低于0.01");
            }

            if (StringUtils.isEmpty(productName)) {
                productName = "Full愈券包";
            }

            orderSn = orderSn + "A" + String.format("%03d", random.nextInt(990) + 1);

            Map<String, Object> payParam = new HashMap<>();
            payParam.put("openId", payOpenId);

            try {
                System.out.println("PayAmount ==> " + payAmount);

                String payChannel = order.getPayChannel();
                if (StringUtils.isEmpty(payChannel)) {
                    payChannel = PayChannel.WX_MINI;
                }
                // 获取支付渠道
                Map<String, String> retMap = new HashMap<>();
                if (PayChannel.WX_MINI.equals(payChannel)) {
                    payParam.put("tradeType", DouGongPayClient.TradeType.T_MINIAPP);
                    retMap = douGongPayClient.createPayOrder(orderSn, payAmount, productName, productName, payParam,PayCertsysId3);
                } else if (PayChannel.A_NATIVE.equals(payChannel)) {
                    payParam.put("tradeType", DouGongPayClient.TradeType.A_NATIVE);
                    retMap = douGongPayClient.createPayOrder(orderSn, payAmount, productName, productName, payParam,PayCertsysId3);
                } else if (PayChannel.WX_WAP_SCAN.equals(payChannel)) {
                    payParam.put("tradeType", DouGongPayClient.TradeType.T_JSAPI);
                    retMap = douGongPayClient.genWxPayQrCode(orderSn);
                    retMap.put("retCode", "SUCCESS");
                } else if (PayChannel.WX_WAP_PAY.equals(payChannel)) {
                    payParam.put("tradeType", DouGongPayClient.TradeType.T_JSAPI);
                    retMap = douGongPayClient.createPayOrder(orderSn, payAmount, productName, productName, payParam,PayCertsysId3);
                } else {
                    throw new ApiException("未知支付方式");
                }
                if (Objects.equals(retMap.get("retCode"), "FAIL")) {
                    throw new ApiException("支付失败");
                }
                registerPayAttemptForChannel(order, orderSn, payChannel);
                retMap.put("orderId", String.valueOf(order.getId()));
                retMap.put("orderSn", orderSn);
                retMap.put("payChannel", payChannel);
                retMap.put("payType", String.valueOf(payType));
                return retMap;
            } catch (Exception e) {
                log.error("支付接口调用异常 orderSn={} channel={} amount={} e={}",
                        orderSn, order.getPayChannel(), order.getPayAmount(), e.getMessage(), e);
                throw new ApiException("支付失败: 支付平台异常");
            }
        }
    }

    /**
     * 仅对真正在汇付下过单的渠道登记尝试单号。
     * wx_wap_scan 只生成指向本地 wx.html 的码，汇付侧没有交易；
     * 若也登记，会覆盖上一笔真实汇付尝试的单号，对账任务就再也查不到那笔。
     */
    void registerPayAttemptForChannel(Order order, String merOrdId, String payChannel) {
        if (PayChannel.WX_WAP_SCAN.equals(payChannel)) {
            return;
        }
        registerPayAttempt(order, merOrdId);
    }

    /**
     * 登记支付尝试单号（带随机码的汇付商户订单号）。
     * 通知丢失、客户端也未轮询时，支付对账任务靠它主动查单收口；
     * 只登记商城订单（S/E/H/X），卡单与合并单走各自的结算链路。
     */
    private void registerPayAttempt(Order order, String merOrdId) {
        String code = order.getCode();
        if (code == null || !(code.startsWith("S") || code.startsWith("E")
                || code.startsWith("H") || code.startsWith("X"))) {
            return;
        }
        try {
            orderMapper.update(null, new LambdaUpdateWrapper<Order>()
                    .eq(Order::getId, order.getId())
                    .set(Order::getMerOrdId, merOrdId));
            order.setMerOrdId(merOrdId);
        } catch (Exception e) {
            log.warn("登记支付尝试单号失败 orderId={} merOrdId={} reason={}",
                    order.getId(), merOrdId, e.getMessage());
        }
    }

    /**
     * 发起退款
     *
     * @param order        订单
     * @param refundAmount 退款金额
     */
    public RefundPayResult refundPay(Order order, BigDecimal refundAmount) {
        // 测试环境严禁调用真实退款通道
        if (Boolean.parseBoolean(System.getProperty("fullyu.test-mode", "false"))) {
            throw new ApiException("当前为测试环境，不发起真实退款");
        }
        BigDecimal payAmount = order.getPayAmount();
        if (refundAmount == null) {
            throw new ApiException("退款金额不能为空");
        }
        if (refundAmount.compareTo(payAmount) > 0) {
            throw new ApiException("退款金额不能大于支付金额");
        }
        BigDecimal hasRefundAmount = order.getHasRefundAmount();
        if (hasRefundAmount == null) {
            hasRefundAmount = BigDecimal.ZERO;
        }
        if (refundAmount.add(hasRefundAmount).compareTo(payAmount) > 0) {
            throw new ApiException("已退款金额与待退款金额合计值不能大于支付金额");
        }

        Integer state = order.getState();
//        if (OrderState.REFUNDED.getValue().equals(state)) {
//            throw new ApiException("已退款订单不可退款");
//        }
        Integer errorRefund = -1;
        if (OrderState.REFUNDING.getValue().equals(state) && !errorRefund.equals(order.getRefundState())) {
            throw new ApiException("退款中订单不可重复操作退款");
        }

        String refundReqSeqId = buildRefundReqSeqId(order, refundAmount);
        // 与收款同一竞态：切证书与发退款请求必须原子
        synchronized (DouGongPayClient.MERCHANT_LOCK) {
            DouGongPayClient douGongPayClient = new DouGongPayClient();
            String PayCertsysId3 = "";
            try {
                //正式上线需要添加以前的订单使用之前的商户号-------------------------------------------------------luxin---------支付退款
                if (order.getShopId() != null && order.getShopId() == 8) {
                    douGongPayClient.doInit3();
                    PayCertsysId3 = PayCert.sysId3;
                } else if (order.getShopId() != null && order.getShopId() == 1) {
                    douGongPayClient.doInit2();
                    PayCertsysId3 = PayCert.sysId2;
                } else {
                    douGongPayClient.doInit1();
                    PayCertsysId3 = PayCert.sysId1;
                }
            } catch (Exception e) {
                log.error("退款初始化失败 orderId={} shopId={} reason={}", order.getId(), order.getShopId(), e.getMessage(), e);
                throw new ApiException("支付失败: 系统异常");
            }
            // 网关调用本身的异常由 client 落成 UNKNOWN；这里只透传结果，不再把未知吞成 null
            return douGongPayClient.refundPay(order, refundAmount, PayCertsysId3, refundReqSeqId);
        }
    }

    /**
     * 退款请求流水号：按「订单号 + 退款金额 + 本轮到账时间」确定性生成。
     *
     * <p>渠道按 req_seq_id 幂等，重试必须复用同一个号。用随机号/雪花号时，
     * 「请求已受理但本地没收到应答」的重试会变成第二笔退款。
     * 同单同金额重复发起会被渠道按重复交易拒绝——失败也比多退一次安全。</p>
     *
     * <p>带上 payTime 是因为「仅退款→重新收款→再退款」会回到未付款再被收一次，
     * 两轮退款金额可能一分不差，只靠订单号+金额会和上一轮的流水号撞车被渠道拒掉。
     * 同一轮到账时间内重试号不变，换了到账时间才会换号。</p>
     */
    public static String buildRefundReqSeqId(Order order, BigDecimal refundAmount) {
        String amount = refundAmount.setScale(2, java.math.RoundingMode.DOWN)
                .toPlainString().replace(".", "");
        LocalDateTime payTime = order.getPayTime();
        String round = payTime == null ? ""
                : "-" + payTime.format(DateTimeFormatter.ofPattern("yyyyMMddHHmmss"));
        return order.getCode() + "-R" + amount + round;
    }

    public JSONObject queryRefundState(Order order) {
        try {
            synchronized (DouGongPayClient.MERCHANT_LOCK) {
                DouGongPayClient douGongPayClient=new DouGongPayClient();
                try{
                    douGongPayClient.doInit();
                }catch (Exception e){
                    log.error("退款查单初始化失败 orderId={} reason={}", order.getId(), e.getMessage(), e);
                    throw new ApiException("支付失败: 系统异常");
                }

                return douGongPayClient.queryRefundState(order);
            }
        } catch (Exception e) {
            log.error("查询退款状态失败 orderId={}", order.getId(), e);
            throw new ApiException("查询退款状态失败");
        }
    }

    public boolean validRefundSign(Long orderId, String sign) {
        synchronized (DouGongPayClient.MERCHANT_LOCK) {
            DouGongPayClient douGongPayClient=new DouGongPayClient();
            try{
                douGongPayClient.doInit();
            }catch (Exception e){
                log.error("退款验签初始化失败 orderId={} reason={}", orderId, e.getMessage(), e);
                throw new ApiException("支付失败: 系统异常");
            }
            return douGongPayClient.validateRefundSign(orderId, sign);
        }
    }

    public String getWapOpenId(String code) {
        final WxMpService wxService = wxMpService;
        try {
            WxOAuth2Service oAuth2Service = wxService.getOAuth2Service();
            WxOAuth2AccessToken accessToken = oAuth2Service.getAccessToken(code);
            String openId = accessToken.getOpenId();
            System.out.println(openId);
            String unionId = accessToken.getUnionId();
            return openId;
        } catch (WxErrorException e) {
            e.printStackTrace();
            throw new ApiException("获取微信授权id失败");
        }
    }
}
