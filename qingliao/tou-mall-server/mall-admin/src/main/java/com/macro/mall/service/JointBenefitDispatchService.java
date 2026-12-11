package com.macro.mall.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.crm.brand.BrandMemberClient;
import com.macro.mall.crm.brand.BrandMemberException;
import com.macro.mall.entity.Coupon;
import com.macro.mall.entity.CustomerCoupon;
import com.macro.mall.entity.JointBenefitCoupon;
import com.macro.mall.entity.JointBenefitOrder;
import com.macro.mall.entity.JointBenefitTask;
import com.macro.mall.enums.CouponState;
import com.macro.mall.enums.CustomerCouponType;
import com.macro.mall.enums.NormalState;
import com.macro.mall.joint.JointBenefitHookClient;
import com.macro.mall.joint.JointBenefitProperties;
import com.macro.mall.mapper.JointBenefitCouponMapper;
import com.macro.mall.mapper.JointBenefitOrderMapper;
import com.macro.mall.mapper.JointBenefitTaskMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.stream.Collectors;

/**
 * 联合权益发放调度：支付成功后发本地券、开 CRM 会员卡、向在场/时叙推送待领取记录。
 *
 * <p>任务按 (order_sn, task_type) 唯一，任务行用条件更新领取（PENDING/FAILED → RUNNING 并带
 * 租约），多线程/多实例不会并发执行同一任务；失败按 1 分钟起、10 分钟封顶退避重试，
 * 外部接口全部幂等（CRM 幂等键、跨端按订单号去重），重试不会重复发券。</p>
 */
@Slf4j
@Service
public class JointBenefitDispatchService {

    private static final int LEASE_MINUTES = 5;
    private static final int BASE_RETRY_SECONDS = 60;
    private static final int MAX_RETRY_SECONDS = 600;
    private static final int DUE_BATCH = 50;
    private static final DateTimeFormatter CRM_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss+08:00");
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    private static final List<String> DISPATCH_TYPES = Collections.unmodifiableList(Arrays.asList(
            JointBenefitTask.LOCAL_COUPONS, JointBenefitTask.CRM_CARD,
            JointBenefitTask.PUSH_PRESENCE, JointBenefitTask.PUSH_SHIXU));

    private final JointBenefitOrderMapper orderMapper;
    private final JointBenefitTaskMapper taskMapper;
    private final JointBenefitCouponMapper benefitCouponMapper;
    private final JointBenefitProperties properties;
    private final JointBenefitHookClient hookClient;
    private final BrandMemberClient brandMemberClient;
    private final CustomerCouponService customerCouponService;
    private final CouponService couponService;
    private final TransactionTemplate tx;
    private final AtomicBoolean ticking = new AtomicBoolean(false);

    public JointBenefitDispatchService(JointBenefitOrderMapper orderMapper,
                                       JointBenefitTaskMapper taskMapper,
                                       JointBenefitCouponMapper benefitCouponMapper,
                                       JointBenefitProperties properties,
                                       JointBenefitHookClient hookClient,
                                       BrandMemberClient brandMemberClient,
                                       CustomerCouponService customerCouponService,
                                       CouponService couponService,
                                       PlatformTransactionManager transactionManager) {
        this.orderMapper = orderMapper;
        this.taskMapper = taskMapper;
        this.benefitCouponMapper = benefitCouponMapper;
        this.properties = properties;
        this.hookClient = hookClient;
        this.brandMemberClient = brandMemberClient;
        this.customerCouponService = customerCouponService;
        this.couponService = couponService;
        this.tx = new TransactionTemplate(transactionManager);
    }

    /** 支付结算事务内建任务；重复回调由唯一键兜住。 */
    public void ensureDispatchTasks(String orderSn) {
        for (String type : DISPATCH_TYPES) {
            ensureTask(orderSn, type);
        }
    }

    private void ensureTask(String orderSn, String type) {
        Long count = taskMapper.selectCount(new LambdaQueryWrapper<JointBenefitTask>()
                .eq(JointBenefitTask::getOrderSn, orderSn)
                .eq(JointBenefitTask::getTaskType, type));
        if (count != null && count > 0) {
            return;
        }
        JointBenefitTask task = new JointBenefitTask();
        task.setOrderSn(orderSn);
        task.setTaskType(type);
        task.setStatus(JointBenefitTask.STATUS_PENDING);
        task.setAttempts(0);
        task.setNextRetryAt(LocalDateTime.now());
        try {
            taskMapper.insert(task);
        } catch (RuntimeException e) {
            // 并发建任务撞唯一键：已有任务，忽略
            if (taskMapper.selectCount(new LambdaQueryWrapper<JointBenefitTask>()
                    .eq(JointBenefitTask::getOrderSn, orderSn)
                    .eq(JointBenefitTask::getTaskType, type)) == 0) {
                throw e;
            }
        }
    }

    /** 支付回调线程只负责踢一脚，外部调用全部在这个异步方法里做。 */
    @Async("ppzAsync")
    public void dispatchAsync(String orderSn) {
        try {
            runOrder(orderSn);
        } catch (RuntimeException e) {
            // 失败已落在任务行，调度器会继续重试；这里只记录
            log.warn("联合权益发放失败待重试, orderSn={}, error={}", orderSn, e.getMessage());
        }
    }

    /** 同步执行一轮：逐任务领取并执行，最后回写订单聚合状态。 */
    public void runOrder(String orderSn) {
        JointBenefitOrder order = orderMapper.selectBySn(orderSn);
        if (order == null) {
            return;
        }
        if (!JointBenefitOrder.STATE_PAID.equals(order.getState())
                && !JointBenefitOrder.STATE_ACTIVE.equals(order.getState())
                && !JointBenefitOrder.STATE_PARTIAL_FAILED.equals(order.getState())) {
            return;
        }
        for (String type : DISPATCH_TYPES) {
            JointBenefitTask task = acquire(orderSn, type);
            if (task == null) {
                continue;
            }
            try {
                switch (type) {
                    case JointBenefitTask.LOCAL_COUPONS:
                        runLocalCoupons(order);
                        break;
                    case JointBenefitTask.CRM_CARD:
                        runCrmCard(order);
                        break;
                    case JointBenefitTask.PUSH_PRESENCE:
                        hookClient.pushPresence(order);
                        break;
                    case JointBenefitTask.PUSH_SHIXU:
                        hookClient.pushShixu(order);
                        break;
                    default:
                        throw new IllegalStateException("未知任务类型 " + type);
                }
                finish(task, true, null);
            } catch (RuntimeException e) {
                JointBenefitOrder fresh = orderMapper.selectBySn(orderSn);
                if (fresh != null && JointBenefitOrder.STATE_REFUNDED.equals(fresh.getState())) {
                    // 退款已撤销权益，迟到的发放不再重试
                    finish(task, false, "订单已退款，任务取消");
                    cancelTask(task.getId());
                    continue;
                }
                finish(task, false, messageOf(e));
                log.warn("联合权益任务失败待重试, orderSn={}, type={}, error={}", orderSn, type, messageOf(e));
            }
        }
        refreshOrderState(orderSn);
    }

    /** 任务行条件更新领取：PENDING/FAILED 到期可领；RUNNING 超过租约也可领（进程中断兜底）。 */
    private JointBenefitTask acquire(String orderSn, String type) {
        LocalDateTime now = LocalDateTime.now();
        int rows = taskMapper.update(null, new LambdaUpdateWrapper<JointBenefitTask>()
                .set(JointBenefitTask::getStatus, JointBenefitTask.STATUS_RUNNING)
                .setSql("attempts = attempts + 1")
                .set(JointBenefitTask::getNextRetryAt, now.plusMinutes(LEASE_MINUTES))
                .eq(JointBenefitTask::getOrderSn, orderSn)
                .eq(JointBenefitTask::getTaskType, type)
                .in(JointBenefitTask::getStatus, JointBenefitTask.STATUS_PENDING, JointBenefitTask.STATUS_FAILED)
                .and(w -> w.isNull(JointBenefitTask::getNextRetryAt)
                        .or().le(JointBenefitTask::getNextRetryAt, now)));
        if (rows == 0) {
            rows = taskMapper.update(null, new LambdaUpdateWrapper<JointBenefitTask>()
                    .set(JointBenefitTask::getStatus, JointBenefitTask.STATUS_RUNNING)
                    .setSql("attempts = attempts + 1")
                    .set(JointBenefitTask::getNextRetryAt, now.plusMinutes(LEASE_MINUTES))
                    .eq(JointBenefitTask::getOrderSn, orderSn)
                    .eq(JointBenefitTask::getTaskType, type)
                    .eq(JointBenefitTask::getStatus, JointBenefitTask.STATUS_RUNNING)
                    .le(JointBenefitTask::getNextRetryAt, now));
        }
        if (rows == 0) {
            return null;
        }
        return taskMapper.selectOne(new LambdaQueryWrapper<JointBenefitTask>()
                .eq(JointBenefitTask::getOrderSn, orderSn)
                .eq(JointBenefitTask::getTaskType, type)
                .last("limit 1"));
    }

    private void finish(JointBenefitTask task, boolean success, String error) {
        LocalDateTime now = LocalDateTime.now();
        LambdaUpdateWrapper<JointBenefitTask> update = new LambdaUpdateWrapper<JointBenefitTask>()
                .eq(JointBenefitTask::getId, task.getId());
        if (success) {
            update.set(JointBenefitTask::getStatus, JointBenefitTask.STATUS_SUCCESS)
                    .set(JointBenefitTask::getLastError, null)
                    .set(JointBenefitTask::getNextRetryAt, null);
        } else {
            int attempts = task.getAttempts() == null ? 1 : task.getAttempts();
            int delay = Math.min(BASE_RETRY_SECONDS * Math.max(1, attempts), MAX_RETRY_SECONDS);
            update.set(JointBenefitTask::getStatus, JointBenefitTask.STATUS_FAILED)
                    .set(JointBenefitTask::getLastError, truncate(error))
                    .set(JointBenefitTask::getNextRetryAt, now.plusSeconds(delay));
        }
        taskMapper.update(null, update);
    }

    private void cancelTask(Long taskId) {
        if (taskId == null) {
            return;
        }
        taskMapper.update(null, new LambdaUpdateWrapper<JointBenefitTask>()
                .set(JointBenefitTask::getStatus, JointBenefitTask.STATUS_CANCELED)
                .set(JointBenefitTask::getNextRetryAt, null)
                .eq(JointBenefitTask::getId, taskId));
    }

    // ==================== 本地券 ====================

    private void runLocalCoupons(JointBenefitOrder order) {
        int target = properties.getCouponCount();
        List<JointBenefitCoupon> existing = benefitCouponMapper.selectList(
                new LambdaQueryWrapper<JointBenefitCoupon>()
                        .eq(JointBenefitCoupon::getOrderSn, order.getOrderSn()));
        if (existing.size() >= target) {
            return;
        }
        Coupon coupon = couponService.getById(properties.getCouponId());
        if (coupon == null) {
            throw new BusinessException("联合权益券模板不存在，请检查 joint-benefit.local-coupon-id");
        }
        if (NormalState.INVALID.getValue().equals(coupon.getState())) {
            throw new BusinessException("联合权益券模板已下架，请先上架券模板");
        }
        int missing = target - existing.size();
        tx.executeWithoutResult(status -> {
            List<CustomerCoupon> coupons = customerCouponService.buildBatch(missing,
                    properties.getCouponId(), order.getCustomerId(), CustomerCouponType.JOINT_BENEFIT,
                    properties.getCouponDays(), null, BigDecimal.ZERO, false);
            if (coupons.isEmpty() || !customerCouponService.saveBatch(coupons)) {
                throw new BusinessException("联合权益本地券发放失败");
            }
            for (CustomerCoupon issued : coupons) {
                JointBenefitCoupon link = new JointBenefitCoupon();
                link.setOrderSn(order.getOrderSn());
                link.setCustomerId(order.getCustomerId());
                link.setCustomerCouponId(issued.getId());
                link.setCouponId(properties.getCouponId());
                benefitCouponMapper.insert(link);
            }
        });
    }

    // ==================== CRM 会员卡 ====================

    private void runCrmCard(JointBenefitOrder order) {
        if (!brandMemberClient.isActive()) {
            throw new BusinessException("品牌会员 CRM 未开启，无法开卡");
        }
        if (order.getCrmCardId() != null && !order.getCrmCardId().isEmpty()) {
            return;
        }
        JsonNode quote = brandMemberClient.quote(String.valueOf(order.getCustomerId()),
                properties.getCrmProductCode());
        int priceCents = quote.path("priceCents").asInt(0);
        String quoteId = quote.path("quoteId").asText("");
        if (priceCents <= 0 || quoteId.isEmpty()) {
            throw new BusinessException("CRM 会员卡报价异常");
        }
        JointBenefitOrder quoteUpdate = new JointBenefitOrder();
        quoteUpdate.setId(order.getId());
        quoteUpdate.setQuoteId(quoteId);
        orderMapper.updateById(quoteUpdate);

        String paidAt = LocalDateTime.now().format(CRM_TIME);
        JsonNode issue = brandMemberClient.issue(quoteId, order.getOrderSn(), priceCents, paidAt,
                ("joint-benefit:issue:" + order.getOrderSn()).substring(0, Math.min(64,
                        ("joint-benefit:issue:" + order.getOrderSn()).length())));
        JsonNode card = issue.path("card");
        String cardId = card.path("cardId").asText("");
        if (cardId.isEmpty()) {
            throw new BusinessException("CRM 开卡返回缺少卡号");
        }
        JointBenefitOrder cardUpdate = new JointBenefitOrder();
        cardUpdate.setId(order.getId());
        cardUpdate.setCrmCardId(cardId);
        String validUntil = card.path("validUntil").asText("");
        if (validUntil.matches("\\d{4}-\\d{2}-\\d{2}")) {
            cardUpdate.setCrmValidUntil(LocalDate.parse(validUntil));
        }
        orderMapper.updateById(cardUpdate);
        order.setCrmCardId(cardId);
    }

    // ==================== 订单聚合状态 ====================

    public void refreshOrderState(String orderSn) {
        List<JointBenefitTask> tasks = taskMapper.selectList(new LambdaQueryWrapper<JointBenefitTask>()
                .eq(JointBenefitTask::getOrderSn, orderSn)
                .in(JointBenefitTask::getTaskType, DISPATCH_TYPES));
        boolean allSuccess = true;
        boolean anyFailed = false;
        for (JointBenefitTask task : tasks) {
            String status = task.getStatus();
            if (JointBenefitTask.STATUS_SUCCESS.equals(status) || JointBenefitTask.STATUS_CANCELED.equals(status)) {
                continue;
            }
            allSuccess = false;
            if (JointBenefitTask.STATUS_FAILED.equals(status)) {
                anyFailed = true;
            }
        }
        String next = allSuccess ? JointBenefitOrder.STATE_ACTIVE
                : anyFailed ? JointBenefitOrder.STATE_PARTIAL_FAILED
                : JointBenefitOrder.STATE_PAID;
        JointBenefitOrder order = orderMapper.selectBySn(orderSn);
        if (order == null || JointBenefitOrder.STATE_REFUNDED.equals(order.getState())
                || next.equals(order.getState())) {
            return;
        }
        JointBenefitOrder update = new JointBenefitOrder();
        update.setId(order.getId());
        update.setState(next);
        orderMapper.updateById(update);
    }

    // ==================== 定时重试 ====================

    @Scheduled(cron = "15 * * * * ?")
    public void tick() {
        if (!properties.isActive() || !ticking.compareAndSet(false, true)) {
            return;
        }
        try {
            LocalDateTime now = LocalDateTime.now();
            List<JointBenefitTask> due = taskMapper.selectList(new LambdaQueryWrapper<JointBenefitTask>()
                    .in(JointBenefitTask::getStatus, JointBenefitTask.STATUS_PENDING,
                            JointBenefitTask.STATUS_FAILED, JointBenefitTask.STATUS_RUNNING)
                    .and(w -> w.isNull(JointBenefitTask::getNextRetryAt)
                            .or().le(JointBenefitTask::getNextRetryAt, now))
                    .orderByAsc(JointBenefitTask::getId)
                    .last("limit " + DUE_BATCH));
            if (due.isEmpty()) {
                return;
            }
            List<String> orderSns = new ArrayList<>(due.stream()
                    .map(JointBenefitTask::getOrderSn).distinct().collect(Collectors.toList()));
            for (String orderSn : orderSns) {
                try {
                    runOrder(orderSn);
                } catch (RuntimeException e) {
                    log.warn("联合权益定时重试失败, orderSn={}, error={}", orderSn, e.getMessage());
                }
            }
        } catch (RuntimeException e) {
            log.error("联合权益定时任务异常", e);
        } finally {
            ticking.set(false);
        }
    }

    /** 后台手动补发：失败任务立即回到待执行，同步跑一轮后返回最新任务状态。 */
    public void retryNow(String orderSn) {
        LocalDateTime now = LocalDateTime.now();
        taskMapper.update(null, new LambdaUpdateWrapper<JointBenefitTask>()
                .set(JointBenefitTask::getStatus, JointBenefitTask.STATUS_PENDING)
                .set(JointBenefitTask::getNextRetryAt, now)
                .eq(JointBenefitTask::getOrderSn, orderSn)
                .in(JointBenefitTask::getTaskType, DISPATCH_TYPES)
                .eq(JointBenefitTask::getStatus, JointBenefitTask.STATUS_FAILED));
        runOrder(orderSn);
    }

    public List<JointBenefitTask> tasksOf(String orderSn) {
        return taskMapper.selectList(new LambdaQueryWrapper<JointBenefitTask>()
                .eq(JointBenefitTask::getOrderSn, orderSn)
                .orderByAsc(JointBenefitTask::getId));
    }

    /** 本地券发放明细（退款核销检查与状态页展示共用）。 */
    public List<JointBenefitCoupon> couponsOf(String orderSn) {
        return benefitCouponMapper.selectList(new LambdaQueryWrapper<JointBenefitCoupon>()
                .eq(JointBenefitCoupon::getOrderSn, orderSn)
                .orderByAsc(JointBenefitCoupon::getId));
    }

    public List<CustomerCoupon> customerCouponsOf(String orderSn) {
        List<JointBenefitCoupon> links = couponsOf(orderSn);
        if (links.isEmpty()) {
            return Collections.emptyList();
        }
        Map<Long, CustomerCoupon> byId = customerCouponService.listByIds(
                        links.stream().map(JointBenefitCoupon::getCustomerCouponId).collect(Collectors.toList()))
                .stream().collect(Collectors.toMap(CustomerCoupon::getId, c -> c));
        List<CustomerCoupon> result = new ArrayList<>();
        for (JointBenefitCoupon link : links) {
            CustomerCoupon coupon = byId.get(link.getCustomerCouponId());
            if (coupon != null) {
                result.add(coupon);
            }
        }
        return result;
    }

    /**
     * 退款前置检查：已使用（INVALID）或已赠送（GIVE）的本地券不可退。
     *
     * <p>CANCEL/REFUND_CANCEL 是退款流程自己回收过的券：退款回调失败后重新发起时，
     * 这些券必须视为可回收，否则订单会永远卡在「已撤销但未退款」。</p>
     */
    public List<CustomerCoupon> lockedLocalCoupons(String orderSn) {
        List<CustomerCoupon> coupons = customerCouponsOf(orderSn);
        List<CustomerCoupon> locked = coupons.stream()
                .filter(c -> CouponState.INVALID.getValue().equals(c.getState())
                        || CouponState.GIVE.getValue().equals(c.getState()))
                .collect(Collectors.toList());
        return locked;
    }

    /** 退款撤销本地券：未使用/已过期统一回收。 */
    public void revokeLocalCoupons(String orderSn) {
        List<CustomerCoupon> coupons = customerCouponsOf(orderSn);
        List<CustomerCoupon> revocable = coupons.stream()
                .filter(c -> CouponState.EFFECTIVE.getValue().equals(c.getState())
                        || CouponState.EXPIRE.getValue().equals(c.getState()))
                .collect(Collectors.toList());
        for (CustomerCoupon coupon : revocable) {
            coupon.setState(CouponState.CANCEL.getValue());
        }
        if (!revocable.isEmpty()) {
            customerCouponService.updateBatchById(revocable);
        }
    }

    /** 退款时把未完成的发放任务取消，避免退款后定时器又把权益推出去。 */
    public void cancelPendingDispatch(String orderSn) {
        taskMapper.update(null, new LambdaUpdateWrapper<JointBenefitTask>()
                .set(JointBenefitTask::getStatus, JointBenefitTask.STATUS_CANCELED)
                .set(JointBenefitTask::getNextRetryAt, null)
                .eq(JointBenefitTask::getOrderSn, orderSn)
                .in(JointBenefitTask::getTaskType, DISPATCH_TYPES)
                .in(JointBenefitTask::getStatus, JointBenefitTask.STATUS_PENDING,
                        JointBenefitTask.STATUS_FAILED));
    }

    public boolean taskSucceeded(String orderSn, String type) {
        Long count = taskMapper.selectCount(new LambdaQueryWrapper<JointBenefitTask>()
                .eq(JointBenefitTask::getOrderSn, orderSn)
                .eq(JointBenefitTask::getTaskType, type)
                .eq(JointBenefitTask::getStatus, JointBenefitTask.STATUS_SUCCESS));
        return count != null && count > 0;
    }

    public JointBenefitTask taskOf(String orderSn, String type) {
        return taskMapper.selectOne(new LambdaQueryWrapper<JointBenefitTask>()
                .eq(JointBenefitTask::getOrderSn, orderSn)
                .eq(JointBenefitTask::getTaskType, type)
                .last("limit 1"));
    }

    private static String messageOf(Throwable e) {
        if (e instanceof BrandMemberException) {
            BrandMemberException bme = (BrandMemberException) e;
            return bme.getCode() + ": " + bme.getMessage();
        }
        if (e instanceof BusinessException) {
            return e.getMessage();
        }
        return e.getClass().getSimpleName() + ": " + e.getMessage();
    }

    private static String truncate(String value) {
        if (value == null) {
            return null;
        }
        return value.length() > 255 ? value.substring(0, 255) : value;
    }
}