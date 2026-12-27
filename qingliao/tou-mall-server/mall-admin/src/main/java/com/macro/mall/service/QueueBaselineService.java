package com.macro.mall.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.Massagist;
import com.macro.mall.entity.MassagistSchedules;
import com.macro.mall.entity.ShopQueueBaseline;
import com.macro.mall.entity.ShopQueueDayOrder;
import com.macro.mall.mapper.ShopQueueBaselineMapper;
import com.macro.mall.mapper.ShopQueueDayOrderMapper;
import com.macro.mall.service.base.BaseService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 门店轮牌顺序：固定槽位顺序环 + 每日顺序快照。
 *
 * <p>门店有一份固定的顺序环（含休假、调出后保留槽位的人）；每天从当天头排开始沿环取当天在店的人，
 * 次日从今天头排的下一位开始（即今天头排移到队尾）；休假/调出的人不参与轮转但保留槽位，
 * 回岗/调回时回到原槽位；手动调整当天顺序会同时改写当天快照和环中在场人的槽位。</p>
 *
 * @author reception
 * @date 2026/12/27
 */
@Service
@Slf4j
public class QueueBaselineService extends BaseService<ShopQueueBaselineMapper, ShopQueueBaseline> {

    /** 单一顺序环版本使用的生效日，保留兼容旧表结构 */
    static final LocalDate ROSTER_ORIGIN = LocalDate.of(2000, 1, 1);

    @Autowired
    @Lazy
    MassagistService massagistService;

    @Autowired
    @Lazy
    MassagistSchedulesService massagistSchedulesService;

    @Autowired
    ShopQueueDayOrderMapper dayOrderMapper;

    // ==================== 顺序环读取 ====================

    /** 门店当前顺序环（只取最新一版），空时由老 sequence 懒初始化 */
    public List<Long> rosterOrder(Long shopId) {
        if (shopId == null) {
            return Collections.emptyList();
        }
        List<Long> current = rosterOrderRaw(shopId);
        if (!current.isEmpty()) {
            return current;
        }
        return ensureInitialRoster(shopId);
    }

    /** 兼容旧调用名：门店顺序环 */
    public List<Long> baselineOrder(Long shopId, LocalDate day) {
        return rosterOrder(shopId);
    }

    private List<Long> rosterOrderRaw(Long shopId) {
        if (shopId == null) {
            return Collections.emptyList();
        }
        List<ShopQueueBaseline> all = list(new LambdaQueryWrapper<ShopQueueBaseline>()
                .eq(ShopQueueBaseline::getShopId, shopId)
                .orderByDesc(ShopQueueBaseline::getEffectiveFrom)
                .orderByAsc(ShopQueueBaseline::getPosition)
                .orderByAsc(ShopQueueBaseline::getId));
        if (CollectionUtils.isEmpty(all)) {
            return Collections.emptyList();
        }
        LocalDate latest = all.get(0).getEffectiveFrom();
        return all.stream()
                .filter(r -> Objects.equals(r.getEffectiveFrom(), latest))
                .map(ShopQueueBaseline::getMassagistId)
                .filter(Objects::nonNull).distinct().collect(Collectors.toList());
    }

    private List<Long> ensureInitialRoster(Long shopId) {
        synchronized (("queueRosterInit:" + shopId).intern()) {
            List<Long> existing = rosterOrderRaw(shopId);
            if (!existing.isEmpty()) {
                return existing;
            }
            List<Long> legacy = activeMembers(shopId).stream()
                    .map(Massagist::getId).filter(Objects::nonNull).collect(Collectors.toList());
            if (legacy.isEmpty()) {
                return Collections.emptyList();
            }
            saveRoster(shopId, legacy);
            log.info("轮牌顺序环首次初始化 shop={} 人数={} 顺序={}", shopId, legacy.size(), legacy);
            return legacy;
        }
    }

    private void saveRoster(Long shopId, List<Long> ids) {
        synchronized (("queueRosterWrite:" + shopId).intern()) {
            remove(new LambdaQueryWrapper<ShopQueueBaseline>()
                    .eq(ShopQueueBaseline::getShopId, shopId));
            List<Long> normalized = ids == null ? Collections.emptyList()
                    : ids.stream().filter(Objects::nonNull).distinct().collect(Collectors.toList());
            if (!normalized.isEmpty()) {
                List<ShopQueueBaseline> rows = new ArrayList<>();
                int position = 0;
                for (Long id : normalized) {
                    position++;
                    ShopQueueBaseline row = new ShopQueueBaseline();
                    row.setShopId(shopId);
                    row.setEffectiveFrom(ROSTER_ORIGIN);
                    row.setMassagistId(id);
                    row.setPosition(position);
                    rows.add(row);
                }
                saveBatch(rows);
            }
            syncLegacySequence(shopId, normalized, LocalDate.now());
            if (massagistSchedulesService != null) {
                massagistSchedulesService.clearMassgistSortMap(shopId);
            }
        }
    }

    // ==================== 每日顺序计算 ====================

    /**
     * 某天服务队基准顺序。已有当天快照直接使用；否则从最近一份快照推演到今天并只在 persist 时落快照。
     * 不修改顺序环，也不会影响其他日期。
     */
    public List<Long> planDay(Long shopId, LocalDate day, Collection<Long> scheduledIds, boolean persist) {
        if (shopId == null || day == null) {
            return Collections.emptyList();
        }
        List<Long> scheduled = normalizeIds(scheduledIds);
        synchronized (("queuePlan:" + shopId).intern()) {
            List<Long> existing = daySnapshot(shopId, day);
            List<Long> result;
            if (existing.isEmpty()) {
                result = previewDayOrder(shopId, day, scheduled);
            } else {
                result = mergeSnapshot(existing, scheduled);
            }
            if (persist && !result.isEmpty() && !result.equals(existing)) {
                replaceDaySnapshot(shopId, day, result);
            }
            return result;
        }
    }

    /**
     * 纯函数：顺序环 + 昨天头排 + 今天在店名单 → 今天顺序。
     * 今天头排 = 昨天头排在环里的下一位（跳过不在店的人）；不在环里的调入人员排最前。
     */
    static List<Long> nextDayOrder(List<Long> ring, Long prevHead, Collection<Long> scheduledIds) {
        List<Long> ringList = normalizeIds(ring);
        List<Long> scheduled = normalizeIds(scheduledIds);
        List<Long> present = scheduled.isEmpty() ? new ArrayList<>(ringList) : scheduled;
        if (ringList.isEmpty()) {
            return new ArrayList<>(present);
        }
        Set<Long> ringSet = new LinkedHashSet<>(ringList);
        Set<Long> presentSet = new LinkedHashSet<>(present);
        List<Long> result = new ArrayList<>();
        for (Long id : present) {
            if (!ringSet.contains(id)) {
                result.add(id);
            }
        }
        int n = ringList.size();
        int start = 0;
        if (prevHead != null) {
            int idx = ringList.indexOf(prevHead);
            if (idx >= 0) {
                start = (idx + 1) % n;
            }
        }
        for (int i = 0; i < n; i++) {
            Long id = ringList.get((start + i) % n);
            if (presentSet.contains(id)) {
                result.add(id);
            }
        }
        return result;
    }

    /** 兼容旧测试/调用名：从 anchor 的下一位开始沿环取在场的人 */
    static List<Long> dailyOrder(List<Long> baseline, List<Long> present, Long anchor, int steps) {
        List<Long> ring = normalizeIds(baseline);
        Long seed = anchor;
        if (anchor != null && !ring.isEmpty() && steps > 0) {
            int idx = ring.indexOf(anchor);
            if (idx >= 0) {
                int offset = steps % ring.size();
                seed = ring.get((idx + offset - 1 + ring.size()) % ring.size());
            }
        }
        return nextDayOrder(ring, seed, present);
    }

    private List<Long> previewDayOrder(Long shopId, LocalDate day, List<Long> scheduled) {
        List<Long> ring = rosterOrder(shopId);
        Long prevHead = null;
        LocalDate cursorDay = null;
        List<ShopQueueDayOrder> history = dayOrderMapper.selectList(new LambdaQueryWrapper<ShopQueueDayOrder>()
                .eq(ShopQueueDayOrder::getShopId, shopId)
                .lt(ShopQueueDayOrder::getDay, day)
                .orderByDesc(ShopQueueDayOrder::getDay)
                .orderByAsc(ShopQueueDayOrder::getPosition)
                .orderByAsc(ShopQueueDayOrder::getId));
        if (!CollectionUtils.isEmpty(history)) {
            LocalDate latestDay = history.get(0).getDay();
            cursorDay = latestDay;
            List<Long> prevOrder = history.stream()
                    .filter(r -> Objects.equals(r.getDay(), latestDay))
                    .map(ShopQueueDayOrder::getMassagistId)
                    .filter(Objects::nonNull).distinct().collect(Collectors.toList());
            if (!prevOrder.isEmpty()) {
                prevHead = prevOrder.get(0);
            }
        }
        if (cursorDay != null) {
            for (LocalDate d = cursorDay.plusDays(1); d.isBefore(day); d = d.plusDays(1)) {
                List<Long> dayScheduled = scheduledFor(shopId, d);
                if (dayScheduled.isEmpty()) {
                    continue;
                }
                List<Long> dayOrder = nextDayOrder(ring, prevHead, dayScheduled);
                if (!dayOrder.isEmpty()) {
                    prevHead = dayOrder.get(0);
                }
            }
        }
        return nextDayOrder(ring, prevHead, scheduled);
    }

    private List<Long> mergeSnapshot(List<Long> existing, List<Long> scheduled) {
        if (scheduled.isEmpty()) {
            return existing;
        }
        Set<Long> scheduledSet = new LinkedHashSet<>(scheduled);
        List<Long> result = new ArrayList<>();
        for (Long id : existing) {
            if (scheduledSet.contains(id) && !result.contains(id)) {
                result.add(id);
            }
        }
        for (Long id : scheduled) {
            if (!result.contains(id)) {
                result.add(id);
            }
        }
        return result;
    }

    private List<Long> daySnapshot(Long shopId, LocalDate day) {
        List<ShopQueueDayOrder> rows = dayOrderMapper.selectList(new LambdaQueryWrapper<ShopQueueDayOrder>()
                .eq(ShopQueueDayOrder::getShopId, shopId)
                .eq(ShopQueueDayOrder::getDay, day)
                .orderByAsc(ShopQueueDayOrder::getPosition)
                .orderByAsc(ShopQueueDayOrder::getId));
        return rows.stream().map(ShopQueueDayOrder::getMassagistId)
                .filter(Objects::nonNull).distinct().collect(Collectors.toList());
    }

    private void replaceDaySnapshot(Long shopId, LocalDate day, List<Long> ids) {
        dayOrderMapper.delete(new LambdaQueryWrapper<ShopQueueDayOrder>()
                .eq(ShopQueueDayOrder::getShopId, shopId)
                .eq(ShopQueueDayOrder::getDay, day));
        if (CollectionUtils.isEmpty(ids)) {
            return;
        }
        int position = 0;
        for (Long id : normalizeIds(ids)) {
            position++;
            ShopQueueDayOrder row = new ShopQueueDayOrder();
            row.setShopId(shopId);
            row.setDay(day);
            row.setMassagistId(id);
            row.setPosition(position);
            dayOrderMapper.insert(row);
        }
    }

    private List<Long> scheduledFor(Long shopId, LocalDate day) {
        try {
            return massagistSchedulesService.simpleListByDateAndShopId(day.toString(), shopId).stream()
                    .map(MassagistSchedules::getMassagistId)
                    .filter(Objects::nonNull).distinct().collect(Collectors.toList());
        } catch (Exception e) {
            log.debug("轮牌推算：读取排班失败 shop={} day={}", shopId, day, e);
            return Collections.emptyList();
        }
    }

    // ==================== 手动调整 ====================

    /**
     * 手动调整某天顺序：写入当天快照，并把在场人员的新顺序回填到顺序环的原有槽位；
     * 不在当天名单里的环成员（休假/调出）槽位保持不动。
     */
    @Transactional(rollbackFor = Exception.class)
    public void updateDayOrder(Long shopId, LocalDate day, List<Long> orderedIds) {
        if (shopId == null || day == null) {
            return;
        }
        List<Long> ordered = normalizeIds(orderedIds);
        if (ordered.isEmpty()) {
            return;
        }
        synchronized (("queuePlan:" + shopId).intern()) {
            replaceDaySnapshot(shopId, day, ordered);
            List<Long> ring = new ArrayList<>(rosterOrder(shopId));
            if (!ring.isEmpty()) {
                Set<Long> orderedSet = new LinkedHashSet<>(ordered);
                List<Integer> slots = new ArrayList<>();
                for (int i = 0; i < ring.size(); i++) {
                    if (orderedSet.contains(ring.get(i))) {
                        slots.add(i);
                    }
                }
                List<Long> orderedInRing = ordered.stream().filter(ring::contains).distinct().collect(Collectors.toList());
                boolean changed = false;
                for (int i = 0; i < Math.min(slots.size(), orderedInRing.size()); i++) {
                    if (!Objects.equals(ring.get(slots.get(i)), orderedInRing.get(i))) {
                        ring.set(slots.get(i), orderedInRing.get(i));
                        changed = true;
                    }
                }
                if (changed) {
                    saveRoster(shopId, ring);
                }
            }
            if (massagistSchedulesService != null) {
                massagistSchedulesService.clearMassgistSortMap(shopId);
            }
        }
        log.info("轮牌当天顺序调整 shop={} day={} 顺序={}", shopId, day, ordered);
    }

    /**
     * 兼容旧「设为基准」：按指定日期的顺序调整当天快照与顺序环在场槽位。
     */
    @Transactional(rollbackFor = Exception.class)
    public List<Long> saveBaseline(Long shopId, List<Long> orderedIds, LocalDate effectiveFrom) {
        if (shopId == null) {
            throw new BusinessException("请选择门店");
        }
        LocalDate day = effectiveFrom == null ? LocalDate.now() : effectiveFrom;
        List<Long> ordered = normalizeIds(orderedIds);
        if (ordered.isEmpty()) {
            throw new BusinessException("门店没有在职疗愈师，无法设置顺序");
        }
        updateDayOrder(shopId, day, ordered);
        return ordered;
    }

    // ==================== 环成员变动 ====================

    /** 新人加入顺序环末尾；若已在环中则保留原槽位 */
    @Transactional(rollbackFor = Exception.class)
    public void appendMember(Long shopId, Long massagistId, LocalDate effectiveFrom) {
        if (shopId == null || massagistId == null) {
            return;
        }
        boolean hadRoster = !rosterOrderRaw(shopId).isEmpty();
        List<Long> current = new ArrayList<>(rosterOrder(shopId));
        if (hadRoster && current.contains(massagistId)) {
            return;
        }
        current.remove(massagistId);
        current.add(massagistId);
        saveRoster(shopId, current);
        log.info("轮牌顺序环追加成员 shop={} massagist={}", shopId, massagistId);
    }

    /** 离职：从顺序环移除 */
    @Transactional(rollbackFor = Exception.class)
    public void removeMember(Long shopId, Long massagistId, LocalDate effectiveFrom) {
        if (shopId == null || massagistId == null) {
            return;
        }
        List<Long> current = new ArrayList<>(rosterOrder(shopId));
        if (!current.remove(massagistId)) {
            return;
        }
        saveRoster(shopId, current);
        log.info("轮牌顺序环移除成员 shop={} massagist={}", shopId, massagistId);
    }

    /**
     * 调店：原店保留槽位（调回可回原位）；新店若曾在该店环中则保留旧槽位，
     * 首次调入新店排在最前。
     */
    @Transactional(rollbackFor = Exception.class)
    public void transferMember(Long oldShopId, Long newShopId, Long massagistId, LocalDate effectiveFrom) {
        if (massagistId == null || newShopId == null || Objects.equals(oldShopId, newShopId)) {
            return;
        }
        synchronized (("queueRosterWrite:" + newShopId).intern()) {
            boolean hadRoster = !rosterOrderRaw(newShopId).isEmpty();
            List<Long> current = new ArrayList<>(rosterOrder(newShopId));
            if (hadRoster && current.contains(massagistId)) {
                // 调回老店：环里原本就有槽位，保持原位置
                return;
            }
            current.remove(massagistId);
            current.add(0, massagistId);
            saveRoster(newShopId, current);
            log.info("轮牌顺序环调店入环 shop={} from={} massagist={} 置前", newShopId, oldShopId, massagistId);
        }
    }

    // ==================== 展示顺序统一入口 ====================

    /**
     * 排班页/顺序抽屉看到的当天服务队基准顺序：读当天快照，没有就推演预览（不落库、不建队列）。
     */
    public List<Long> orderForDay(String day, Long shopId) {
        if (day == null || shopId == null) {
            return Collections.emptyList();
        }
        LocalDate date = LocalDate.parse(day);
        List<Long> scheduled = scheduledFor(shopId, date);
        return planDay(shopId, date, scheduled, false);
    }

    private static List<Long> normalizeIds(Collection<Long> ids) {
        if (ids == null) {
            return new ArrayList<>();
        }
        return ids.stream().filter(Objects::nonNull).distinct().collect(Collectors.toList());
    }

    /** 兼容旧读取方：把顺序环顺序写回 massagist.sequence */
    private void syncLegacySequence(Long shopId, List<Long> ids, LocalDate effectiveFrom) {
        List<Massagist> active = activeMembers(shopId);
        Map<Long, Massagist> byId = new HashMap<>();
        active.forEach(m -> byId.put(m.getId(), m));
        List<Massagist> update = new ArrayList<>();
        for (int i = 0; i < ids.size(); i++) {
            Massagist m = byId.get(ids.get(i));
            if (m == null) {
                continue;
            }
            int seq = i + 1;
            String day = effectiveFrom.toString();
            if (!Objects.equals(m.getSequence(), seq) || !Objects.equals(m.getSequenceEnableDay(), day)) {
                m.setSequence(seq);
                m.setSequenceEnableDay(day);
                update.add(m);
            }
        }
        if (!update.isEmpty()) {
            massagistService.updateBatchById(update);
        }
    }

    private List<Massagist> activeMembers(Long shopId) {
        if (shopId == null) {
            return Collections.emptyList();
        }
        return massagistService.list(new LambdaQueryWrapper<Massagist>()
                .eq(Massagist::getShopId, shopId)
                .eq(Massagist::getStatus, 1)
                .orderByAsc(Massagist::getSequence)
                .orderByAsc(Massagist::getId));
    }
}
