package com.macro.mall.controller.open;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.client.j2se.MatrixToImageConfig;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import com.macro.mall.common.api.CommonResult;
import com.macro.mall.common.exception.ApiException;
import com.macro.mall.common.service.RedisService;
import com.macro.mall.entity.Order;
import com.macro.mall.pay.DgPayNotifyParser;
import com.macro.mall.pay.DgPaySignUtils;
import com.macro.mall.pay.DouGongPayClient;
import com.macro.mall.pay.PayCert;
import com.macro.mall.pay.PayChannel;
import com.macro.mall.pay.PayService;
import com.macro.mall.service.BrandCardPaymentService;
import com.macro.mall.service.GiftCardPaymentService;
import com.macro.mall.service.JointBenefitService;
import com.macro.mall.service.OrderService;
import com.macro.mall.service.PayGroupService;
import com.macro.mall.utils.RedisUtil;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import javax.imageio.ImageIO;
import javax.servlet.ServletOutputStream;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.*;

/**
 * Created by oahnus on 2025/6/12
 *
 * @author oahnus
 */
@RestController
@RequestMapping("/admin/open/dgpay")
@Slf4j
public class DyPayController {
    @Autowired
    private OrderService orderService;
    @Autowired
    private BrandCardPaymentService brandCardPaymentService;
    @Autowired
    private PayService payService;
    @Autowired
    private RedisUtil redisUtil;
    @Autowired
    private RedisService redisService;
    @Autowired
    private PayGroupService payGroupService;
    @Autowired
    private GiftCardPaymentService giftCardPaymentService;
    @Autowired
    private JointBenefitService jointBenefitService;
    @Autowired
    private DouGongPayClient douGongPayClient;

    // 64x64 logo
    private static final String logoStr = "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";

    @RequestMapping("callback")
    public void handleRedirect(HttpServletRequest request, HttpServletResponse response) throws IOException {
        try {
            String msgBody = readRequestBody(request);
            String contentType = request.getContentType();
            boolean formNotify = contentType != null
                    && contentType.toLowerCase().contains("application/x-www-form-urlencoded");
            if (formNotify || (StringUtils.hasText(msgBody) && msgBody.trim().startsWith("resp_"))) {
                handleFormNotify(request, response, msgBody);
                return;
            }

            // 空的请求体（浏览器直接访问、汇付连通性探测）：无业务行为直接返回
            if (!StringUtils.hasText(msgBody)) {
                return;
            }

            String sign = request.getParameter("sign");
            log.info("dougong pay mall webhook sign: {}", sign);
            log.info("dougong pay mall webhook mgsBody: {}", msgBody);
            boolean isValid = DgPaySignUtils.verifySign(msgBody, PayCert.signSecret, sign);
            log.info("dougong pay mall webhook valid: {}", isValid);

            // 报文必须先可解析，不可解析则拒收
            JSONObject body;
            try {
                body = JSON.parseObject(msgBody);
            } catch (Exception e) {
                log.error("dougong pay webhook 报文非法 JSON，拒收", e);
                response.sendError(400);
                return;
            }
            if (body == null) {
                log.error("dougong pay webhook 报文为空对象，拒收");
                response.sendError(400);
                return;
            }

            String eventDefineNo = body.getString("event_define_no");
            String transStat = body.getString("trans_stat");
            log.info("dougong pay mall webhook transStat: {}", transStat);

            // 退款事件同样不可验签：只当触发信号，退款是否成功以退款查单为准。
            // 退款请求不带 notify_url，事件是唯一会主动到达的通知，
            // 漏掉它订单会一直停在「退款中」。
            if ("refund.standard".equals(eventDefineNo)) {
                if (!isValid) {
                    corroborateRefundByQuery(body);
                    return;
                }
                doHandleRefund(body);
                return;
            }

            // opps-webhook 通知不附带任何签名（2026-12-17 抓包确认）；
            // 支付事件未验签时通过主动查单核实，核实通过才允许结算
            if (!isValid) {
                if (!"S".equals(transStat) || !corroborateByQuery(body)) {
                    response.sendError(400);
                    return;
                }
            }

            if (!"S".equals(transStat)) {
                return;
            }

            String orderSn = body.getString("mer_ord_id");
            log.info("dougong pay mall webhook orderSn: {}", orderSn);

            boolean isMallOrder = false;
            if (StringUtils.hasText(orderSn)) {
                if (orderSn.startsWith("S") || orderSn.startsWith("E") || orderSn.startsWith("H") || orderSn.startsWith("X")) {
                    isMallOrder = true;
                }
            }

            String transAmt = body.getString("trans_amt");
            // 支付账单上的商户订单号
            String partyOrderId = body.getString("party_order_id");
            String outTransId = body.getString("out_trans_id");
            String remark = body.getString("remark");
            String hfSeqId = body.getString("hf_seq_id");

            Integer payType = null;
            String payChannel = null;

            Boolean isRefund = false;
            // 对不同的事件类型做业务处理 注：demo仅以三个支付事件类型作为参考，具体全部事件类型请参考webhooc文档
            switch (eventDefineNo) {
                case "pay.ali_js":
                    // 支付宝JS支付 相关业务处理
                    payType = 0;
                    payChannel = PayChannel.A_NATIVE;
                    break;
                case "pay.ali_qr":
                    // 支付宝正扫支付 相关业务处理
                    payType = 0;
                    payChannel = PayChannel.A_NATIVE;
                    break;
                case "pay.union_js":
                    // 银联JS支付 相关业务处理
                    payType = 0;
                    break;
                case "pay.wx_pub":
                    // 微信公众号支付
                    payType = 0;
                    payChannel = PayChannel.WX_WAP_SCAN;
                    break;
                case "pay.wx_lite":
                    // 微信小程序支付
                    payType = 1;
                    payChannel = PayChannel.WX_MINI;
                    break;
                case "pay.wx_scan":
                    // 终端微信正扫
                    payType = 0;
                    payChannel = PayChannel.WX_WAP_SCAN;
                    break;
                case "pay.ali_scan":
                    // 终端支付宝正扫
                    payType = 0;
                    payChannel = PayChannel.A_NATIVE;
                    break;
                default:
                    // 未知业务处理
                    payType = 0;
            }

            BigDecimal orderAmount = new BigDecimal(transAmt);

            // 礼品卡收款单（R 开头）单独结算：收款成功后按规则自动发放
            if (StringUtils.hasText(orderSn) && giftCardPaymentService.isPaymentSn(orderSn)) {
                giftCardPaymentService.handlePayCallback(orderSn, orderAmount, hfSeqId,
                        partyOrderId, outTransId, payChannel);
                log.info("dougong gift card pay notify handled, merOrdId={}", orderSn);
                return;
            }

            // 合并支付（预约单 + 会员卡续费，G 开头）：一笔收款按台账拆单，订单与卡单各自结算
            if (StringUtils.hasText(orderSn) && payGroupService.isGroupPaySn(cleanOrderSn(orderSn))) {
                payGroupService.handlePaySuccess(cleanOrderSn(orderSn), orderSn, orderAmount, hfSeqId,
                        partyOrderId, outTransId, payChannel);
                log.info("dougong merge pay notify handled, merOrdId={}", orderSn);
                return;
            }

            // 品牌会员卡开卡单（C 开头）单独结算：CRM issue + 本地权益期
            if (StringUtils.hasText(orderSn) && brandCardPaymentService.isCardOrder(orderSn)) {
                brandCardPaymentService.handlePayCallback(orderSn, orderAmount, hfSeqId,
                        partyOrderId, outTransId, payType, payChannel);
                return;
            }

            // 联合权益订单（J 开头）单独结算：异步发放四项权益
            if (StringUtils.hasText(orderSn) && jointBenefitService.isOrderSn(orderSn)) {
                jointBenefitService.handlePayCallback(orderSn, orderAmount, hfSeqId,
                        partyOrderId, outTransId, payType, payChannel);
                log.info("dougong joint benefit pay notify handled, merOrdId={}", orderSn);
                return;
            }

            if (isMallOrder) {
                Map<String, Object> paramMap = new HashMap<>();
                paramMap.put("mchOrderNo", orderSn);
                paramMap.put("amount", orderAmount.multiply(BigDecimal.valueOf(100)).setScale(0, RoundingMode.HALF_UP).toString());

                // partyOrderId;
                // outTransId
                paramMap.put("outTransId", outTransId);
                paramMap.put("partyOrderId", partyOrderId);
                paramMap.put("hfSeqId", hfSeqId);
                paramMap.put("merOrdId", orderSn);
                paramMap.put("payType", payType);
                paramMap.put("payChannel", payChannel);

                // 处理订单成功
                orderService.handlePaySuccess(paramMap);
            } else {
                // 线下台牌 支付成功
                // 台牌id
                String devsId = body.getString("devs_id");
                // 商户名称
                String merName = body.getString("mer_name");
                // 手续费
                BigDecimal fee = body.getBigDecimal("fee_amount");
                String merOrdId = body.getString("mer_ord_id");
                String transType = body.getString("trans_type");

                JSONObject transOrderInfo = body.getJSONObject("trans_order_info");
                Long channelFinishTime = null;
                if (transOrderInfo != null) {
                    channelFinishTime = transOrderInfo.getLong("channel_finish_time");
                } else {
                    channelFinishTime = new Date().getTime();
                }
                JSONObject wxResponse = body.getJSONObject("wx_response");
                if (wxResponse != null) {
                    String openid = wxResponse.getString("sub_openid");
                }

                JSONObject alipayResponse = body.getJSONObject("alipay_response");
                if (alipayResponse != null) {
                    // 支付宝用户id
                    String aliPayId = alipayResponse.getString("buyer_id");
                    // 支付宝账号
                    String aliPayLogonId = alipayResponse.getString("buyer_logon_id");
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
            throw new RuntimeException("dougong pay mall webhook err");
        }
    }

    /**
     * 读取原始请求体（UTF-8），不使用 @RequestBody，避免 form 参数解析提前消费 body。
     */
    private String readRequestBody(HttpServletRequest request) throws IOException {
        try (InputStream in = request.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            int len;
            while ((len = in.read(buffer)) != -1) {
                out.write(buffer, 0, len);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    /**
     * 仅用于日志排查的请求体摘要，不输出原文。
     */
    private static String digest16(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder builder = new StringBuilder();
            for (int i = 0; i < 8; i++) {
                builder.append(String.format("%02x", digest[i]));
            }
            return builder.toString();
        } catch (Exception e) {
            return "-";
        }
    }

    /**
     * 汇付斗拱 v2 通知（form-urlencoded）：用平台公钥验证 resp_data 的 SHA256WithRSA 签名，
     * 再结算品牌会员卡（C 开头）与合并支付（G 开头）通知；商城订单继续走原 JSON 回调，避免改变既有线上行为。
     */
    private void handleFormNotify(HttpServletRequest request, HttpServletResponse response, String msgBody)
            throws IOException {
        String[] publicKeys = {PayCert.payPubKey, PayCert.payPubKey1, PayCert.payPubKey2, PayCert.payPubKey3};
        // 安全过滤器读 auth_token 参数时 Tomcat 已把 form 请求体解析成参数表、原始流被耗尽
        //（2026-12-17 生产掉单根因），优先用参数表验签；流未被消耗的通道仍回退到原文解析。
        JSONObject payload = DgPayNotifyParser.verifyAndParse(toFormParamMap(request), publicKeys);
        if (payload == null && StringUtils.hasText(msgBody)) {
            payload = DgPayNotifyParser.verifyAndParse(msgBody, publicKeys);
        }
        if (payload == null) {
            int len = msgBody == null ? -1 : msgBody.length();
            log.error("dougong form notify verify failed, len={}, sha={}, params={}",
                    len, digest16(msgBody), request.getParameterMap().size());
            // 验签/解析失败必须返回非 200，汇付才会按策略重试；返回 200 会把故障固化成掉单
            response.sendError(400);
            return;
        }
        String merOrdId = payload.getString("mer_ord_id");
        String orgReqSeqId = payload.getString("org_req_seq_id");
        String transStat = payload.getString("trans_stat");
        String hfSeqId = payload.getString("hf_seq_id");

        // 退款通知：原支付请求流水在 org_req_seq_id
        if (StringUtils.hasText(orgReqSeqId) && giftCardPaymentService.isPaymentSn(orgReqSeqId)) {
            log.info("dougong gift card refund notify, ref={}, transStat={}（礼品卡收款不自动退款）",
                    orgReqSeqId, transStat);
            return;
        }

        if (StringUtils.hasText(orgReqSeqId) && brandCardPaymentService.isCardOrder(orgReqSeqId)) {
            brandCardPaymentService.handleRefundCallback(orgReqSeqId,
                    payload.getBigDecimal("ord_amt"), hfSeqId, transStat,
                    payload.getString("bank_message"));
            log.info("dougong form refund notify handled, ref={}, transStat={}", orgReqSeqId, transStat);
            return;
        }

        if (StringUtils.hasText(orgReqSeqId) && jointBenefitService.isOrderSn(orgReqSeqId)) {
            jointBenefitService.handleRefundCallback(orgReqSeqId,
                    payload.getBigDecimal("ord_amt"), hfSeqId, transStat,
                    payload.getString("bank_message"));
            log.info("dougong form joint benefit refund notify handled, ref={}, transStat={}",
                    orgReqSeqId, transStat);
            return;
        }

        // 合并支付退款：原支付流水是合并单号（G 开头），退款时 remark 带的是被退的单号（卡单号 / 订单号）
        if (StringUtils.hasText(orgReqSeqId) && payGroupService.isGroupPaySn(cleanOrderSn(orgReqSeqId))) {
            String remark = payload.getString("remark");
            if (StringUtils.hasText(remark) && brandCardPaymentService.isCardOrder(remark)) {
                brandCardPaymentService.handleRefundCallback(remark,
                        payload.getBigDecimal("ord_amt"), hfSeqId, transStat,
                        payload.getString("bank_message"));
            }
            log.info("dougong merge refund notify handled, orgRef={}, remark={}, transStat={}",
                    orgReqSeqId, remark, transStat);
            return;
        }

        // 礼品卡收款成功（R 开头）：独立收款单结算
        if (StringUtils.hasText(merOrdId) && giftCardPaymentService.isPaymentSn(merOrdId)) {
            if (!"S".equals(transStat) || !"00000000".equals(payload.getString("resp_code"))) {
                log.warn("dougong gift card pay notify not success, merOrdId={}, transStat={}, respCode={}",
                        merOrdId, transStat, payload.getString("resp_code"));
                return;
            }
            String tradeType = payload.getString("trade_type");
            String payChannel = "A_NATIVE".equals(tradeType) ? PayChannel.A_NATIVE : PayChannel.WX_WAP_SCAN;
            giftCardPaymentService.handlePayCallback(merOrdId, payload.getBigDecimal("trans_amt"), hfSeqId,
                    payload.getString("party_order_id"), payload.getString("out_trans_id"), payChannel);
            log.info("dougong gift card pay notify handled, merOrdId={}, hfSeqId={}", merOrdId, hfSeqId);
            return;
        }

        // 合并支付成功：G 开头的合并单，按台账拆单结算（订单部分 + 会员卡部分）
        if (StringUtils.hasText(merOrdId) && payGroupService.isGroupPaySn(cleanOrderSn(merOrdId))) {
            if (!"S".equals(transStat) || !"00000000".equals(payload.getString("resp_code"))) {
                log.warn("dougong merge pay notify not success, merOrdId={}, transStat={}, respCode={}",
                        merOrdId, transStat, payload.getString("resp_code"));
                return;
            }
            Integer payType = payTypeForTradeType(payload.getString("trade_type"));
            String payChannel = payChannelForTradeType(payload.getString("trade_type"));
            payGroupService.handlePaySuccess(cleanOrderSn(merOrdId), merOrdId,
                    payload.getBigDecimal("trans_amt"), hfSeqId,
                    payload.getString("party_order_id"), payload.getString("out_trans_id"), payChannel);
            log.info("dougong merge pay notify handled, merOrdId={}, hfSeqId={}", merOrdId, hfSeqId);
            return;
        }

        if (StringUtils.hasText(merOrdId) && brandCardPaymentService.isCardOrder(merOrdId)) {
            if (!"S".equals(transStat) || !"00000000".equals(payload.getString("resp_code"))) {
                log.warn("dougong form pay notify not success, merOrdId={}, transStat={}, respCode={}",
                        merOrdId, transStat, payload.getString("resp_code"));
                return;
            }
            Integer payType = payTypeForTradeType(payload.getString("trade_type"));
            String payChannel = payChannelForTradeType(payload.getString("trade_type"));
            brandCardPaymentService.handlePayCallback(merOrdId,
                    payload.getBigDecimal("trans_amt"), hfSeqId,
                    payload.getString("party_order_id"), payload.getString("out_trans_id"),
                    payType, payChannel);
            log.info("dougong form pay notify handled, merOrdId={}, hfSeqId={}", merOrdId, hfSeqId);
            return;
        }

        if (StringUtils.hasText(merOrdId) && jointBenefitService.isOrderSn(merOrdId)) {
            if (!"S".equals(transStat) || !"00000000".equals(payload.getString("resp_code"))) {
                log.warn("dougong joint benefit pay notify not success, merOrdId={}, transStat={}, respCode={}",
                        merOrdId, transStat, payload.getString("resp_code"));
                return;
            }
            Integer payType = payTypeForTradeType(payload.getString("trade_type"));
            String payChannel = payChannelForTradeType(payload.getString("trade_type"));
            jointBenefitService.handlePayCallback(merOrdId,
                    payload.getBigDecimal("trans_amt"), hfSeqId,
                    payload.getString("party_order_id"), payload.getString("out_trans_id"),
                    payType, payChannel);
            log.info("dougong form joint benefit pay notify handled, merOrdId={}, hfSeqId={}",
                    merOrdId, hfSeqId);
            return;
        }
        // 普通商城订单（S/E/H/X 开头）结算。941fb1b 起支付按笔下发 notify_url，
        // 表单是主通知通道；此前这里只处理卡单/礼品卡/合并单，商城单依赖控制台
        // JSON 事件（2026-12-17 02:49 后静默），通知一丢只能靠客户端轮询救回。
        // 退款通知必带 org_req_seq_id（原支付流水号），据此排除，退款由退款对账收口。
        if (StringUtils.hasText(merOrdId) && !StringUtils.hasText(orgReqSeqId)
                && (merOrdId.startsWith("S") || merOrdId.startsWith("E")
                || merOrdId.startsWith("H") || merOrdId.startsWith("X"))) {
            if (!"S".equals(transStat) || !"00000000".equals(payload.getString("resp_code"))) {
                log.warn("dougong form mall pay notify not success, merOrdId={}, transStat={}, respCode={}",
                        merOrdId, transStat, payload.getString("resp_code"));
                return;
            }
            BigDecimal transAmt = payload.getBigDecimal("trans_amt");
            if (transAmt == null) {
                log.error("dougong form mall pay notify missing trans_amt, merOrdId={}", merOrdId);
                response.sendError(400);
                return;
            }
            Integer payType = payTypeForTradeType(payload.getString("trade_type"));
            String payChannel = payChannelForTradeType(payload.getString("trade_type"));
            Map<String, Object> paramMap = new HashMap<>();
            paramMap.put("mchOrderNo", merOrdId);
            paramMap.put("amount", transAmt.multiply(BigDecimal.valueOf(100))
                    .setScale(0, RoundingMode.HALF_UP).toString());
            paramMap.put("outTransId", payload.getString("out_trans_id"));
            paramMap.put("partyOrderId", payload.getString("party_order_id"));
            paramMap.put("hfSeqId", hfSeqId);
            paramMap.put("merOrdId", merOrdId);
            paramMap.put("payType", payType);
            paramMap.put("payChannel", payChannel);
            orderService.handlePaySuccess(paramMap);
            log.info("dougong form mall pay notify handled, merOrdId={}, hfSeqId={}", merOrdId, hfSeqId);
            return;
        }

        log.info("dougong form notify ignored (not brand card), merOrdId={}", merOrdId);
    }

    /**
     * 把已解析的 form 参数还原为参数表。值已是 URL 解码后的原文，交给验签时不能再次解码。
     */
    private static Map<String, String> toFormParamMap(HttpServletRequest request) {
        Map<String, String> form = new HashMap<>();
        Map<String, String[]> params = request.getParameterMap();
        if (params == null) {
            return form;
        }
        for (Map.Entry<String, String[]> entry : params.entrySet()) {
            String[] values = entry.getValue();
            if (values != null && values.length > 0 && values[0] != null) {
                form.put(entry.getKey(), values[0]);
            }
        }
        return form;
    }

    private void doHandleRefund(JSONObject body) {
        String refundOrderSn = body.getString("org_req_seq_id");
        BigDecimal refundAmount = body.getBigDecimal("ord_amt");
        String bankMessage = body.getString("bank_message");
        String hfSeqId = body.getString("hf_seq_id");
        String remark = body.getString("remark");

        String transStat = body.getString("trans_stat");

        if (!"S".equals(transStat) && !"F".equals(transStat)) {
            return;
        }

        refundOrderSn = cleanOrderSn(refundOrderSn);

        // 礼品卡收款退款通知：只记录，不自动改收款单状态
        if (StringUtils.hasText(refundOrderSn) && giftCardPaymentService.isPaymentSn(refundOrderSn)) {
            log.info("dougong gift card refund notify, ref={}, transStat={}（仅记录）", refundOrderSn, transStat);
            return;
        }

        // 品牌会员卡退款（C 开头）单独对账，不能按商城订单处理
        String cardRef = StringUtils.hasText(remark) ? remark : refundOrderSn;
        if (StringUtils.hasText(cardRef) && brandCardPaymentService.isCardOrder(cardRef)) {
            brandCardPaymentService.handleRefundCallback(cardRef, refundAmount, hfSeqId,
                    transStat, bankMessage);
            return;
        }

        if (StringUtils.hasText(cardRef) && jointBenefitService.isOrderSn(cardRef)) {
            jointBenefitService.handleRefundCallback(cardRef, refundAmount, hfSeqId,
                    transStat, bankMessage);
            return;
        }

        Order order = orderService.getByOrderSn(remark);

        if (order != null) {
            log.debug("refund orderId = {}", order.getId());
            orderService.handleRefundNotify2(remark, hfSeqId, refundAmount, transStat, bankMessage);
        }else{//解决分单退款的问题
        }
        log.debug("refund finish");
    }

    /*    */

    /**
     * notify_url对应回调， 调用不传notify_url 此接口无调用
     *
     * @param orderId
     * @param
     *//*
    @RequestMapping("refund/notify")
    public void handleRefundNotify(@RequestParam Long orderId,
                                   @RequestParam String sign) {
        try {
            log.debug("订单退款 Notify: orderId={}", orderId);
            log.debug("订单退款 Notify: sign={}", sign);

            boolean isValid = payService.validRefundSign(orderId, sign);
            if (!isValid) {
                log.error("订单退款 签名校验异常: orderId = {}, sign={}", orderId, sign);
                return;
            }
            orderService.handleRefundNotify(orderId);
        } catch (Exception e) {
            e.printStackTrace();
        }
    }*/
    @GetMapping("/test")
    public void testRefund(@RequestParam Long orderId) {
        // TODO 隐藏
//        orderService.refundOrder(orderId, BigDecimal.valueOf(0.05));
//        orderService.refundOrder(null, BigDecimal.valueOf(0.05));
//        Order order = orderService.getById(orderId);
//        orderService.afterOrderPaid(order);
        System.out.println("test");
    }


    @PostMapping("/wxWapPay")
    public CommonResult<Object> genWxPay(@RequestParam String orderSn,
                                         @RequestParam String openId) {
        orderSn = cleanOrderSn(orderSn);

        Order order = giftCardPaymentService.isPaymentSn(orderSn)
                ? giftCardPaymentService.buildWxPayOrder(orderSn)
                : orderService.getDougongWapPayOrder(orderSn);
        if (StringUtils.isEmpty(openId)) {
            throw new ApiException("获取微信授权失败");
        }

        // 临时替换支付方式， 直接生成公众号支付参数
        order.setPayChannel(PayChannel.WX_WAP_PAY);
        if (!giftCardPaymentService.isPaymentSn(orderSn) && orderService.settlePreviousPayAttempt(order)) {
            throw new ApiException("上一笔支付已确认成功，订单已入账，请刷新查看");
        }
        Map<String, String> map = payService.generatePay(order, openId, order.getProductTitle());
        return CommonResult.success(map);
    }

    private static final List<String> allowChannel = Arrays.asList(
            PayChannel.A_NATIVE,
            PayChannel.WX_WAP_SCAN
    );

    @GetMapping("/pay/code")
    public void genAliNativePay(@RequestParam String orderSn,
                                @RequestParam String payChannel,
                                HttpServletResponse response) throws IOException {
        orderSn = cleanOrderSn(orderSn);

        if (!allowChannel.contains(payChannel)) {
            throw new ApiException("暂不支持当前支付方式");
        }
        Order order = resolveWapPayOrder(orderSn, payChannel);
        String lockKey = "orderLock:" + order.getId();
        synchronized (lockKey.intern()) {
            order = resolveWapPayOrder(orderSn, payChannel);

            // 临时替换支付方式， 直接生成支付参数
            order.setPayChannel(payChannel);
            if (!giftCardPaymentService.isPaymentSn(orderSn) && orderService.settlePreviousPayAttempt(order)) {
                throw new ApiException("上一笔支付已确认成功，订单已入账，请刷新查看");
            }
            String codeUrl = null;
            Object code = redisService.get(payChannel + ":" + orderSn + "+" + order.getPayAmount());
            if (code != null) {
                codeUrl = code.toString();
            }
            if (codeUrl == null) {
                Map<String, String> params = payService.generatePay(order, null, order.getProductTitle());

                codeUrl = params.get("qrcode");
                redisService.set(payChannel + ":" + orderSn + "+" + order.getPayAmount(), codeUrl, 3600);
            }

            //        String codeUrl = "https://qr.alipay.com/bax00990tv4j7w7ysrcj00d6";
            //        String codeUrl = "https://cityretreat.fullyu.cn/wxWapPay/wx.html";

            ServletOutputStream out = response.getOutputStream();
            response.setContentType("image/png");

            try {
                genQrCode(payChannel, codeUrl, out, false);
            } catch (WriterException e) {
                throw new ApiException("二维码生成失败");
            }
        }
    }

    /**
     * 生成二维码
     *
     * @param channel 支付渠道
     * @param txt     文本
     * @param out     输出流
     * @param addLogo 是否加logo
     * @throws WriterException
     * @throws IOException
     */
    private void genQrCode(String channel, String txt, OutputStream out, Boolean addLogo) throws WriterException, IOException {
        QRCodeWriter qrCodeWriter = new QRCodeWriter();
        // 设置编码参数
        Map<EncodeHintType, Object> hints = new HashMap<>();
        hints.put(EncodeHintType.CHARACTER_SET, "UTF-8"); // 字符编码
        hints.put(EncodeHintType.MARGIN, 0); // 边距，最小为0
        hints.put(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.H); // 容错级别（L/M/Q/H）

        final int width = 300, height = 300;
        // 生成BitMatrix（二维码的矩阵表示）
        BitMatrix bitMatrix = qrCodeWriter.encode(txt, BarcodeFormat.QR_CODE, width, height, hints);

        MatrixToImageConfig config = new MatrixToImageConfig();
        if (PayChannel.A_NATIVE.equals(channel)) {
            config = new MatrixToImageConfig();
        }
        if (addLogo) {
            byte[] bytes = Base64.getDecoder().decode(logoStr.getBytes());
            BufferedImage logo = ImageIO.read(new ByteArrayInputStream(bytes));
            BufferedImage qrImage = MatrixToImageWriter.toBufferedImage(bitMatrix, config);
            Graphics2D graphics = qrImage.createGraphics();
            // 计算 Logo 位置（居中）
            int logoX = (width - logo.getWidth()) / 2;
            int logoY = (height - logo.getHeight()) / 2;
            graphics.drawImage(logo, logoX, logoY, null);
            ImageIO.write(qrImage, "PNG", out); // 重新写入流
        } else {
            MatrixToImageWriter.writeToStream(bitMatrix, "PNG", out, config);
        }
    }

    /**
     * 订单信息
     *
     * @param orderSn
     * @return
     */
    @GetMapping("/order/info")
    public CommonResult<Map<String, Object>> getDgPayOrder(@RequestParam String orderSn, @RequestParam String code) {
        orderSn = cleanOrderSn(orderSn);

        String wxWpAppId = PayCert.wxWpAppId;
        String wapOpenId = payService.getWapOpenId(code);

        Map<String, Object> retMap = new HashMap<>();
        if (giftCardPaymentService.isPaymentSn(orderSn)) {
            retMap.putAll(giftCardPaymentService.wxOrderInfo(orderSn));
        } else {
            Order omsOrder = orderService.getByOrderSn(orderSn);
            if (omsOrder == null) {
                throw new ApiException("订单不存在");
            }
            retMap.put("orderInfo", omsOrder);
        }
        retMap.put("openId", wapOpenId);

        return CommonResult.success(retMap);
    }

    private Order resolveWapPayOrder(String orderSn, String payChannel) {
        if (giftCardPaymentService.isPaymentSn(orderSn)) {
            return giftCardPaymentService.buildQrPayOrder(orderSn, payChannel);
        }
        return orderService.getDougongWapPayOrder(orderSn);
    }

    /**
     * 未验签的支付通知，先向汇付查单核实这笔收款是否真实成功。
     * <p>
     * opps-webhook 通道既不在 URL 上带 sign，也不带任何签名头，报文本身不可信。
     * 查单走的是我们自己的商户证书 + 汇付 API，因此核实结果可信；
     * 通知里的 mer_ord_id 只用来定位要查哪一笔，金额以查单返回为准。
     *
     * @return 查单确认收款成功且金额与通知一致返回 true
     */
    private boolean corroborateByQuery(JSONObject body) {
        String merOrdId = body.getString("mer_ord_id");
        // 查单要的是下单请求日期（org_req_date）；trans_order_info.req_date 是原值，
        // 顶层 trans_date 是成交日期，跨零点付款时两者可能差一天，故优先前者
        JSONObject orderInfo = body.getJSONObject("trans_order_info");
        String reqDate = orderInfo == null ? null : orderInfo.getString("req_date");
        if (!StringUtils.hasText(reqDate)) {
            reqDate = body.getString("trans_date");
        }
        String notifyAmt = body.getString("trans_amt");
        if (!StringUtils.hasText(merOrdId) || !StringUtils.hasText(reqDate)) {
            log.warn("dougong webhook 核实失败：缺少 mer_ord_id 或请求日期");
            return false;
        }

        // 商城订单按店铺选商户号；礼品卡/合并支付/品牌卡/联合权益没有 Order 行，
        // 退而用通知里的 huifu_id（查单侧会校验必须是我方商户号之一）
        Order order = orderService.getByOrderSn(cleanOrderSn(merOrdId));
        Map<String, Object> resp = order != null
                ? douGongPayClient.queryTransStat(order, merOrdId, reqDate)
                : douGongPayClient.queryTransStat(body.getString("huifu_id"), merOrdId, reqDate);
        if (resp == null) {
            log.warn("dougong webhook 核实失败：查单无结果 merOrdId={} huifuId={}",
                    merOrdId, body.getString("huifu_id"));
            return false;
        }
        Object statObj = resp.get("trans_stat");
        Object amtObj = resp.get("trans_amt");
        if (statObj == null || amtObj == null) {
            log.warn("dougong webhook 核实失败：查单无此交易 merOrdId={} reqDate={} resp_code={}",
                    merOrdId, reqDate, resp.get("resp_code"));
            return false;
        }
        if (!"S".equals(String.valueOf(statObj))) {
            log.warn("dougong webhook 核实失败：交易未成功 merOrdId={} reqDate={} trans_stat={}",
                    merOrdId, reqDate, statObj);
            return false;
        }

        BigDecimal queriedAmt;
        BigDecimal notifyAmount;
        try {
            queriedAmt = new BigDecimal(String.valueOf(amtObj));
            notifyAmount = new BigDecimal(notifyAmt);
        } catch (NumberFormatException e) {
            log.error("dougong webhook 核实失败：金额无法解析 merOrdId={} queried={} notify={}",
                    merOrdId, amtObj, notifyAmt);
            return false;
        }
        if (queriedAmt.compareTo(notifyAmount) != 0) {
            log.error("dougong webhook 核实失败：通知金额与查单金额不一致 merOrdId={} notify={} queried={}",
                    merOrdId, notifyAmt, queriedAmt);
            return false;
        }

        log.info("dougong webhook 查单核实通过 merOrdId={} reqDate={} trans_amt={}",
                merOrdId, reqDate, queriedAmt);
        return true;
    }

    /**
     * 退款事件不可验签，只能当触发信号：按退款全局流水号主动查退款进度，
     * 查单确认成功才结算，未验签报文不允许直接改资金状态。
     */
    private void corroborateRefundByQuery(JSONObject body) {
        if (!"S".equals(body.getString("trans_stat"))) {
            return;
        }
        // remark 是退款发起时写入的订单号，最可靠；老单据没带时退回按原支付流水号剥后缀
        String remark = body.getString("remark");
        Order order = StringUtils.hasText(remark) ? orderService.getByOrderSn(remark) : null;
        if (order == null) {
            String orgRef = body.getString("org_req_seq_id");
            if (!StringUtils.hasText(orgRef)) {
                return;
            }
            order = orderService.getByOrderSn(cleanOrderSn(orgRef));
        }
        if (order == null) {
            return;
        }
        boolean settled = orderService.settleRefundByQuery(order, body.getString("hf_seq_id"));
        log.info("dougong 退款事件查单核实 orgRef={} settled={}", body.getString("org_req_seq_id"), settled);
    }

    /**
     * 汇付通知里的 trade_type 才是真实渠道：支付宝正扫是 A_NATIVE，
     * 不能因为「不是 T_MINIAPP」就统一记成公众号扫码。
     */
    static String payChannelForTradeType(String tradeType) {
        if ("T_MINIAPP".equals(tradeType)) {
            return PayChannel.WX_MINI;
        }
        if ("A_NATIVE".equals(tradeType)) {
            return PayChannel.A_NATIVE;
        }
        return PayChannel.WX_WAP_SCAN;
    }

    static Integer payTypeForTradeType(String tradeType) {
        return "T_MINIAPP".equals(tradeType) ? 1 : 0;
    }

    private String cleanOrderSn(String orderSn) {
        if (orderSn.contains("A")) {
            orderSn = orderSn.substring(0, orderSn.lastIndexOf("A"));
        }
        return orderSn;
    }
}
