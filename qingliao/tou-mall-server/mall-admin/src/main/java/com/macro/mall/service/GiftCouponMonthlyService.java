package com.macro.mall.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.github.pagehelper.PageHelper;
import com.github.pagehelper.PageInfo;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.consts.NormalConst;
import com.macro.mall.entity.Customer;
import com.macro.mall.entity.GiftCouponMonthlyIssue;
import com.macro.mall.entity.GiftCouponMonthlyRule;
import com.macro.mall.enums.CustomerCouponType;
import com.macro.mall.mapper.GiftCouponMonthlyIssueMapper;
import com.macro.mall.mapper.GiftCouponMonthlyRuleMapper;
import com.macro.mall.service.base.BaseService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 月度自动赠券：每月 1 号给指定手机号直发「仅当月有效」的赠券，不走送券审批。
 *
 * <p>定时任务每小时 :05 检查一次：当月尚未成功的规则会被补发，
 * 因此 1 号 00:05 是首次窗口，服务器当机漏跑也能在当月内补上。
 * 发放记录以 (phone, period) 唯一兜底，定时任务与手工「立即发放」并发也不会重复发券。</p>
 *
 * @author fullyu
 * @date 2026/12/02
 */
@Slf4j
@Service
public class GiftCouponMonthlyService extends BaseService<GiftCouponMonthlyRuleMapper, GiftCouponMonthlyRule> {

    public static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    public static final int ENABLED = 1;
    public static final int STATE_FAILED = 0;
    public static final int STATE_SUCCESS = 1;

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("99999999.99");

    @Autowired
    private GiftCouponMonthlyIssueMapper issueMapper;
    @Autowired
    private CustomerCouponService customerCouponService;
    @Autowired
    private CustomerService customerService;
    @Autowired
    private PlatformTransactionManager transactionManager;

    private TransactionTemplate tx() {
        return new TransactionTemplate(transactionManager);
    }

    /** 当前账期（以北京时间算，定时任务 zone 同为 Asia/Shanghai） */
    public YearMonth currentMonth() {
        return YearMonth.now(ZONE);
    }

    // ==================== 规则维护 ====================

    /** 规则列表，附带本月/最近一次发放状态，供后台表格展示 */
    public List<Map<String, Object>> listRules() {
        List<GiftCouponMonthlyRule> rules = list(new LambdaQueryWrapper<GiftCouponMonthlyRule>()
                .orderByDesc(GiftCouponMonthlyRule::getId));
        if (CollectionUtils.isEmpty(rules)) {
            return new ArrayList<>();
        }
        List<String> phones = rules.stream().map(GiftCouponMonthlyRule::getPhone).distinct().collect(Collectors.toList());
        List<GiftCouponMonthlyIssue> issues = issueMapper.selectList(new LambdaQueryWrapper<GiftCouponMonthlyIssue>()
                .in(GiftCouponMonthlyIssue::getPhone, phones)
                .orderByDesc(GiftCouponMonthlyIssue::getId));
        String period = currentMonth().toString();
        Map<String, GiftCouponMonthlyIssue> current = new HashMap<>();
        for (GiftCouponMonthlyIssue issue : issues) {
            if (period.equals(issue.getPeriod())) {
                current.putIfAbsent(issue.getPhone(), issue);
            }
        }
        List<Map<String, Object>> result = new ArrayList<>(rules.size());
        for (GiftCouponMonthlyRule rule : rules) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", rule.getId());
            item.put("phone", rule.getPhone());
            item.put("couponNumber", rule.getCouponNumber());
            item.put("couponId", rule.getCouponId());
            item.put("couponAmount", rule.getCouponAmount());
            item.put("enabled", rule.getEnabled());
            item.put("createTime", rule.getCreateTime());
            item.put("updateTime", rule.getUpdateTime());
            item.put("period", period);
            GiftCouponMonthlyIssue cur = current.get(rule.getPhone());
            if (cur != null) {
                item.put("currentState", cur.getState());
                item.put("currentError", cur.getErrorMessage());
                item.put("currentIssueTime", cur.getUpdateTime() != null ? cur.getUpdateTime() : cur.getCreateTime());
            }
            result.add(item);
        }
        return result;
    }

    public GiftCouponMonthlyRule addRule(GiftCouponMonthlyRule input, Long adminId) {
        if (input == null) {
            throw new BusinessException("规则不能为空");
        }
        String phone = validatePhone(input.getPhone());
        Integer couponNumber = validateCouponNumber(input.getCouponNumber());
        BigDecimal couponAmount = validateCouponAmount(input.getCouponAmount());
        Integer enabled = input.getEnabled() == null ? ENABLED : validateEnabled(input.getEnabled());
        GiftCouponMonthlyRule exists = getOnlyOne(new LambdaQueryWrapper<GiftCouponMonthlyRule>()
                .eq(GiftCouponMonthlyRule::getPhone, phone));
        if (exists != null) {
            throw new BusinessException("该手机号已存在月度赠券规则");
        }
        GiftCouponMonthlyRule rule = new GiftCouponMonthlyRule();
        rule.setPhone(phone);
        rule.setCouponNumber(couponNumber);
        rule.setCouponId(NormalConst.GIVE_COUPON_ID);
        rule.setCouponAmount(couponAmount);
        rule.setEnabled(enabled);
        rule.setCreateUser(adminId);
        try {
            if (!save(rule)) {
                throw new BusinessException("规则保存失败");
            }
        } catch (DuplicateKeyException e) {
            throw new BusinessException("该手机号已存在月度赠券规则");
        }
        return rule;
    }

    public GiftCouponMonthlyRule updateRule(Long id, GiftCouponMonthlyRule input) {
        if (id == null || input == null) {
            throw new BusinessException("规则不能为空");
        }
        GiftCouponMonthlyRule stored = getById(id);
        if (stored == null) {
            throw new BusinessException("规则不存在");
        }
        GiftCouponMonthlyRule patch = new GiftCouponMonthlyRule();
        patch.setId(id);
        boolean changed = false;
        if (input.getPhone() != null) {
            String phone = validatePhone(input.getPhone());
            if (!phone.equals(stored.getPhone())) {
                GiftCouponMonthlyRule other = getOnlyOne(new LambdaQueryWrapper<GiftCouponMonthlyRule>()
                        .eq(GiftCouponMonthlyRule::getPhone, phone)
                        .ne(GiftCouponMonthlyRule::getId, id));
                if (other != null) {
                    throw new BusinessException("该手机号已存在月度赠券规则");
                }
                patch.setPhone(phone);
                changed = true;
            }
        }
        if (input.getCouponNumber() != null) {
            patch.setCouponNumber(validateCouponNumber(input.getCouponNumber()));
            changed = true;
        }
        if (input.getCouponAmount() != null) {
            patch.setCouponAmount(validateCouponAmount(input.getCouponAmount()));
            changed = true;
        }
        if (input.getEnabled() != null) {
            patch.setEnabled(validateEnabled(input.getEnabled()));
            changed = true;
        }
        if (!changed) {
            return stored;
        }
        try {
            if (!updateById(patch)) {
                throw new BusinessException("规则保存失败");
            }
        } catch (DuplicateKeyException e) {
            throw new BusinessException("该手机号已存在月度赠券规则");
        }
        return getById(id);
    }

    public void removeRule(Long id) {
        if (id == null) {
            throw new BusinessException("规则不存在");
        }
        if (!removeById(id)) {
            throw new BusinessException("规则不存在或已删除");
        }
    }

    public PageInfo<GiftCouponMonthlyIssue> listIssues(String period, int page, int size) {
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 100);
        PageHelper.startPage(safePage, safeSize);
        LambdaQueryWrapper<GiftCouponMonthlyIssue> lqw = new LambdaQueryWrapper<>();
        if (StringUtils.hasText(period)) {
            lqw.eq(GiftCouponMonthlyIssue::getPeriod, period.trim());
        }
        lqw.orderByDesc(GiftCouponMonthlyIssue::getId);
        return new PageInfo<>(issueMapper.selectList(lqw));
    }

    // ==================== 发放 ====================

    /**
     * 补发本月：所有启用且本月还没有成功记录的规则都会发一次。
     * 定时任务与后台「立即发放」共用；单条规则失败不影响其他规则。
     */
    public Map<String, Object> issueCurrentMonth() {
        YearMonth month = currentMonth();
        List<GiftCouponMonthlyRule> rules = list(new LambdaQueryWrapper<GiftCouponMonthlyRule>()
                .eq(GiftCouponMonthlyRule::getEnabled, ENABLED)
                .orderByAsc(GiftCouponMonthlyRule::getId));
        int issued = 0;
        int skipped = 0;
        int failed = 0;
        List<Map<String, Object>> failures = new ArrayList<>();
        for (GiftCouponMonthlyRule rule : rules) {
            try {
                GiftCouponMonthlyIssue result = tx().execute(status -> issueOne(rule, month));
                if (result == null) {
                    skipped++;
                } else {
                    issued++;
                }
            } catch (DuplicateKeyException e) {
                // 另一路（定时任务/手工）已并发发过：唯一键兜底，本次事务已回滚
                skipped++;
            } catch (Exception e) {
                failed++;
                log.warn("月度赠券发放失败 phone={} period={}: {}", rule.getPhone(), month, e.getMessage());
                recordFailure(rule, month, e);
                Map<String, Object> failure = new LinkedHashMap<>();
                failure.put("phone", rule.getPhone());
                failure.put("error", e.getMessage());
                failures.add(failure);
            }
        }
        if (issued > 0 || failed > 0) {
            log.info("月度赠券 {} 发放完成：成功{} 跳过{} 失败{}", month, issued, skipped, failed);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("period", month.toString());
        result.put("issued", issued);
        result.put("skipped", skipped);
        result.put("failed", failed);
        result.put("failures", failures);
        return result;
    }

    /** 事务内执行：锁发放记录 -> 幂等校验 -> 建客户 -> 发券 -> 记成功。返回 null 表示跳过 */
    private GiftCouponMonthlyIssue issueOne(GiftCouponMonthlyRule rule, YearMonth month) {
        String period = month.toString();
        GiftCouponMonthlyIssue locked = issueMapper.selectOne(new LambdaQueryWrapper<GiftCouponMonthlyIssue>()
                .eq(GiftCouponMonthlyIssue::getPhone, rule.getPhone())
                .eq(GiftCouponMonthlyIssue::getPeriod, period)
                .last("FOR UPDATE"));
        if (locked != null && Integer.valueOf(STATE_SUCCESS).equals(locked.getState())) {
            return null;
        }
        GiftCouponMonthlyRule stored = getById(rule.getId());
        if (stored == null || !Integer.valueOf(ENABLED).equals(stored.getEnabled())) {
            return null;
        }
        LocalDate start = month.atDay(1);
        LocalDate end = month.atEndOfMonth();
        Customer customer = findCustomer(stored.getPhone());
        customerCouponService.giveCoupon(stored.getCouponNumber(), customer.getId(), CustomerCouponType.NORMAL,
                stored.getCouponId(), null, start, end, stored.getCouponAmount());

        GiftCouponMonthlyIssue record = locked == null ? new GiftCouponMonthlyIssue() : locked;
        record.setRuleId(stored.getId());
        record.setPhone(stored.getPhone());
        record.setPeriod(period);
        record.setCustomerId(customer.getId());
        record.setCouponNumber(stored.getCouponNumber());
        record.setCouponAmount(stored.getCouponAmount());
        record.setStartTime(start);
        record.setEndTime(end);
        record.setState(STATE_SUCCESS);
        record.setAttempts(record.getAttempts() == null ? 1 : record.getAttempts() + 1);
        // 用空串覆盖历史失败原因（updateById 会跳过 null 字段）
        record.setErrorMessage("");
        if (record.getId() == null) {
            issueMapper.insert(record);
        } else {
            // strictUpdateFill 只在字段为空时填充，这里显式刷新
            record.setUpdateTime(LocalDateTime.now());
            issueMapper.updateById(record);
        }
        return record;
    }

    /** 失败落库，供后台排查与下个整点重试；失败记录不占用成功幂等位 */
    private void recordFailure(GiftCouponMonthlyRule rule, YearMonth month, Exception e) {
        try {
            GiftCouponMonthlyIssue existing = issueMapper.selectOne(new LambdaQueryWrapper<GiftCouponMonthlyIssue>()
                    .eq(GiftCouponMonthlyIssue::getPhone, rule.getPhone())
                    .eq(GiftCouponMonthlyIssue::getPeriod, month.toString())
                    .last("limit 1"));
            GiftCouponMonthlyIssue row = existing == null ? new GiftCouponMonthlyIssue() : existing;
            row.setRuleId(rule.getId());
            row.setPhone(rule.getPhone());
            row.setPeriod(month.toString());
            row.setCouponNumber(rule.getCouponNumber());
            row.setCouponAmount(rule.getCouponAmount() == null ? BigDecimal.ZERO : rule.getCouponAmount());
            row.setStartTime(month.atDay(1));
            row.setEndTime(month.atEndOfMonth());
            row.setState(STATE_FAILED);
            row.setAttempts(row.getAttempts() == null ? 1 : row.getAttempts() + 1);
            row.setErrorMessage(truncate(e.getMessage(), 480));
            if (row.getId() == null) {
                issueMapper.insert(row);
            } else {
                row.setUpdateTime(LocalDateTime.now());
                issueMapper.updateById(row);
            }
        } catch (Exception ex) {
            log.error("月度赠券失败记录写入失败 phone={} period={}", rule.getPhone(), month, ex);
        }
    }

    // ==================== 校验与工具 ====================

    private Customer findCustomer(String phone) {
        Customer customer = customerService.getByPhone(phone);
        if (customer == null) {
            customer = customerService.initCustomer(phone);
            if (customer == null || !customerService.save(customer)) {
                throw new BusinessException("赠券客户保存失败");
            }
        }
        return customer;
    }

    private String validatePhone(String phone) {
        if (!StringUtils.hasText(phone) || !phone.trim().matches("1[3-9]\\d{9}")) {
            throw new BusinessException("客户手机号不正确");
        }
        return phone.trim();
    }

    private Integer validateCouponNumber(Integer couponNumber) {
        if (couponNumber == null || couponNumber < 1 || couponNumber > 10000) {
            throw new BusinessException("每月发放张数须为1至10000的整数");
        }
        return couponNumber;
    }

    private BigDecimal validateCouponAmount(BigDecimal couponAmount) {
        BigDecimal amount = couponAmount == null ? BigDecimal.ZERO : couponAmount;
        if (amount.signum() < 0 || amount.stripTrailingZeros().scale() > 2 || amount.compareTo(MAX_AMOUNT) > 0) {
            throw new BusinessException("单券价值须为0至99999999.99之间的金额，最多两位小数");
        }
        return amount.setScale(2);
    }

    private Integer validateEnabled(Integer enabled) {
        if (enabled == null || (enabled != 0 && enabled != 1)) {
            throw new BusinessException("启用状态不正确");
        }
        return enabled;
    }

    private String truncate(String message, int maxLength) {
        String msg = StringUtils.hasText(message) ? message : "发放失败";
        return msg.length() <= maxLength ? msg : msg.substring(0, maxLength);
    }
}