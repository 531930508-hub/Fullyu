package com.macro.mall.service;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.Customer;
import com.macro.mall.entity.GiftCouponMonthlyIssue;
import com.macro.mall.entity.GiftCouponMonthlyRule;
import com.macro.mall.enums.CustomerCouponType;
import com.macro.mall.mapper.GiftCouponMonthlyIssueMapper;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class GiftCouponMonthlyServiceTest {

    GiftCouponMonthlyService service;
    GiftCouponMonthlyIssueMapper issueMapper;
    CustomerCouponService coupons;
    CustomerService customers;
    PlatformTransactionManager tm;
    TransactionStatus status;

    @BeforeEach
    void setup() {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), "gift-monthly-rule-test"), GiftCouponMonthlyRule.class);
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), "gift-monthly-issue-test"), GiftCouponMonthlyIssue.class);
        service = mock(GiftCouponMonthlyService.class, CALLS_REAL_METHODS);
        issueMapper = mock(GiftCouponMonthlyIssueMapper.class);
        coupons = mock(CustomerCouponService.class);
        customers = mock(CustomerService.class);
        tm = mock(PlatformTransactionManager.class);
        status = mock(TransactionStatus.class);
        when(tm.getTransaction(any())).thenReturn(status);
        ReflectionTestUtils.setField(service, "issueMapper", issueMapper);
        ReflectionTestUtils.setField(service, "customerCouponService", coupons);
        ReflectionTestUtils.setField(service, "customerService", customers);
        ReflectionTestUtils.setField(service, "transactionManager", tm);
        Customer customer = new Customer();
        customer.setId(10L);
        when(customers.getByPhone(anyString())).thenReturn(customer);
    }

    private GiftCouponMonthlyRule rule() {
        GiftCouponMonthlyRule rule = new GiftCouponMonthlyRule();
        rule.setId(100L);
        rule.setPhone("13800000001");
        rule.setCouponNumber(2);
        rule.setCouponId(1L);
        rule.setCouponAmount(new BigDecimal("97.50"));
        rule.setEnabled(GiftCouponMonthlyService.ENABLED);
        return rule;
    }

    private void listedRules(GiftCouponMonthlyRule... rules) {
        doReturn(java.util.Arrays.asList(rules)).when(service).list(any(Wrapper.class));
    }

    // ==================== 规则校验 ====================

    @Test
    void ruleRejectsBadPhoneCountAndAmountBeforeWriting() {
        assertThrows(BusinessException.class, () -> service.addRule(ruleWith("12345678901", 2, "0"), 9L));
        assertThrows(BusinessException.class, () -> service.addRule(ruleWith("13800000001", 0, "0"), 9L));
        assertThrows(BusinessException.class, () -> service.addRule(ruleWith("13800000001", 2, "-0.01"), 9L));
        assertThrows(BusinessException.class, () -> service.addRule(ruleWith("13800000001", 2, "1.001"), 9L));
        assertThrows(BusinessException.class, () -> service.addRule(ruleWith("13800000001", 2, "100000000"), 9L));
        verify(service, never()).save(any(GiftCouponMonthlyRule.class));
    }

    @Test
    void newRuleAlwaysUsesGiftTemplateAndNormalizesAmount() {
        doReturn(null).when(service).getOnlyOne(any(LambdaQueryWrapper.class));
        doReturn(true).when(service).save(any(GiftCouponMonthlyRule.class));
        GiftCouponMonthlyRule input = ruleWith(" 13800000001 ", 3, "12.5");
        input.setCouponId(999L);
        input.setEnabled(null);
        service.addRule(input, 9L);
        ArgumentCaptor<GiftCouponMonthlyRule> captor = ArgumentCaptor.forClass(GiftCouponMonthlyRule.class);
        verify(service).save(captor.capture());
        GiftCouponMonthlyRule saved = captor.getValue();
        assertEquals("13800000001", saved.getPhone());
        assertEquals(3, saved.getCouponNumber());
        assertEquals(1L, saved.getCouponId(), "券模板固定为送券模板，客户端不可改");
        assertEquals(new BigDecimal("12.50"), saved.getCouponAmount());
        assertEquals(GiftCouponMonthlyService.ENABLED, saved.getEnabled());
        assertEquals(9L, saved.getCreateUser());
    }

    @Test
    void duplicatePhoneCannotCreateTwoRules() {
        doReturn(rule()).when(service).getOnlyOne(any(LambdaQueryWrapper.class));
        assertThrows(BusinessException.class, () -> service.addRule(ruleWith("13800000001", 1, "0"), 9L));
        verify(service, never()).save(any(GiftCouponMonthlyRule.class));
    }

    @Test
    void updateOnlyTouchesWhitelistedFields() {
        GiftCouponMonthlyRule stored = rule();
        doReturn(stored).when(service).getById(100L);
        doReturn(true).when(service).updateById(any(GiftCouponMonthlyRule.class));
        GiftCouponMonthlyRule input = new GiftCouponMonthlyRule();
        input.setId(100L);
        input.setCouponNumber(5);
        input.setCouponAmount(new BigDecimal("20"));
        input.setCouponId(999L);
        input.setPhone(stored.getPhone());
        service.updateRule(100L, input);
        ArgumentCaptor<GiftCouponMonthlyRule> captor = ArgumentCaptor.forClass(GiftCouponMonthlyRule.class);
        verify(service).updateById(captor.capture());
        GiftCouponMonthlyRule patch = captor.getValue();
        assertEquals(5, patch.getCouponNumber());
        assertEquals(new BigDecimal("20.00"), patch.getCouponAmount());
        assertNull(patch.getCouponId(), "券模板不允许修改");
        assertNull(patch.getPhone(), "手机号未变化时不更新");
    }

    @Test
    void emptyUpdateDoesNotWrite() {
        doReturn(rule()).when(service).getById(100L);
        service.updateRule(100L, new GiftCouponMonthlyRule());
        verify(service, never()).updateById(any(GiftCouponMonthlyRule.class));
    }

    // ==================== 发放 ====================

    @Test
    void issueSendsCouponsValidFromFirstToLastDayOfMonth() {
        GiftCouponMonthlyRule rule = rule();
        listedRules(rule);
        doReturn(rule).when(service).getById(100L);
        when(issueMapper.selectOne(any(Wrapper.class))).thenReturn(null);

        Map<String, Object> result = service.issueCurrentMonth();

        YearMonth month = YearMonth.now(GiftCouponMonthlyService.ZONE);
        verify(coupons).giveCoupon(2, 10L, CustomerCouponType.NORMAL, 1L, null,
                month.atDay(1), month.atEndOfMonth(), new BigDecimal("97.50"));
        ArgumentCaptor<GiftCouponMonthlyIssue> captor = ArgumentCaptor.forClass(GiftCouponMonthlyIssue.class);
        verify(issueMapper).insert(captor.capture());
        GiftCouponMonthlyIssue row = captor.getValue();
        assertEquals("13800000001", row.getPhone());
        assertEquals(month.toString(), row.getPeriod());
        assertEquals(month.atDay(1), row.getStartTime());
        assertEquals(month.atEndOfMonth(), row.getEndTime());
        assertEquals(GiftCouponMonthlyService.STATE_SUCCESS, row.getState());
        assertEquals(10L, row.getCustomerId());
        assertEquals(1, result.get("issued"));
        verify(tm).commit(status);
    }

    @Test
    void alreadyIssuedThisMonthIsSkipped() {
        GiftCouponMonthlyRule rule = rule();
        listedRules(rule);
        GiftCouponMonthlyIssue done = new GiftCouponMonthlyIssue();
        done.setId(1L);
        done.setPhone(rule.getPhone());
        done.setPeriod(YearMonth.now(GiftCouponMonthlyService.ZONE).toString());
        done.setState(GiftCouponMonthlyService.STATE_SUCCESS);
        when(issueMapper.selectOne(any(Wrapper.class))).thenReturn(done);

        Map<String, Object> result = service.issueCurrentMonth();

        verifyNoInteractions(coupons);
        verify(issueMapper, never()).insert(any(GiftCouponMonthlyIssue.class));
        assertEquals(0, result.get("issued"));
        assertEquals(1, result.get("skipped"));
    }

    @Test
    void ruleDisabledBeforeExecutionIsSkipped() {
        GiftCouponMonthlyRule snapshot = rule();
        GiftCouponMonthlyRule disabled = rule();
        disabled.setEnabled(0);
        listedRules(snapshot);
        doReturn(disabled).when(service).getById(100L);
        when(issueMapper.selectOne(any(Wrapper.class))).thenReturn(null);

        Map<String, Object> result = service.issueCurrentMonth();

        verifyNoInteractions(coupons);
        assertEquals(1, result.get("skipped"));
    }

    @Test
    void failureIsRecordedAndRolledBackForNextHourRetry() {
        GiftCouponMonthlyRule rule = rule();
        listedRules(rule);
        doReturn(rule).when(service).getById(100L);
        when(issueMapper.selectOne(any(Wrapper.class))).thenReturn(null);
        doThrow(new BusinessException("赠券权益保存失败")).when(coupons)
                .giveCoupon(anyInt(), anyLong(), any(), anyLong(), isNull(), any(), any(), any());

        Map<String, Object> result = service.issueCurrentMonth();

        verify(tm).rollback(status);
        ArgumentCaptor<GiftCouponMonthlyIssue> captor = ArgumentCaptor.forClass(GiftCouponMonthlyIssue.class);
        verify(issueMapper).insert(captor.capture());
        GiftCouponMonthlyIssue row = captor.getValue();
        assertEquals(GiftCouponMonthlyService.STATE_FAILED, row.getState());
        assertEquals("赠券权益保存失败", row.getErrorMessage());
        assertEquals(1, result.get("failed"));
    }

    @Test
    void failedMonthIsRetriedAndClearsPreviousError() {
        GiftCouponMonthlyRule rule = rule();
        listedRules(rule);
        doReturn(rule).when(service).getById(100L);
        GiftCouponMonthlyIssue failed = new GiftCouponMonthlyIssue();
        failed.setId(8L);
        failed.setPhone(rule.getPhone());
        failed.setPeriod(YearMonth.now(GiftCouponMonthlyService.ZONE).toString());
        failed.setCouponNumber(2);
        failed.setCouponAmount(new BigDecimal("97.50"));
        failed.setState(GiftCouponMonthlyService.STATE_FAILED);
        failed.setAttempts(1);
        failed.setErrorMessage("上次失败");
        failed.setUpdateTime(LocalDateTime.now().minusHours(1));
        when(issueMapper.selectOne(any(Wrapper.class))).thenReturn(failed);

        Map<String, Object> result = service.issueCurrentMonth();

        verify(coupons).giveCoupon(anyInt(), anyLong(), any(), anyLong(), isNull(), any(), any(), any());
        ArgumentCaptor<GiftCouponMonthlyIssue> captor = ArgumentCaptor.forClass(GiftCouponMonthlyIssue.class);
        verify(issueMapper).updateById(captor.capture());
        GiftCouponMonthlyIssue updated = captor.getValue();
        assertEquals(GiftCouponMonthlyService.STATE_SUCCESS, updated.getState());
        assertEquals("", updated.getErrorMessage());
        assertEquals(2, updated.getAttempts());
        verify(issueMapper, never()).insert(any(GiftCouponMonthlyIssue.class));
        assertEquals(1, result.get("issued"));
    }

    @Test
    void concurrentDuplicateInsertIsSkippedInsteadOfDoubleIssuing() {
        GiftCouponMonthlyRule rule = rule();
        listedRules(rule);
        doReturn(rule).when(service).getById(100L);
        when(issueMapper.selectOne(any(Wrapper.class))).thenReturn(null);
        doThrow(new DuplicateKeyException("uk_monthly_issue_phone_period"))
                .when(issueMapper).insert(any(GiftCouponMonthlyIssue.class));

        Map<String, Object> result = service.issueCurrentMonth();

        assertEquals(0, result.get("issued"));
        assertEquals(1, result.get("skipped"));
        assertEquals(0, result.get("failed"));
        verify(tm).rollback(status);
    }

    @Test
    void missingCustomerIsCreatedBeforeIssuing() {
        GiftCouponMonthlyRule rule = rule();
        listedRules(rule);
        doReturn(rule).when(service).getById(100L);
        when(issueMapper.selectOne(any(Wrapper.class))).thenReturn(null);
        when(customers.getByPhone(anyString())).thenReturn(null);
        Customer created = new Customer();
        created.setId(11L);
        when(customers.initCustomer(rule.getPhone())).thenReturn(created);
        doReturn(true).when(customers).save(any(Customer.class));

        service.issueCurrentMonth();

        verify(customers).save(created);
        verify(coupons).giveCoupon(eq(2), eq(11L), eq(CustomerCouponType.NORMAL), eq(1L), isNull(),
                any(), any(), eq(new BigDecimal("97.50")));
    }

    @Test
    void noRulesMeansNoWork() {
        listedRules();
        Map<String, Object> result = service.issueCurrentMonth();
        assertEquals(0, result.get("issued"));
        verifyNoInteractions(coupons, issueMapper);
    }

    private GiftCouponMonthlyRule ruleWith(String phone, Integer number, String amount) {
        GiftCouponMonthlyRule rule = new GiftCouponMonthlyRule();
        rule.setPhone(phone);
        rule.setCouponNumber(number);
        rule.setCouponAmount(new BigDecimal(amount));
        return rule;
    }
}