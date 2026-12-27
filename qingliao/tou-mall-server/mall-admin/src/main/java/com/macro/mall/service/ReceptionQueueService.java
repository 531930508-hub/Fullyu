package com.macro.mall.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.dto.ReceptionBoardItem;
import com.macro.mall.entity.MassagistSchedules;
import com.macro.mall.entity.OrderDetail;
import com.macro.mall.entity.ReceptionQueue;
import com.macro.mall.entity.ReceptionConfig;
import com.macro.mall.entity.ReceptionQueueLog;
import com.macro.mall.enums.AppointmentState;
import com.macro.mall.enums.ReceptionQueueAction;
import com.macro.mall.mapper.ReceptionConfigMapper;
import com.macro.mall.mapper.ReceptionQueueLogMapper;
import com.macro.mall.mapper.ReceptionQueueMapper;
import com.macro.mall.service.base.BaseService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * 轮牌队列：当天「谁排在谁前面」的唯一真相。
 *
 * <p>设计口径（和前端/店长对齐过的规则）：</p>
 * <ol>
 *   <li><b>一轮之内顺序只增不减</b>：seq 越大越靠后。上钟 → seq = 队尾+1；撤销 → 回填上钟前的 seq。
 *       取消/改期只是把位置还原，不做「整轮删除重建」，所以不会再出现 7 号插到 3 号前面。</li>
 *   <li><b>一轮接待完就归一</b>：今天在班的人这一轮都上过钟，就把 seq 重排回班次顺序
 *       （调店置前、每日轮换；接待队取倒序），结果编号从 1 重来 —— 这就是旧口径的「下一轮」。
 *       轮内不重置（谁上钟谁回队尾），所以顺序不会因为一轮里的手工插单而一路带到下一轮。
 *       轮次边界落在日志的 RENO 标记上，不建轮次表。</li>
 *   <li><b>值班只是记号，既不动顺序也不管派单</b>：on_duty 只表示「人在值班区」，
 *       点值班、下值班、上钟、下钟都不改 seq，也不会自动改值班状态（值班只由人手动点）。
 *       顺序只有一条：seq；看板按 seq 排，第 1 行就是下一个接单人。</li>
 *   <li><b>结果编号</b>：receipt_no 按 seq 顺序编 1..n，上钟的人跳到队尾拿 n+1；一轮结束时随归一重排回 1..n。</li>
 *   <li><b>可追</b>：每次换位置都写 s_reception_queue_log，需要人处理的问题写 s_reception_issue。</li>
 * </ol>
 *
 * <p>并发：同一店同一天的所有写操作都串在同一个锁对象上（沿用项目里 synchronized(intern) 的写法），
 * 队列行数小，读多写少。</p>
 *
 * @author reception
 * @date 2026/12/08
 */
@Service
@Slf4j
public class ReceptionQueueService extends BaseService<ReceptionQueueMapper, ReceptionQueue> {

    /** 值班 */
    public static final int DUTY_ON = 1;
    /** 休息/未值班 */
    public static final int DUTY_OFF = 0;
    public static final int VALID = 1;
    public static final int INVALID = 0;
    /** 当日初始化 */
    public static final int SOURCE_INIT = 0;
    /** 补位（有班次但当时不在队列） */
    public static final int SOURCE_SUPPLEMENT = 1;
    /** 调店进店 */
    public static final int SOURCE_TRANSFER = 2;
    /** 手动 */
    public static final int SOURCE_MANUAL = 3;

    /**
     * 服务单轮牌（正常接单用的一队）。
     *
     * <p>接待单轮牌是另一队：接待单把人从接待队里往后排，服务单把人从服务队里往后排，
     * 两边各走各的 seq / 结果编号 / 值班区，互不影响。</p>
     */
    public static final int KIND_SERVICE = 0;
    /** 接待单轮牌（见 {@link #KIND_SERVICE}） */
    public static final int KIND_RECEPTION = 1;

    private static final int DEFAULT_GRAB_WINDOW_MINUTES = 7;

    @Autowired
    MassagistSchedulesService massagistSchedulesService;
    @Autowired
    @Lazy
    MassagistService massagistService;
    @Autowired
    @Lazy
    OrderDetailService orderDetailService;
    @Autowired
    ReceptionQueueLogMapper queueLogMapper;
    @Autowired
    ReceptionIssueService issueService;
    @Autowired
    ReceptionConfigMapper configMapper;
    @Autowired
    @Lazy
    QueueBaselineService queueBaselineService;

    // ==================== 读 ====================

    /**
     * 当日队列（展示口径）：纯队序 seq。
     * 不初始化、不写库，纯读。
     */
    public List<ReceptionQueue> orderList(String day, Long shopId) {
        return orderList(day, shopId, KIND_SERVICE);
    }

    public List<ReceptionQueue> orderList(String day, Long shopId, int kind) {
        if (day == null || shopId == null) {
            return Collections.emptyList();
        }
        return sorted(rows(day, shopId, kind));
    }

    /**
     * 营业前预生成当日队列（定时任务调）：幂等，已经有队列就只做补位。
     *
     * <p>以前是「谁先打开看板谁触发初始化」，顺序取决于那一刻的班次顺序，
     * 同一天不同时段看可能不一样；改成每天固定预生成后，一天之内顺序稳定。
     * 服务单、接待单两套队列同一天同一套班次顺序起队，之后各自走。</p>
     */
    public int prebuild(String day, Long shopId) {
        if (day == null || shopId == null) {
            return 0;
        }
        int size = ensureDay(day, shopId, null).size();
        ensureDay(day, shopId, null, KIND_RECEPTION);
        log.info("轮牌预生成 shop={} day={} 人数={}（服务单/接待单两套）", shopId, day, size);
        return size;
    }

    /**
     * 保证当日队列存在：没有就按「班次顺序 + 调店置前 + 每日轮换」生成；
     * 有排班但不在队列里的人补到队尾（调店/临时加班/历史数据缺口）。
     */
    public List<ReceptionQueue> ensureDay(String day, Long shopId, Collection<Long> candidateIds) {
        return ensureDay(day, shopId, candidateIds, KIND_SERVICE);
    }

    public List<ReceptionQueue> ensureDay(String day, Long shopId, Collection<Long> candidateIds, int kind) {
        if (day == null || shopId == null) {
            return Collections.emptyList();
        }
        synchronized (lockKey(day, shopId, kind)) {
            List<ReceptionQueue> all = rows(day, shopId, kind);
            if (all.isEmpty()) {
                initDay(day, shopId, candidateIds, kind);
                all = rows(day, shopId, kind);
            }
            if (all.isEmpty()) {
                return Collections.emptyList();
            }
            Set<Long> exist = all.stream().map(ReceptionQueue::getMassagistId).collect(Collectors.toSet());
            LinkedHashSet<Long> missing = new LinkedHashSet<>();
            // 有班次的人一个都不能漏，否则「排班表上有人、队列里没有」
            for (MassagistSchedules schedules : massagistSchedulesService.simpleListByDateAndShopId(day, shopId)) {
                if (schedules.getMassagistId() != null && !exist.contains(schedules.getMassagistId())) {
                    missing.add(schedules.getMassagistId());
                }
            }
            if (!CollectionUtils.isEmpty(candidateIds)) {
                candidateIds.stream().filter(Objects::nonNull).filter(id -> !exist.contains(id)).forEach(missing::add);
            }
            if (missing.isEmpty()) {
                return sorted(all);
            }
            long seq = maxSeq(all);
            long baseSeq = maxBaseSeq(all);
            int receiptNo = maxReceiptNo(all);
            List<ReceptionQueue> addRows = new ArrayList<>();
            List<ReceptionQueueLog> addLogs = new ArrayList<>();
            for (Long massagistId : missing) {
                seq++;
                baseSeq++;
                receiptNo++;
                ReceptionQueue row = newRow(day, shopId, massagistId, seq, receiptNo, SOURCE_SUPPLEMENT, kind);
                row.setBaseSeq(baseSeq);
                addRows.add(row);
                addLogs.add(newLog(day, shopId, massagistId, kind, ReceptionQueueAction.ADD, null,
                        null, seq, null, DUTY_OFF, null, receiptNo, "补位", null));
            }
            saveBatch(addRows);
            saveLogs(addLogs);
            log.info("轮牌补位 shop={} day={} kind={} 人数={}", shopId, day, kind, addRows.size());
            return sorted(rows(day, shopId, kind));
        }
    }

    /** 单个人在队列里的行（可能为空） */
    public ReceptionQueue find(String day, Long shopId, Long massagistId) {
        return find(day, shopId, massagistId, KIND_SERVICE);
    }

    public ReceptionQueue find(String day, Long shopId, Long massagistId, int kind) {
        if (day == null || shopId == null || massagistId == null) {
            return null;
        }
        List<ReceptionQueue> list = rows(day, shopId, kind);
        return list.stream().filter(r -> massagistId.equals(r.getMassagistId())).findFirst().orElse(null);
    }

    /**
     * 派单顺序：只认 seq 升序（队序），不看值班分组。
     *
     * <p>值班/休息只影响看板怎么分组展示，不影响派单。派单口径就是
     * 「按队序找第一个在这个时段有空的」——忙不忙只看这一单的时段里有没有
     * 已占用的明细（服务单、接待单都算），其余一律算闲。</p>
     */
    public List<ReceptionQueue> dispatchOrder(String day, Long shopId, int kind) {
        return dispatchOrder(day, shopId, null, kind);
    }

    public List<ReceptionQueue> dispatchOrder(String day, Long shopId, Collection<Long> candidateIds, int kind) {
        return sortForDispatch(ensureDay(day, shopId, candidateIds, kind));
    }

    /**
     * 派单排序本体：只按 seq 升序，作废行剔掉。
     *
     * <p>刻意不碰 on_duty / duty_time —— 值班只决定看板分组，不决定谁先接单。
     * 这是店里确认过的口径，改这里之前先看 {@code ReceptionQueueDispatchOrderTest}。</p>
     */
    static List<ReceptionQueue> sortForDispatch(List<ReceptionQueue> list) {
        if (CollectionUtils.isEmpty(list)) {
            return Collections.emptyList();
        }
        return list.stream()
                .filter(q -> Objects.equals(q.getValid(), VALID))
                .sorted(Comparator.comparingLong((ReceptionQueue q) -> q.getSeq() == null ? 0L : q.getSeq()))
                .collect(Collectors.toList());
    }

    /**
     * 接待单（服务单也一样）的派单顺序：先按队列顺序取这一单时段有空的人，队里没有但今天在岗的
     * （调店补位、还没进队的人）接在队尾。
     *
     * <p>除了队列顺序不再插别的规则。曾经接待单在这里还有一条「这一小段窗口里接待单最少的优先」，
     * 它会把刚下接待岗的人（窗口里已经数不到他的单了）又拉回队首，队首又不动，结果接待单在固定
     * 两个人之间来回。接待量的均衡由队列本身（谁上钟谁回队尾）保证，不需要再排一次。
     * 改这里之前先看 {@code ReceptionQueueReceptionPickOrderTest}。</p>
     */
    static List<Long> queueFirstOrder(Collection<Long> queueOrder, Collection<Long> availableIds) {
        List<Long> order = new ArrayList<>();
        if (queueOrder != null) {
            for (Long id : queueOrder) {
                if (id != null && !order.contains(id) && availableIds != null && availableIds.contains(id)) {
                    order.add(id);
                }
            }
        }
        if (availableIds != null) {
            for (Long id : availableIds) {
                if (id != null && !order.contains(id)) {
                    order.add(id);
                }
            }
        }
        return order;
    }

    /**
     * 下一位该谁：按队序走一遍，跳过被排除的、不在班的、这一单的时段已有单的人。
     * 值班与否不作为派单条件。
     */
    public ReceptionQueue pickNext(String day, Long shopId, LocalDateTime startTime, LocalDateTime endTime, Collection<Long> excludeIds) {
        return pickNext(day, shopId, startTime, endTime, excludeIds, KIND_SERVICE);
    }

    public ReceptionQueue pickNext(String day, Long shopId, LocalDateTime startTime, LocalDateTime endTime,
                                   Collection<Long> excludeIds, int kind) {
        List<ReceptionQueue> list = dispatchOrder(day, shopId, kind).stream()
                .filter(q -> !CollectionUtils.isEmpty(excludeIds) ? !excludeIds.contains(q.getMassagistId()) : true)
                .collect(Collectors.toList());
        if (list.isEmpty()) {
            return null;
        }
        Map<Long, List<MassagistSchedules>> shifts = shiftMap(day, shopId);
        Map<Long, Boolean> busy = busyMap(shopId, startTime, endTime);
        for (ReceptionQueue q : list) {
            if (!inShift(shifts, q.getMassagistId(), startTime, endTime)) {
                continue;
            }
            if (Boolean.TRUE.equals(busy.get(q.getMassagistId()))) {
                continue;
            }
            return q;
        }
        return null;
    }

    /**
     * 看板：队列顺序 + 谁在忙 + 谁的单已过接待确认时限可抢。
     *
     * <p>列表顺序 = 队序 seq，第 1 行就是下一个接单的人，dispatchNo 与行号一致。
     * 值班只是 on_duty 记号（哪几个人在值班区由前端按字段分组），不决定先后。</p>
     */
    public List<ReceptionBoardItem> board(String day, Long shopId) {
        return board(day, shopId, KIND_SERVICE);
    }

    public List<ReceptionBoardItem> board(String day, Long shopId, int kind) {
        List<ReceptionQueue> list = ensureDay(day, shopId, null, kind);
        if (CollectionUtils.isEmpty(list)) {
            return Collections.emptyList();
        }
        // 派单序号按 seq 排，与展示顺序同源
        Map<Long, Integer> dispatchNo = new HashMap<>();
        int no = 0;
        for (ReceptionQueue q : dispatchOrder(day, shopId, kind)) {
            dispatchNo.put(q.getMassagistId(), ++no);
        }
        List<ReceptionQueue> display = sorted(list);
        LocalDateTime now = LocalDateTime.now();
        List<OrderDetail> doing = orderDetailService.list(new LambdaQueryWrapper<OrderDetail>()
                .eq(OrderDetail::getShopId, shopId)
                .ne(OrderDetail::getState, AppointmentState.CANCELED.getValue())
                .le(OrderDetail::getStartTime, now)
                .ge(OrderDetail::getEndTime, now));
        Map<Long, OrderDetail> doingMap = doing.stream()
                .filter(d -> d.getMassagistId() != null)
                .collect(Collectors.toMap(OrderDetail::getMassagistId, d -> d,
                        (a, b) -> a.getEndTime().isAfter(b.getEndTime()) ? a : b));
        int window = grabWindowMinutes(shopId);
        List<ReceptionBoardItem> items = new ArrayList<>();
        int dutyNo = 0;
        for (ReceptionQueue q : display) {
            ReceptionBoardItem item = new ReceptionBoardItem();
            item.setQueueKind(kind);
            item.setMassagistId(q.getMassagistId());
            item.setMassagistName(massagistName(q.getMassagistId()));
            item.setReceiptNo(q.getReceiptNo());
            item.setSeq(q.getSeq());
            item.setOnDuty(q.getOnDuty());
            item.setDutyTime(q.getDutyTime());
            item.setDutyNo(isOnDuty(q) ? ++dutyNo : null);
            item.setDispatchNo(dispatchNo.get(q.getMassagistId()));
            item.setAssignCount(q.getAssignCount());
            item.setLastAssignTime(q.getLastAssignTime());
            OrderDetail current = doingMap.get(q.getMassagistId());
            item.setBusy(current != null);
            if (current != null) {
                item.setCurrentDetailId(current.getId());
                item.setBusyUntil(current.getEndTime());
            }
            if (q.getLastAssignTime() != null) {
                item.setGrabDeadline(q.getLastAssignTime().plusMinutes(window));
                item.setGrabbable(now.isAfter(item.getGrabDeadline()));
            } else {
                item.setGrabbable(false);
            }
            items.add(item);
        }
        return items;
    }

    /**
     * 超时未接待扫描（定时任务每分钟跑）：约的时间到了、窗口内没人点接待，
     * 就挂一条可抢单事项，看板上其他人能直接看到并抢。服务单、接待单两套队列都扫。
     */
    public int scanTimeout(String day, Long shopId) {
        if (day == null || shopId == null) {
            return 0;
        }
        LocalDate date = parseDay(day);
        issueService.expire(date, shopId);
        int window = grabWindowMinutes(shopId);
        LocalDateTime now = LocalDateTime.now();
        List<OrderDetail> waiting = orderDetailService.list(new LambdaQueryWrapper<OrderDetail>()
                .eq(OrderDetail::getShopId, shopId)
                .eq(OrderDetail::getState, AppointmentState.WAITING.getValue())
                .le(OrderDetail::getStartTime, now)
                .isNotNull(OrderDetail::getMassagistId)
                .orderByAsc(OrderDetail::getStartTime)
                .last("LIMIT 200"));
        int created = 0;
        for (OrderDetail d : waiting) {
            int kind = kindOfDetail(day, shopId, d.getId());
            ReceptionQueue q = find(day, shopId, d.getMassagistId(), kind);
            if (q == null || q.getLastAssignTime() == null) {
                continue;
            }
            LocalDateTime deadline = q.getLastAssignTime().plusMinutes(window);
            if (now.isBefore(deadline)) {
                continue;
            }
            if (issueService.timeout(day, shopId, d.getId(), d.getMassagistId(), deadline,
                    massagistName(d.getMassagistId()) + "超过" + window + "分钟未接待，可抢单")) {
                created++;
            }
        }
        if (created > 0) {
            log.info("轮牌超时未接待 shop={} day={} 新增={}", shopId, day, created);
        }
        return created;
    }

    /**
     * 这一单推进的是哪一套队列：以上钟流水里记的 queue_kind 为准（接待单由接待流程写成接待队）。
     * 没有流水（老数据 / 还没上过钟）按服务单算。
     */
    public int kindOfDetail(String day, Long shopId, Long detailId) {
        if (detailId == null) {
            return KIND_SERVICE;
        }
        try {
            ReceptionQueueLog assignLog = latestAssignLog(day, shopId, detailId);
            return assignLog == null ? KIND_SERVICE : kindOf(assignLog.getQueueKind());
        } catch (Exception e) {
            log.debug("轮牌：读取明细{}的轮牌类型失败，按服务单处理", detailId, e);
            return KIND_SERVICE;
        }
    }

    // ==================== 写 ====================
    /**
     * 上钟：把这个人移到队尾、结果编号往后延，一轮轮完再归一（不动值班状态）。
     * 按 detailId 幂等 —— 同一单重复调用不会把人往后推两次。
     */
    @Transactional(rollbackFor = Exception.class)
    public void assign(String day, Long shopId, Long massagistId, Long detailId, String operator) {
        assign(day, shopId, massagistId, detailId, operator, KIND_SERVICE);
    }

    @Transactional(rollbackFor = Exception.class)
    public void assign(String day, Long shopId, Long massagistId, Long detailId, String operator, int kind) {
        assign(day, shopId, massagistId, detailId, operator, kind, true);
    }

    /**
     * @param closeIntent 这次上钟要不要算「值班意向已兑现」。占位接待（系统补的空岗）传 false：
     *                    人只是挂着接待岗，没有真客户，不能把他排的抢单资格吃掉
     */
    @Transactional(rollbackFor = Exception.class)
    public void assign(String day, Long shopId, Long massagistId, Long detailId, String operator, int kind, boolean closeIntent) {
        if (day == null || shopId == null || massagistId == null) {
            return;
        }
        synchronized (lockKey(day, shopId, kind)) {
            if (detailId != null && alreadyAssigned(day, shopId, detailId, massagistId, kind)) {
                log.debug("轮牌：明细{}已记录过{}上钟，跳过", detailId, massagistId);
                return;
            }
            doAssign(day, shopId, massagistId, detailId, ReceptionQueueAction.ASSIGN, operator, kind, closeIntent);
        }
    }

    /**
     * 这条明细是不是「已经记过这个人一次上钟、而且还没回位」——是才跳过，避免同一单重复把人推到队尾。
     *
     * <p>不能只看「这条明细有没有上钟日志」：改单换人会把 A 的旧明细行删掉重建，B 的新行<b>沿用同一个
     * {@code detail_id}</b>，A 那条 ASSIGN 还在库里；若按明细一刀切跳过，就成了 A 回了原位、B 一步没动
     * （还可能停在队首），换人后的顺序全错。所以判据是「最近一次上钟的人就是他，且这次上钟没有被
     * REVERT 冲掉」。
     */
    boolean alreadyAssigned(String day, Long shopId, Long detailId, Long massagistId, int kind) {
        ReceptionQueueLog latest = latestAssignLog(day, shopId, detailId);
        if (latest == null || !massagistId.equals(latest.getMassagistId())) {
            // 没上过钟，或最近一次上钟的是别人（换人）→ 这一轮该记给他
            return false;
        }
        int assigns = assignedLogCount(day, shopId, detailId, kind);
        int reverts = countLog(day, shopId, detailId, kind, ReceptionQueueAction.REVERT.getValue());
        // 已经回位过（取消/改期/换人后再派）：不是重复上钟
        return reverts < assigns;
    }

    /**
     * 抢单成功：这一单改由抢到的人接，把他移到队尾（流水记 GRAB，便于和普通上钟区分）。
     */
    @Transactional(rollbackFor = Exception.class)
    public void grabAssign(String day, Long shopId, Long massagistId, Long detailId, String operator) {
        grabAssign(day, shopId, massagistId, detailId, operator, KIND_SERVICE);
    }

    @Transactional(rollbackFor = Exception.class)
    public void grabAssign(String day, Long shopId, Long massagistId, Long detailId, String operator, int kind) {
        if (day == null || shopId == null || massagistId == null) {
            return;
        }
        synchronized (lockKey(day, shopId, kind)) {
            doAssign(day, shopId, massagistId, detailId, ReceptionQueueAction.GRAB, operator, kind, true);
        }
    }

    private void doAssign(String day, Long shopId, Long massagistId, Long detailId, ReceptionQueueAction action,
                          String operator, int kind, boolean closeIntent) {
        List<ReceptionQueue> all = rows(day, shopId, kind);
        if (all.isEmpty()) {
            ensureDay(day, shopId, Collections.singletonList(massagistId), kind);
            all = rows(day, shopId, kind);
        }
        ReceptionQueue q = all.stream().filter(r -> massagistId.equals(r.getMassagistId())).findFirst().orElse(null);
        if (q == null) {
            q = addRowAtTail(day, shopId, massagistId, "上钟补位", operator, kind);
        }
        long beforeSeq = nvl(q.getSeq());
        int beforeReceipt = nvl(q.getReceiptNo());
        int beforeDuty = nvl(q.getOnDuty());
        // 上钟留痕：排在前面的人为什么没轮到，直接写在日志里，前台/复盘不用再猜
        String reason = action == ReceptionQueueAction.GRAB ? "抢单成功"
                : skipNote(day, shopId, detailId, massagistId, kind);

        q.setSeq(maxSeq(all) + 1);
        q.setValid(VALID);
        q.setAssignCount(nvl(q.getAssignCount()) + 1);
        q.setLastAssignTime(LocalDateTime.now());
        q.setReceiptNo(maxReceiptNo(all) + 1);
        updateById(q);
        saveLog(newLog(day, shopId, massagistId, kind, action, detailId,
                beforeSeq, q.getSeq(), beforeDuty, q.getOnDuty(), beforeReceipt, q.getReceiptNo(),
                reason, operator));
        log.info("轮牌上钟 shop={} kind={} massagist={} detail={} seq {}→{} receipt {}→{}{}", shopId, kind, massagistId,
                detailId, beforeSeq, q.getSeq(), beforeReceipt, q.getReceiptNo(),
                reason == null ? "" : " " + reason);

        // 接到活的人，之前挂着的值班意向就算兑现了（占位接待不算「接到活」，见 assign 的 closeIntent）
        if (closeIntent) {
            issueService.closeIntent(parseDay(day), shopId, massagistId, operator);
        }
        settleRound(day, shopId, kind);
    }

    /**
     * 撤销回位：取消/改期/换人时把这个人放回上钟前的位置，只回位置不做其它变更。
     * 同一单被抢过多次也能逐次回位（按 ASSIGN/GRAB 与 REVERT 的条数配平）。
     */
    @Transactional(rollbackFor = Exception.class)
    public void revert(String day, Long shopId, Long detailId, String operator) {
        revert(day, shopId, detailId, operator, null);
    }

    /**
     * @param reasonOverride 这次回位的原因（换人/改期/取消/互换），只用于流水文案；为 null 时按「取消/改期回位」记
     */
    @Transactional(rollbackFor = Exception.class)
    public void revert(String day, Long shopId, Long detailId, String operator, String reasonOverride) {
        if (detailId == null || day == null || shopId == null) {
            return;
        }
        // 这一单当初推的是哪一队（服务单/接待单），就回哪一队
        ReceptionQueueLog assignLog = latestAssignLog(day, shopId, detailId);
        if (assignLog == null) {
            return;
        }
        int kind = kindOf(assignLog.getQueueKind());
        synchronized (lockKey(day, shopId, kind)) {
            int assigns = assignedLogCount(day, shopId, detailId, kind);
            int reverts = countLog(day, shopId, detailId, kind, ReceptionQueueAction.REVERT.getValue());
            if (reverts >= assigns) {
                log.debug("轮牌：明细{}已回位过，跳过", detailId);
                return;
            }
            ReceptionQueue q = find(day, shopId, assignLog.getMassagistId(), kind);
            if (q == null) {
                return;
            }
            long beforeSeq = nvl(q.getSeq());
            int beforeReceipt = nvl(q.getReceiptNo());
            int beforeDuty = nvl(q.getOnDuty());
            // 这次上钟之后他又接了别的单：位置以最新一次上钟为准，只把计数还回去、不回退位置。
            // 否则取消/改期来回几次，人会从队尾一路被拉回队头，整条顺序就乱了。
            boolean stillLatest = assignLog.getAfterSeq() == null || beforeSeq == nvl(assignLog.getAfterSeq());
            String what = reasonOverride == null ? "取消/改期" : reasonOverride;
            String reason = what + "回位";
            if (stillLatest) {
                q.setSeq(assignLog.getBeforeSeq() == null ? beforeSeq : assignLog.getBeforeSeq());
                if (assignLog.getBeforeReceiptNo() != null) {
                    q.setReceiptNo(assignLog.getBeforeReceiptNo());
                }
                // 值班状态不回填：值班只由人手动点，撤销上钟不该顺手把人挪出/挪进值班区
            } else {
                reason = what + "：之后已有新上钟记录，位置不回退";
            }
            q.setAssignCount(Math.max(0, nvl(q.getAssignCount()) - 1));
            updateById(q);
            saveLog(newLog(day, shopId, q.getMassagistId(), kind, ReceptionQueueAction.REVERT, detailId,
                    beforeSeq, q.getSeq(), beforeDuty, q.getOnDuty(), beforeReceipt, q.getReceiptNo(), reason, operator));
            log.info("轮牌回位 shop={} kind={} massagist={} seq {}→{} {}{}", shopId, kind, q.getMassagistId(), beforeSeq, q.getSeq(),
                    reason, stillLatest ? "" : "（不回退）");
        }
    }

    /**
     * 值班 / 下值班：只打记号，不动 seq、不影响谁先接客。
     *
     * <p>值班是唯一写 on_duty 的入口（上钟/下钟都不再自动改），duty_time 只用来在事项里说明
     * 「几点点的值班」。点值班时如果这个人当下在服务，仍给一个限时抢单资格——那是抢单功能，
     * 不是靠值班插队：抢到之后照样走 {@link #grabAssign}，队列里留 GRAB 痕迹。</p>
     */
    @Transactional(rollbackFor = Exception.class)
    public ReceptionQueue switchDuty(String day, Long shopId, Long massagistId, boolean onDuty, String operator) {
        return switchDuty(day, shopId, massagistId, onDuty, operator, KIND_SERVICE);
    }

    @Transactional(rollbackFor = Exception.class)
    public ReceptionQueue switchDuty(String day, Long shopId, Long massagistId, boolean onDuty, String operator, int kind) {
        if (day == null || shopId == null || massagistId == null) {
            throw new BusinessException("请选择疗愈师");
        }
        synchronized (lockKey(day, shopId, kind)) {
            ensureDay(day, shopId, Collections.singletonList(massagistId), kind);
            ReceptionQueue q = find(day, shopId, massagistId, kind);
            if (q == null) {
                throw new BusinessException("该疗愈师今天没有排班，不能值班");
            }
            int beforeDuty = nvl(q.getOnDuty());
            int target = onDuty ? DUTY_ON : DUTY_OFF;
            if (beforeDuty != target) {
                q.setOnDuty(target);
                if (onDuty) {
                    // 只记「几点点的值班」，给看板和事项用；不再拿它当值班区的排序依据
                    q.setDutyTime(LocalDateTime.now());
                }
                updateById(q);
                saveLog(newLog(day, shopId, massagistId, kind,
                        onDuty ? ReceptionQueueAction.ON_DUTY : ReceptionQueueAction.OFF_DUTY, null,
                        q.getSeq(), q.getSeq(), beforeDuty, target, q.getReceiptNo(), q.getReceiptNo(),
                        onDuty ? null : "手动下值班", operator));
            }
            if (onDuty) {
                // 点值班当下如果还在上钟/已经错过时间，就只剩「抢单」这一条路，给个时限
                Map<Long, Boolean> busy = busyMap(shopId, LocalDateTime.now(), LocalDateTime.now().plusMinutes(1));
                boolean unavailable = Boolean.TRUE.equals(busy.get(massagistId));
                if (unavailable) {
                    int window = grabWindowMinutes(shopId);
                    issueService.dutyIntent(day, shopId, massagistId, window,
                            "点值班时仍在服务中，可在" + window + "分钟内抢单");
                }
            }
            return q;
        }
    }

    /**
     * 接待完成（下钟）：位置不动、值班状态不动 —— 值班是人自己点的记号，下钟不替他改。
     *
     * <p>以前下钟会顺手把 on_duty 置 0，看着像「系统把人从值班区踢出去」；
     * 现在只有 {@link #switchDuty} 能改值班。</p>
     */
    @Transactional(rollbackFor = Exception.class)
    public void finish(String day, Long shopId, Long massagistId, String operator) {
        finish(day, shopId, massagistId, operator, KIND_SERVICE);
    }

    @Transactional(rollbackFor = Exception.class)
    public void finish(String day, Long shopId, Long massagistId, String operator, int kind) {
        if (day == null || shopId == null || massagistId == null) {
            return;
        }
        synchronized (lockKey(day, shopId, kind)) {
            ReceptionQueue q = find(day, shopId, massagistId, kind);
            if (q == null) {
                return;
            }
            saveLog(newLog(day, shopId, massagistId, kind, ReceptionQueueAction.FINISH, null,
                    q.getSeq(), q.getSeq(), q.getOnDuty(), q.getOnDuty(), q.getReceiptNo(), q.getReceiptNo(),
                    "接待完成，位置不动", operator));
            issueService.closeIntent(parseDay(day), shopId, massagistId, operator);
        }
    }

    /**
     * 交换顺序（手工调序）：把 a 放到 b 原来的位置、b 放到 a 原来的位置。
     *
     * <p>只交换 seq，不动值班分组、不动结果编号。不做「整轮重排」，其余人的相对顺序保持不变；
     * 队列里没有的人按「补位」先补到队尾，再参与交换。</p>
     *
     * <p>注意：手工调过的顺序只在<b>本轮</b>有效，一轮接待完队序会归一回到班次顺序（旧口径也是这样，
     * 每一轮都从班次顺序重开）。要长期固定先后，应该调排班表，不是在看板上拖着换。</p>
     */
    @Transactional(rollbackFor = Exception.class)
    public void swap(String day, Long shopId, Long massagistIdA, Long massagistIdB, String operator) {
        swap(day, shopId, massagistIdA, massagistIdB, operator, KIND_SERVICE);
    }

    @Transactional(rollbackFor = Exception.class)
    public void swap(String day, Long shopId, Long massagistIdA, Long massagistIdB, String operator, int kind) {
        if (day == null || shopId == null || massagistIdA == null || massagistIdB == null) {
            throw new BusinessException("请选择两名疗愈师");
        }
        if (Objects.equals(massagistIdA, massagistIdB)) {
            throw new BusinessException("不能和自己交换顺序");
        }
        synchronized (lockKey(day, shopId, kind)) {
            ensureDay(day, shopId, Arrays.asList(massagistIdA, massagistIdB), kind);
            ReceptionQueue a = find(day, shopId, massagistIdA, kind);
            ReceptionQueue b = find(day, shopId, massagistIdB, kind);
            if (a == null) {
                a = addRowAtTail(day, shopId, massagistIdA, "调序补位", operator, kind);
            }
            if (b == null) {
                b = addRowAtTail(day, shopId, massagistIdB, "调序补位", operator, kind);
            }
            if (Objects.equals(a.getValid(), INVALID) || Objects.equals(b.getValid(), INVALID)) {
                throw new BusinessException("已退出轮牌的疗愈师不能参与调序");
            }
            long seqA = nvl(a.getSeq());
            long seqB = nvl(b.getSeq());
            if (seqA == seqB) {
                // 老数据可能没有 seq：按当前展示顺序重新铺一遍，再交换
                long seq = 0;
                List<ReceptionQueue> sortedRows = sorted(rows(day, shopId, kind));
                for (ReceptionQueue q : sortedRows) {
                    seq += 10;
                    q.setSeq(seq);
                    q.setBaseSeq(seq);
                }
                updateBatchById(sortedRows);
                a = find(day, shopId, massagistIdA, kind);
                b = find(day, shopId, massagistIdB, kind);
                if (a == null || b == null) {
                    throw new BusinessException("调序失败，请刷新后重试");
                }
                seqA = nvl(a.getSeq());
                seqB = nvl(b.getSeq());
            }
            long baseA = a.getBaseSeq() != null ? a.getBaseSeq() : seqA;
            long baseB = b.getBaseSeq() != null ? b.getBaseSeq() : seqB;
            a.setSeq(seqB);
            b.setSeq(seqA);
            a.setBaseSeq(baseB);
            b.setBaseSeq(baseA);
            updateBatchById(Arrays.asList(a, b));
            saveLogs(Arrays.asList(
                    newLog(day, shopId, massagistIdA, kind, ReceptionQueueAction.SWAP, null,
                            seqA, seqB, a.getOnDuty(), a.getOnDuty(), a.getReceiptNo(), a.getReceiptNo(),
                            "与" + massagistName(massagistIdB) + "交换顺序", operator),
                    newLog(day, shopId, massagistIdB, kind, ReceptionQueueAction.SWAP, null,
                            seqB, seqA, b.getOnDuty(), b.getOnDuty(), b.getReceiptNo(), b.getReceiptNo(),
                            "与" + massagistName(massagistIdA) + "交换顺序", operator)));
            log.info("轮牌调序 shop={} day={} kind={} {}<->{} seq {}<->{}", shopId, day, kind,
                    massagistIdA, massagistIdB, seqA, seqB);
        }
    }

    /** 调店进店：插到队头，优先接客（与原来「调店人员排最前面」的口径一致） */
    @Transactional(rollbackFor = Exception.class)
    public void joinFromOtherShop(String day, Long shopId, Long massagistId, String operator) {
        joinFromOtherShop(day, shopId, massagistId, operator, KIND_SERVICE);
    }

    @Transactional(rollbackFor = Exception.class)
    public void joinFromOtherShop(String day, Long shopId, Long massagistId, String operator, int kind) {
        if (day == null || shopId == null || massagistId == null) {
            return;
        }
        synchronized (lockKey(day, shopId, kind)) {
            List<ReceptionQueue> all = rows(day, shopId, kind);
            if (all.isEmpty()) {
                ensureDay(day, shopId, Collections.singletonList(massagistId), kind);
                all = rows(day, shopId, kind);
            }
            ReceptionQueue q = all.stream().filter(r -> massagistId.equals(r.getMassagistId())).findFirst().orElse(null);
            if (q == null) {
                long minSeq = all.stream().mapToLong(r -> nvl(r.getSeq())).min().orElse(1L);
                long minBaseSeq = all.stream().mapToLong(r -> r.getBaseSeq() != null ? r.getBaseSeq() : nvl(r.getSeq())).min().orElse(1L);
                int receiptNo = maxReceiptNo(all) + 1;
                ReceptionQueue row = newRow(day, shopId, massagistId, minSeq - 1, receiptNo, SOURCE_TRANSFER, kind);
                row.setBaseSeq(minBaseSeq - 1);
                save(row);
                saveLog(newLog(day, shopId, massagistId, kind, ReceptionQueueAction.JOIN, null,
                        null, row.getSeq(), null, DUTY_OFF, null, receiptNo, "调店进店", operator));
                return;
            }
            long beforeSeq = nvl(q.getSeq());
            long minSeq = all.stream().mapToLong(r -> nvl(r.getSeq())).min().orElse(0L);
            long minBaseSeq = all.stream().mapToLong(r -> r.getBaseSeq() != null ? r.getBaseSeq() : nvl(r.getSeq())).min().orElse(0L);
            q.setSeq(minSeq - 1);
            q.setBaseSeq(minBaseSeq - 1);
            q.setValid(VALID);
            q.setSource(SOURCE_TRANSFER);
            updateById(q);
            saveLog(newLog(day, shopId, massagistId, kind, ReceptionQueueAction.JOIN, null,
                    beforeSeq, q.getSeq(), q.getOnDuty(), q.getOnDuty(), q.getReceiptNo(), q.getReceiptNo(), "调店进店", operator));
        }
    }

    /**
     * 退出轮牌（休假/调走）：不删行，只标无效。
     * 删行是历史上一堆顺序错乱的根因 —— 位置一删，后面的人就顶上来了。
     */
    @Transactional(rollbackFor = Exception.class)
    public void leave(String day, Long shopId, Long massagistId, String reason, String operator) {
        leave(day, shopId, massagistId, reason, operator, KIND_SERVICE);
    }

    @Transactional(rollbackFor = Exception.class)
    public void leave(String day, Long shopId, Long massagistId, String reason, String operator, int kind) {
        if (day == null || shopId == null || massagistId == null) {
            return;
        }
        synchronized (lockKey(day, shopId, kind)) {
            ReceptionQueue q = find(day, shopId, massagistId, kind);
            if (q == null || Objects.equals(q.getValid(), INVALID)) {
                return;
            }
            q.setValid(INVALID);
            q.setOnDuty(DUTY_OFF);
            updateById(q);
            saveLog(newLog(day, shopId, massagistId, kind, ReceptionQueueAction.LEAVE, null,
                    q.getSeq(), q.getSeq(), DUTY_ON, DUTY_OFF, q.getReceiptNo(), q.getReceiptNo(), reason, operator));
        }
    }

    /**
     * 整队重排（手动校正）：按传入顺序重写当天 seq / base_seq / 结果编号，其余人按当前队序接在后面不丢人。
     * 只影响当天这一队；要固定到以后日期请另外调用「设为基准」。
     */
    @Transactional(rollbackFor = Exception.class)
    public void reorder(String day, Long shopId, List<Long> orderedIds, String operator, int kind) {
        if (day == null || shopId == null || CollectionUtils.isEmpty(orderedIds)) {
            throw new BusinessException("请选择排班顺序");
        }
        synchronized (lockKey(day, shopId, kind)) {
            ensureDay(day, shopId, orderedIds, kind);
            List<ReceptionQueue> valid = sortForDispatch(rows(day, shopId, kind));
            if (valid.isEmpty()) {
                return;
            }
            Map<Long, ReceptionQueue> byId = new LinkedHashMap<>();
            valid.forEach(q -> byId.putIfAbsent(q.getMassagistId(), q));
            LinkedHashSet<Long> finalIds = new LinkedHashSet<>();
            for (Long id : orderedIds) {
                if (id != null && byId.containsKey(id)) {
                    finalIds.add(id);
                }
            }
            for (ReceptionQueue q : valid) {
                if (q.getMassagistId() != null) {
                    finalIds.add(q.getMassagistId());
                }
            }
            Map<Long, Long> beforeSeq = new HashMap<>();
            Map<Long, Integer> beforeReceipt = new HashMap<>();
            valid.forEach(q -> {
                beforeSeq.put(q.getMassagistId(), nvl(q.getSeq()));
                beforeReceipt.put(q.getMassagistId(), nvl(q.getReceiptNo()));
            });
            long seq = 0;
            int receiptNo = 0;
            List<ReceptionQueue> update = new ArrayList<>();
            List<ReceptionQueueLog> logs = new ArrayList<>();
            for (Long id : finalIds) {
                ReceptionQueue q = byId.get(id);
                if (q == null) {
                    continue;
                }
                seq += 10;
                receiptNo++;
                long oldSeq = beforeSeq.getOrDefault(id, 0L);
                int oldReceipt = beforeReceipt.getOrDefault(id, 0);
                q.setSeq(seq);
                q.setBaseSeq(seq);
                q.setReceiptNo(receiptNo);
                q.setValid(VALID);
                update.add(q);
                logs.add(newLog(day, shopId, id, kind, ReceptionQueueAction.REORDER, null,
                        oldSeq, seq, q.getOnDuty(), q.getOnDuty(), oldReceipt, receiptNo,
                        "手动整队重排", operator));
            }
            updateBatchById(update);
            saveLogs(logs);
            if (kind == KIND_SERVICE) {
                queueBaselineService.updateDayOrder(shopId, parseDay(day), new ArrayList<>(finalIds));
            }
            massagistSchedulesService.clearMassgistSortMap(shopId);
            log.info("轮牌整队重排 shop={} day={} kind={} 人数={} 顺序={} operator={}",
                    shopId, day, kind, finalIds.size(), finalIds, operator);
        }
    }

    /**
     * 恢复基准：按门店基准（版本化基准 + 游标推算）重排当天队序，但只动空闲人员
     * （当天还没上过钟、当前也不在服务中的人）；已上钟/在服务的人 seq 保持现状。
     *
     * @return 实际调整了顺序的人数
     */
    @Transactional(rollbackFor = Exception.class)
    public int restore(String day, Long shopId, String operator, int kind) {
        if (day == null || shopId == null) {
            return 0;
        }
        synchronized (lockKey(day, shopId, kind)) {
            ensureDay(day, shopId, null, kind);
            List<ReceptionQueue> valid = sortForDispatch(rows(day, shopId, kind));
            if (valid.isEmpty()) {
                return 0;
            }
            LocalDate date = parseDay(day);
            LinkedHashSet<Long> scheduled = new LinkedHashSet<>();
            for (MassagistSchedules s : massagistSchedulesService.simpleListByDateAndShopId(day, shopId)) {
                if (s.getMassagistId() != null) {
                    scheduled.add(s.getMassagistId());
                }
            }
            List<Long> canonical = queueBaselineService.planDay(shopId, date, scheduled, false);
            Map<Long, ReceptionQueue> byId = new LinkedHashMap<>();
            valid.forEach(q -> byId.putIfAbsent(q.getMassagistId(), q));
            List<ReceptionQueue> target = new ArrayList<>();
            Set<Long> added = new LinkedHashSet<>();
            for (Long id : canonical) {
                ReceptionQueue q = byId.get(id);
                if (q != null && added.add(id)) {
                    target.add(q);
                }
            }
            for (ReceptionQueue q : valid) {
                if (q.getMassagistId() != null && added.add(q.getMassagistId())) {
                    target.add(q);
                }
            }
            Map<Long, Boolean> busyNow = busyMap(shopId, LocalDateTime.now(), LocalDateTime.now().plusMinutes(1));
            Set<Long> locked = valid.stream()
                    .filter(q -> nvl(q.getAssignCount()) > 0 || Boolean.TRUE.equals(busyNow.get(q.getMassagistId())))
                    .map(ReceptionQueue::getMassagistId)
                    .collect(Collectors.toSet());
            Map<Long, Long> slotMap = idleRestoreSlots(valid, canonical, locked);
            if (slotMap.isEmpty()) {
                return 0;
            }
            int changed = 0;
            List<ReceptionQueue> update = new ArrayList<>();
            List<ReceptionQueueLog> logs = new ArrayList<>();
            for (ReceptionQueue q : valid) {
                int pos = target.indexOf(q) + 1;
                if (pos > 0) {
                    q.setBaseSeq((long) pos);
                }
            }
            for (Map.Entry<Long, Long> entry : slotMap.entrySet()) {
                ReceptionQueue q = byId.get(entry.getKey());
                if (q == null) {
                    continue;
                }
                Long slotSeq = entry.getValue();
                if (!Objects.equals(q.getSeq(), slotSeq)) {
                    long before = nvl(q.getSeq());
                    q.setSeq(slotSeq);
                    changed++;
                    logs.add(newLog(day, shopId, entry.getKey(), kind, ReceptionQueueAction.RESTORE, null,
                            before, slotSeq, q.getOnDuty(), q.getOnDuty(), q.getReceiptNo(), q.getReceiptNo(),
                            "恢复基准顺序（仅空闲人员）", operator));
                }
            }
            update.addAll(valid);
            updateBatchById(update);
            saveLogs(logs);
            massagistSchedulesService.clearMassgistSortMap(shopId);
            log.info("轮牌恢复基准 shop={} day={} kind={} 空闲={} 调整={} operator={}",
                    shopId, day, kind, slotMap.size(), changed, operator);
            return changed;
        }
    }

    /**
     * 恢复基准时的空闲槽位重排（纯函数）：忙碌/已上钟的人位置不动，
     * 空闲槽位保持原来的 seq 值，只把空闲的人按基准目标顺序填回这些槽位。
     *
     * @return 空闲人员 → 新 seq（含未变化项）
     */
    static Map<Long, Long> idleRestoreSlots(List<ReceptionQueue> valid, List<Long> canonical,
                                            Set<Long> lockedIds) {
        Map<Long, Long> result = new LinkedHashMap<>();
        List<ReceptionQueue> sorted = sortForDispatch(valid);
        if (sorted.isEmpty()) {
            return result;
        }
        Set<Long> locked = lockedIds == null ? Collections.emptySet() : lockedIds;
        List<Long> slots = new ArrayList<>();
        for (ReceptionQueue q : sorted) {
            if (q.getMassagistId() != null && !locked.contains(q.getMassagistId())) {
                slots.add(nvl(q.getSeq()));
            }
        }
        if (slots.isEmpty()) {
            return result;
        }
        Map<Long, ReceptionQueue> byId = new LinkedHashMap<>();
        sorted.forEach(q -> {
            if (q.getMassagistId() != null) {
                byId.putIfAbsent(q.getMassagistId(), q);
            }
        });
        LinkedHashSet<Long> targets = new LinkedHashSet<>();
        if (canonical != null) {
            for (Long id : canonical) {
                if (id != null && byId.containsKey(id) && !locked.contains(id)) {
                    targets.add(id);
                }
            }
        }
        for (ReceptionQueue q : sorted) {
            if (q.getMassagistId() != null && !locked.contains(q.getMassagistId())) {
                targets.add(q.getMassagistId());
            }
        }
        int i = 0;
        for (Long id : targets) {
            if (i >= slots.size()) {
                break;
            }
            result.put(id, slots.get(i++));
        }
        return result;
    }

    /** 抢单窗口（分钟），门店没配就用默认 7 分钟 */
    public int grabWindowMinutes(Long shopId) {
        List<ReceptionConfig> configs = configMapper.selectList(null);
        Integer value = configs.stream()
                .filter(c -> Objects.equals(c.getShopId(), shopId) && c.getGrabWindowMinutes() != null)
                .map(ReceptionConfig::getGrabWindowMinutes)
                .findFirst()
                .orElseGet(() -> configs.stream()
                        .filter(c -> Objects.equals(c.getShopId(), 0L) && c.getGrabWindowMinutes() != null)
                        .map(ReceptionConfig::getGrabWindowMinutes)
                        .findFirst()
                        .orElse(DEFAULT_GRAB_WINDOW_MINUTES));
        return value == null || value <= 0 ? DEFAULT_GRAB_WINDOW_MINUTES : value;
    }

    // ==================== 内部 ====================

    /**
     * 当天起队顺序：门店顺序环从今天头排开始取当天有班的人；已有当天快照直接用快照。
     * 调入本店者（不在环里）排最前；persist=true 时才把当天顺序落成快照。
     */
    private LinkedHashSet<Long> shiftOrder(String day, Long shopId, boolean persist) {
        LinkedHashSet<Long> scheduled = new LinkedHashSet<>();
        for (MassagistSchedules s : massagistSchedulesService.simpleListByDateAndShopId(day, shopId)) {
            if (s.getMassagistId() != null) {
                scheduled.add(s.getMassagistId());
            }
        }
        List<Long> plan = queueBaselineService.planDay(shopId, parseDay(day), scheduled, persist);
        return new LinkedHashSet<>(plan);
    }

    private void initDay(String day, Long shopId, Collection<Long> candidateIds, int kind) {
        LocalDate queueDate = parseDay(day);
        // 当天及未来实际起队时落当天顺序快照；接待队复用同一份快照后倒序
        LinkedHashSet<Long> order = shiftOrder(day, shopId,
                !queueDate.isBefore(LocalDate.now()));
        if (queueDate.isBefore(LocalDate.now())) {
            // 历史日期补建：按当天真实的上下钟顺序回填，别拿今天的班次顺序糊历史
            LinkedHashSet<Long> actual = actualAssignOrder(shopId, queueDate);
            if (!actual.isEmpty()) {
                actual.addAll(order);
                order = actual;
            }
        }
        if (!CollectionUtils.isEmpty(candidateIds)) {
            candidateIds.stream().filter(Objects::nonNull).forEach(order::add);
        }
        if (kind == KIND_RECEPTION) {
            // 接待队顺序 = 服务单队顺序反过来（服务队排最后的先接接待），两套队各自往后轮
            order = reverseOrder(order);
        }
        if (order.isEmpty()) {
            return;
        }
        List<ReceptionQueue> addRows = new ArrayList<>();
        List<ReceptionQueueLog> addLogs = new ArrayList<>();
        long seq = 0;
        int receiptNo = 0;
        for (Long massagistId : order) {
            seq++;
            receiptNo++;
            ReceptionQueue row = newRow(day, shopId, massagistId, seq, receiptNo, SOURCE_INIT, kind);
            row.setBaseSeq(seq);
            addRows.add(row);
            addLogs.add(newLog(day, shopId, massagistId, kind, ReceptionQueueAction.INIT, null,
                    null, seq, null, DUTY_OFF, null, receiptNo, "当日初始化", null));
        }
        saveBatch(addRows);
        saveLogs(addLogs);
        log.info("轮牌初始化 shop={} day={} kind={} 人数={} 顺序={}", shopId, day, kind, addRows.size(), order);
    }

    /**
     * 倒序一份队列顺序：接待队用「服务队顺序反过来」的起始顺序。
     */
    private LinkedHashSet<Long> reverseOrder(Collection<Long> order) {
        if (CollectionUtils.isEmpty(order)) {
            return new LinkedHashSet<>();
        }
        List<Long> list = new ArrayList<>(order);
        Collections.reverse(list);
        return new LinkedHashSet<>(list);
    }

    /**
     * 某天真实的上钟顺序：按明细开始时间排，最早开工的人排最前。
     *
     * <p>只用于历史日期补建队列——历史队列没生成过时，按当天的真实顺序回填才有意义。
     * 注意不能用 s_round_schedule.round 排：那是「这个人今天第几单」，不是全店的上钟先后。</p>
     */
    private LinkedHashSet<Long> actualAssignOrder(Long shopId, LocalDate date) {
        LinkedHashSet<Long> actual = new LinkedHashSet<>();
        if (shopId == null || date == null) {
            return actual;
        }
        try {
            List<OrderDetail> list = orderDetailService.list(new LambdaQueryWrapper<OrderDetail>()
                    .eq(OrderDetail::getShopId, shopId)
                    .isNotNull(OrderDetail::getMassagistId)
                    .ne(OrderDetail::getState, AppointmentState.CANCELED.getValue())
                    .ge(OrderDetail::getStartTime, date.atStartOfDay())
                    .lt(OrderDetail::getStartTime, date.plusDays(1).atStartOfDay())
                    .orderByAsc(OrderDetail::getStartTime)
                    .orderByAsc(OrderDetail::getId));
            list.stream().map(OrderDetail::getMassagistId).filter(id -> id != null && id > 0).forEach(actual::add);
        } catch (Exception e) {
            log.warn("轮牌历史回填：读取当天上钟顺序失败 shop={} day={}", shopId, date, e);
        }
        return actual;
    }

    private ReceptionQueue addRowAtTail(String day, Long shopId, Long massagistId, String reason, String operator, int kind) {
        List<ReceptionQueue> all = rows(day, shopId, kind);
        long seq = maxSeq(all) + 1;
        long baseSeq = maxBaseSeq(all) + 1;
        int receiptNo = maxReceiptNo(all) + 1;
        ReceptionQueue row = newRow(day, shopId, massagistId, seq, receiptNo, SOURCE_SUPPLEMENT, kind);
        row.setBaseSeq(baseSeq);
        save(row);
        saveLog(newLog(day, shopId, massagistId, kind, ReceptionQueueAction.ADD, null,
                null, seq, null, DUTY_OFF, null, receiptNo, reason, operator));
        return row;
    }

    /**
     * 一轮是否接待完：今天在班的人在这一轮里都上过钟，就算一轮结束，开始下一轮。
     *
     * <p>旧口径里「下一轮」是从班次顺序重开的（调店置前、每日轮换）。这里不建轮次表，
     * 只把队序归一 —— 否则手工插单/抢单会把顺序一路带到下一轮：上一轮 C 先上钟，
     * 下一轮就变成 C 排第一，越跑越偏。轮内仍是「谁上钟谁回队尾」。</p>
     *
     * <p>轮次边界用日志里的 RENO 标记切（见 {@link #servedSinceRoundStart}）。
     * 只看「今天有班的人」：休假/调走的人没有班次，不能因为他们没接过单就把整队永远卡在一轮里。</p>
     */
    private void settleRound(String day, Long shopId, int kind) {
        List<ReceptionQueue> valid = sorted(rows(day, shopId, kind));
        if (valid.size() <= 1) {
            return;
        }
        Map<Long, List<MassagistSchedules>> shifts = shiftMap(day, shopId);
        List<ReceptionQueue> inPlay = CollectionUtils.isEmpty(shifts) ? valid
                : valid.stream().filter(q -> shifts.containsKey(q.getMassagistId())).collect(Collectors.toList());
        if (inPlay.isEmpty()) {
            inPlay = valid;
        }
        Set<Long> served = servedSinceRoundStart(day, shopId, kind);
        boolean roundDone = inPlay.stream().allMatch(q -> served.contains(q.getMassagistId()));
        if (!roundDone) {
            // 本轮还有人没轮到，顺序就该继续往后轮，不重排
            return;
        }
        normalizeRound(day, shopId, kind, valid);
    }

    /**
     * 本轮已经接待过的人 = 上一次轮次标记（RENO）之后的 ASSIGN/GRAB 记录里的人。
     *
     * <p>轮次边界不建表：日志 id 天然递增，比时间字段稳（同一秒写入也不会分不清先后）。</p>
     */
    private Set<Long> servedSinceRoundStart(String day, Long shopId, int kind) {
        List<ReceptionQueueLog> reno = queueLogMapper.selectList(new LambdaQueryWrapper<ReceptionQueueLog>()
                .eq(ReceptionQueueLog::getQueueDate, parseDay(day))
                .eq(ReceptionQueueLog::getShopId, shopId)
                .eq(ReceptionQueueLog::getQueueKind, kind)
                .eq(ReceptionQueueLog::getAction, ReceptionQueueAction.RENO.getValue())
                .orderByDesc(ReceptionQueueLog::getId));
        long roundStart = CollectionUtils.isEmpty(reno) ? 0L : nvl(reno.get(0).getId());
        List<ReceptionQueueLog> assigns = queueLogMapper.selectList(new LambdaQueryWrapper<ReceptionQueueLog>()
                .eq(ReceptionQueueLog::getQueueDate, parseDay(day))
                .eq(ReceptionQueueLog::getShopId, shopId)
                .eq(ReceptionQueueLog::getQueueKind, kind)
                .in(ReceptionQueueLog::getAction, ReceptionQueueAction.ASSIGN.getValue(), ReceptionQueueAction.GRAB.getValue())
                .gt(ReceptionQueueLog::getId, roundStart));
        return assigns.stream()
                .map(ReceptionQueueLog::getMassagistId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
    }

    /**
     * 队序归一：seq 重排回当天的 base_seq 基准顺序（接待队在初始化时已经是反向基准），
     * 结果编号从 1 重来 —— 不再按班次/sequence 重算，手工整队后的 base_seq 会保留到下一轮。
     */
    private void normalizeRound(String day, Long shopId, int kind, List<ReceptionQueue> valid) {
        List<Long> orderedIds = roundOrder(valid);
        List<Long> currentIds = sortForDispatch(valid).stream()
                .map(ReceptionQueue::getMassagistId).collect(Collectors.toList());
        if (orderedIds.equals(currentIds)) {
            // 队序已经是下一轮该有的样子（没被插单打乱）：不重排，但要落一条轮次标记，
            // 让下一轮从这一刻重新数「谁还没接待」——否则手工调序会在下一单被立刻抹掉。
            saveLog(newLog(day, shopId, currentIds.isEmpty() ? null : currentIds.get(0), kind,
                    ReceptionQueueAction.RENO, null, null, null, null, null, null, null,
                    "一轮接待完，队序已是基准顺序", null));
            return;
        }
        Map<Long, ReceptionQueue> byMassagist = new LinkedHashMap<>();
        valid.forEach(q -> byMassagist.putIfAbsent(q.getMassagistId(), q));
        long seq = 0;
        int receiptNo = 0;
        List<ReceptionQueue> update = new ArrayList<>();
        List<ReceptionQueueLog> logs = new ArrayList<>();
        for (Long massagistId : orderedIds) {
            ReceptionQueue q = byMassagist.get(massagistId);
            if (q == null) {
                continue;
            }
            seq += 10;
            receiptNo++;
            boolean seqChanged = !Objects.equals(q.getSeq(), seq);
            boolean receiptChanged = !Objects.equals(q.getReceiptNo(), receiptNo);
            if (!seqChanged && !receiptChanged) {
                continue;
            }
            long beforeSeq = nvl(q.getSeq());
            int beforeReceipt = nvl(q.getReceiptNo());
            q.setSeq(seq);
            q.setReceiptNo(receiptNo);
            update.add(q);
            logs.add(newLog(day, shopId, q.getMassagistId(), kind, ReceptionQueueAction.RENO, null,
                    beforeSeq, q.getSeq(), q.getOnDuty(), q.getOnDuty(), beforeReceipt, q.getReceiptNo(),
                    "一轮接待完，队序回到基准顺序", null));
        }
        if (update.isEmpty()) {
            return;
        }
        updateBatchById(update);
        saveLogs(logs);
        log.info("轮牌一轮归一 shop={} day={} kind={} 人数={}", shopId, day, kind, update.size());
    }

    /**
     * 一轮结束时的目标队序：按当天 base_seq（基准快照）升序；老数据没有 base_seq 时按当前 seq。
     *
     * <p>纯函数，单独抽出来是为了能直接单测「轮内被插单打乱之后，下一轮回到基准顺序」。</p>
     */
    static List<Long> roundOrder(List<ReceptionQueue> valid) {
        List<ReceptionQueue> ordered = sortForDispatch(valid);
        if (ordered.isEmpty()) {
            return new ArrayList<>();
        }
        boolean hasBase = ordered.stream().anyMatch(q -> q.getBaseSeq() != null);
        if (hasBase) {
            ordered = ordered.stream()
                    .sorted(Comparator.comparingLong((ReceptionQueue q) ->
                                    q.getBaseSeq() != null ? q.getBaseSeq() : Long.MAX_VALUE - nvl(q.getSeq()))
                            .thenComparingLong(q -> nvl(q.getSeq())))
                    .collect(Collectors.toList());
        }
        return ordered.stream()
                .map(ReceptionQueue::getMassagistId)
                .filter(Objects::nonNull)
                .distinct()
                .collect(Collectors.toList());
    }

    /**
     * 上钟留痕：写清楚「排在他前面的人为什么没轮到」——不在班 / 在服务。
     *
     * <p>以前只有代码里 skipMassagist 的 debug 日志，库里查不到，
     * 于是「跳过 2 号派给 4 号」看起来就像系统乱排。现在直接落在上钟流水上。</p>
     */
    private String skipNote(String day, Long shopId, Long detailId, Long massagistId, int kind) {
        List<ReceptionQueue> ordered = sortForDispatch(rows(day, shopId, kind));
        int index = -1;
        for (int i = 0; i < ordered.size(); i++) {
            if (massagistId.equals(ordered.get(i).getMassagistId())) {
                index = i;
                break;
            }
        }
        if (index <= 0) {
            return null;
        }
        // 按这单的服务时段判断「能不能接」，而不是按此刻——预约单提前排人时此刻没人在班很正常
        LocalDateTime startTime = null;
        LocalDateTime endTime = null;
        if (detailId != null) {
            try {
                OrderDetail detail = orderDetailService.getById(detailId);
                if (detail != null) {
                    startTime = detail.getStartTime();
                    endTime = detail.getEndTime();
                }
            } catch (Exception e) {
                log.debug("上钟留痕：读取明细失败 detail={}", detailId, e);
            }
        }
        Map<Long, List<MassagistSchedules>> shifts = shiftMap(day, shopId);
        Map<Long, Boolean> busy = startTime == null
                ? busyMap(shopId, LocalDateTime.now(), LocalDateTime.now().plusMinutes(1))
                : busyMap(shopId, startTime, endTime);
        List<String> notes = new ArrayList<>();
        for (int i = 0; i < index && notes.size() < 3; i++) {
            ReceptionQueue q = ordered.get(i);
            String why;
            if (!inShift(shifts, q.getMassagistId(), startTime, endTime)) {
                why = "不在班";
            } else if (Boolean.TRUE.equals(busy.get(q.getMassagistId()))) {
                why = "在服务";
            } else {
                // 确实该轮到他却被跳过了：不硬编原因，交给人工核对，日志里不写误导信息
                continue;
            }
            notes.add(massagistName(q.getMassagistId()) + "(" + why + ")");
        }
        if (notes.isEmpty()) {
            return null;
        }
        String note = "跳过" + String.join("、", notes) + (index > notes.size() ? "等" + index + "人" : "");
        return note.length() > 200 ? note.substring(0, 200) : note;
    }

    private List<ReceptionQueue> rows(String day, Long shopId, int kind) {
        LocalDate date = parseDay(day);
        return list(new LambdaQueryWrapper<ReceptionQueue>()
                .eq(ReceptionQueue::getQueueDate, date)
                .eq(ReceptionQueue::getShopId, shopId)
                .eq(ReceptionQueue::getQueueKind, kind)
                .orderByAsc(ReceptionQueue::getSeq)
                .orderByAsc(ReceptionQueue::getId));
    }

    /**
     * 队列顺序 = 队序 seq，就一条口径。值班不参与排序（点值班不插队），
     * 前台想看「谁在值班区」用 on_duty 字段自己分组即可。
     */
    private List<ReceptionQueue> sorted(List<ReceptionQueue> list) {
        return sortForDispatch(list);
    }

    private boolean isOnDuty(ReceptionQueue q) {
        return Objects.equals(q.getOnDuty(), DUTY_ON);
    }

    private ReceptionQueue newRow(String day, Long shopId, Long massagistId, long seq, int receiptNo, int source, int kind) {
        ReceptionQueue row = new ReceptionQueue();
        row.setQueueDate(parseDay(day));
        row.setShopId(shopId);
        row.setQueueKind(kind);
        row.setMassagistId(massagistId);
        row.setSeq(seq);
        row.setBaseSeq(seq);
        row.setReceiptNo(receiptNo);
        row.setOnDuty(DUTY_OFF);
        row.setValid(VALID);
        row.setSource(source);
        row.setAssignCount(0);
        return row;
    }

    private ReceptionQueueLog newLog(String day, Long shopId, Long massagistId, int kind, ReceptionQueueAction action, Long detailId,
                                     Long beforeSeq, Long afterSeq, Integer beforeDuty, Integer afterDuty,
                                     Integer beforeReceiptNo, Integer afterReceiptNo, String reason, String operator) {
        ReceptionQueueLog logRow = new ReceptionQueueLog();
        logRow.setQueueDate(parseDay(day));
        logRow.setShopId(shopId);
        logRow.setQueueKind(kind);
        logRow.setMassagistId(massagistId);
        logRow.setAction(action.getValue());
        logRow.setDetailId(detailId);
        logRow.setBeforeSeq(beforeSeq);
        logRow.setAfterSeq(afterSeq);
        logRow.setBeforeOnDuty(beforeDuty);
        logRow.setAfterOnDuty(afterDuty);
        logRow.setBeforeReceiptNo(beforeReceiptNo);
        logRow.setAfterReceiptNo(afterReceiptNo);
        logRow.setReason(reason);
        logRow.setOperatorName(operator);
        return logRow;
    }

    private void saveLog(ReceptionQueueLog logRow) {
        logRow.setCreateTime(LocalDateTime.now());
        queueLogMapper.insert(logRow);
    }

    private void saveLogs(List<ReceptionQueueLog> logs) {
        if (CollectionUtils.isEmpty(logs)) {
            return;
        }
        LocalDateTime now = LocalDateTime.now();
        logs.forEach(l -> l.setCreateTime(now));
        logs.forEach(queueLogMapper::insert);
    }

    /** 这一单最新的一次上钟流水（不分轮牌类型：回位时要靠它判断推的是哪一队） */
    private ReceptionQueueLog latestAssignLog(String day, Long shopId, Long detailId) {
        List<ReceptionQueueLog> list = queueLogMapper.selectList(new LambdaQueryWrapper<ReceptionQueueLog>()
                .eq(ReceptionQueueLog::getQueueDate, parseDay(day))
                .eq(ReceptionQueueLog::getShopId, shopId)
                .eq(ReceptionQueueLog::getDetailId, detailId)
                .in(ReceptionQueueLog::getAction, ReceptionQueueAction.ASSIGN.getValue(), ReceptionQueueAction.GRAB.getValue())
                .orderByDesc(ReceptionQueueLog::getId));
        return CollectionUtils.isEmpty(list) ? null : list.get(0);
    }

    private int assignedLogCount(String day, Long shopId, Long detailId, int kind) {
        return countLog(day, shopId, detailId, kind,
                ReceptionQueueAction.ASSIGN.getValue(), ReceptionQueueAction.GRAB.getValue());
    }

    private int countLog(String day, Long shopId, Long detailId, int kind, String... actions) {
        if (detailId == null) {
            return 0;
        }
        return queueLogMapper.selectCount(new LambdaQueryWrapper<ReceptionQueueLog>()
                .eq(ReceptionQueueLog::getQueueDate, parseDay(day))
                .eq(ReceptionQueueLog::getShopId, shopId)
                .eq(ReceptionQueueLog::getQueueKind, kind)
                .eq(ReceptionQueueLog::getDetailId, detailId)
                .in(ReceptionQueueLog::getAction, (Object[]) actions)).intValue();
    }

    private Map<Long, List<MassagistSchedules>> shiftMap(String day, Long shopId) {
        List<MassagistSchedules> list = massagistSchedulesService.simpleListByDateAndShopId(day, shopId);
        return list.stream().collect(Collectors.groupingBy(MassagistSchedules::getMassagistId));
    }

    private boolean inShift(Map<Long, List<MassagistSchedules>> shifts, Long massagistId, LocalDateTime startTime, LocalDateTime endTime) {
        List<MassagistSchedules> list = shifts.get(massagistId);
        if (CollectionUtils.isEmpty(list)) {
            return false;
        }
        LocalTime start = startTime == null ? null : startTime.toLocalTime();
        LocalTime end = endTime == null ? null : endTime.toLocalTime();
        for (MassagistSchedules schedules : list) {
            if (schedules.getStartTime() == null || schedules.getEndTime() == null) {
                continue;
            }
            if (start == null || end == null) {
                return true;
            }
            if (!schedules.getStartTime().isAfter(start) && !schedules.getEndTime().isBefore(end)) {
                return true;
            }
        }
        return false;
    }

    private Map<Long, Boolean> busyMap(Long shopId, LocalDateTime startTime, LocalDateTime endTime) {
        LocalDateTime end = endTime == null ? startTime.plusMinutes(1) : endTime;
        List<OrderDetail> list = orderDetailService.list(new LambdaQueryWrapper<OrderDetail>()
                .eq(OrderDetail::getShopId, shopId)
                .ne(OrderDetail::getState, AppointmentState.CANCELED.getValue())
                .lt(OrderDetail::getStartTime, end)
                .gt(OrderDetail::getEndTime, startTime));
        return list.stream()
                .filter(d -> d.getMassagistId() != null)
                .collect(Collectors.toMap(OrderDetail::getMassagistId, d -> true, (a, b) -> a));
    }

    public String massagistName(Long massagistId) {
        if (massagistId == null) {
            return null;
        }
        String name = massagistService.findNameById(massagistId);
        return StringUtils.hasText(name) ? name : String.valueOf(massagistId);
    }

    private long maxSeq(List<ReceptionQueue> list) {
        return list.stream().mapToLong(q -> nvl(q.getSeq())).max().orElse(0L);
    }

    private long maxBaseSeq(List<ReceptionQueue> list) {
        return list.stream().mapToLong(q -> q.getBaseSeq() != null ? q.getBaseSeq() : 0L).max().orElse(0L);
    }

    private int maxReceiptNo(List<ReceptionQueue> list) {
        return list.stream().mapToInt(q -> nvl(q.getReceiptNo())).max().orElse(0);
    }

    private int nvl(Integer value) {
        return value == null ? 0 : value;
    }

    private static long nvl(Long value) {
        return value == null ? 0L : value;
    }

    private LocalDate parseDay(String day) {
        return day == null ? LocalDate.now() : LocalDate.parse(day);
    }

    /** 两套队列各锁各的：接待单上钟不该挡住服务单上钟 */
    private String lockKey(String day, Long shopId, int kind) {
        return ("receptionQueue:" + day + ":" + shopId + ":" + kind).intern();
    }

    /** 老数据没有 queue_kind，按服务单算 */
    private int kindOf(Integer kind) {
        return kind == null ? KIND_SERVICE : kind;
    }
}
