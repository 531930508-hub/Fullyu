package com.macro.mall.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.Massagist;
import com.macro.mall.entity.MassagistSchedules;
import com.macro.mall.entity.ReceptionQueue;
import com.macro.mall.entity.ShopQueueBaseline;
import com.macro.mall.entity.ShopQueueCursor;
import com.macro.mall.mapper.ReceptionQueueMapper;
import com.macro.mall.mapper.ShopQueueBaselineMapper;
import com.macro.mall.mapper.ShopQueueCursorMapper;
import com.macro.mall.service.base.BaseService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 门店轮牌基准顺序：版本化基准 + 按人锚定的游标。
 *
 * <p>口径：新人追加在基准末尾；休假不改基准也不改队列槽位；设为基准默认次日生效；
 * 名单变化只影响新版本，不重写存量人的相对顺序。</p>
 *
 * @author reception
 * @date 2026/12/24
 */
@Service
@Slf4j
public class QueueBaselineService extends BaseService<ShopQueueBaselineMapper, ShopQueueBaseline> {

    /** 首次从老 sequence 懒生成基准时使用的生效日：让它在任何历史/未来日期上都生效 */
    static final LocalDate LEGACY_ORIGIN = LocalDate.of(2000, 1, 1);

    @Autowired
    @Lazy
    MassagistService massagistService;

    @Autowired
    @Lazy
    MassagistSchedulesService massagistSchedulesService;

    @Autowired
    ShopQueueCursorMapper cursorMapper;

    @Autowired
    ReceptionQueueMapper receptionQueueMapper;

    // ==================== 基准读取 ====================

    /**
     * 某天生效的门店基准顺序。没有版本时由老 massagist.sequence 懒初始化一版。
     */
    public List<Long> baselineOrder(Long shopId, LocalDate day) {
        if (shopId == null || day == null) {
            return Collections.emptyList();
        }
        List<ShopQueueBaseline> rows = latestVersion(shopId, day);
        if (!rows.isEmpty()) {
            return rows.stream().map(ShopQueueBaseline::getMassagistId)
                    .filter(Objects::nonNull).distinct().collect(Collectors.toList());
        }
        return ensureInitialBaseline(shopId);
    }

    /** 某天生效的基准版本行（按 position 升序）；没有返回空 */
    public List<ShopQueueBaseline> latestVersion(Long shopId, LocalDate day) {
        if (shopId == null || day == null) {
            return Collections.emptyList();
        }
        List<ShopQueueBaseline> all = list(new LambdaQueryWrapper<ShopQueueBaseline>()
                .eq(ShopQueueBaseline::getShopId, shopId)
                .le(ShopQueueBaseline::getEffectiveFrom, day)
                .orderByDesc(ShopQueueBaseline::getEffectiveFrom)
                .orderByAsc(ShopQueueBaseline::getPosition)
                .orderByAsc(ShopQueueBaseline::getId));
        if (CollectionUtils.isEmpty(all)) {
            return Collections.emptyList();
        }
        LocalDate latest = all.get(0).getEffectiveFrom();
        return all.stream().filter(r -> Objects.equals(r.getEffectiveFrom(), latest)).collect(Collectors.toList());
    }

    /** 当前基准生效日（没有版本返回 null） */
    public LocalDate currentEffectiveFrom(Long shopId, LocalDate day) {
        List<ShopQueueBaseline> rows = latestVersion(shopId, day);
        return rows.isEmpty() ? null : rows.get(0).getEffectiveFrom();
    }

    private List<Long> ensureInitialBaseline(Long shopId) {
        synchronized (("queueBaselineInit:" + shopId).intern()) {
            List<Long> existing = baselineOrderRaw(shopId, LEGACY_ORIGIN);
            if (!existing.isEmpty()) {
                return existing;
            }
            List<Long> legacy = activeMembers(shopId).stream()
                    .map(Massagist::getId).filter(Objects::nonNull).collect(Collectors.toList());
            if (legacy.isEmpty()) {
                return Collections.emptyList();
            }
            replaceVersion(shopId, LEGACY_ORIGIN, legacy);
            log.info("轮牌基准首次初始化 shop={} 人数={} 顺序={}", shopId, legacy.size(), legacy);
            return legacy;
        }
    }

    private List<Long> baselineOrderRaw(Long shopId, LocalDate day) {
        return latestVersion(shopId, day).stream()
                .map(ShopQueueBaseline::getMassagistId)
                .filter(Objects::nonNull).distinct().collect(Collectors.toList());
    }

    // ==================== 当天顺序计算 ====================

    /**
     * 某天理论队列顺序：调入本店的排最前（调店优先，不进入本店基准），
     * 本店有班的人按「基准 + 游标」轮转。
     *
     * @param advanceCursor true 时推进游标（当天首次真正起队时用）
     */
    public List<Long> planDay(Long shopId, LocalDate day, Collection<Long> scheduledIds, boolean advanceCursor) {
        if (shopId == null || day == null) {
            return Collections.emptyList();
        }
        synchronized (("queueCursor:" + shopId).intern()) {
            List<Long> baseline = baselineOrder(shopId, day);
            List<Long> scheduled = scheduledIds == null ? Collections.emptyList()
                    : scheduledIds.stream().filter(Objects::nonNull).distinct().collect(Collectors.toList());
            Set<Long> baselineSet = new LinkedHashSet<>(baseline);
            List<Long> inbound = scheduled.stream().filter(id -> !baselineSet.contains(id)).collect(Collectors.toList());
            List<Long> ownPresent = scheduled.isEmpty()
                    ? new ArrayList<>(baseline)
                    : scheduled.stream().filter(baselineSet::contains).collect(Collectors.toList());

            ShopQueueCursor cursor = cursorMapper.selectById(shopId);
            Long anchor = cursor == null ? null : cursor.getLastStartMassagistId();
            LocalDate lastDate = cursor == null ? null : cursor.getLastStartDate();
            int steps;
            if (anchor == null || lastDate == null || lastDate.isAfter(day)) {
                steps = 0;
            } else if (lastDate.equals(day)) {
                // 同一天两套队列取同一份起点（服务队起队时已推进过游标）
                steps = 0;
            } else {
                long gap = ChronoUnit.DAYS.between(lastDate, day);
                steps = gap > Integer.MAX_VALUE ? Integer.MAX_VALUE : (int) gap;
            }
            List<Long> daily = dailyOrder(baseline, ownPresent, anchor, steps);
            List<Long> full = new ArrayList<>(inbound);
            full.addAll(daily);
            if (advanceCursor && !daily.isEmpty()) {
                Long start = daily.get(0);
                boolean canAdvance = cursor == null || lastDate == null || !day.isBefore(lastDate);
                if (canAdvance) {
                    upsertCursor(shopId, cursor, start, day);
                }
            }
            return full;
        }
    }

    /**
     * 纯函数：基准名单 + 当天在岗名单 → 当天轮转后的顺序。
     *
     * <p>anchor 是上一次的起点；steps=0 表示 anchor 就是今天起点（或第一次，anchor 为空），
     * steps>0 表示从 anchor 在基准中的位置往后走 steps 步。锚定的是人不是日历天相位，
     * 所以名单增减不会把所有人的位置重洗。</p>
     */
    static List<Long> dailyOrder(List<Long> baseline, List<Long> present, Long anchor, int steps) {
        List<Long> base = baseline == null ? Collections.emptyList()
                : baseline.stream().filter(Objects::nonNull).distinct().collect(Collectors.toList());
        List<Long> presentList = present == null ? Collections.emptyList()
                : present.stream().filter(Objects::nonNull).distinct().collect(Collectors.toList());
        if (base.isEmpty()) {
            return new ArrayList<>(presentList);
        }
        Set<Long> presentSet = new LinkedHashSet<>(presentList);
        List<Long> result = new ArrayList<>();
        int n = base.size();
        int start = 0;
        if (anchor != null) {
            int idx = base.indexOf(anchor);
            if (idx >= 0) {
                int step = Math.max(0, steps);
                start = (idx + (step == 0 ? 0 : step % n)) % n;
            }
        }
        for (int i = 0; i < n; i++) {
            Long id = base.get((start + i) % n);
            if (presentSet.contains(id)) {
                result.add(id);
            }
        }
        Set<Long> added = new LinkedHashSet<>(base);
        for (Long id : presentList) {
            if (!added.contains(id)) {
                result.add(id);
            }
        }
        return result;
    }

    private void upsertCursor(Long shopId, ShopQueueCursor cursor, Long startMassagistId, LocalDate day) {
        LocalDateTime now = LocalDateTime.now();
        if (cursor == null) {
            ShopQueueCursor row = new ShopQueueCursor();
            row.setShopId(shopId);
            row.setLastStartMassagistId(startMassagistId);
            row.setLastStartDate(day);
            row.setUpdateTime(now);
            cursorMapper.insert(row);
            return;
        }
        cursor.setLastStartMassagistId(startMassagistId);
        cursor.setLastStartDate(day);
        cursor.setUpdateTime(now);
        cursorMapper.updateById(cursor);
    }

    // ==================== 基准写入 ====================

    /**
     * 设为基准（默认次日生效由调用方传 effectiveFrom）。写入一版新的完整基准，
     * 并兼容回写 s_massagist.sequence / sequence_enable_day。
     */
    @Transactional(rollbackFor = Exception.class)
    public List<Long> saveBaseline(Long shopId, List<Long> orderedIds, LocalDate effectiveFrom) {
        if (shopId == null) {
            throw new BusinessException("请选择门店");
        }
        if (effectiveFrom == null) {
            effectiveFrom = LocalDate.now().plusDays(1);
        }
        List<Long> finalIds = normalizeCompleteOrder(shopId, orderedIds);
        if (finalIds.isEmpty()) {
            throw new BusinessException("门店没有在职疗愈师，无法设置基准");
        }
        synchronized (("queueBaselineWrite:" + shopId).intern()) {
            replaceVersion(shopId, effectiveFrom, finalIds);
            syncLegacySequence(shopId, finalIds, effectiveFrom);
            massagistSchedulesService.clearMassgistSortMap(shopId);
        }
        log.info("轮牌基准保存 shop={} effectiveFrom={} 人数={} 顺序={}", shopId, effectiveFrom, finalIds.size(), finalIds);
        return finalIds;
    }

    /** 全员在职名单补齐：传入顺序去重/过滤后，漏掉的在职员工按老顺序追加在末尾，不丢人 */
    private List<Long> normalizeCompleteOrder(Long shopId, List<Long> orderedIds) {
        List<Massagist> active = activeMembers(shopId);
        if (active.isEmpty()) {
            return new ArrayList<>();
        }
        LinkedHashMap<Long, Boolean> activeIds = new LinkedHashMap<>();
        active.forEach(m -> {
            if (m.getId() != null) {
                activeIds.put(m.getId(), Boolean.TRUE);
            }
        });
        List<Long> result = new ArrayList<>();
        if (orderedIds != null) {
            for (Long id : orderedIds) {
                if (id != null && activeIds.containsKey(id) && !result.contains(id)) {
                    result.add(id);
                }
            }
        }
        for (Long id : activeIds.keySet()) {
            if (!result.contains(id)) {
                result.add(id);
            }
        }
        return result;
    }

    private void replaceVersion(Long shopId, LocalDate effectiveFrom, List<Long> ids) {
        remove(new LambdaQueryWrapper<ShopQueueBaseline>()
                .eq(ShopQueueBaseline::getShopId, shopId)
                .eq(ShopQueueBaseline::getEffectiveFrom, effectiveFrom));
        if (CollectionUtils.isEmpty(ids)) {
            return;
        }
        List<ShopQueueBaseline> rows = new ArrayList<>();
        int position = 0;
        for (Long id : ids) {
            position++;
            ShopQueueBaseline row = new ShopQueueBaseline();
            row.setShopId(shopId);
            row.setEffectiveFrom(effectiveFrom);
            row.setMassagistId(id);
            row.setPosition(position);
            rows.add(row);
        }
        saveBatch(rows);
    }

    /** 兼容旧读取方：把新基准顺序写回 massagist.sequence，生效日写 sequence_enable_day */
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

    /** 新人在当前基准末尾追加，默认次日生效 */
    @Transactional(rollbackFor = Exception.class)
    public void appendMember(Long shopId, Long massagistId, LocalDate effectiveFrom) {
        if (shopId == null || massagistId == null) {
            return;
        }
        LocalDate day = effectiveFrom == null ? LocalDate.now().plusDays(1) : effectiveFrom;
        List<Long> current = new ArrayList<>(baselineOrder(shopId, day));
        current.remove(massagistId);
        current.add(massagistId);
        saveBaseline(shopId, current, day);
    }

    /** 离职/调出：从当前基准移除，默认次日生效 */
    @Transactional(rollbackFor = Exception.class)
    public void removeMember(Long shopId, Long massagistId, LocalDate effectiveFrom) {
        if (shopId == null || massagistId == null) {
            return;
        }
        LocalDate day = effectiveFrom == null ? LocalDate.now().plusDays(1) : effectiveFrom;
        List<Long> current = new ArrayList<>(baselineOrder(shopId, day));
        if (!current.remove(massagistId)) {
            return;
        }
        if (current.isEmpty()) {
            // 原店已无基准成员：清空该店全部版本，避免旧版本回退把离职/调出的人再读出来
            synchronized (("queueBaselineWrite:" + shopId).intern()) {
                remove(new LambdaQueryWrapper<ShopQueueBaseline>()
                        .eq(ShopQueueBaseline::getShopId, shopId));
                massagistSchedulesService.clearMassgistSortMap(shopId);
            }
            log.info("轮牌基准清空 shop={} 移除人员={} effectiveFrom={}", shopId, massagistId, day);
            return;
        }
        saveBaseline(shopId, current, day);
    }

    /** 永久调店：原店移除，新店排在基准最前（沿用「调店置前」口径），默认次日生效 */
    @Transactional(rollbackFor = Exception.class)
    public void transferMember(Long oldShopId, Long newShopId, Long massagistId, LocalDate effectiveFrom) {
        if (massagistId == null) {
            return;
        }
        LocalDate day = effectiveFrom == null ? LocalDate.now().plusDays(1) : effectiveFrom;
        if (oldShopId != null && !Objects.equals(oldShopId, newShopId)) {
            removeMember(oldShopId, massagistId, day);
        }
        if (newShopId == null) {
            return;
        }
        List<Long> current = new ArrayList<>(baselineOrder(newShopId, day));
        current.remove(massagistId);
        current.add(0, massagistId);
        saveBaseline(newShopId, current, day);
    }

    // ==================== 展示顺序统一入口 ====================

    /**
     * 排班页/顺序抽屉看到的顺序：当天队列已起队就按队列 seq；否则按理论顺序（不建队列、不推游标）。
     */
    public List<Long> orderForDay(String day, Long shopId) {
        if (day == null || shopId == null) {
            return Collections.emptyList();
        }
        LocalDate date = LocalDate.parse(day);
        List<ReceptionQueue> queueRows;
        try {
            queueRows = receptionQueueMapper.selectList(new LambdaQueryWrapper<ReceptionQueue>()
                    .eq(ReceptionQueue::getQueueDate, date)
                    .eq(ReceptionQueue::getShopId, shopId)
                    .eq(ReceptionQueue::getQueueKind, ReceptionQueueService.KIND_SERVICE)
                    .orderByAsc(ReceptionQueue::getSeq)
                    .orderByAsc(ReceptionQueue::getId));
        } catch (Exception e) {
            log.debug("轮牌展示顺序：读取队列失败，按理论顺序展示 shop={} day={}", shopId, day, e);
            queueRows = Collections.emptyList();
        }
        if (!CollectionUtils.isEmpty(queueRows)) {
            return queueRows.stream().map(ReceptionQueue::getMassagistId)
                    .filter(Objects::nonNull).distinct().collect(Collectors.toList());
        }
        List<Long> scheduled = new ArrayList<>();
        try {
            for (MassagistSchedules s : massagistSchedulesService.simpleListByDateAndShopId(day, shopId)) {
                if (s.getMassagistId() != null) {
                    scheduled.add(s.getMassagistId());
                }
            }
        } catch (Exception e) {
            log.debug("轮牌展示顺序：读取排班失败，按全基准展示 shop={} day={}", shopId, day, e);
        }
        return planDay(shopId, date, scheduled, false);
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
