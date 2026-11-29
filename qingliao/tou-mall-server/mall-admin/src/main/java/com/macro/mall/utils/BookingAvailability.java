package com.macro.mall.utils;

import com.macro.mall.entity.MassagistSchedules;
import com.macro.mall.entity.OrderDetail;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;

/**
 * 预约数字口径：床位有整理间隔，疗愈师没有；手动排单不使用床位间隔作硬限制。
 * <p>所有冲突判定都以半开区间 [start, end) 比较：上一单结束时刻恰好是下一单开始时刻时不算冲突，
 * 只有床位在 15 分钟整理期内才算冲突。</p>
 */
public final class BookingAvailability {
    /** 床位服务结束后需要整理的分钟数（唯一口径，所有床位冲突判定都用它）。 */
    public static final int BED_TURNOVER_MINUTES = 15;

    /** 加钟可以超过疗愈师下班时间的分钟数（与建单校验同一口径）。 */
    public static final int ADD_SERVICE_EXTRA_MINUTES = 119;

    private BookingAvailability() { }

    public static boolean overlaps(LocalDateTime start, LocalDateTime end,
                                   LocalDateTime otherStart, LocalDateTime otherEnd, int gap) {
        if (start == null || end == null || otherStart == null || otherEnd == null) return false;
        int minutes = Math.max(0, gap);
        return start.isBefore(otherEnd.plusMinutes(minutes)) && otherStart.isBefore(end.plusMinutes(minutes));
    }

    /**
     * 同一客户在同一床位上的连续服务（加钟）：上一段结束不晚于新单开始时，不需要 15 分钟整理期。
     * 整理期只约束不同客户/不同单之间的床位周转。
     */
    public static boolean sameCustomerContinuation(Long customerId, LocalDateTime start, OrderDetail other) {
        if (customerId == null || start == null || other == null) return false;
        if (other.getCustomerId() == null || !customerId.equals(other.getCustomerId())) return false;
        return other.getEndTime() != null && !other.getEndTime().isAfter(start);
    }

    /** 床位占用判定：默认含 15 分钟整理期，同一客户紧接着的加钟段不占用整理期。 */
    public static boolean bedOccupied(LocalDateTime start, LocalDateTime end, OrderDetail other, Long customerId) {
        if (other == null) return false;
        if (sameCustomerContinuation(customerId, start, other)) return false;
        return overlaps(start, end, other.getStartTime(), other.getEndTime(), BED_TURNOVER_MINUTES);
    }

    /**
     * 剔除已结束的明细，避免取消单、已服务单继续占用未来时段。
     * 已完成（2）/已取消（3）且开始时间晚于当前时刻的明细不再参与床位与疗愈师占用计算；
     * 当天已过去的明细保留，便于回看历史占用。
     */
    public static List<OrderDetail> withoutFinishedFuture(List<OrderDetail> details) {
        if (details == null || details.isEmpty()) return details;
        LocalDateTime now = LocalDateTime.now();
        List<OrderDetail> kept = new ArrayList<>(details.size());
        for (OrderDetail d : details) {
            if (d == null) continue;
            boolean finished = Objects.equals(d.getState(), 2) || Objects.equals(d.getState(), 3);
            if (finished && d.getStartTime() != null && d.getStartTime().isAfter(now)) continue;
            kept.add(d);
        }
        return kept;
    }

    /**
     * 排班在订单开始日那天的下班时间点（LocalDateTime）。
     * 是否跨午夜只看排班自身：下班时间不晚于上班时间（比如自动延班后变成 00:29）按次日算。
     * 不能拿订单开始时间去比——打烊后加钟时开始时间已经晚于下班时间，会被误判成次日下班，
     * 把下班早走的疗愈师也算成可用，加钟就能排给早就离店的人。
     */
    public static LocalDateTime shiftEnd(MassagistSchedules s, LocalDateTime start) {
        if (s == null || s.getEndTime() == null || start == null) return null;
        LocalDate day = s.getDay() != null ? s.getDay() : start.toLocalDate();
        LocalDateTime end = day.atTime(s.getEndTime());
        boolean crossMidnight = s.getStartTime() != null
                ? !s.getEndTime().isAfter(s.getStartTime())
                : !end.isAfter(start);
        return crossMidnight ? end.plusDays(1) : end;
    }

    public static Set<Long> scheduledIds(LocalDateTime start, List<MassagistSchedules> shifts) {
        return scheduledIds(start, shifts, 0);
    }

    /**
     * 在 start 时刻处于排班内的疗愈师；extraMinutes &gt; 0 时下班时间顺延（加钟允许超过下班时间）。
     */
    public static Set<Long> scheduledIds(LocalDateTime start, List<MassagistSchedules> shifts, int extraMinutes) {
        Set<Long> ids = new HashSet<>();
        if (shifts == null) return ids;
        for (MassagistSchedules s : shifts) {
            if (start == null || s.getStartTime() == null || s.getEndTime() == null || s.getMassagistId() == null) continue;
            // 时段查询 SQL 按日期过滤后不一定带回 day 列，此时以查询时段所在日期为准
            LocalDate day = s.getDay() != null ? s.getDay() : start.toLocalDate();
            LocalDateTime from = day.atTime(s.getStartTime());
            LocalDateTime to = day.atTime(s.getEndTime());
            if (!to.isAfter(from)) to = to.plusDays(1);
            if (extraMinutes > 0) to = to.plusMinutes(extraMinutes);
            if (!start.isBefore(from) && start.isBefore(to)) ids.add(s.getMassagistId());
        }
        return ids;
    }

    /**
     * 疗愈师在下单时刻还能接单的截止时间（下班时间 + 加钟顺延）。
     * 只是展示/校验口径的顺延，不会修改排班对象；实际顺延在下单时由 shiftToExtend 落库。
     */
    public static LocalDateTime closeLimit(MassagistSchedules s, LocalDateTime start, int extraMinutes) {
        LocalDateTime to = shiftEnd(s, start);
        if (to == null) return null;
        return extraMinutes > 0 ? to.plusMinutes(extraMinutes) : to;
    }

    /** 排班实际服务门店：调店时以目标门店为准。 */
    public static Long effectiveShopId(MassagistSchedules s) {
        if (s == null) return null;
        Long target = s.getTargetShopId();
        return target != null && target > 0 ? target : s.getShopId();
    }

    /**
     * 订单结束晚于疗愈师当天下班时间时，返回已顺延下班时间的排班（只延长不缩短）；无需处理时返回 null。
     * 只匹配订单门店当天、且上班时间不晚于订单开始的排班；跨零点订单封顶 23:59，跨夜排班不改。
     */
    public static MassagistSchedules shiftToExtend(OrderDetail d, List<MassagistSchedules> shifts) {
        if (d == null || shifts == null || d.getMassagistId() == null || d.getShopId() == null
                || d.getStartTime() == null || d.getEndTime() == null) return null;
        if (Objects.equals(d.getState(), 3)) return null;
        LocalDate day = d.getStartTime().toLocalDate();
        MassagistSchedules chosen = null;
        for (MassagistSchedules s : shifts) {
            if (s.getDay() == null || s.getStartTime() == null || s.getEndTime() == null) continue;
            if (!day.equals(s.getDay()) || !d.getMassagistId().equals(s.getMassagistId())) continue;
            if (!d.getShopId().equals(effectiveShopId(s))) continue;
            if (!s.getEndTime().isAfter(s.getStartTime())) continue;
            if (d.getStartTime().toLocalTime().isBefore(s.getStartTime())) continue;
            if (chosen == null || s.getStartTime().isAfter(chosen.getStartTime())) chosen = s;
        }
        if (chosen == null) return null;
        LocalTime newEnd = d.getEndTime().toLocalDate().isAfter(day) ? LocalTime.of(23, 59) : d.getEndTime().toLocalTime();
        if (!newEnd.isAfter(chosen.getEndTime())) return null;
        chosen.setEndTime(newEnd);
        return chosen;
    }

    /** 指定疗愈师在当前门店无排班时的提示：说明当天实际排班门店，便于顾客切换。 */
    public static String shopMismatchMessage(List<MassagistSchedules> dayShifts, Map<Long, String> shopNames) {
        Set<String> names = new LinkedHashSet<>();
        if (dayShifts != null) for (MassagistSchedules s : dayShifts) {
            Long shop = effectiveShopId(s);
            String name = shop == null || shopNames == null ? null : shopNames.get(shop);
            if (name != null && !name.trim().isEmpty()) names.add(name.trim());
        }
        if (names.isEmpty()) return "所选疗愈师当天没有排班，请选择其他日期";
        return "所选疗愈师当天在「" + String.join("、", names) + "」排班，与当前预约门店不一致，请切换门店后预约";
    }

    /** 区间内最低空闲人数；同一疗愈师重叠项目只占一个名额，未排班的指定单不占排班名额。 */
    public static int freeCount(LocalDateTime start, LocalDateTime end, List<MassagistSchedules> shifts,
                                List<OrderDetail> orders, Long projectId) {
        return freeCount(start, end, shifts, orders, projectId, 0);
    }

    /**
     * 区间内最低空闲人数；extraMinutes &gt; 0 时疗愈师下班时间顺延（加钟口径），用于判断下班点之后还有没有人。
     */
    public static int freeCount(LocalDateTime start, LocalDateTime end, List<MassagistSchedules> shifts,
                                List<OrderDetail> orders, Long projectId, int extraMinutes) {
        Set<Long> scheduled = scheduledIds(start, shifts, extraMinutes);
        if (scheduled.isEmpty()) return 0;
        List<OrderDetail> relevant = new ArrayList<>();
        SortedSet<LocalDateTime> points = new TreeSet<>();
        points.add(start);
        if (orders != null) for (OrderDetail d : orders) {
            if (Objects.equals(d.getProjectId(), 3L)) continue;
            if (d.getMassagistId() == null && projectId != null && !projectId.equals(d.getProjectId())) continue;
            if (d.getMassagistId() != null && !scheduled.contains(d.getMassagistId())) continue;
            if (!overlaps(start, end, d.getStartTime(), d.getEndTime(), 0)) continue;
            relevant.add(d);
            if (d.getStartTime().isAfter(start) && d.getStartTime().isBefore(end)) points.add(d.getStartTime());
            if (d.getEndTime().isAfter(start) && d.getEndTime().isBefore(end)) points.add(d.getEndTime());
        }
        int minimum = scheduled.size();
        for (LocalDateTime at : points) {
            Set<Long> busy = new HashSet<>();
            int unassigned = 0;
            for (OrderDetail d : relevant) {
                if (!at.isBefore(d.getStartTime()) && at.isBefore(d.getEndTime())) {
                    if (d.getMassagistId() == null) unassigned++; else busy.add(d.getMassagistId());
                }
            }
            minimum = Math.min(minimum, Math.max(0, scheduled.size() - busy.size() - unassigned));
        }
        return minimum;
    }
}
