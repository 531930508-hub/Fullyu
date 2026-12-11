package com.macro.mall.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.crm.brand.BrandMemberClient;
import com.macro.mall.crm.brand.BrandMemberException;
import com.macro.mall.entity.Customer;
import com.macro.mall.entity.CustomerCoupon;
import com.macro.mall.entity.CustomerWx;
import com.macro.mall.entity.JointBenefitOrder;
import com.macro.mall.entity.JointBenefitTask;
import com.macro.mall.entity.Order;
import com.macro.mall.enums.CouponState;
import com.macro.mall.enums.OrderState;
import com.macro.mall.joint.JointBenefitHookClient;
import com.macro.mall.joint.JointBenefitHttpException;
import com.macro.mall.joint.JointBenefitProperties;
import com.macro.mall.mapper.JointBenefitOrderMapper;
import com.macro.mall.pay.PayChannel;
import com.macro.mall.pay.PayService;
import com.macro.mall.pay.RefundPayResult;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 499 联合权益购买、支付结算与整单退款。
 *
 * <p>轻疗是唯一收银台：支付成功后由 {@link JointBenefitDispatchService} 异步发放
 * 轻疗服务券、CRM 会员卡、在场课程抵用券与时叙茶饮四项权益；退款必须四项均未使用。</p>
 *
 * <p>测试模式（{@code -Dfullyu.test-mode=true}）不调用汇付，
 * 用 {@code /jointBenefit/order/mock} 验证完整发放链路。</p>
 */
@Slf4j
@Service
public class JointBenefitService {

    private static final DateTimeFormatter ORDER_SN_FORMAT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
    private static final DateTimeFormatter DISPLAY_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final SecureRandom RANDOM = new SecureRandom();

    private static final String PRODUCT_NAME = "Full愈联合权益";
    private static final int CREATE_DEDUP_SECONDS = 60;

    private final JointBenefitOrderMapper orderMapper;
    private final JointBenefitDispatchService dispatchService;
    private final JointBenefitProperties properties;
    private final JointBenefitHookClient hookClient;
    private final BrandMemberClient brandMemberClient;
    private final CustomerService customerService;
    private final CustomerWxService customerWxService;
    private final MemberCardService memberCardService;
    private final PayService payService;
    private final TransactionTemplate tx;

    public JointBenefitService(JointBenefitOrderMapper orderMapper,
                               JointBenefitDispatchService dispatchService,
                               JointBenefitProperties properties,
                               JointBenefitHookClient hookClient,
                               BrandMemberClient brandMemberClient,
                               CustomerService customerService,
                               CustomerWxService customerWxService,
                               MemberCardService memberCardService,
                               PayService payService,
                               PlatformTransactionManager transactionManager) {
        this.orderMapper = orderMapper;
        this.dispatchService = dispatchService;
        this.properties = properties;
        this.hookClient = hookClient;
        this.brandMemberClient = brandMemberClient;
        this.customerService = customerService;
        this.customerWxService = customerWxService;
        this.memberCardService = memberCardService;
        this.payService = payService;
        this.tx = new TransactionTemplate(transactionManager);
    }

    // ==================== 下单与支付 ====================

    public Map<String, Object> createOrder(Long customerId, Map<String, Object> params) {
        if (customerId == null) {
            throw new BusinessException("请先登录", 401);
        }
        if (!properties.isActive()) {
            throw new BusinessException("联合权益暂未开售，敬请期待", 503);
        }
        Customer customer = customerService.getById(customerId);
        if (customer == null) {
            throw new BusinessException("客户不存在", 404);
        }
        String phone = normalizePhone(customer.getPhone());
        if (phone == null) {
            throw new BusinessException("请先在个人中心绑定手机号后再购买");
        }
        Map<String, Object> form = params == null ? new HashMap<>() : params;
        guardRecentOrder(customerId);

        String openId = stringValue(form.get("openId"));
        if (openId == null) {
            openId = stringValue(customer.getOpenId());
        }
        if (!memberCardService.isTestMode() && openId == null) {
            throw new BusinessException("微信支付参数缺失，请重试");
        }

        LocalDateTime now = LocalDateTime.now();
        JointBenefitOrder order = new JointBenefitOrder();
        order.setOrderSn("J" + now.format(ORDER_SN_FORMAT) + String.format("%04d", RANDOM.nextInt(10000)));
        order.setCustomerId(customerId);
        order.setPhone(phone);
        order.setUnionId(unionIdOf(openId));
        order.setAmount(centsToYuan(properties.getAmountCents()));
        order.setPaidCents(properties.getAmountCents());
        order.setState(JointBenefitOrder.STATE_CREATED);
        order.setPayType(1);
        order.setPayChannel(PayChannel.WX_MINI);
        if (orderMapper.insert(order) != 1) {
            throw new BusinessException("联合权益订单保存失败");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("orderSn", order.getOrderSn());
        result.put("productName", PRODUCT_NAME);
        result.put("amount", order.getAmount());
        result.put("paidCents", order.getPaidCents());
        result.put("payChannel", PayChannel.WX_MINI);

        if (memberCardService.isTestMode()) {
            result.put("testMode", true);
            return result;
        }

        Order payOrder = new Order();
        payOrder.setId(order.getId());
        payOrder.setCode(order.getOrderSn());
        payOrder.setPayAmount(order.getAmount());
        payOrder.setPayType(1);
        payOrder.setPayChannel(PayChannel.WX_MINI);
        payOrder.setProductTitle(PRODUCT_NAME);
        Map<?, ?> payResult;
        try {
            payResult = payService.generatePay(payOrder, openId, PRODUCT_NAME);
        } catch (RuntimeException e) {
            log.warn("联合权益发起支付失败, orderSn={}, error={}", order.getOrderSn(), e.getMessage());
            throw new BusinessException("发起微信支付失败，请稍后重试");
        }
        Object payOrderSn = payResult.get("orderSn");
        order.setMerOrdId(payOrderSn == null ? null : payOrderSn.toString());
        orderMapper.updateById(order);
        result.put("testMode", false);
        result.put("payParams", payResult.get("payParams"));
        result.put("payOrderSn", payOrderSn);
        return result;
    }

    private void guardRecentOrder(Long customerId) {
        Long recent = orderMapper.selectCount(new LambdaQueryWrapper<JointBenefitOrder>()
                .eq(JointBenefitOrder::getCustomerId, customerId)
                .eq(JointBenefitOrder::getState, JointBenefitOrder.STATE_CREATED)
                .ge(JointBenefitOrder::getCreateTime, LocalDateTime.now().minusSeconds(CREATE_DEDUP_SECONDS)));
        if (recent != null && recent > 0) {
            throw new BusinessException("支付单正在创建，请稍后重试", 409);
        }
    }

    /** 测试环境模拟支付：不调用汇付，直接进入异步发放。 */
    public Map<String, Object> mockPay(Long customerId, String orderSn) {
        if (!memberCardService.isTestMode()) {
            throw new BusinessException("当前环境不支持模拟支付", 403);
        }
        tx.executeWithoutResult(status -> {
            JointBenefitOrder order = lockOrder(orderSn);
            if (order == null || !order.getCustomerId().equals(customerId)) {
                throw new BusinessException("联合权益订单不存在", 404);
            }
            if (!JointBenefitOrder.STATE_CREATED.equals(order.getState())) {
                if (JointBenefitOrder.STATE_REFUNDED.equals(order.getState())) {
                    throw new BusinessException("该订单已退款，不能模拟支付", 409);
                }
                return;
            }
            settlePaidOrder(order, order.getPaidCents(), "MOCK-" + order.getOrderSn(),
                    "MOCK-" + System.currentTimeMillis(), null, null, 1, PayChannel.WX_MINI);
        });
        dispatchService.dispatchAsync(orderSn);
        return status(customerId, orderSn);
    }

    // ==================== 汇付回调 ====================

    /** 是否为联合权益支付单（去掉汇付附加的 A### 后缀后以 J 开头）。 */
    public boolean isOrderSn(String merOrdId) {
        String orderSn = baseOrderSn(merOrdId);
        if (orderSn == null || !orderSn.startsWith("J")) {
            return false;
        }
        return orderMapper.selectCount(new LambdaQueryWrapper<JointBenefitOrder>()
                .eq(JointBenefitOrder::getOrderSn, orderSn)) > 0;
    }

    /**
     * 汇付支付成功回调。金额不符或订单已终止时只记录不结算；
     * 结算事务失败时抛出异常让汇付继续重试。
     */
    public void handlePayCallback(String merOrdId, BigDecimal transAmount, String hfSeqId,
                                  String partyOrderId, String outTransId, Integer payType,
                                  String payChannel) {
        String orderSn = baseOrderSn(merOrdId);
        boolean settled;
        try {
            Boolean result = tx.execute(status -> settleInTransaction(orderSn, merOrdId, transAmount,
                    hfSeqId, partyOrderId, outTransId, payType, payChannel));
            settled = Boolean.TRUE.equals(result);
        } catch (RuntimeException e) {
            log.error("联合权益支付结算失败，等待汇付重试, orderSn={}, error={}", orderSn, e.getMessage());
            try {
                tx.executeWithoutResult(status -> {
                    JointBenefitOrder current = lockOrder(orderSn);
                    if (current != null && JointBenefitOrder.STATE_CREATED.equals(current.getState())) {
                        // 结算事务已回滚，补记支付流水，后台才能发起退款
                        fillPaymentRefs(current, merOrdId, hfSeqId, partyOrderId, outTransId,
                                payType, payChannel);
                        current.setPayError(truncate("结算失败：" + e.getMessage(), 255));
                        orderMapper.updateById(current);
                    }
                });
            } catch (RuntimeException ignored) {
                log.error("联合权益结算失败原因记录失败, orderSn={}", orderSn);
            }
            throw e;
        }
        if (settled) {
            dispatchService.dispatchAsync(orderSn);
        }
    }

    /** 调用方须已开启事务。返回 true 表示本次完成「待支付 → 已支付」结算。 */
    private boolean settleInTransaction(String orderSn, String merOrdId, BigDecimal transAmount,
                                        String hfSeqId, String partyOrderId, String outTransId,
                                        Integer payType, String payChannel) {
        JointBenefitOrder order = lockOrder(orderSn);
        if (order == null) {
            log.warn("联合权益回调找不到订单, merOrdId={}", merOrdId);
            return false;
        }
        if (!JointBenefitOrder.STATE_CREATED.equals(order.getState())) {
            if (JointBenefitOrder.STATE_REFUNDED.equals(order.getState())) {
                log.warn("联合权益回调订单已退款, orderSn={}", orderSn);
                return false;
            }
            if (hasText(hfSeqId) && hasText(order.getHfSeqId()) && !hfSeqId.equals(order.getHfSeqId())) {
                log.error("联合权益重复支付, orderSn={}, 原流水={}, 新流水={}",
                        orderSn, order.getHfSeqId(), hfSeqId);
                recordPayError(order, "重复支付：同一订单收到两笔流水（原 " + order.getHfSeqId()
                        + "，新 " + hfSeqId + "），请人工核对退款");
            }
            return false;
        }
        int paidCents = transAmount == null ? 0
                : transAmount.multiply(BigDecimal.valueOf(100)).setScale(0, RoundingMode.HALF_UP).intValue();
        if (order.getPaidCents() != null && order.getPaidCents() != paidCents) {
            fillPaymentRefs(order, merOrdId, hfSeqId, partyOrderId, outTransId, payType, payChannel);
            recordPayError(order, "回调金额 " + paidCents + " 分与订单 " + order.getPaidCents()
                    + " 分不一致，请人工核对退款");
            log.error("联合权益支付金额不一致, orderSn={}, paid={}, expected={}",
                    orderSn, paidCents, order.getPaidCents());
            return false;
        }
        settlePaidOrder(order, paidCents, merOrdId, hfSeqId, partyOrderId, outTransId,
                payType, payChannel);
        return true;
    }

    /** 已支付结算。调用方须持有订单行锁与其事务；任务行随结算同事务落库。 */
    private void settlePaidOrder(JointBenefitOrder order, int paidCents, String merOrdId,
                                 String hfSeqId, String partyOrderId, String outTransId,
                                 Integer payType, String payChannel) {
        fillPaymentRefs(order, merOrdId, hfSeqId, partyOrderId, outTransId, payType, payChannel);
        order.setState(JointBenefitOrder.STATE_PAID);
        order.setPayTime(LocalDateTime.now());
        order.setPayError(null);
        if (orderMapper.updateById(order) != 1) {
            throw new BusinessException("联合权益订单更新失败");
        }
        dispatchService.ensureDispatchTasks(order.getOrderSn());
    }

    private void fillPaymentRefs(JointBenefitOrder order, String merOrdId, String hfSeqId,
                                 String partyOrderId, String outTransId, Integer payType,
                                 String payChannel) {
        order.setMerOrdId(merOrdId);
        order.setHfSeqId(hfSeqId);
        order.setPartyOrderId(partyOrderId);
        order.setOutTransId(outTransId);
        if (payType != null) {
            order.setPayType(payType);
        }
        if (hasText(payChannel)) {
            order.setPayChannel(payChannel);
        }
    }

    private void recordPayError(JointBenefitOrder order, String message) {
        order.setPayError(truncate(message, 255));
        orderMapper.updateById(order);
    }

    /**
     * 汇付退款结果回调。退款请求时已按受理结果落库，这里只做对账：
     * 补记退款流水；退款失败时回到已支付并保留错误，后台可再次发起（撤销与退款均幂等）。
     */
    public void handleRefundCallback(String merOrdId, BigDecimal refundAmount, String hfSeqId,
                                     String transStat, String bankMessage) {
        String orderSn = baseOrderSn(merOrdId);
        JointBenefitOrder order = findOrder(orderSn);
        if (order == null || !JointBenefitOrder.STATE_REFUNDED.equals(order.getState())) {
            return;
        }
        if ("F".equals(transStat)) {
            String message = "退款失败（汇付）：" + (hasText(bankMessage) ? bankMessage : "未返回原因")
                    + "，退款流水 " + (hasText(hfSeqId) ? hfSeqId : "-") + "，请人工核对";
            order.setState(JointBenefitOrder.STATE_PAID);
            order.setPayError(truncate(message, 255));
            if (hasText(hfSeqId)) {
                order.setRefundHfSeqId(hfSeqId);
            }
            orderMapper.updateById(order);
            log.error("联合权益退款失败回调, orderSn={}, bankMessage={}", orderSn, bankMessage);
            return;
        }
        if (!hasText(order.getRefundHfSeqId()) && hasText(hfSeqId)) {
            JointBenefitOrder update = new JointBenefitOrder();
            update.setId(order.getId());
            update.setRefundHfSeqId(hfSeqId);
            orderMapper.updateById(update);
        }
    }

    // ==================== 状态 ====================

    /** 权益中心状态。orderSn 为空时取该客户最近一笔联合权益订单。 */
    public Map<String, Object> status(Long customerId, String orderSn) {
        JointBenefitOrder order;
        if (hasText(orderSn)) {
            order = findOrder(baseOrderSn(orderSn));
        } else if (customerId != null) {
            order = orderMapper.selectOne(new LambdaQueryWrapper<JointBenefitOrder>()
                    .eq(JointBenefitOrder::getCustomerId, customerId)
                    .orderByDesc(JointBenefitOrder::getId)
                    .last("limit 1"));
        } else {
            order = null;
        }
        if (order == null || (customerId != null && !order.getCustomerId().equals(customerId))) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("hasOrder", false);
            return empty;
        }
        Map<String, Object> view = buildStatusView(order);
        view.put("hasOrder", true);
        return view;
    }

    private Map<String, Object> buildStatusView(JointBenefitOrder order) {
        String orderSn = order.getOrderSn();
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("orderSn", orderSn);
        view.put("state", order.getState());
        view.put("stateText", stateText(order.getState()));
        view.put("amount", order.getAmount());
        view.put("paidCents", order.getPaidCents());
        view.put("payTime", formatTime(order.getPayTime()));
        view.put("refundCents", order.getRefundCents());
        view.put("refundTime", formatTime(order.getRefundTime()));
        view.put("crmValidUntil", order.getCrmValidUntil() == null ? null : order.getCrmValidUntil().toString());
        view.put("testMode", memberCardService.isTestMode());
        List<Map<String, Object>> items = new ArrayList<>();
        items.add(localCouponItem(order));
        items.add(crmCardItem(order));
        items.add(remoteItem(order, JointBenefitTask.PUSH_PRESENCE, "在场 ¥299 课程抵用券",
                "已发放，打开「在场」小程序登录即可领取", "在场 ¥299 课程抵用券"));
        items.add(remoteItem(order, JointBenefitTask.PUSH_SHIXU, "时叙免费茶饮",
                "已发放，打开「时叙」小程序登录即可领取", "时叙免费茶饮"));
        view.put("items", items);
        return view;
    }

    private Map<String, Object> localCouponItem(JointBenefitOrder order) {
        List<CustomerCoupon> coupons = dispatchService.customerCouponsOf(order.getOrderSn());
        int issued = coupons.size();
        int used = countState(coupons, CouponState.INVALID);
        int effective = countState(coupons, CouponState.EFFECTIVE);
        int expired = countState(coupons, CouponState.EXPIRE);
        int revoked = countState(coupons, CouponState.CANCEL) + countState(coupons, CouponState.REFUND_CANCEL);
        int total = properties.getCouponCount();

        String status;
        String statusText;
        if (JointBenefitOrder.STATE_REFUNDED.equals(order.getState())) {
            status = "REVOKED";
            statusText = "已随订单退款回收";
        } else if (issued < total) {
            JointBenefitTask task = dispatchService.taskOf(order.getOrderSn(), JointBenefitTask.LOCAL_COUPONS);
            status = task == null ? "PENDING" : task.getStatus();
            statusText = taskStatusText(status);
        } else if (used > 0 && effective > 0) {
            status = "USED";
            statusText = "部分使用";
        } else if (used > 0) {
            status = "USED";
            statusText = "已使用";
        } else if (effective > 0) {
            status = "READY";
            statusText = "已到账";
        } else if (expired > 0) {
            status = "EXPIRED";
            statusText = "已过期";
        } else if (revoked > 0) {
            status = "REVOKED";
            statusText = "已回收";
        } else {
            status = "PENDING";
            statusText = "发放中";
        }
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("key", "LOCAL_COUPONS");
        item.put("title", "轻疗 60 分钟抵用券");
        item.put("status", status);
        item.put("statusText", statusText);
        item.put("issuedCount", issued);
        item.put("usedCount", used);
        item.put("totalCount", total);
        return item;
    }

    private Map<String, Object> crmCardItem(JointBenefitOrder order) {
        String status;
        String statusText;
        if (JointBenefitOrder.STATE_REFUNDED.equals(order.getState())) {
            status = "REVOKED";
            statusText = "已随订单退款撤销";
        } else if (hasText(order.getCrmCardId())) {
            status = "READY";
            statusText = order.getCrmValidUntil() == null ? "已开卡"
                    : "有效期至 " + order.getCrmValidUntil();
        } else {
            JointBenefitTask task = dispatchService.taskOf(order.getOrderSn(), JointBenefitTask.CRM_CARD);
            status = task == null ? "PENDING" : task.getStatus();
            statusText = taskStatusText(status);
        }
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("key", "CRM_CARD");
        item.put("title", "Full愈大会员 90 天");
        item.put("status", status);
        item.put("statusText", statusText);
        item.put("validUntil", order.getCrmValidUntil() == null ? null : order.getCrmValidUntil().toString());
        return item;
    }

    private Map<String, Object> remoteItem(JointBenefitOrder order, String type, String title,
                                           String readyText, String usedName) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("key", type);
        String status;
        String statusText;
        if (JointBenefitOrder.STATE_REFUNDED.equals(order.getState())) {
            status = "REVOKED";
            statusText = "已随订单退款撤销";
        } else {
            JointBenefitTask task = dispatchService.taskOf(order.getOrderSn(), type);
            status = task == null ? "PENDING" : task.getStatus();
            statusText = JointBenefitTask.STATUS_SUCCESS.equals(status)
                    ? readyText : taskStatusText(status);
        }
        item.put("title", title);
        item.put("status", status);
        item.put("statusText", statusText);
        item.put("usedName", usedName);
        return item;
    }

    // ==================== 退款 ====================

    /** 后台整单退款：四项权益均未使用时才执行，任何已使用都会在扣款前终止。 */
    public Map<String, Object> refund(String orderSn, String reason, Long operatorId) {
        if (!properties.isActive()) {
            throw new BusinessException("联合权益未开启，不能退款", 503);
        }
        String sn = baseOrderSn(orderSn);
        JointBenefitOrder existing = findOrder(sn);
        if (existing == null) {
            throw new BusinessException("联合权益订单不存在", 404);
        }
        if (JointBenefitOrder.STATE_REFUNDED.equals(existing.getState())) {
            Map<String, Object> replay = buildStatusView(existing);
            replay.put("replayed", true);
            return replay;
        }
        tx.executeWithoutResult(status -> refundInTransaction(sn, reason, operatorId));
        // 提交后再撤一次：兜住退款瞬间仍在执行的发放任务（推送可能晚于第一次撤销）
        revokeClaimQuietly(sn, JointBenefitTask.PUSH_PRESENCE);
        revokeClaimQuietly(sn, JointBenefitTask.PUSH_SHIXU);
        JointBenefitOrder refunded = findOrder(sn);
        Map<String, Object> view = buildStatusView(refunded);
        view.put("replayed", false);
        return view;
    }

    private void refundInTransaction(String orderSn, String reason, Long operatorId) {
        JointBenefitOrder order = orderMapper.selectForUpdateBySn(orderSn);
        if (order == null) {
            throw new BusinessException("联合权益订单不存在", 404);
        }
        if (JointBenefitOrder.STATE_REFUNDED.equals(order.getState())) {
            return;
        }
        if (!JointBenefitOrder.STATE_PAID.equals(order.getState())
                && !JointBenefitOrder.STATE_ACTIVE.equals(order.getState())
                && !JointBenefitOrder.STATE_PARTIAL_FAILED.equals(order.getState())) {
            throw new BusinessException("订单未支付，不能退款", 409);
        }
        List<CustomerCoupon> locked = dispatchService.lockedLocalCoupons(orderSn);
        if (!locked.isEmpty()) {
            throw new BusinessException("轻疗服务券已使用或已赠送，不能整单退款", 409);
        }
        if (!memberCardService.isTestMode() && !hasText(order.getMerOrdId())) {
            throw new BusinessException("缺少支付流水，不能自动退款，请联系工作人员", 409);
        }
        // 先撤销、后动钱：任何一端已使用都在退款前失败，避免「钱退了、权益还在」
        if (dispatchService.taskSucceeded(orderSn, JointBenefitTask.PUSH_PRESENCE)) {
            revokePresenceClaim(orderSn);
        }
        if (dispatchService.taskSucceeded(orderSn, JointBenefitTask.PUSH_SHIXU)) {
            revokeShixuClaim(orderSn);
        }
        boolean crmIssued = hasText(order.getCrmCardId())
                || dispatchService.taskSucceeded(orderSn, JointBenefitTask.CRM_CARD);
        if (crmIssued) {
            revokeCrmCard(orderSn, reason);
        }
        dispatchService.cancelPendingDispatch(orderSn);

        int refundCents = order.getPaidCents() == null ? 0 : order.getPaidCents();
        String refundHfSeqId;
        if (memberCardService.isTestMode()) {
            refundHfSeqId = "MOCK-REFUND-" + System.currentTimeMillis();
        } else {
            refundHfSeqId = requestRefund(order, refundCents);
        }
        dispatchService.revokeLocalCoupons(orderSn);

        order.setState(JointBenefitOrder.STATE_REFUNDED);
        order.setRefundHfSeqId(refundHfSeqId);
        order.setRefundCents(refundCents);
        order.setRefundTime(LocalDateTime.now());
        order.setRefundReason(reason == null ? null : truncate(reason, 200));
        order.setRefundOperator(operatorId);
        order.setPayError(null);
        if (orderMapper.updateById(order) != 1) {
            throw new BusinessException("退款单更新失败");
        }
    }

    private void revokePresenceClaim(String orderSn) {
        try {
            hookClient.revokePresence(orderSn);
        } catch (JointBenefitHttpException e) {
            if (e.getStatus() == 404) {
                return;
            }
            if (e.getStatus() == 409) {
                throw new BusinessException("在场 299 元抵用券已使用，不能整单退款", 409);
            }
            throw new BusinessException("在场权益撤销失败，未退款：" + e.getMessage(), 503);
        }
    }

    private void revokeShixuClaim(String orderSn) {
        try {
            hookClient.revokeShixu(orderSn);
        } catch (JointBenefitHttpException e) {
            if (e.getStatus() == 404) {
                return;
            }
            if (e.getStatus() == 409) {
                throw new BusinessException("时叙免费茶饮券已使用，不能整单退款", 409);
            }
            throw new BusinessException("时叙权益撤销失败，未退款：" + e.getMessage(), 503);
        }
    }

    private void revokeCrmCard(String orderSn, String reason) {
        String key = truncate("joint-benefit:bundle-revoke:" + orderSn, 64);
        try {
            brandMemberClient.bundleRevoke(orderSn, reason == null ? "" : reason, key);
        } catch (BrandMemberException e) {
            if (e.is("CARD_NOT_FOUND")) {
                return;
            }
            int status = e.getStatus() >= 400 && e.getStatus() < 500 ? e.getStatus() : 503;
            throw new BusinessException("会员权益撤销失败，未退款：" + e.getMessage(), status);
        }
    }

    private void revokeClaimQuietly(String orderSn, String taskType) {
        try {
            if (!dispatchService.taskSucceeded(orderSn, taskType)) {
                return;
            }
            if (JointBenefitTask.PUSH_PRESENCE.equals(taskType)) {
                hookClient.revokePresence(orderSn);
            } else {
                hookClient.revokeShixu(orderSn);
            }
        } catch (RuntimeException e) {
            // 首次撤销已在退款前确认成功/不存在；这里是竞态兜底，失败留给下一次任务/人工
            log.warn("联合权益退款后复核撤销失败, orderSn={}, type={}, error={}",
                    orderSn, taskType, e.getMessage());
        }
    }

    private String requestRefund(JointBenefitOrder order, int refundCents) {
        Order refundOrder = new Order();
        refundOrder.setId(order.getId());
        refundOrder.setCode(order.getOrderSn());
        refundOrder.setMerOrdId(order.getMerOrdId());
        refundOrder.setHfSeqId(order.getHfSeqId());
        refundOrder.setPayTime(order.getPayTime());
        refundOrder.setPayAmount(order.getAmount());
        refundOrder.setHasRefundAmount(BigDecimal.ZERO);
        refundOrder.setState(OrderState.PAID_NOT_COMMENT.getValue());
        refundOrder.setRefundState(0);
        RefundPayResult result;
        try {
            result = payService.refundPay(refundOrder, centsToYuan(refundCents));
        } catch (RuntimeException e) {
            log.error("联合权益退款失败, orderSn={}, error={}", order.getOrderSn(), e.getMessage());
            throw new BusinessException("退款通道处理失败，请稍后重试或联系工作人员", 503);
        }
        if (result.isFailed()) {
            log.error("联合权益退款被拒, orderSn={}, code={}, msg={}",
                    order.getOrderSn(), result.getCode(), result.getMessage());
            throw new BusinessException("退款通道拒绝：" + result.getMessage(), 503);
        }
        if (result.isUnknown()) {
            log.error("联合权益退款结果未知, orderSn={}, msg={}", order.getOrderSn(), result.getMessage());
            throw new BusinessException("退款结果待确认，请勿重复提交，稍后到汇付后台核对", 409);
        }
        if (!hasText(result.getHfSeqId())) {
            throw new BusinessException("退款通道处理失败，请稍后重试或联系工作人员", 503);
        }
        return result.getHfSeqId();
    }

    // ==================== 后台 ====================

    public Map<String, Object> adminPage(Map<String, Object> params) {
        int page = parseInt(params.get("page"), 1);
        int size = parseInt(params.get("size"), 20);
        Map<String, Object> result = new HashMap<>();
        LambdaQueryWrapper<JointBenefitOrder> lqw = new LambdaQueryWrapper<>();
        String orderSn = stringValue(params.get("orderSn"));
        if (orderSn != null) {
            lqw.eq(JointBenefitOrder::getOrderSn, baseOrderSn(orderSn));
        }
        String keyword = stringValue(params.get("keyword"));
        if (keyword == null) {
            keyword = stringValue(params.get("phone"));
        }
        if (keyword != null) {
            String text = keyword;
            lqw.and(w -> w.eq(JointBenefitOrder::getPhone, text)
                    .or().like(JointBenefitOrder::getOrderSn, text));
        }
        if (params.get("state") != null && !"".equals(params.get("state"))) {
            lqw.eq(JointBenefitOrder::getState, params.get("state").toString());
        }
        lqw.orderByDesc(JointBenefitOrder::getId);
        com.github.pagehelper.PageHelper.startPage(page, size);
        List<JointBenefitOrder> list = orderMapper.selectList(lqw);
        com.github.pagehelper.PageInfo<JointBenefitOrder> pageInfo = new com.github.pagehelper.PageInfo<>(list);

        List<Map<String, Object>> rows = new ArrayList<>();
        for (JointBenefitOrder order : pageInfo.getList()) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", order.getId());
            row.put("orderSn", order.getOrderSn());
            row.put("customerId", order.getCustomerId());
            Customer customer = customerService.getById(order.getCustomerId());
            if (customer != null) {
                row.put("nickname", customer.getNickname());
            }
            row.put("phone", order.getPhone());
            row.put("amount", order.getAmount());
            row.put("paidCents", order.getPaidCents());
            row.put("state", order.getState());
            row.put("stateText", stateText(order.getState()));
            row.put("crmCardId", order.getCrmCardId());
            row.put("crmValidUntil", order.getCrmValidUntil() == null ? null : order.getCrmValidUntil().toString());
            row.put("payTime", formatTime(order.getPayTime()));
            row.put("refundCents", order.getRefundCents());
            row.put("refundTime", formatTime(order.getRefundTime()));
            row.put("createTime", formatTime(order.getCreateTime()));
            row.put("payError", order.getPayError());
            row.put("tasks", taskRows(order.getOrderSn()));
            rows.add(row);
        }
        result.put("list", rows);
        result.put("total", pageInfo.getTotal());
        result.put("pageNum", pageInfo.getPageNum());
        result.put("pageSize", pageInfo.getPageSize());
        return result;
    }

    public Map<String, Object> adminPreview(String orderSn) {
        JointBenefitOrder order = findOrder(baseOrderSn(orderSn));
        if (order == null) {
            throw new BusinessException("联合权益订单不存在", 404);
        }
        List<CustomerCoupon> coupons = dispatchService.customerCouponsOf(order.getOrderSn());
        List<CustomerCoupon> locked = dispatchService.lockedLocalCoupons(order.getOrderSn());
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("orderSn", order.getOrderSn());
        view.put("state", order.getState());
        view.put("stateText", stateText(order.getState()));
        view.put("amount", order.getAmount());
        view.put("paidCents", order.getPaidCents());
        view.put("crmCardId", order.getCrmCardId());
        view.put("crmValidUntil", order.getCrmValidUntil() == null ? null : order.getCrmValidUntil().toString());
        view.put("payTime", formatTime(order.getPayTime()));
        view.put("refundCents", order.getRefundCents());
        view.put("localIssued", coupons.size());
        view.put("localUsed", countState(coupons, CouponState.INVALID));
        view.put("localGifted", countState(coupons, CouponState.GIVE));
        view.put("lockedCoupons", locked.size());
        view.put("tasks", taskRows(order.getOrderSn()));
        boolean refundable;
        String policy;
        if (JointBenefitOrder.STATE_REFUNDED.equals(order.getState())) {
            refundable = false;
            policy = "该订单已退款，无需再次操作。";
        } else if (!JointBenefitOrder.STATE_PAID.equals(order.getState())
                && !JointBenefitOrder.STATE_ACTIVE.equals(order.getState())
                && !JointBenefitOrder.STATE_PARTIAL_FAILED.equals(order.getState())) {
            refundable = false;
            policy = "订单未支付，不能退款。";
        } else if (!locked.isEmpty()) {
            refundable = false;
            policy = "轻疗服务券已使用或已赠送，不能整单退款。";
        } else {
            refundable = true;
            policy = "四项权益均未使用时才能整单退款；执行时会向在场/时叙/会员中心校验，任一已使用会拒绝。";
        }
        view.put("refundable", refundable);
        view.put("policy", policy);
        return view;
    }

    /** 后台补发失败任务：立即跑一轮并返回最新状态。 */
    public Map<String, Object> adminRetry(String orderSn) {
        JointBenefitOrder order = findOrder(baseOrderSn(orderSn));
        if (order == null) {
            throw new BusinessException("联合权益订单不存在", 404);
        }
        if (JointBenefitOrder.STATE_REFUNDED.equals(order.getState())) {
            throw new BusinessException("该订单已退款，不能补发", 409);
        }
        if (!JointBenefitOrder.STATE_PAID.equals(order.getState())
                && !JointBenefitOrder.STATE_ACTIVE.equals(order.getState())
                && !JointBenefitOrder.STATE_PARTIAL_FAILED.equals(order.getState())) {
            throw new BusinessException("订单未支付，不能补发", 409);
        }
        dispatchService.retryNow(order.getOrderSn());
        return status(null, order.getOrderSn());
    }

    private List<Map<String, Object>> taskRows(String orderSn) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (JointBenefitTask task : dispatchService.tasksOf(orderSn)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("type", task.getTaskType());
            row.put("status", task.getStatus());
            row.put("statusText", taskStatusText(task.getStatus()));
            row.put("attempts", task.getAttempts());
            row.put("lastError", task.getLastError());
            row.put("nextRetryAt", formatTime(task.getNextRetryAt()));
            rows.add(row);
        }
        return rows;
    }

    // ==================== 工具 ====================

    private JointBenefitOrder findOrder(String orderSn) {
        if (orderSn == null || orderSn.isEmpty()) {
            return null;
        }
        return orderMapper.selectBySn(baseOrderSn(orderSn));
    }

    private JointBenefitOrder lockOrder(String orderSn) {
        if (orderSn == null || orderSn.isEmpty()) {
            return null;
        }
        return orderMapper.selectForUpdateBySn(baseOrderSn(orderSn));
    }

    static String baseOrderSn(String merOrdId) {
        if (merOrdId == null) {
            return null;
        }
        String value = merOrdId.trim();
        int index = value.lastIndexOf('A');
        if (index > 0 && value.length() - index == 4) {
            return value.substring(0, index);
        }
        return value;
    }

    private String unionIdOf(String openId) {
        if (!hasText(openId)) {
            return null;
        }
        CustomerWx wx = customerWxService.getOne(new LambdaQueryWrapper<CustomerWx>()
                .eq(CustomerWx::getMaOpenId, openId)
                .last("limit 1"));
        return wx == null ? null : wx.getUnionId();
    }

    private static int countState(List<CustomerCoupon> coupons, CouponState state) {
        return (int) coupons.stream()
                .filter(c -> state.getValue().equals(c.getState()))
                .count();
    }

    private static String stateText(String state) {
        if (state == null) {
            return "-";
        }
        switch (state) {
            case JointBenefitOrder.STATE_CREATED:
                return "待支付";
            case JointBenefitOrder.STATE_PAID:
                return "已支付（发放中）";
            case JointBenefitOrder.STATE_ACTIVE:
                return "已生效";
            case JointBenefitOrder.STATE_PARTIAL_FAILED:
                return "部分权益发放失败";
            case JointBenefitOrder.STATE_REFUNDED:
                return "已退款";
            default:
                return state;
        }
    }

    private static String taskStatusText(String status) {
        if (status == null) {
            return "待发放";
        }
        switch (status) {
            case JointBenefitTask.STATUS_PENDING:
                return "待发放";
            case JointBenefitTask.STATUS_RUNNING:
                return "发放中";
            case JointBenefitTask.STATUS_SUCCESS:
                return "已发放";
            case JointBenefitTask.STATUS_FAILED:
                return "发放失败，自动重试中";
            case JointBenefitTask.STATUS_CANCELED:
                return "已撤销";
            default:
                return status;
        }
    }

    private static String normalizePhone(String phone) {
        if (phone == null) {
            return null;
        }
        String digits = phone.replaceAll("[^0-9]", "");
        return digits.matches("^1\\d{10}$") ? digits : null;
    }

    private static BigDecimal centsToYuan(int cents) {
        return BigDecimal.valueOf(cents).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
    }

    private static String formatTime(LocalDateTime time) {
        return time == null ? null : time.format(DISPLAY_TIME);
    }

    private static String stringValue(Object value) {
        if (value == null) {
            return null;
        }
        String text = value.toString().trim();
        return text.isEmpty() ? null : text;
    }

    private static boolean hasText(String value) {
        return value != null && !value.trim().isEmpty();
    }

    private static String truncate(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() > max ? value.substring(0, max) : value;
    }

    private static int parseInt(Object value, int fallback) {
        try {
            return Integer.parseInt(String.valueOf(value));
        } catch (RuntimeException e) {
            return fallback;
        }
    }
}