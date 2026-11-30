package com.macro.mall.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.consts.RedisKey;
import com.macro.mall.entity.GiftCard;
import com.macro.mall.entity.GiftCardPayment;
import com.macro.mall.entity.GiftCardPrepaidLog;
import com.macro.mall.entity.Order;
import com.macro.mall.enums.GiftCardStatus;
import com.macro.mall.mapper.GiftCardMapper;
import com.macro.mall.mapper.GiftCardPaymentMapper;
import com.macro.mall.pay.PayChannel;
import com.macro.mall.pay.PayService;
import com.macro.mall.utils.RedisUtil;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.stream.Collectors;

/**
 * 礼品卡收款：二维码收款走汇付（R 前缀单号），银行转账人工登记。
 * 一张卡只收一次；结算成功时若卡待发放则自动发放并记预收台账，已发放的卡只记资金。
 */
@Slf4j
@Service
public class GiftCardPaymentService {

    private static final DateTimeFormatter SN_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String ERROR_REVIEW_PREFIX = "待核对：";

    @Autowired
    private GiftCardPaymentMapper paymentMapper;
    @Autowired
    private GiftCardMapper giftCardMapper;
    @Autowired
    @Lazy
    private GiftCardService giftCardService;
    @Autowired
    private PayService payService;
    @Autowired
    private MemberCardService memberCardService;
    @Autowired
    private RedisUtil redisUtil;
    @Autowired
    private PlatformTransactionManager transactionManager;

    private TransactionTemplate tx() {
        return new TransactionTemplate(transactionManager);
    }

    // ==================== 后台发起收款 ====================

    public Map<String, Object> createQrPayment(Long giftCardId, String method, BigDecimal amount, Long operator) {
        if (operator == null) {
            throw new BusinessException("仅后台管理员可发起收款", 403);
        }
        if (giftCardId == null) {
            throw new BusinessException("请选择礼品卡");
        }
        String normalized = normalizeQrMethod(method);
        BigDecimal payAmount = normalizeAmount(amount);

        synchronized (("giftCardPayCreate:" + giftCardId).intern()) {
            final AtomicBoolean created = new AtomicBoolean(false);
            GiftCardPayment payment = tx().execute(status -> {
                GiftCard card = giftCardService.lockById(giftCardId);
                assertCollectable(card);
                assertNoPaid(card.getId());
                assertNoReview(card.getId());
                GiftCardPayment pending = findByState(card.getId(), GiftCardPayment.STATE_PENDING);
                if (pending != null) {
                    return pending;
                }
                GiftCardPayment record = new GiftCardPayment();
                record.setOrderSn(newOrderSn());
                record.setGiftCardId(card.getId());
                record.setCode(card.getCode());
                record.setShopId(card.getShopId());
                record.setActivityId(card.getActivityId());
                record.setMethod(normalized);
                record.setChannel(channelOf(normalized));
                record.setAmount(payAmount);
                record.setState(GiftCardPayment.STATE_PENDING);
                record.setOperator(operator);
                if (paymentMapper.insert(record) != 1) {
                    throw new BusinessException("收款单保存失败");
                }
                created.set(true);
                return record;
            });
            if (payment == null || !created.get()) {
                return paymentView(payment, memberCardService.isTestMode(), true);
            }

            if (memberCardService.isTestMode()) {
                return paymentView(payment, true, false);
            }

            try {
                Order payOrder = new Order();
                payOrder.setId(payment.getId());
                payOrder.setCode(payment.getOrderSn());
                payOrder.setPayAmount(payment.getAmount());
                payOrder.setPayType(0);
                payOrder.setShopId(payment.getShopId());
                payOrder.setPayChannel(payment.getChannel());
                payOrder.setProductTitle(productTitle(payment));
                Map<String, String> payResult = payService.generatePay(payOrder, null, payOrder.getProductTitle());
                String merOrdId = payResult == null ? null : payResult.get("orderSn");
                payment.setMerOrdId(merOrdId);
                paymentMapper.updateById(payment);
                return paymentView(payment, false, false);
            } catch (RuntimeException e) {
                log.warn("礼品卡收款出码失败, orderSn={}, error={}", payment.getOrderSn(), e.getMessage());
                payment.setState(GiftCardPayment.STATE_CANCELED);
                payment.setRemark("发起支付失败");
                payment.setPayError(truncate(e.getMessage()));
                paymentMapper.updateById(payment);
                throw new BusinessException("发起支付失败，请稍后重试");
            }
        }
    }

    public Map<String, Object> bankConfirm(Long giftCardId, BigDecimal amount, String receiveDate,
                                           String remark, Long operator) {
        if (operator == null) {
            throw new BusinessException("仅后台管理员可登记收款", 403);
        }
        if (giftCardId == null) {
            throw new BusinessException("请选择礼品卡");
        }
        BigDecimal payAmount = normalizeAmount(amount);
        LocalDate received = parseReceiveDate(receiveDate);
        String trimmedRemark = StringUtils.hasText(remark) ? remark.trim() : null;
        if (trimmedRemark != null && trimmedRemark.length() > 200) {
            throw new BusinessException("备注不能超过 200 个字");
        }

        synchronized (("giftCardPayCreate:" + giftCardId).intern()) {
            return tx().execute(status -> {
                GiftCard card = giftCardService.lockById(giftCardId);
                assertCollectable(card);
                assertNoPaid(card.getId());
                assertNoOpenPayment(card.getId());

                GiftCardPayment record = new GiftCardPayment();
                record.setOrderSn(newOrderSn());
                record.setGiftCardId(card.getId());
                record.setCode(card.getCode());
                record.setShopId(card.getShopId());
                record.setActivityId(card.getActivityId());
                record.setMethod(GiftCardPayment.METHOD_BANK);
                record.setChannel(GiftCardPayment.METHOD_BANK);
                record.setAmount(payAmount);
                record.setState(GiftCardPayment.STATE_PAID);
                record.setReceivedDate(received);
                record.setPayTime(LocalDateTime.now());
                record.setRemark(trimmedRemark);
                record.setOperator(operator);
                if (paymentMapper.insert(record) != 1) {
                    throw new BusinessException("收款记录保存失败");
                }
                applyPaidCard(card, operator);
                return paymentView(record, false, false);
            });
        }
    }

    public Map<String, Object> payStatus(String orderSn) {
        GiftCardPayment payment = findBySn(clean(orderSn));
        if (payment == null) {
            throw new BusinessException("收款单不存在", 404);
        }
        return paymentView(payment, memberCardService.isTestMode(), false);
    }

    public void cancel(String orderSn, Long operator) {
        String sn = clean(orderSn);
        tx().executeWithoutResult(status -> {
            GiftCardPayment payment = paymentMapper.selectForUpdateBySn(sn);
            if (payment == null) {
                throw new BusinessException("收款单不存在", 404);
            }
            if (GiftCardPayment.STATE_PAID.equals(payment.getState())) {
                throw new BusinessException("已收款，不能取消");
            }
            if (GiftCardPayment.STATE_REVIEW.equals(payment.getState())) {
                throw new BusinessException("该笔款项待核对，请在收款记录中处理");
            }
            if (GiftCardPayment.STATE_CANCELED.equals(payment.getState())) {
                return;
            }
            payment.setState(GiftCardPayment.STATE_CANCELED);
            payment.setRemark("关闭收款码" + (operator == null ? "" : "（操作人 " + operator + "）"));
            paymentMapper.updateById(payment);
        });
    }

    public Map<String, Object> mockPay(String orderSn) {
        if (!memberCardService.isTestMode()) {
            throw new BusinessException("当前环境不支持模拟支付", 403);
        }
        String sn = clean(orderSn);
        return tx().execute(status -> {
            GiftCardPayment payment = paymentMapper.selectForUpdateBySn(sn);
            if (payment == null) {
                throw new BusinessException("收款单不存在", 404);
            }
            if (GiftCardPayment.STATE_PAID.equals(payment.getState())) {
                return paymentView(payment, true, false);
            }
            if (GiftCardPayment.STATE_CANCELED.equals(payment.getState())) {
                throw new BusinessException("收款单已取消，不能模拟支付");
            }
            if (GiftCardPayment.STATE_REVIEW.equals(payment.getState())) {
                throw new BusinessException("该笔款项待核对，不能模拟支付");
            }
            settleInTransaction(payment.getOrderSn(), payment.getAmount(), "MOCK-" + sn,
                    "MOCK-" + System.currentTimeMillis(), null, payment.getChannel());
            return paymentView(paymentMapper.selectById(payment.getId()), true, false);
        });
    }

    public void voidReview(Long id, String reason, Long operator) {
        if (!StringUtils.hasText(reason)) {
            throw new BusinessException("请填写作废原因");
        }
        tx().executeWithoutResult(status -> {
            GiftCardPayment payment = paymentMapper.selectForUpdateById(id);
            if (payment == null) {
                throw new BusinessException("收款记录不存在", 404);
            }
            if (!GiftCardPayment.STATE_REVIEW.equals(payment.getState())) {
                throw new BusinessException("只有待核对的收款记录可以作废");
            }
            payment.setState(GiftCardPayment.STATE_CANCELED);
            payment.setRemark("作废：" + reason.trim()
                    + (operator == null ? "" : "（操作人 " + operator + "）"));
            paymentMapper.updateById(payment);
        });
    }

    // ==================== 汇付回调 ====================

    public boolean isPaymentSn(String merOrdId) {
        String base = baseOrderSn(merOrdId);
        if (base == null || !base.startsWith("R")) {
            return false;
        }
        return paymentMapper.selectCount(new LambdaQueryWrapper<GiftCardPayment>()
                .eq(GiftCardPayment::getOrderSn, base)) > 0;
    }

    /**
     * 汇付支付成功回调。失败时抛出，让汇付继续重试；金额不符/卡失效/重复支付只转待核对，不自动退款。
     */
    public void handlePayCallback(String merOrdId, BigDecimal transAmount, String hfSeqId,
                                  String partyOrderId, String outTransId, String payChannel) {
        String orderSn = baseOrderSn(merOrdId);
        try {
            tx().executeWithoutResult(status -> settleInTransaction(orderSn, transAmount, hfSeqId,
                    partyOrderId, outTransId, payChannel));
        } catch (RuntimeException e) {
            log.error("礼品卡收款结算失败，等待汇付重试, orderSn={}, error={}", orderSn, e.getMessage());
            throw e;
        }
    }

    private void settleInTransaction(String orderSn, BigDecimal transAmount, String hfSeqId,
                                     String partyOrderId, String outTransId, String payChannel) {
        GiftCardPayment payment = paymentMapper.selectForUpdateBySn(orderSn);
        if (payment == null) {
            log.warn("礼品卡收款回调找不到收款单, orderSn={}", orderSn);
            return;
        }
        if (GiftCardPayment.STATE_PAID.equals(payment.getState())) {
            if (StringUtils.hasText(hfSeqId) && StringUtils.hasText(payment.getHfSeqId())
                    && !hfSeqId.equals(payment.getHfSeqId())) {
                log.error("礼品卡收款重复流水, orderSn={}, 原流水={}, 新流水={}",
                        orderSn, payment.getHfSeqId(), hfSeqId);
            }
            return;
        }
        if (GiftCardPayment.STATE_REVIEW.equals(payment.getState())) {
            log.warn("礼品卡收款已待核对，忽略回调, orderSn={}, hfSeqId={}", orderSn, hfSeqId);
            return;
        }
        if (transAmount == null || transAmount.compareTo(payment.getAmount()) != 0) {
            markReview(payment, hfSeqId, partyOrderId, outTransId, payChannel,
                    "回调金额 " + (transAmount == null ? "-" : transAmount.toPlainString())
                            + " 元与应收 " + payment.getAmount().toPlainString() + " 元不一致");
            return;
        }
        GiftCard card = giftCardMapper.selectOne(new LambdaQueryWrapper<GiftCard>()
                .eq(GiftCard::getId, payment.getGiftCardId())
                .last("FOR UPDATE"));
        if (card == null) {
            markReview(payment, hfSeqId, partyOrderId, outTransId, payChannel, "礼品卡不存在");
            return;
        }
        if (GiftCardStatus.EXPIRED.getValue().equals(card.getStatus())) {
            markReview(payment, hfSeqId, partyOrderId, outTransId, payChannel, "礼品卡已失效，款项需核对退款");
            return;
        }
        Long otherPaid = paymentMapper.selectCount(new LambdaQueryWrapper<GiftCardPayment>()
                .eq(GiftCardPayment::getGiftCardId, card.getId())
                .eq(GiftCardPayment::getState, GiftCardPayment.STATE_PAID)
                .ne(GiftCardPayment::getId, payment.getId()));
        if (otherPaid != null && otherPaid > 0) {
            markReview(payment, hfSeqId, partyOrderId, outTransId, payChannel, "重复支付：该卡已有收款成功记录");
            return;
        }

        String channel = resolveChannel(payChannel, payment);
        payment.setChannel(channel);
        payment.setMethod(methodOf(channel));
        payment.setState(GiftCardPayment.STATE_PAID);
        payment.setHfSeqId(hfSeqId);
        payment.setPartyOrderId(partyOrderId);
        payment.setOutTransId(outTransId);
        payment.setReceivedDate(LocalDate.now());
        payment.setPayTime(LocalDateTime.now());
        payment.setPayError(null);
        applyPaidCard(card, payment.getOperator());
        paymentMapper.updateById(payment);
        redisUtil.setStringDay(RedisKey.ORDER_PAYED + orderSn, orderSn, 1);
    }

    private void applyPaidCard(GiftCard card, Long operator) {
        if (!GiftCardStatus.TO_BE_DISTRIBUTED.getValue().equals(card.getStatus())) {
            return;
        }
        card.setStatus(GiftCardStatus.TO_BE_RECEIVED.getValue());
        card.setDistributionTime(LocalDateTime.now());
        card.setDistributionUser(operator);
        giftCardMapper.updateById(card);
        giftCardService.recordPrepaid(Collections.singletonList(card), GiftCardPrepaidLog.DISTRIBUTE, operator);
    }

    private void markReview(GiftCardPayment payment, String hfSeqId, String partyOrderId,
                            String outTransId, String payChannel, String reason) {
        payment.setState(GiftCardPayment.STATE_REVIEW);
        payment.setHfSeqId(hfSeqId);
        payment.setPartyOrderId(partyOrderId);
        payment.setOutTransId(outTransId);
        if (StringUtils.hasText(payChannel)) {
            payment.setChannel(payChannel);
        }
        payment.setPayError(truncate(reason));
        paymentMapper.updateById(payment);
        log.error("礼品卡收款待核对, orderSn={}, reason={}", payment.getOrderSn(), reason);
    }

    // ==================== 出码辅助 ====================

    /** 支付宝正扫出码前校验并记下实际渠道。 */
    public Order buildQrPayOrder(String orderSn, String payChannel) {
        GiftCardPayment payment = requirePending(orderSn);
        payment.setChannel(payChannel);
        payment.setMethod(methodOf(payChannel));
        paymentMapper.updateById(payment);
        return syntheticOrder(payment, payChannel);
    }

    /** 微信扫码落地页建支付参数前校验并记下渠道。 */
    public Order buildWxPayOrder(String orderSn) {
        GiftCardPayment payment = requirePending(orderSn);
        payment.setChannel(PayChannel.WX_WAP_SCAN);
        payment.setMethod(GiftCardPayment.METHOD_WECHAT);
        paymentMapper.updateById(payment);
        return syntheticOrder(payment, PayChannel.WX_WAP_PAY);
    }

    /** 微信落地页 order/info：只暴露 wx.html 需要的字段。 */
    public Map<String, Object> wxOrderInfo(String orderSn) {
        GiftCardPayment payment = requirePending(orderSn);
        Map<String, Object> orderInfo = new LinkedHashMap<>();
        orderInfo.put("id", payment.getId());
        orderInfo.put("code", payment.getOrderSn());
        orderInfo.put("payAmount", payment.getAmount());
        orderInfo.put("productTitle", productTitle(payment));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("orderInfo", orderInfo);
        return result;
    }

    private GiftCardPayment requirePending(String orderSn) {
        GiftCardPayment payment = findBySn(clean(orderSn));
        if (payment == null) {
            throw new BusinessException("收款单不存在", 404);
        }
        if (!GiftCardPayment.STATE_PENDING.equals(payment.getState())) {
            throw new BusinessException(GiftCardPayment.STATE_PAID.equals(payment.getState())
                    ? "该收款单已收款" : "该收款单已取消");
        }
        return payment;
    }

    private Order syntheticOrder(GiftCardPayment payment, String payChannel) {
        Order order = new Order();
        order.setId(payment.getId());
        order.setCode(payment.getOrderSn());
        order.setPayAmount(payment.getAmount());
        order.setPayType(0);
        order.setShopId(payment.getShopId());
        order.setPayChannel(payChannel);
        order.setProductTitle(productTitle(payment));
        return order;
    }

    // ==================== 查询与列表回填 ====================

    public Map<String, Object> paymentPage(Map<String, Object> params) {
        int pageNum = parsePositive(params.get("pageNum"), 1);
        int pageSize = Math.min(parsePositive(params.get("pageSize"), 20), 200);
        Map<String, Object> query = new HashMap<>();
        for (String key : new String[]{"state", "method", "code", "startDate", "endDate"}) {
            Object v = params.get(key);
            if (v != null && StringUtils.hasText(v.toString())) {
                query.put(key, v.toString().trim());
            }
        }
        query.put("offset", (pageNum - 1) * pageSize);
        query.put("size", pageSize);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("list", paymentMapper.page(query));
        result.put("total", paymentMapper.countPage(query));
        result.put("summary", paymentMapper.summary(query));
        return result;
    }

    /** 列表页批量回填最新收款：待核对优先暴露，其次已收款/待支付。 */
    public void enrich(List<GiftCard> cards) {
        if (CollectionUtils.isEmpty(cards)) {
            return;
        }
        List<Long> ids = cards.stream().map(GiftCard::getId).filter(Objects::nonNull).collect(Collectors.toList());
        if (ids.isEmpty()) {
            return;
        }
        List<GiftCardPayment> payments = paymentMapper.selectList(new LambdaQueryWrapper<GiftCardPayment>()
                .in(GiftCardPayment::getGiftCardId, ids)
                .orderByDesc(GiftCardPayment::getId));
        Map<Long, List<GiftCardPayment>> grouped = payments.stream()
                .collect(Collectors.groupingBy(GiftCardPayment::getGiftCardId));
        for (GiftCard card : cards) {
            List<GiftCardPayment> list = grouped.get(card.getId());
            if (CollectionUtils.isEmpty(list)) {
                continue;
            }
            GiftCardPayment review = firstOfState(list, GiftCardPayment.STATE_REVIEW);
            GiftCardPayment paid = firstOfState(list, GiftCardPayment.STATE_PAID);
            GiftCardPayment pending = firstOfState(list, GiftCardPayment.STATE_PENDING);
            GiftCardPayment canceled = firstOfState(list, GiftCardPayment.STATE_CANCELED);
            GiftCardPayment stateSource = review != null ? review
                    : paid != null ? paid
                    : pending != null ? pending : canceled;
            if (stateSource == null) {
                continue;
            }
            card.setPaymentState(stateSource.getState());
            GiftCardPayment moneySource = paid != null ? paid : (review != null ? review : pending);
            if (moneySource != null) {
                card.setPayMethod(moneySource.getMethod());
                card.setPayAmount(paid != null ? paid.getAmount() : null);
                card.setReceivedDate(paid == null ? null : paid.getReceivedDate());
                card.setPayTime(paid == null ? null : paid.getPayTime());
            }
        }
    }

    /** 单卡存在未完成/待核对收款时，禁止失效。 */
    public boolean hasOpenPayment(Long giftCardId) {
        return paymentMapper.selectCount(new LambdaQueryWrapper<GiftCardPayment>()
                .eq(GiftCardPayment::getGiftCardId, giftCardId)
                .in(GiftCardPayment::getState, Arrays.asList(
                        GiftCardPayment.STATE_PENDING, GiftCardPayment.STATE_REVIEW))) > 0;
    }

    public Set<Long> openPaymentCardIds(List<Long> giftCardIds) {
        if (CollectionUtils.isEmpty(giftCardIds)) {
            return Collections.emptySet();
        }
        List<GiftCardPayment> list = paymentMapper.selectList(new LambdaQueryWrapper<GiftCardPayment>()
                .in(GiftCardPayment::getGiftCardId, giftCardIds)
                .in(GiftCardPayment::getState, Arrays.asList(
                        GiftCardPayment.STATE_PENDING, GiftCardPayment.STATE_REVIEW)));
        return list.stream().map(GiftCardPayment::getGiftCardId).collect(Collectors.toSet());
    }

    // ==================== 基础校验与工具 ====================

    private void assertCollectable(GiftCard card) {
        if (card == null) {
            throw new BusinessException("礼品卡不存在", 404);
        }
        Integer status = card.getStatus();
        if (GiftCardStatus.EXPIRED.getValue().equals(status)) {
            throw new BusinessException("礼品卡已失效，不能收款");
        }
        if (status == null || (!GiftCardStatus.TO_BE_DISTRIBUTED.getValue().equals(status)
                && !GiftCardStatus.TO_BE_RECEIVED.getValue().equals(status)
                && !GiftCardStatus.RECEIVED.getValue().equals(status))) {
            throw new BusinessException("礼品卡状态异常，不能收款");
        }
    }

    private void assertNoPaid(Long giftCardId) {
        Long count = paymentMapper.selectCount(new LambdaQueryWrapper<GiftCardPayment>()
                .eq(GiftCardPayment::getGiftCardId, giftCardId)
                .eq(GiftCardPayment::getState, GiftCardPayment.STATE_PAID));
        if (count != null && count > 0) {
            throw new BusinessException("该礼品卡已收款，不能重复收款");
        }
    }

    private void assertNoReview(Long giftCardId) {
        if (findByState(giftCardId, GiftCardPayment.STATE_REVIEW) != null) {
            throw new BusinessException("该礼品卡有款项待核对，请先在收款记录中处理");
        }
    }

    private void assertNoOpenPayment(Long giftCardId) {
        assertNoReview(giftCardId);
        if (findByState(giftCardId, GiftCardPayment.STATE_PENDING) != null) {
            throw new BusinessException("该礼品卡有未完成的收款码，请先取消后再登记转账");
        }
    }

    private GiftCardPayment findByState(Long giftCardId, String state) {
        return paymentMapper.selectOne(new LambdaQueryWrapper<GiftCardPayment>()
                .eq(GiftCardPayment::getGiftCardId, giftCardId)
                .eq(GiftCardPayment::getState, state)
                .orderByDesc(GiftCardPayment::getId)
                .last("limit 1"));
    }

    private GiftCardPayment firstOfState(List<GiftCardPayment> list, String state) {
        return list.stream().filter(e -> state.equals(e.getState())).findFirst().orElse(null);
    }

    private GiftCardPayment findBySn(String orderSn) {
        if (!StringUtils.hasText(orderSn)) {
            return null;
        }
        return paymentMapper.selectOne(new LambdaQueryWrapper<GiftCardPayment>()
                .eq(GiftCardPayment::getOrderSn, orderSn)
                .last("limit 1"));
    }

    private Map<String, Object> paymentView(GiftCardPayment payment, boolean testMode, boolean resumed) {
        Map<String, Object> view = new LinkedHashMap<>();
        if (payment == null) {
            return view;
        }
        view.put("orderSn", payment.getOrderSn());
        view.put("giftCardId", payment.getGiftCardId());
        view.put("code", payment.getCode());
        view.put("amount", payment.getAmount());
        view.put("method", payment.getMethod());
        view.put("channel", payment.getChannel());
        view.put("state", payment.getState());
        view.put("receivedDate", payment.getReceivedDate() == null ? null : payment.getReceivedDate().toString());
        view.put("payTime", payment.getPayTime() == null ? null
                : payment.getPayTime().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
        view.put("remark", payment.getRemark());
        view.put("payError", payment.getPayError());
        view.put("testMode", testMode);
        view.put("resumed", resumed);
        return view;
    }

    private String normalizeQrMethod(String method) {
        if (!StringUtils.hasText(method)) {
            throw new BusinessException("请选择收款方式");
        }
        String m = method.trim().toUpperCase(Locale.ROOT);
        if ("ALIPAY".equals(m) || "A_NATIVE".equals(m)) {
            return GiftCardPayment.METHOD_ALIPAY;
        }
        if ("WECHAT".equals(m) || "WX".equals(m) || "WX_WAP_SCAN".equals(m)) {
            return GiftCardPayment.METHOD_WECHAT;
        }
        if (GiftCardPayment.METHOD_BANK.equals(m)) {
            throw new BusinessException("银行转账请使用转账登记接口");
        }
        throw new BusinessException("不支持的收款方式");
    }

    private BigDecimal normalizeAmount(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0) {
            throw new BusinessException("收款金额必须大于 0");
        }
        if (amount.stripTrailingZeros().scale() > 2) {
            throw new BusinessException("收款金额最多两位小数");
        }
        return amount.setScale(2, RoundingMode.HALF_UP);
    }

    private LocalDate parseReceiveDate(String raw) {
        if (!StringUtils.hasText(raw)) {
            throw new BusinessException("请选择收款日期");
        }
        LocalDate date;
        try {
            date = LocalDate.parse(raw.trim());
        } catch (RuntimeException e) {
            throw new BusinessException("收款日期格式应为 yyyy-MM-dd");
        }
        if (date.isAfter(LocalDate.now())) {
            throw new BusinessException("收款日期不能晚于今天");
        }
        return date;
    }

    private String channelOf(String method) {
        return GiftCardPayment.METHOD_ALIPAY.equals(method) ? PayChannel.A_NATIVE : PayChannel.WX_WAP_SCAN;
    }

    private String methodOf(String channel) {
        if (PayChannel.A_NATIVE.equals(channel)) {
            return GiftCardPayment.METHOD_ALIPAY;
        }
        if (GiftCardPayment.METHOD_BANK.equals(channel)) {
            return GiftCardPayment.METHOD_BANK;
        }
        return GiftCardPayment.METHOD_WECHAT;
    }

    private String resolveChannel(String payChannel, GiftCardPayment payment) {
        if (StringUtils.hasText(payChannel) && (PayChannel.A_NATIVE.equals(payChannel)
                || PayChannel.WX_WAP_SCAN.equals(payChannel))) {
            return payChannel;
        }
        return StringUtils.hasText(payment.getChannel()) ? payment.getChannel() : PayChannel.A_NATIVE;
    }

    private String productTitle(GiftCardPayment payment) {
        return "礼品卡-" + (StringUtils.hasText(payment.getCode()) ? payment.getCode() : payment.getOrderSn());
    }

    private String newOrderSn() {
        return "R" + LocalDateTime.now().format(SN_TIME) + String.format("%04d", RANDOM.nextInt(10000));
    }

    public static String baseOrderSn(String merOrdId) {
        if (merOrdId == null) {
            return null;
        }
        int index = merOrdId.lastIndexOf('A');
        return index > 0 ? merOrdId.substring(0, index) : merOrdId;
    }

    private String clean(String orderSn) {
        String base = baseOrderSn(orderSn);
        return base == null ? null : base.trim();
    }

    private static String truncate(String value) {
        if (value == null) {
            return null;
        }
        return value.length() > 255 ? value.substring(0, 255) : value;
    }

    private static int parsePositive(Object value, int fallback) {
        try {
            int parsed = Integer.parseInt(String.valueOf(value));
            return parsed > 0 ? parsed : fallback;
        } catch (RuntimeException e) {
            return fallback;
        }
    }
}
