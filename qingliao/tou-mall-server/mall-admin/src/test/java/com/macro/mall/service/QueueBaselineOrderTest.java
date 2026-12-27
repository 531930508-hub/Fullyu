package com.macro.mall.service;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 门店固定槽位顺序环 + 每日左移口径（纯函数）：
 * 当天头排次日到尾排；休假/调出保留槽位，回来回原位；首次调入排最前。
 */
class QueueBaselineOrderTest {

    @Test
    void firstDayStartsFromFirstPresentInRing() {
        assertEquals(Arrays.asList(1L, 2L, 3L),
                QueueBaselineService.nextDayOrder(Arrays.asList(1L, 2L, 3L), null, Arrays.asList(1L, 2L, 3L)));
    }

    @Test
    void yesterdayHeadMovesToTailToday() {
        // 昨天 [1,2,3]，头排 1 → 今天 [2,3,1]
        assertEquals(Arrays.asList(2L, 3L, 1L),
                QueueBaselineService.nextDayOrder(Arrays.asList(1L, 2L, 3L), 1L, Arrays.asList(1L, 2L, 3L)));
        // 再下一天头排 2 → [3,1,2]
        assertEquals(Arrays.asList(3L, 1L, 2L),
                QueueBaselineService.nextDayOrder(Arrays.asList(1L, 2L, 3L), 2L, Arrays.asList(1L, 2L, 3L)));
    }

    @Test
    void newHireAppendedAtTailDoesNotChangeExistingRelativeOrder() {
        List<Long> ring = Arrays.asList(1L, 2L, 3L, 4L);
        List<Long> order = QueueBaselineService.nextDayOrder(ring, 3L, ring);
        assertEquals(Arrays.asList(4L, 1L, 2L, 3L), order);
        assertEquals(Arrays.asList(1L, 2L, 3L),
                order.stream().filter(id -> id != 4L).collect(java.util.stream.Collectors.toList()),
                "去掉新人后，老人的相对顺序不变");
    }

    @Test
    void leaveSkipsPersonButKeepsSlotForReturn() {
        List<Long> ring = Arrays.asList(1L, 2L, 3L);
        // 昨天 [1,2,3] 头排 1；今天 2 休假 → 跳过 2，[3,1]
        List<Long> onLeaveDay = QueueBaselineService.nextDayOrder(ring, 1L, Arrays.asList(1L, 3L));
        assertEquals(Arrays.asList(3L, 1L), onLeaveDay);

        // 今天头排 3；明天 2 回来 → 从 3 后面继续 [1,2,3]，2 回到原槽位而不是队尾
        List<Long> backDay = QueueBaselineService.nextDayOrder(ring, 3L, Arrays.asList(1L, 2L, 3L));
        assertEquals(Arrays.asList(1L, 2L, 3L), backDay);
    }

    @Test
    void transferredOutRetainsSlotAndReturningRestoresPosition() {
        List<Long> ring = Arrays.asList(1L, 2L, 3L, 4L);
        // 昨天 [1,2,3,4] 头排 1；今天 3 调出 → [2,4,1]
        List<Long> outDay = QueueBaselineService.nextDayOrder(ring, 1L, Arrays.asList(1L, 2L, 4L));
        assertEquals(Arrays.asList(2L, 4L, 1L), outDay);

        // 今天头排 2；明天 3 调回 → 从 2 后面继续 [3,4,1,2]，3 回到原位
        List<Long> returnDay = QueueBaselineService.nextDayOrder(ring, 2L, Arrays.asList(1L, 2L, 3L, 4L));
        assertEquals(Arrays.asList(3L, 4L, 1L, 2L), returnDay);
    }

    @Test
    void inboundFromOtherShopStillGoesFirst() {
        assertEquals(Arrays.asList(9L, 3L, 1L),
                QueueBaselineService.dailyOrder(Arrays.asList(1L, 2L, 3L), Arrays.asList(9L, 1L, 3L), 2L, 1));
    }

    @Test
    void manualAdjustmentOrderCanDriveNextDay() {
        // 手工把今天调成 [2,1,3] 后，环在场槽位变为 [2,1,3]，明天从头排 2 后面开始 → [1,3,2]
        List<Long> adjustedRing = Arrays.asList(2L, 1L, 3L);
        assertEquals(Arrays.asList(1L, 3L, 2L),
                QueueBaselineService.nextDayOrder(adjustedRing, 2L, Arrays.asList(1L, 2L, 3L)));
    }

    @Test
    void emptyOrUnknownInputsAreTolerated() {
        assertEquals(Collections.emptyList(),
                QueueBaselineService.nextDayOrder(Collections.emptyList(), null, Collections.emptyList()));
        assertEquals(Arrays.asList(9L),
                QueueBaselineService.nextDayOrder(Arrays.asList(1L), 1L, Collections.singletonList(9L)));
    }
}
