package com.macro.mall.service;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 版本化基准 + 按人游标的轮转口径（纯函数）：
 * 新人追加末尾不打乱老人相对顺序；休假保留基准槽位、回来回原位；漏了几天按基准步数推进。
 */
class QueueBaselineOrderTest {

    @Test
    void firstDayStartsFromFirstPresentInBaseline() {
        assertEquals(Arrays.asList(1L, 2L, 3L),
                QueueBaselineService.dailyOrder(Arrays.asList(1L, 2L, 3L), Arrays.asList(1L, 2L, 3L), null, 0));
    }

    @Test
    void cursorAdvancesByPersonNotCalendarPhase() {
        // 昨天起点是 2 → 今天从 3 开始
        assertEquals(Arrays.asList(3L, 1L, 2L),
                QueueBaselineService.dailyOrder(Arrays.asList(1L, 2L, 3L), Arrays.asList(1L, 2L, 3L), 2L, 1));
    }

    @Test
    void newHireAppendedAtTailDoesNotChangeExistingRelativeOrder() {
        List<Long> baseline = Arrays.asList(1L, 2L, 3L, 4L);
        List<Long> present = Arrays.asList(1L, 2L, 3L, 4L);

        // 昨天起点 3（基准末尾）：新人 4 追加在基准末尾，按基准循环顺序从 4 开始
        List<Long> order = QueueBaselineService.dailyOrder(baseline, present, 3L, 1);

        assertEquals(Arrays.asList(4L, 1L, 2L, 3L), order, "新人排基准末尾，老人相对顺序 1→2→3 原样保留");
        assertEquals(Arrays.asList(1L, 2L, 3L),
                order.stream().filter(id -> id != 4L).collect(java.util.stream.Collectors.toList()),
                "去掉新人后，老人的相对顺序和未加新人时一致");
    }

    @Test
    void newHireDoesNotShiftExistingRotationWhenInsertedAfterAnchor() {
        // 昨天起点 1 → 今天该 2 开始；新人 4 在末尾，今天仍从 2 开始
        List<Long> order = QueueBaselineService.dailyOrder(
                Arrays.asList(1L, 2L, 3L, 4L), Arrays.asList(1L, 2L, 3L, 4L), 1L, 1);
        assertEquals(Arrays.asList(2L, 3L, 4L, 1L), order);
    }

    @Test
    void leaveKeepsBaselineSlotAndReturningPersonComesBackToSameSlot() {
        List<Long> baseline = Arrays.asList(1L, 2L, 3L);
        // 昨天起点 1 → 今天本应 2 开始；2 休假，3 顶上先接 [3,1]
        List<Long> onLeaveDay = QueueBaselineService.dailyOrder(baseline, Arrays.asList(1L, 3L), 1L, 1);
        assertEquals(Arrays.asList(3L, 1L), onLeaveDay, "休假的人不参与当天队列，其他人按基准顺序轮转");

        // 游标推进到当天实际起点 3；第二天 2 回来：从 3 后一位开始 → 1,2,3，2 回到原槽位
        List<Long> backDay = QueueBaselineService.dailyOrder(baseline, Arrays.asList(1L, 2L, 3L), 3L, 1);
        assertEquals(Arrays.asList(1L, 2L, 3L), backDay, "休假保留基准槽位，回来后原位");
    }

    @Test
    void multipleMissedDaysAdvanceAcrossBaseline() {
        // 游标停在 1，隔了 2 天：从 1 后走 2 步 → 3 开始
        assertEquals(Arrays.asList(3L, 1L, 2L),
                QueueBaselineService.dailyOrder(Arrays.asList(1L, 2L, 3L), Arrays.asList(1L, 2L, 3L), 1L, 2));
    }

    @Test
    void sameDayRecomputeUsesCursorAnchorItself() {
        // 同一天第二套队列按 steps=0 复算，起点就是锚点本身，不能再往后走
        assertEquals(Arrays.asList(2L, 3L, 1L),
                QueueBaselineService.dailyOrder(Arrays.asList(1L, 2L, 3L), Arrays.asList(1L, 2L, 3L), 2L, 0));
    }

    @Test
    void unknownOrMissingPeopleAreTolerated() {
        assertEquals(Arrays.asList(3L, 1L),
                QueueBaselineService.dailyOrder(Arrays.asList(1L, 2L, 3L), Arrays.asList(1L, 3L), 2L, 1),
                "锚点之后一位在岗，按基准顺序接上，休假的人不参与当天队列");
        assertEquals(Collections.emptyList(),
                QueueBaselineService.dailyOrder(Collections.emptyList(), Collections.emptyList(), null, 0));
        assertEquals(Arrays.asList(9L),
                QueueBaselineService.dailyOrder(Arrays.asList(1L), Arrays.asList(9L), 1L, 1),
                "不在基准里的临时人员保留，不丢人");
    }
}
