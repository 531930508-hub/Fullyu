package com.macro.mall.service.serviceStatistics;

import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.dto.DailyRevenueRow;
import com.macro.mall.dto.OperatingRevenueDto;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 经营日报：按入账时间（finishTime）逐日汇总「实际收入」——服务收入（核券按券面实收、其余按实付）
 * 扣除已退款/仅退款，不含购券预收，也不扣待入账；区间内无流水的日期补 0。
 */
public final class DailyRevenueReport {
    public static final int MAX_DAYS = 366;
    private static final String[] WEEKDAYS = {"星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"};
    /** 与顶部「实际收入」卡片一致：只有这五类服务流水计入日报 */
    private static final Set<String> SERVICE_CHANNELS = new HashSet<>(
            Arrays.asList("核券收入", "微信支付", "二维码支付", "美团点评", "现金支付"));
    private static final Set<String> REFUNDED_STATES = new HashSet<>(Arrays.asList("仅退款", "已退款"));

    private DailyRevenueReport() {
    }

    public static List<DailyRevenueRow> build(List<OperatingRevenueDto> rows, LocalDate start, LocalDate end) {
        if (start == null || end == null) throw new BusinessException("请选择导出的日期区间");
        if (end.isBefore(start)) throw new BusinessException("结束日期不能早于开始日期");
        if (ChronoUnit.DAYS.between(start, end) + 1 > MAX_DAYS)
            throw new BusinessException("日报单次最多导出 " + MAX_DAYS + " 天");

        Map<LocalDate, DailyRevenueRow> days = new LinkedHashMap<>();
        for (LocalDate d = start; !d.isAfter(end); d = d.plusDays(1)) {
            DailyRevenueRow r = new DailyRevenueRow();
            r.setDate(d.toString());
            r.setWeekday(WEEKDAYS[d.getDayOfWeek().getValue() - 1]);
            r.setIncome(BigDecimal.ZERO);
            r.setCount(0);
            days.put(d, r);
        }
        BigDecimal total = BigDecimal.ZERO;
        int totalCount = 0;
        if (rows != null) {
            for (OperatingRevenueDto row : rows) {
                if (row.getFinishTime() == null || !SERVICE_CHANNELS.contains(row.getBusinessType())) continue;
                DailyRevenueRow day = days.get(row.getFinishTime().toLocalDate());
                if (day == null) continue;
                BigDecimal amount = row.getAmount() == null ? BigDecimal.ZERO : row.getAmount();
                if ("收入".equals(row.getType())) {
                    day.setIncome(day.getIncome().add(amount));
                    day.setCount(day.getCount() + 1);
                    total = total.add(amount);
                    totalCount++;
                } else if ("支出".equals(row.getType()) && REFUNDED_STATES.contains(row.getConsumptionState())) {
                    day.setIncome(day.getIncome().subtract(amount));
                    total = total.subtract(amount);
                }
            }
        }
        List<DailyRevenueRow> result = new ArrayList<>(days.values());
        result.forEach(r -> r.setIncome(r.getIncome().setScale(2, RoundingMode.HALF_UP)));
        DailyRevenueRow sum = new DailyRevenueRow();
        sum.setDate("合计");
        sum.setWeekday("");
        sum.setIncome(total.setScale(2, RoundingMode.HALF_UP));
        sum.setCount(totalCount);
        result.add(sum);
        return result;
    }
}
