package com.macro.mall.service;

import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.dto.DailyRevenueRow;
import com.macro.mall.dto.OperatingRevenueDto;
import com.macro.mall.service.serviceStatistics.DailyRevenueReport;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class DailyRevenueReportTest {

    private OperatingRevenueDto row(String type, String businessType, String consumptionState, String amount, LocalDateTime finish) {
        OperatingRevenueDto d = new OperatingRevenueDto();
        d.setType(type);
        d.setBusinessType(businessType);
        d.setConsumptionState(consumptionState);
        d.setAmount(amount == null ? null : new BigDecimal(amount));
        d.setFinishTime(finish);
        return d;
    }

    @Test
    void groupsServiceIncomeByFinishDateAndFillsMissingDaysWithZero() {
        List<OperatingRevenueDto> rows = Arrays.asList(
                row("收入", "微信支付", "服务完成", "100.50", LocalDateTime.of(2026, 11, 2, 10, 0)),
                row("收入", "核券收入", "服务完成", "49.50", LocalDateTime.of(2026, 11, 2, 23, 59)),
                row("收入", "现金支付", "服务完成", "88", LocalDateTime.of(2026, 11, 4, 9, 0)));

        List<DailyRevenueRow> report = DailyRevenueReport.build(rows, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 4));

        assertEquals(4, report.size(), "3 天 + 合计行");
        assertEquals("2026-11-02", report.get(0).getDate());
        assertEquals("星期一", report.get(0).getWeekday());
        assertEquals(0, new BigDecimal("150.00").compareTo(report.get(0).getIncome()));
        assertEquals(2, report.get(0).getCount());
        assertEquals("2026-11-03", report.get(1).getDate());
        assertEquals("星期二", report.get(1).getWeekday());
        assertEquals(0, BigDecimal.ZERO.compareTo(report.get(1).getIncome()));
        assertEquals(0, report.get(1).getCount());
        assertEquals("合计", report.get(3).getDate());
        assertEquals(0, new BigDecimal("238.00").compareTo(report.get(3).getIncome()));
        assertEquals(3, report.get(3).getCount());
    }

    @Test
    void excludesPrepaidCardRowsNonChannelRowsOutsideRangeAndRowsWithoutFinishTime() {
        List<OperatingRevenueDto> rows = Arrays.asList(
                row("收入", "购券预收", "已购券", "3000", LocalDateTime.of(2026, 11, 2, 10, 0)),
                row("支出", "购券预收", "已退款", "3000", LocalDateTime.of(2026, 11, 2, 11, 0)),
                row("收入", "无", "服务完成", "20", LocalDateTime.of(2026, 11, 2, 12, 0)),
                row("收入", "微信支付", "服务完成", "20", LocalDateTime.of(2026, 11, 1, 23, 59)),
                row("收入", "微信支付", "服务完成", "20", null),
                row("收入", "微信支付", "服务完成", null, LocalDateTime.of(2026, 11, 2, 13, 0)));

        List<DailyRevenueRow> report = DailyRevenueReport.build(rows, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 2));

        assertEquals(0, BigDecimal.ZERO.compareTo(report.get(0).getIncome()), "购券预收及其退款、非服务渠道都不计入");
        assertEquals(1, report.get(0).getCount(), "金额为空的收入记录仍计 1 笔、按 0 元");
    }

    @Test
    void subtractsOnlyAlreadyRefundedAmounts() {
        List<OperatingRevenueDto> rows = Arrays.asList(
                row("收入", "微信支付", "服务完成", "100", LocalDateTime.of(2026, 11, 2, 10, 0)),
                row("支出", "微信支付", "已退款", "100", LocalDateTime.of(2026, 11, 2, 15, 0)),
                row("收入", "现金支付", "服务完成", "60", LocalDateTime.of(2026, 11, 3, 11, 0)),
                row("支出", "现金支付", "退款中", "60", LocalDateTime.of(2026, 11, 3, 16, 0)),
                row("支出", "核券收入", "仅退款", "30", LocalDateTime.of(2026, 11, 4, 9, 0)));

        List<DailyRevenueRow> report = DailyRevenueReport.build(rows, LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 4));

        assertEquals(0, BigDecimal.ZERO.compareTo(report.get(0).getIncome()), "已退款全额冲减");
        assertEquals(1, report.get(0).getCount(), "退款不占笔数");
        assertEquals(0, new BigDecimal("60").compareTo(report.get(1).getIncome()), "退款中不扣");
        assertEquals(1, report.get(1).getCount());
        assertEquals(0, new BigDecimal("-30").compareTo(report.get(2).getIncome()), "无收入日出现退款时记负数");
        assertEquals(0, report.get(2).getCount());
        assertEquals(0, new BigDecimal("30").compareTo(report.get(3).getIncome()));
        assertEquals(2, report.get(3).getCount());
    }

    @Test
    void rejectsReversedOrOverlongRange() {
        assertThrows(BusinessException.class, () -> DailyRevenueReport.build(Collections.emptyList(),
                LocalDate.of(2026, 11, 5), LocalDate.of(2026, 11, 4)));
        assertThrows(BusinessException.class, () -> DailyRevenueReport.build(Collections.emptyList(),
                LocalDate.of(2025, 1, 1), LocalDate.of(2026, 1, 2)));
    }
}