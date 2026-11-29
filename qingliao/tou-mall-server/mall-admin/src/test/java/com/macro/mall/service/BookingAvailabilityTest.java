package com.macro.mall.service;

import com.macro.mall.entity.MassagistSchedules;
import com.macro.mall.entity.OrderDetail;
import org.junit.jupiter.api.Test;
import java.lang.reflect.Method;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class BookingAvailabilityTest {
    private final LocalDateTime start = LocalDateTime.of(2026, 11, 8, 14, 0);

    private Object call(String method, Class<?>[] types, Object... args) throws Exception {
        Class<?> rules;
        try { rules = Class.forName("com.macro.mall.utils.BookingAvailability"); }
        catch (ClassNotFoundException e) { fail("预约容量规则尚未实现"); return null; }
        Method target = rules.getMethod(method, types);
        return target.invoke(null, args);
    }

    private boolean overlap(LocalDateTime a, LocalDateTime b, LocalDateTime c, LocalDateTime d, int gap) throws Exception {
        return (Boolean) call("overlaps", new Class[]{LocalDateTime.class, LocalDateTime.class, LocalDateTime.class, LocalDateTime.class, int.class}, a, b, c, d, gap);
    }

    private MassagistSchedules shift(long id) {
        MassagistSchedules s = new MassagistSchedules();
        s.setMassagistId(id); s.setShopId(1L); s.setDay(start.toLocalDate());
        s.setStartTime(start.minusHours(4).toLocalTime()); s.setEndTime(start.plusHours(8).toLocalTime());
        return s;
    }
    private OrderDetail order(Long id, long project, LocalDateTime from, LocalDateTime to) {
        OrderDetail d = new OrderDetail(); d.setMassagistId(id); d.setProjectId(project); d.setStartTime(from); d.setEndTime(to); return d;
    }
    private int free(List<MassagistSchedules> shifts, List<OrderDetail> orders, Long project) throws Exception {
        return (Integer) call("freeCount", new Class[]{LocalDateTime.class, LocalDateTime.class, List.class, List.class, Long.class}, start, start.plusHours(1), shifts, orders, project);
    }

    @Test void backToBackTherapistServicesHaveNoCleaningGap() throws Exception {
        assertFalse(overlap(start, start.plusHours(1), start.minusHours(1), start, 0));
    }
    @Test void bedNeedsFifteenMinutesAfterPreviousService() throws Exception {
        assertTrue(overlap(start, start.plusHours(1), start.minusHours(1), start, 15));
        assertFalse(overlap(start.plusMinutes(15), start.plusHours(1), start.minusHours(1), start, 15));
    }
    @Test void bedAlsoReservesGapBeforeNextService() throws Exception {
        assertTrue(overlap(start, start.plusHours(1), start.plusHours(1), start.plusHours(2), 15));
    }
    @Test void crossMidnightUsesDatesNotClockStrings() throws Exception {
        LocalDateTime late = start.withHour(23);
        assertTrue(overlap(late, late.plusHours(2), late.plusMinutes(30), late.plusHours(1), 0));
        assertFalse(overlap(late, late.plusHours(2), late.plusDays(1).withHour(14), late.plusDays(1).withHour(15), 0));
    }
    @Test void assignedWithoutShiftDoesNotConsumeScheduledIdlePeople() throws Exception {
        assertEquals(1, free(Arrays.asList(shift(1)), Arrays.asList(order(99L, 2, start, start.plusHours(1))), null));
    }
    @Test void unassignedOrderConsumesOnePerson() throws Exception {
        assertEquals(0, free(Arrays.asList(shift(1)), Arrays.asList(order(null, 2, start, start.plusHours(1))), null));
    }
    @Test void scheduledAssignedBusyPersonIsCountedOnce() throws Exception {
        assertEquals(1, free(Arrays.asList(shift(1), shift(2)), Arrays.asList(order(1L, 2, start, start.plusHours(1)), order(1L, 4, start, start.plusHours(1))), null));
    }
    @Test void adjacentOrdersDoNotArtificiallyReduceCapacity() throws Exception {
        assertEquals(1, free(Arrays.asList(shift(1), shift(2)), Arrays.asList(order(null, 2, start, start.plusMinutes(30)), order(null, 2, start.plusMinutes(30), start.plusHours(1))), null));
    }
    @Test void receptionDoesNotConsumeTreatmentCapacity() throws Exception {
        assertEquals(1, free(Arrays.asList(shift(1)), Arrays.asList(order(null, 3, start, start.plusHours(1))), null));
    }
    @Test void offShiftAndDuplicateSchedulesAreNotExtraPeople() throws Exception {
        MassagistSchedules later = shift(2); later.setStartTime(start.plusHours(1).toLocalTime());
        assertEquals(1, free(Arrays.asList(shift(1), shift(1), later), Collections.emptyList(), null));
    }
    @Test void projectCapacityExcludesOtherUnassignedProjects() throws Exception {
        assertEquals(1, free(Arrays.asList(shift(1)), Arrays.asList(order(null, 4, start, start.plusHours(1))), 2L));
    }
    /** 预约时段查询 SQL（findListByProjectIdAndShopId）不返回 day 列，排班仍须被计入。 */
    @Test void shiftRowWithoutDayColumnStillCountsForThatDate() throws Exception {
        MassagistSchedules s = shift(1); s.setDay(null);
        assertEquals(1, free(Arrays.asList(s), Collections.emptyList(), null));
    }
    @Test void serviceMayFinishAfterScheduledClosingIfStartedBeforeIt() throws Exception {
        MassagistSchedules s = shift(1); s.setEndTime(start.plusMinutes(30).toLocalTime());
        assertEquals(1, free(Arrays.asList(s), Collections.emptyList(), null));
    }

    /** 需求2：结束时刻恰好等于开始时刻属于边界相邻，不判冲突。 */
    @Test void touchingBoundariesAreAdjacentNotConflicting() throws Exception {
        assertFalse(overlap(start, start.plusHours(1), start.plusHours(1), start.plusHours(2), 0));
        assertFalse(overlap(start, start.plusHours(1), start.minusHours(1), start, 0));
        assertTrue(overlap(start, start.plusHours(1), start.plusHours(1).minusMinutes(1), start.plusHours(2), 0));
    }

    /**
     * 加钟：同一客户在同一床位上紧接着做下一段（10:00-11:30 → 11:30 加钟）不算床位被占；
     * 换一个客户仍要等 15 分钟整理期。
     */
    @Test void bedOccupiedSkipsTurnoverForSameCustomerContinuation() throws Exception {
        LocalDateTime bookedStart = LocalDateTime.of(2026, 11, 8, 10, 0);
        OrderDetail booked = order(1L, 2, bookedStart, bookedStart.plusMinutes(90));
        booked.setCustomerId(7L);
        booked.setBedId(11L);
        LocalDateTime nextStart = booked.getEndTime();
        LocalDateTime nextEnd = nextStart.plusMinutes(60);
        assertFalse((Boolean) call("bedOccupied",
                new Class[]{LocalDateTime.class, LocalDateTime.class, OrderDetail.class, Long.class},
                nextStart, nextEnd, booked, 7L));
        assertTrue((Boolean) call("bedOccupied",
                new Class[]{LocalDateTime.class, LocalDateTime.class, OrderDetail.class, Long.class},
                nextStart, nextEnd, booked, 8L));
        //没有客户上下文（例如看板手动拖动）仍按整理期算
        assertTrue((Boolean) call("bedOccupied",
                new Class[]{LocalDateTime.class, LocalDateTime.class, OrderDetail.class, Long.class},
                nextStart, nextEnd, booked, null));
        //同一客户但中间空出了时间，下一段仍与已服务段重叠时照常判占用
        assertTrue((Boolean) call("bedOccupied",
                new Class[]{LocalDateTime.class, LocalDateTime.class, OrderDetail.class, Long.class},
                nextStart.minusMinutes(30), nextEnd, booked, 7L));
    }

    /** 需求7：已完成/已服务明细不再占用未来时段，但当天已过去的占用保留。 */
    @Test void finishedFutureDetailsNoLongerOccupySlots() throws Exception {
        LocalDateTime tomorrow = LocalDateTime.now().plusDays(1).withHour(10).withMinute(0).withSecond(0).withNano(0);
        OrderDetail served = order(1L, 2, tomorrow, tomorrow.plusHours(1)); served.setState(2);
        OrderDetail canceled = order(2L, 2, tomorrow, tomorrow.plusHours(1)); canceled.setState(3);
        OrderDetail pending = order(3L, 2, tomorrow, tomorrow.plusHours(1)); pending.setState(1);
        LocalDateTime yesterday = LocalDateTime.now().minusDays(1).withHour(10).withMinute(0).withSecond(0).withNano(0);
        OrderDetail pastServed = order(4L, 2, yesterday, yesterday.plusHours(1)); pastServed.setState(2);
        List<OrderDetail> kept = (List<OrderDetail>) call("withoutFinishedFuture", new Class[]{List.class},
                Arrays.asList(served, canceled, pending, pastServed));
        assertEquals(2, kept.size());
        assertSame(pending, kept.get(0));
        assertSame(pastServed, kept.get(1));
    }

    @SuppressWarnings("unchecked")
    private Set<Long> scheduled(LocalDateTime at, List<MassagistSchedules> shifts, int extraMinutes) throws Exception {
        return (Set<Long>) call("scheduledIds",
                new Class[]{LocalDateTime.class, List.class, int.class}, at, shifts, extraMinutes);
    }

    private LocalDateTime closeLimit(MassagistSchedules s, LocalDateTime at, int extraMinutes) throws Exception {
        return (LocalDateTime) call("closeLimit",
                new Class[]{MassagistSchedules.class, LocalDateTime.class, int.class}, s, at, extraMinutes);
    }

    private int freeWithExtra(List<MassagistSchedules> shifts, List<OrderDetail> orders, LocalDateTime from, int extraMinutes) throws Exception {
        return (Integer) call("freeCount",
                new Class[]{LocalDateTime.class, LocalDateTime.class, List.class, List.class, Long.class, int.class},
                from, from.plusHours(1), shifts, orders, null, extraMinutes);
    }

    /**
     * 加钟：客户还在店里，原单疗愈师下班（22:00）后要能继续被选中。
     * 普通下单 22:30 已无排班可用，加钟口径顺延 119 分钟到 23:59（与建单校验 shiftToExtend 封顶一致）。
     */
    @Test void addServiceMayStartAfterTherapistClosingTime() throws Exception {
        MassagistSchedules s = shift(1);
        LocalDateTime late = LocalDateTime.of(2026, 11, 8, 22, 30);
        assertFalse(scheduled(late, Collections.singletonList(s), 0).contains(1L));
        assertTrue(scheduled(late, Collections.singletonList(s), 119).contains(1L));
        assertEquals(LocalDateTime.of(2026, 11, 8, 23, 59), closeLimit(s, late, 119));
        assertEquals(0, freeWithExtra(Collections.singletonList(s), Collections.emptyList(), late, 0));
        assertEquals(1, freeWithExtra(Collections.singletonList(s), Collections.emptyList(), late, 119));
    }

    /**
     * 顺延不能把早就下班的人"复活"：17:00 下班的疗愈师，22:30 的加钟只能在 18:59 前接，
     * 不能因为下班点已过就被算成次日下班。
     */
    @Test void addServiceDoesNotReviveTherapistWhoLeftHoursAgo() throws Exception {
        MassagistSchedules left = shift(2);
        left.setStartTime(LocalTime.of(9, 0));
        left.setEndTime(LocalTime.of(17, 0));
        LocalDateTime late = LocalDateTime.of(2026, 11, 8, 22, 30);
        assertEquals(LocalDateTime.of(2026, 11, 8, 18, 59), closeLimit(left, late, 119));
        assertTrue(late.isAfter(closeLimit(left, late, 119)));
        assertFalse(scheduled(late, Collections.singletonList(left), 119).contains(2L));
    }

    /** 顺延只影响判断口径，不能改写排班对象；否则下单时 shiftToExtend 会再叠加一次。 */
    @Test void addServiceExtensionDoesNotMutateShift() throws Exception {
        MassagistSchedules s = shift(1);
        LocalTime originalEnd = s.getEndTime();
        LocalDateTime late = LocalDateTime.of(2026, 11, 8, 22, 30);
        closeLimit(s, late, 119);
        scheduled(late, Collections.singletonList(s), 119);
        assertEquals(originalEnd, s.getEndTime());
    }

    /** 跨零点的自动延班（00:30 下班）顺延后落在次日凌晨，不能回绕到当天。 */
    @Test void addServiceExtensionHandlesShiftEndingAfterMidnight() throws Exception {
        MassagistSchedules s = shift(1);
        s.setStartTime(LocalTime.of(14, 0));
        s.setEndTime(LocalTime.of(0, 30));
        LocalDateTime lateEvening = LocalDateTime.of(2026, 11, 8, 23, 30);
        assertTrue(scheduled(lateEvening, Collections.singletonList(s), 0).contains(1L));
        assertEquals(LocalDateTime.of(2026, 11, 9, 2, 29), closeLimit(s, lateEvening, 119));
    }

    }
