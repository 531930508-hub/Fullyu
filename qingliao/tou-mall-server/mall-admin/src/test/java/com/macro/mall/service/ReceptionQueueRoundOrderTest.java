package com.macro.mall.service;

import com.macro.mall.entity.ReceptionQueue;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 一轮接待完的队序归一：下一轮回到当天的 base_seq 基准顺序，而不是顺着上一轮被插单后的顺序漂下去。
 *
 * <p>base_seq 在起队时由版本化基准 + 游标快照下来，手工整队/交换会同步更新它；
 * 轮内「谁上钟谁回队尾」照旧，轮末归一到 base_seq，不再按老班次顺序重算。</p>
 */
class ReceptionQueueRoundOrderTest {

    private ReceptionQueue row(Long massagistId, long seq, Long baseSeq) {
        ReceptionQueue q = new ReceptionQueue();
        q.setMassagistId(massagistId);
        q.setSeq(seq);
        q.setBaseSeq(baseSeq);
        q.setValid(ReceptionQueueService.VALID);
        return q;
    }

    @Test
    void roundOrderGoesBackToBaseSeqAfterManualJumps() {
        // 基准顺序 A,B,C（base_seq 1,2,3）；上一轮被上钟/插单打成 C(seq 4) → B(seq 5) → A(seq 6)
        List<ReceptionQueue> current = Arrays.asList(
                row(30L, 4L, 3L), row(20L, 5L, 2L), row(10L, 6L, 1L));

        List<Long> order = ReceptionQueueService.roundOrder(current);

        assertEquals(Arrays.asList(10L, 20L, 30L), order, "下一轮回到 base_seq 基准顺序，不按上一轮被插单后的先后");
    }

    @Test
    void receptionQueueBaseSeqAlreadyEncodesReversedOrder() {
        // 接待队起队时 base_seq 就是服务队基准的反向，归一照 base_seq 走即可，不再二次反转
        List<ReceptionQueue> current = Arrays.asList(
                row(10L, 4L, 3L), row(20L, 5L, 2L), row(30L, 6L, 1L));

        List<Long> order = ReceptionQueueService.roundOrder(current);

        assertEquals(Arrays.asList(30L, 20L, 10L), order, "接待队按它自己的 base_seq 归一");
    }

    @Test
    void legacyRowsWithoutBaseSeqFallBackToCurrentSeq() {
        List<ReceptionQueue> current = Arrays.asList(
                row(30L, 1L, null), row(10L, 2L, null), row(20L, 3L, null));

        List<Long> order = ReceptionQueueService.roundOrder(current);

        assertEquals(Arrays.asList(30L, 10L, 20L), order, "老数据没有 base_seq 时按当前 seq，不丢人也不乱排");
    }

    @Test
    void duplicateAndEmptyInputAreTolerated() {
        List<ReceptionQueue> current = new ArrayList<>(Collections.singletonList(row(10L, 1L, 1L)));

        assertEquals(Collections.singletonList(10L), ReceptionQueueService.roundOrder(current));
        assertEquals(Collections.emptyList(), ReceptionQueueService.roundOrder(Collections.emptyList()));
    }

    @Test
    void restoreOnlyReordersIdlePeopleIntoIdleSlots() {
        // 忙碌/已上钟的人 locked（A 10、D 40）；空闲槽位是 20、30、50
        ReceptionQueue a = row(1L, 10L, 1L);
        ReceptionQueue b = row(2L, 20L, 4L);
        ReceptionQueue c = row(3L, 30L, 3L);
        ReceptionQueue d = row(4L, 40L, 2L);
        ReceptionQueue e = row(5L, 50L, 5L);
        List<ReceptionQueue> valid = Arrays.asList(a, b, c, d, e);
        List<Long> canonical = Arrays.asList(1L, 4L, 3L, 2L, 5L);
        Set<Long> locked = new java.util.HashSet<>(Arrays.asList(1L, 4L));

        Map<Long, Long> slots = ReceptionQueueService.idleRestoreSlots(valid, canonical, locked);

        Map<Long, Long> expected = new LinkedHashMap<>();
        // 基准里空闲的人顺序是 3,2,5，填回原来的空闲槽位 20,30,50
        expected.put(3L, 20L);
        expected.put(2L, 30L);
        expected.put(5L, 50L);
        assertEquals(expected, slots, "只调整空闲人员，已上钟/在服务的人位置不动");
        assertEquals(10L, a.getSeq());
        assertEquals(40L, d.getSeq());
    }
}
