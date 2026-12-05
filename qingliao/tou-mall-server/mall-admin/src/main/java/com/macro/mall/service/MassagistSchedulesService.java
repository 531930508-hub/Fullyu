package com.macro.mall.service;

import cn.hutool.core.util.ObjUtil;
import cn.hutool.core.util.StrUtil;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.github.pagehelper.PageInfo;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.consts.NormalConst;
import com.macro.mall.entity.Massagist;
import com.macro.mall.entity.MassagistSchedules;
import com.macro.mall.entity.Shop;
import com.macro.mall.mapper.MassagistSchedulesMapper;
import com.macro.mall.service.base.BaseService;
import com.macro.mall.service.base.ShopScope;
import com.macro.mall.service.base.ShopScopeHolder;
import com.macro.mall.service.base.WrapperBuilder;
import com.macro.mall.service.shop.ShopService;
import com.macro.mall.utils.DateUtil;
import com.macro.mall.utils.RedisUtil;
import org.apache.logging.log4j.util.Strings;
import org.checkerframework.checker.units.qual.Mass;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import javax.validation.constraints.NotNull;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 疗愈师排班 服务类
 *
 * @author zkl
 * @date 2025/06/05
 */
@Service
public class MassagistSchedulesService extends BaseService<MassagistSchedulesMapper, MassagistSchedules> {
    @Override
    protected QueryWrapper<MassagistSchedules> buildWrapper(Map<String, Object> params, QueryWrapper<MassagistSchedules> queryWrapper) {

        Object shopId = params.get("shop_id");
        if (shopId != null) {
            if (Boolean.TRUE.equals(params.get("include_target"))) queryWrapper.and(q -> q.eq("shop_id",shopId).or().eq("target_shop_id",shopId));
            else queryWrapper.eq("shop_id",shopId);
        }
        Object status = params.get("status");
        if (status != null) {
            int value = Integer.parseInt(status.toString());
            if (value < 0 || value > 3) throw new BusinessException("合作状态不正确");
            queryWrapper.inSql("massagist_id", "select id from s_massagist where status=" + value);
        }
        return WrapperBuilder.init(queryWrapper, params)
                .equal("massagist_id")
                .equal("target_shop_id")
                .equal("day")
                // 周视图按区间取一周排班：dayStart/dayEnd（含首尾），与单日 day 互斥使用
                .between("day", params.get("day_start"), params.get("day_end"))
                .getQueryWrapper();
    }

    /**
     * 排班可见性按「接单门店」收敛：调店段归目标店（target_shop_id），其余归所属店（shop_id）。
     * 只按 shop_id 收敛会把调入本店的调店行整行过滤掉。
     */
    @Override
    protected void applyShopScope(QueryWrapper<MassagistSchedules> queryWrapper, Map<String, Object> params) {
        if (queryWrapper == null) {
            return;
        }
        if (params != null && Boolean.TRUE.equals(params.get("ignoreShopScope"))) {
            return;
        }
        ShopScope scope = ShopScopeHolder.current();
        if (scope == null || scope.isGlobal()) {
            return;
        }
        if (scope.isEmpty()) {
            throw new BusinessException("当前账号尚未配置可查看门店");
        }
        List<Long> shopIds = scope.effectiveShopIds();
        if (shopIds == null || shopIds.isEmpty()) {
            throw new BusinessException("当前账号尚未配置可查看门店");
        }
        queryWrapper.and(q -> q
                .nested(t -> t.in("shop_id", shopIds))
                .or()
                .nested(t -> t.gt("target_shop_id", 0).in("target_shop_id", shopIds)));
    }

    @Autowired
    @Lazy
    MassagistService massagistService;
    @Autowired
    @Lazy
    OrderDetailService orderDetailService;
    @Autowired
    @Lazy
    ShopService shopService;
    @Autowired
    RedisUtil redisUtil;

    @Autowired
    @Lazy
    RoundScheduleService roundScheduleService;

    @Autowired
    ControllerLogService controllerLogService;

    private final String massagistIdSortKey = "massagistIdSort";

    /** 同一事务内保存前后快照，日志失败时不得把清班当作成功。 */
    public void recordScheduleChange(String action, Long shopId, Long massagistId, Object before, Object after) {
        com.macro.mall.entity.ControllerLog entry = new com.macro.mall.entity.ControllerLog();
        entry.setTitle("排班变更:" + shopId + ":" + massagistId + ":" + action);
        entry.setSource("schedule-audit");
        entry.setCreateTime(LocalDateTime.now());
        JSONObject values = new JSONObject();
        values.put("action", action); values.put("shopId", shopId); values.put("massagistId", massagistId);
        values.put("before", before); values.put("after", after);
        org.springframework.security.core.Authentication auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof com.macro.mall.bo.AdminUserDetails) {
            com.macro.mall.model.UmsAdmin operator = ((com.macro.mall.bo.AdminUserDetails) auth.getPrincipal()).getUmsAdmin();
            entry.setCreateUser(operator.getId());
            values.put("operatorName", StringUtils.hasText(operator.getNickName()) ? operator.getNickName() : operator.getUsername());
        } else {
            values.put("operatorName", "系统");
        }
        entry.setParams(JSONObject.toJSONString(values));
        if (!controllerLogService.save(entry)) throw new BusinessException("排班操作记录保存失败，请重试");
    }

    private void validateSchedule(MassagistSchedules value) {
        if (value == null || value.getMassagistId() == null || value.getShopId() == null || value.getDay() == null)
            throw new BusinessException("请选择疗愈师、门店和排班日期");
        if (value.getStartTime() == null || value.getEndTime() == null || !value.getEndTime().isAfter(value.getStartTime()))
            throw new BusinessException("排班结束时间必须晚于开始时间");
    }

    /** 仅清除指定人、指定原店、开始时刻尚未生效的排班，保留历史和正在执行的排班。 */
    @Transactional(rollbackFor = Exception.class)
    public int clearFuture(Long massagistId, Long shopId, LocalDateTime now) {
        if (massagistId == null || shopId == null || now == null) throw new BusinessException("请选择疗愈师和门店");
        synchronized (NormalConst.bookingLockKey.intern()) {
            List<MassagistSchedules> candidates = list(new LambdaQueryWrapper<MassagistSchedules>()
                    .eq(MassagistSchedules::getMassagistId, massagistId)
                    .eq(MassagistSchedules::getShopId, shopId).ge(MassagistSchedules::getDay, now.toLocalDate()));
            List<MassagistSchedules> selected = candidates.stream().filter(s -> massagistId.equals(s.getMassagistId())
                    && shopId.equals(s.getShopId()) && s.getDay() != null && s.getStartTime() != null
                    && s.getDay().atTime(s.getStartTime()).isAfter(now)).collect(Collectors.toList());
            if (!selected.isEmpty()) {
                if (!removeByIds(selected.stream().map(MassagistSchedules::getId).collect(Collectors.toList())))
                    throw new BusinessException("清除排班失败，请重试");
                Set<String> resetKeys = new HashSet<>();
                for (MassagistSchedules s : selected) {
                    recordScheduleChange("清除未来未生效排班", shopId, massagistId, s, null);
                    if (s.getTargetShopId() != null && s.getTargetShopId() > 0) clearMassgistSortMap(s.getTargetShopId());
                    if (resetKeys.add(s.getDay() + "|" + shopId)) resetUnstartedRound(s.getDay(), shopId);
                    if (s.getTargetShopId() != null && s.getTargetShopId() > 0
                            && resetKeys.add(s.getDay() + "|" + s.getTargetShopId())) resetUnstartedRound(s.getDay(), s.getTargetShopId());
                }
                clearMassgistSortMap(shopId);
            }
            return selected.size();
        }
    }

    public PageInfo pageInfo(Map<String, Object> params) {
        Map<String,Object> query = new HashMap<>(params);
        query.put("includeTarget",true);
        query.putIfAbsent("status",1);
        int size = query.get("size") == null ? 10 : Integer.parseInt(query.get("size").toString());
        query.put("size",Math.max(1,Math.min(100,size)));
        PageInfo<MassagistSchedules> result = page(query);
        buildDetail(result.getList());
        return result;
    }

    public void buildDetail(List<MassagistSchedules> schedulesList) {
        if (!CollectionUtils.isEmpty(schedulesList)) {
            List<Long> massagistIds = schedulesList.stream().filter(e -> !ObjUtil.isEmpty(e.getMassagistId())).map(MassagistSchedules::getMassagistId).collect(Collectors.toList());
            // 调店调入本店的人档案可能在别的门店：展示型跨店读取，避免实体级门店校验把整页拒掉
            List<Massagist> massagistList = massagistService.listByIdsAcrossShops(massagistIds);
            Map<Long, Massagist> massagistMap = massagistList.stream().collect(Collectors.toMap(Massagist::getId, s -> s));
            schedulesList.forEach(e -> {
                Long massagistId = e.getMassagistId();
                Massagist massagist = massagistMap.get(massagistId);
                if (massagist == null) return;
                e.setMassagistName(massagist.getName());
                e.setMassagistShopId(massagist.getShopId());
                Long effectiveShop = e.getTargetShopId() != null && e.getTargetShopId() > 0 ? e.getTargetShopId() : e.getShopId();
                List<Long> massagistSchedulesList = getMassagistSchedulesList(DateUtil.toYYYYMMDD(e.getDay()), effectiveShop);
                e.setSequence(massagistSchedulesList.indexOf(massagistId) + 1);
            });
            schedulesList.sort(Comparator
                    .comparing(MassagistSchedules::getDay).reversed()
                    .thenComparingInt(MassagistSchedules::getSequence));
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public MassagistSchedules saveOrUpd(MassagistSchedules value) {
        return addOrChange(value);
    }

    /***
     * 获取当天排班表以及调店的人员列表
     * */
    public List<MassagistSchedules> simpleListByDateAndShopId(String day, Long shopId) {
        LambdaQueryWrapper<MassagistSchedules> queryWrapper = new LambdaQueryWrapper();
        queryWrapper.eq(MassagistSchedules::getDay, day);
        if (shopId != null) {
            queryWrapper.and(e ->e.and(t->t.eq(MassagistSchedules::getShopId, shopId).eq(MassagistSchedules::getTargetShopId,0L)).or().eq(MassagistSchedules::getTargetShopId, shopId));

           // queryWrapper.eq(MassagistSchedules::getShopId, shopId);
        }
        queryWrapper.select(MassagistSchedules::getShopId, MassagistSchedules::getMassagistId, MassagistSchedules::getStartTime, MassagistSchedules::getEndTime, MassagistSchedules::getDay);
        return list(queryWrapper);
    }

    @Transactional(rollbackFor = Exception.class)
    public List<MassagistSchedules> batchAdd(MassagistSchedules massagistSchedules) {
        synchronized (NormalConst.bookingLockKey.intern()) {
            if (massagistSchedules == null || massagistSchedules.getShopId() == null)
                throw new BusinessException("请选择门店");
            if (massagistSchedules.getStartTime() == null || massagistSchedules.getEndTime() == null
                    || !massagistSchedules.getEndTime().isAfter(massagistSchedules.getStartTime()))
                throw new BusinessException("排班结束时间必须晚于开始时间");
            if (CollectionUtils.isEmpty(massagistSchedules.getDates())) throw new BusinessException("请选择日期");
            List<String> dates;
            try {
                dates = massagistSchedules.getDates().stream().map(LocalDate::parse)
                        .distinct().sorted().map(LocalDate::toString).collect(Collectors.toList());
            } catch (Exception e) { throw new BusinessException("排班日期格式不正确"); }
            if (CollectionUtils.isEmpty(massagistSchedules.getMassagistIdList())) throw new BusinessException("请选择疗愈师");
            List<Long> massagistIdList = massagistSchedules.getMassagistIdList().stream().distinct().collect(Collectors.toList());
            for (Long id : massagistIdList) {
                Massagist person = id == null ? null : massagistService.getById(id);
                if (person == null || !Objects.equals(person.getShopId(), massagistSchedules.getShopId()))
                    throw new BusinessException("疗愈师与所属门店不一致，跨店请使用调店");
            }
            LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
            lqw.in(MassagistSchedules::getMassagistId, massagistIdList);
//            lqw.eq(MassagistSchedules::getShopId, massagistSchedules.getShopId());
            lqw.in(MassagistSchedules::getDay, dates);
            lqw.and(e -> e.lt(MassagistSchedules::getStartTime, massagistSchedules.getEndTime())
                    .gt(MassagistSchedules::getEndTime, massagistSchedules.getStartTime())
            );
            List<MassagistSchedules> dbList = list(lqw);
            if (dbList.size() > 0) {
                List<Massagist> massagistList = massagistService.listByIds(massagistIdList);
                Map<Long, String> massagistNameMap = massagistList.stream().collect(Collectors.toMap(Massagist::getId, Massagist::getName));
                StringBuilder builder = new StringBuilder();
                for (int i = 0; i < dbList.size(); i++) {
                    builder.append(massagistNameMap.get(dbList.get(i).getMassagistId()));
                    if (i < dbList.size() - 1) {
                        builder.append("、");
                    }
                }
                throw new BusinessException(builder.toString() + "已有此时段的排班记录");
            }

            List<MassagistSchedules> list = new ArrayList<>(dates.size() + massagistIdList.size());
            dates.forEach(d -> {
                for (Long mId : massagistIdList) {
                    MassagistSchedules m = new MassagistSchedules();
                    m.setShopId(massagistSchedules.getShopId());
                    m.setStartTime(massagistSchedules.getStartTime());
                    m.setEndTime(massagistSchedules.getEndTime());
                    m.setDay(DateUtil.stringToLocalDate(d));
                    //luxin修改了
                    m.setTargetShopId((long) 0);
                    m.setSchedulesType((long) 0);
                    m.setMassagistId(mId);
                    list.add(m);
                }
            });
            if (!saveBatch(list)) throw new BusinessException("批量保存排班失败");
            for (MassagistSchedules created : list)
                recordScheduleChange("批量新增排班", created.getShopId(), created.getMassagistId(), null, created);
            clearMassgistSortMap(massagistSchedules.getShopId());
            for (String d : dates)
                roundScheduleService.removeExistData(LocalDate.parse(d), massagistSchedules.getShopId());
            return list;
        }
    }

    public List<JSONObject> findBookingDatesForPc(Integer maxCount, String yyyyMMdd, Long shopId) {
        String currentDateCode = DateUtil.getCurrentDateCode();
        QueryWrapper<MassagistSchedules> queryWrapper = new QueryWrapper();
        if (StrUtil.isNotBlank(yyyyMMdd)) {
            queryWrapper.and(e -> e.ge("day", currentDateCode).or().eq("day", yyyyMMdd));
            maxCount++;
        } else {
            queryWrapper.ge("day", currentDateCode);
        }
        queryWrapper.eq("shop_id", shopId);
        queryWrapper.select("distinct day");
        queryWrapper.groupBy("day");
        queryWrapper.last(" limit " + maxCount);
        if (StrUtil.isNotBlank(yyyyMMdd)) {
            queryWrapper.orderByAsc("case when day = '" + yyyyMMdd + "' then 0 else 1 end, day");
        } else {
            queryWrapper.orderByAsc("day");
        }
        List<MassagistSchedules> list = list(queryWrapper);
        List<JSONObject> jsonObjectList = new ArrayList<>();
        LocalDate now = LocalDate.now();
        for (int i = 0; i < list.size(); i++) {
            MassagistSchedules massagistSchedules = list.get(i);
            LocalDate day = massagistSchedules.getDay();
            String mmdd = DateUtil.toMMDD(day);
            if (day.isEqual(now)) {
                mmdd = "今天";
            } else if (day.isEqual(now.plusDays(1))) {
                mmdd = "明天";
            }
            String yyyymmdd = DateUtil.toYYYYMMDD(day);
            jsonObjectList.add(JSONObject.of("label", mmdd, "value", yyyymmdd));
        }
        return jsonObjectList;
    }

    //luxin 新增
    public  List<JSONObject> findBookingDatesForPcNew(long shopId, Integer maxCount, String yyyyMMdd) {
        String currentDateCode = DateUtil.getCurrentDateCode();
        QueryWrapper<MassagistSchedules> queryWrapper = new QueryWrapper();
        queryWrapper.eq("shop_id",shopId);
        if (StrUtil.isNotBlank(yyyyMMdd)) {
            queryWrapper.and(e -> e.ge("day", currentDateCode).or().eq("day", yyyyMMdd));
            maxCount++;
        } else {
            queryWrapper.ge("day", currentDateCode);
        }
        queryWrapper.select("distinct day");
        queryWrapper.groupBy("day");
        queryWrapper.last(" limit " + maxCount);
        if (StrUtil.isNotBlank(yyyyMMdd)) {
            queryWrapper.orderByAsc("case when day = '" + yyyyMMdd + "' then 0 else 1 end, day");
        } else {
            queryWrapper.orderByAsc("day");
        }
        List<MassagistSchedules> list = list(queryWrapper);
        List<JSONObject> jsonObjectList = new ArrayList<>();
        LocalDate now = LocalDate.now();
        for (int i = 0; i < list.size(); i++) {
            MassagistSchedules massagistSchedules = list.get(i);
            LocalDate day = massagistSchedules.getDay();
            String mmdd = DateUtil.toMMDD(day);
            if (day.isEqual(now)) {
                mmdd = "今天";
            } else if (day.isEqual(now.plusDays(1))) {
                mmdd = "明天";
            }
            String yyyymmdd = DateUtil.toYYYYMMDD(day);
            jsonObjectList.add(JSONObject.of("label", mmdd, "value", yyyymmdd));
        }
        return jsonObjectList;
    }


    public List<JSONObject> findBookingDates(Integer maxCount, Long shopId) {
        String currentDateCode = DateUtil.getCurrentDateCode();
        QueryWrapper<MassagistSchedules> queryWrapper = new QueryWrapper();
        queryWrapper.eq("shop_id", shopId);
        queryWrapper.ge("day", currentDateCode);
        queryWrapper.select("distinct day");
        queryWrapper.groupBy("day");
        queryWrapper.last(" limit " + maxCount);
        queryWrapper.orderByAsc("day");
        List<MassagistSchedules> list = list(queryWrapper);
        List<JSONObject> jsonObjectList = new ArrayList<>();
        LocalDate now = LocalDate.now();
        for (int i = 0; i < list.size(); i++) {
            MassagistSchedules massagistSchedules = list.get(i);
            LocalDate day = massagistSchedules.getDay();
            String englishLabel = null;
            String mmdd = DateUtil.toMMDD(day);
            if (day.isEqual(now)) {
                mmdd = "今天";
                englishLabel = "Today";
            } else if (day.isEqual(now.plusDays(1))) {
                mmdd = "明天";
                englishLabel = "Tmmr";
            }
            String yyyymmdd = DateUtil.toYYYYMMDD(day);
            jsonObjectList.add(JSONObject.of("label", mmdd, "englishLabel", englishLabel, "value", yyyymmdd));
        }
        return jsonObjectList;
    }

    @Transactional(rollbackFor = Exception.class)
    public MassagistSchedules addOrChange(MassagistSchedules value) {
        synchronized (NormalConst.bookingLockKey.intern()) {
            validateSchedule(value);
            MassagistSchedules before = value.getId() == null ? null : getById(value.getId());
            if (value.getId() != null && before == null) throw new BusinessException("排班记录不存在");
            if (Objects.equals(value.getSchedulesType(), 1L) || (value.getTargetShopId() != null && value.getTargetShopId() > 0)
                    || (before != null && Objects.equals(before.getSchedulesType(), 1L)))
                throw new BusinessException("临时调店请使用调店入口");
            Massagist person = massagistService.getById(value.getMassagistId());
            if (person == null || !Objects.equals(person.getShopId(), value.getShopId()))
                throw new BusinessException("疗愈师与所属门店不一致，跨店请使用调店");
            value.setSchedulesType(0L); value.setTargetShopId(0L);
            LambdaQueryWrapper<MassagistSchedules> query = new LambdaQueryWrapper<MassagistSchedules>()
                    .eq(MassagistSchedules::getMassagistId, value.getMassagistId())
                    .eq(MassagistSchedules::getDay, value.getDay())
                    .lt(MassagistSchedules::getStartTime, value.getEndTime())
                    .gt(MassagistSchedules::getEndTime, value.getStartTime());
            if (value.getId() != null) query.ne(MassagistSchedules::getId, value.getId());
            if (getOnlyOne(query) != null) throw new BusinessException("该疗愈师在此时段已有排班，请先核对或清除未来排班");
            if (!saveOrUpdate(value)) throw new BusinessException("保存排班失败");
            recordScheduleChange(before == null ? "新增排班" : "编辑排班", value.getShopId(), value.getMassagistId(), before, value);
            clearMassgistSortMap(value.getShopId());
            if (before != null && !Objects.equals(before.getShopId(), value.getShopId())) clearMassgistSortMap(before.getShopId());
            resetUnstartedRound(value.getDay(), value.getShopId());
            if (before != null && !Objects.equals(before.getDay(), value.getDay())) resetUnstartedRound(before.getDay(), before.getShopId());
            return value;
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public void delete(Long id) {
        synchronized (NormalConst.bookingLockKey.intern()) {
            MassagistSchedules before = getById(id);
            if (before == null) throw new BusinessException("排班记录不存在");
            if (!removeById(id)) throw new BusinessException("删除排班失败");
            recordScheduleChange("删除排班",before.getShopId(),before.getMassagistId(),before,null);
            clearMassgistSortMap(before.getShopId());
            if (before.getTargetShopId() != null && before.getTargetShopId() > 0) clearMassgistSortMap(before.getTargetShopId());
            resetUnstartedRound(before.getDay(), before.getShopId());
            resetUnstartedRound(before.getDay(), before.getTargetShopId());
        }
    }

    public List<MassagistSchedules> listByMassagistIdsAndDay(List<Long> massagistIds, LocalDate localDate, Long shopId) {
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.in(MassagistSchedules::getMassagistId, massagistIds);
        lqw.in(MassagistSchedules::getDay, localDate);
        lqw.eq(MassagistSchedules::getShopId, shopId);
        lqw.eq(MassagistSchedules::getTargetShopId, 0);
        List<MassagistSchedules> list = list(lqw);
        return list;
    }

    /** 人员当天变动后，重置该店当天尚未开始派单的最新轮次，使轮牌按新名单重建（与批量新增一致）。 */
    private void resetUnstartedRound(LocalDate day, Long shopId) {
        if (day == null || shopId == null || shopId <= 0) return;
        roundScheduleService.removeExistData(day, shopId);
    }

    /**
     * 清除排班队列
     *
     * @param shopId
     */
    public void clearMassgistSortMap(Long shopId) {
        if (shopId == null) {
            return;
        }
        String key = massagistIdSortKey + "-" + shopId + ":";
        Set<String> keys = redisUtil.getKeys(key);
        redisUtil.batchDelete(keys);
    }

    /**
     * 根据日期获取排班，并加入缓存
     *
     * @param day
     * @param shopId
     * @return
     */
    public List<Long> getMassagistSchedulesList(String day, Long shopId) {
        List<Long> massagistIdList;
        String key = massagistIdSortKey + "-" + shopId + ":" + day;
        String massagistIds = redisUtil.getString(key);
        if (Strings.isNotBlank(massagistIds)) {
            massagistIdList = JSONArray.parseArray(massagistIds, Long.class);
        } else {
            List<Long> nativeIds = findSortIdList(day, shopId);
            LinkedHashSet<Long> merged = new LinkedHashSet<>(getMassagistSchedulesListDiaoDian(day, shopId));
            merged.addAll(nativeIds);
            List<Long> sortLinkList = new ArrayList<>(merged);
            if (CollectionUtils.isEmpty(sortLinkList)) {
                throw new BusinessException("没有排班记录");
            }
            massagistIdList = sortLinkList;
            redisUtil.setStringDay(key, JSONObject.toJSONString(sortLinkList), 1);
        }
        return massagistIdList;
    }
    public List<Long> getMassagistSchedulesListDiaoDian(String day, Long shopId){
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.in(MassagistSchedules::getDay, day);
        lqw.eq(MassagistSchedules::getTargetShopId, shopId);
        lqw.eq(MassagistSchedules::getSchedulesType, 1);
        List<MassagistSchedules> list = list(lqw);
        List<Long> massagistIdList = new ArrayList<>();
        list.forEach(s -> {
            massagistIdList.add(s.getMassagistId());
        }
        );
        return massagistIdList;
    }

    /**
     * 根据日期获取排班
     *
     * @param day
     * @return
     */
    private List<Long> findSortIdList(String day, Long shopId) {
        List<Massagist> sortMassagistList = massagistService.sortList(shopId);
        if (CollectionUtils.isEmpty(sortMassagistList)) return new ArrayList<>();
        String sequenceEnableDay = DateUtil.getCurrentDateCode();
        Massagist massagist = sortMassagistList.stream().filter(s -> StringUtils.hasText(s.getSequenceEnableDay())).findFirst().orElse(null);
        if (massagist != null) {
            sequenceEnableDay = massagist.getSequenceEnableDay();
        }
        LocalDate fromDate = DateUtil.stringToLocalDate(sequenceEnableDay);
        LinkedList<Long> mIdList = new LinkedList<>();
        sortMassagistList.forEach(m -> mIdList.add(m.getId()));
        if (day.equals(sequenceEnableDay)) {
            return mIdList;
        } else if (day.compareTo(sequenceEnableDay) < 0) {
            while (true) {
                LocalDate lastDate = DateUtil.addDate(fromDate, -1);
                String lastDay = DateUtil.toYYYYMMDD(lastDate);
                fromDate = lastDate;
                Long last = mIdList.get(mIdList.size() - 1);
                mIdList.removeLast();
                mIdList.addFirst(last);
                if (day.equals(lastDay)) {
                    return mIdList;
                }
            }
        } else {
            while (true) {
                LocalDate nextDate = DateUtil.addDate(fromDate, 1);
                String nextDay = DateUtil.toYYYYMMDD(nextDate);
                fromDate = nextDate;
                Long first = mIdList.get(0);
                mIdList.remove(0);
                mIdList.add(first);
                if (day.equals(nextDay)) {
                    return mIdList;
                }
            }
        }
    }


    public List<Long> massagistListByTime(LocalDate localDate, LocalTime startTime, LocalTime endTime, Long shopId) {
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.eq(MassagistSchedules::getDay, localDate);
        lqw.le(MassagistSchedules::getStartTime, startTime);
        lqw.ge(MassagistSchedules::getEndTime, endTime);
        lqw.eq(MassagistSchedules::getShopId, shopId);
        List<MassagistSchedules> massagistSchedules = list(lqw);
        if (CollectionUtils.isEmpty(massagistSchedules)) {
            return Collections.emptyList();
        }
        List<Long> collect = massagistSchedules.stream().map(MassagistSchedules::getMassagistId).distinct().collect(Collectors.toList());
        return collect;
    }

    /**
     * 获取周期工作时长，若时间范围包含当天，获取当天工作时长
     *
     * @param startTime
     * @param endTime
     * @return
     */
    public Map<String, JSONObject> periodWorkTimeMapByDateRange(String startTime, String endTime, Long shopId) {
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.between(MassagistSchedules::getDay, startTime, endTime);
        if (shopId != null) {
            lqw.eq(MassagistSchedules::getShopId, shopId);
            //添加调店人员Id
           // lqw.and(e ->e.and(t->t.eq(MassagistSchedules::getShopId, shopId).eq(MassagistSchedules::getTargetShopId,0L)).or().eq(MassagistSchedules::getTargetShopId, shopId));

        }
        List<MassagistSchedules> list = list(lqw);
        if (CollectionUtils.isEmpty(list)) {
            return new HashMap<>();
        }
        LocalDate date = LocalDate.now();
        list = list.stream()
                .filter(schedule -> {
                    LocalTime start = schedule.getStartTime();
                    LocalTime end = schedule.getEndTime();
                    return start != null && end != null && !end.isBefore(start);
                }).collect(Collectors.toList());
        Map<String, Double> dateRangeMap = list.stream().collect(Collectors.groupingBy(
                e -> DateUtil.toYYYYMM(e.getDay()) + "|" + e.getMassagistId(),
                Collectors.collectingAndThen(
                        Collectors.summingDouble(schedule -> {
                            LocalTime start = schedule.getStartTime();
                            LocalTime end = schedule.getEndTime();
                            long minutes = DateUtil.diffMinutes(start, end);
                            return minutes / 60.0;
                        }),
                        totalHours -> Math.round(totalHours * 10) / 10.0
                )
        ));
        Map<String, Double> currentDateMap = list.stream().filter(s -> date.equals(s.getDay())).collect(Collectors.groupingBy(
                e -> DateUtil.toYYYYMM(e.getDay()) + "|" + e.getMassagistId(),
                Collectors.collectingAndThen(
                        Collectors.summingDouble(schedule -> {
                            LocalTime start = schedule.getStartTime();
                            LocalTime end = schedule.getEndTime();
                            long minutes = DateUtil.diffMinutes(start, end);
                            return minutes / 60.0;
                        }),
                        totalHours -> Math.round(totalHours * 10) / 10.0
                )
        ));
        Set<String> allMassagistIds = Stream.concat(dateRangeMap.keySet().stream(), currentDateMap.keySet().stream()).collect(Collectors.toSet());
        return allMassagistIds.stream()
                .collect(Collectors.toMap(
                        key -> key,
                        key -> {
                            JSONObject json = new JSONObject();
                            double rangeValue = dateRangeMap.getOrDefault(key, 0.0);
                            double currentValue = currentDateMap.getOrDefault(key, 0.0);
                            json.put("dateRange", rangeValue);
                            json.put("currentDate", currentValue);
                            return json;
                        }
                ));
    }

    public Map<String, JSONObject> periodWorkTimeMapByDateRangeNew(String startTime, String endTime, Long shopId) {
        return periodWorkTimeMapByDateRangeNew(startTime, endTime, shopId, null);
    }

    public Map<String, JSONObject> periodWorkTimeMapByDateRangeNew(String startTime, String endTime, Long shopId, List<Long> massagistIds) {
        if (massagistIds != null && massagistIds.isEmpty()) return Collections.emptyMap();
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.between(MassagistSchedules::getDay, startTime, endTime);
        if (massagistIds != null) lqw.in(MassagistSchedules::getMassagistId, massagistIds);
        if (shopId != null) {
            // lqw.eq(MassagistSchedules::getShopId, shopId);
            //添加调店人员Id
            lqw.and(e ->e.and(t->t.eq(MassagistSchedules::getShopId, shopId).eq(MassagistSchedules::getTargetShopId,0L)).or().eq(MassagistSchedules::getTargetShopId, shopId));

        }
        List<MassagistSchedules> list = list(lqw);
        if (CollectionUtils.isEmpty(list)) {
            return new HashMap<>();
        }
        LocalDate date = LocalDate.now();
        list = list.stream()
                .filter(schedule -> {
                    LocalTime start = schedule.getStartTime();
                    LocalTime end = schedule.getEndTime();
                    return start != null && end != null && !end.isBefore(start);
                }).collect(Collectors.toList());
        Map<String, Double> dateRangeMap = list.stream().collect(Collectors.groupingBy(
                e -> DateUtil.toYYYYMM(e.getDay()) + "|" + e.getMassagistId(),
                Collectors.collectingAndThen(
                        Collectors.summingDouble(schedule -> {
                            LocalTime start = schedule.getStartTime();
                            LocalTime end = schedule.getEndTime();
                            long minutes = DateUtil.diffMinutes(start, end);
                            return minutes / 60.0;
                        }),
                        totalHours -> Math.round(totalHours * 10) / 10.0
                )
        ));
        Map<String, Double> currentDateMap = list.stream().filter(s -> date.equals(s.getDay())).collect(Collectors.groupingBy(
                e -> DateUtil.toYYYYMM(e.getDay()) + "|" + e.getMassagistId(),
                Collectors.collectingAndThen(
                        Collectors.summingDouble(schedule -> {
                            LocalTime start = schedule.getStartTime();
                            LocalTime end = schedule.getEndTime();
                            long minutes = DateUtil.diffMinutes(start, end);
                            return minutes / 60.0;
                        }),
                        totalHours -> Math.round(totalHours * 10) / 10.0
                )
        ));
        Set<String> allMassagistIds = Stream.concat(dateRangeMap.keySet().stream(), currentDateMap.keySet().stream()).collect(Collectors.toSet());
        return allMassagistIds.stream()
                .collect(Collectors.toMap(
                        key -> key,
                        key -> {
                            JSONObject json = new JSONObject();
                            double rangeValue = dateRangeMap.getOrDefault(key, 0.0);
                            double currentValue = currentDateMap.getOrDefault(key, 0.0);
                            json.put("dateRange", rangeValue);
                            json.put("currentDate", currentValue);
                            return json;
                        }
                ));
    }

    /**
     * 按「月份|疗愈师|门店」统计排班在岗分钟数，用于接待工时封顶。
     * <p>调店排班计入目标门店；未调店计入所属门店。</p>
     *
     * @param startTime     开始时间，含
     * @param endTime       结束时间，含
     * @param massagistIds  疗愈师 id；为空时不做过滤
     * @return key = yyyy-MM|massagistId|shopId，value = 排班分钟数
     */
    public Map<String, Integer> periodWorkMinutesByShop(String startTime, String endTime, List<Long> massagistIds) {
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.between(MassagistSchedules::getDay, startTime, endTime);
        if (!CollectionUtils.isEmpty(massagistIds)) {
            lqw.in(MassagistSchedules::getMassagistId, massagistIds);
        }
        Map<String, Integer> result = new HashMap<>();
        for (MassagistSchedules schedule : list(lqw)) {
            Integer minutes = workMinutes(schedule);
            Long shopId = workShopId(schedule);
            if (minutes == null || shopId == null) {
                continue;
            }
            String key = DateUtil.toYYYYMM(schedule.getDay()) + "|" + schedule.getMassagistId() + "|" + shopId;
            result.merge(key, minutes, Integer::sum);
        }
        return result;
    }

    /**
     * 按「疗愈师 → 门店」统计排班在岗分钟数，用于基础薪资的接待工时封顶。
     *
     * @return key = 门店 id，value = 该疗愈师在该门店的排班分钟数
     */
    public Map<Long, Integer> workMinutesByShop(String startTime, String endTime, Long massagistId) {
        Map<Long, Integer> result = new HashMap<>();
        if (massagistId == null) {
            return result;
        }
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.between(MassagistSchedules::getDay, startTime, endTime);
        lqw.eq(MassagistSchedules::getMassagistId, massagistId);
        for (MassagistSchedules schedule : list(lqw)) {
            Integer minutes = workMinutes(schedule);
            Long shopId = workShopId(schedule);
            if (minutes == null || shopId == null) {
                continue;
            }
            result.merge(shopId, minutes, Integer::sum);
        }
        return result;
    }

    /** 调店排班计入目标门店；未调店计入所属门店。 */
    private Long workShopId(MassagistSchedules schedule) {
        return schedule.getTargetShopId() != null && schedule.getTargetShopId() > 0
                ? schedule.getTargetShopId()
                : schedule.getShopId();
    }

    /** 单条排班在岗分钟；排班信息不完整时返回 null。 */
    private Integer workMinutes(MassagistSchedules schedule) {
        LocalTime start = schedule.getStartTime();
        LocalTime end = schedule.getEndTime();
        if (schedule.getDay() == null || schedule.getMassagistId() == null
                || start == null || end == null || end.isBefore(start)) {
            return null;
        }
        return (int) DateUtil.diffMinutes(start, end);
    }

    @Transactional(rollbackFor = Exception.class)
    public MassagistSchedules saveTargetShop(MassagistSchedules value) {
        return batchTargetShop(value);
    }

    /**
     * 临时调店：只把所选时段调到目标店，原店其余时段照常排班；调店前的原店排班存快照，可一键恢复。
     * 例如原店 09:00-22:00、调店时段 14:00-18:00，则原店保留 09:00-14:00、18:00-22:00 两段。
     */
    @Transactional(rollbackFor = Exception.class)
    public MassagistSchedules batchTargetShop(MassagistSchedules value) {
        synchronized (NormalConst.bookingLockKey.intern()) {
            validateSchedule(value);
            if (value.getTargetShopId() == null || value.getTargetShopId() <= 0
                    || value.getTargetShopId().equals(value.getShopId())) throw new BusinessException("请选择不同的目标门店");
            Massagist person = massagistService.getById(value.getMassagistId());
            if (person == null || !Objects.equals(person.getShopId(),value.getShopId()))
                throw new BusinessException("所属门店与疗愈师档案不一致，请刷新后重试");
            if (value.getDay().isBefore(LocalDate.now())) throw new BusinessException("不能新增历史调店排班");
            MassagistSchedules before = value.getId() == null ? null : getById(value.getId());
            if (value.getId() != null && (before == null || !Objects.equals(before.getDay(),value.getDay())
                    || !Objects.equals(before.getMassagistId(),value.getMassagistId())
                    || !Objects.equals(before.getShopId(),value.getShopId())))
                throw new BusinessException("编辑调店不可变更日期、疗愈师或所属门店");
            if (before != null && !Objects.equals(before.getSchedulesType(),1L))
                throw new BusinessException("该排班不是调店记录，请使用调店入口");
            LambdaQueryWrapper<MassagistSchedules> conflict = new LambdaQueryWrapper<MassagistSchedules>()
                    .eq(MassagistSchedules::getMassagistId,value.getMassagistId())
                    .eq(MassagistSchedules::getDay,value.getDay()).eq(MassagistSchedules::getSchedulesType,1L);
            if (value.getId() != null) conflict.ne(MassagistSchedules::getId,value.getId());
            if (getOnlyOne(conflict) != null) throw new BusinessException("该疗愈师当天已有临时调店，请编辑原记录");
            // 基准班次 = 调店前的原店排班：新增取当天普通排班，编辑取上次保存的快照（当天普通排班已被切分）
            List<MassagistSchedules> base = before == null ? new ArrayList<>() : parseOriginSchedules(before.getOriginSchedules());
            if (base.isEmpty()) base = listOriginalShifts(value.getMassagistId(), value.getShopId(), value.getDay());
            if (base.isEmpty() && before != null) base.add(copyOriginalShift(before, before.getStartTime(), before.getEndTime()));
            if (base.isEmpty()) throw new BusinessException("当天原店没有可调出的排班，请先排班再调店");
            LocalTime windowStart = value.getStartTime();
            LocalTime windowEnd = value.getEndTime();
            boolean covered = base.stream().anyMatch(s -> s.getStartTime() != null && s.getEndTime() != null
                    && !windowStart.isBefore(s.getStartTime()) && !windowEnd.isAfter(s.getEndTime()));
            if (!covered) throw new BusinessException("调店时段需完整落在当天原店排班时间内");
            JSONObject snapshot = new JSONObject(); snapshot.put("transfer",before); snapshot.put("originalDay",base);
            // 先清掉当天原店（含上次切分产物），再按窗口重建剩余时段
            if (!removeOriginalShifts(value.getMassagistId(), value.getShopId(), value.getDay()))
                throw new BusinessException("清除原店当天排班失败");
            for (MassagistSchedules shift : splitAroundWindow(base, windowStart, windowEnd))
                if (!save(shift)) throw new BusinessException("保存原店剩余排班失败");
            value.setSchedulesType(1L);
            value.setOriginSchedules(JSONArray.toJSONString(snapshotOf(base)));
            if (!saveOrUpdate(value)) throw new BusinessException("保存调店排班失败");
            recordScheduleChange("临时调店",value.getShopId(),value.getMassagistId(),snapshot,value);
            clearMassgistSortMap(value.getShopId()); clearMassgistSortMap(value.getTargetShopId());
            resetUnstartedRound(value.getDay(), value.getShopId());
            resetUnstartedRound(value.getDay(), value.getTargetShopId());
            if (before != null && before.getTargetShopId() != null && !Objects.equals(before.getTargetShopId(), value.getTargetShopId())) {
                clearMassgistSortMap(before.getTargetShopId());
                resetUnstartedRound(before.getDay(), before.getTargetShopId());
            }
            return value;
        }
    }

    /** 撤销调店：删除调店记录，并按快照把原店排班恢复到调店前的样子。 */
    @Transactional(rollbackFor = Exception.class)
    public MassagistSchedules restoreTransfer(Long id) {
        synchronized (NormalConst.bookingLockKey.intern()) {
            MassagistSchedules transfer = id == null ? null : getById(id);
            if (transfer == null) throw new BusinessException("调店记录不存在");
            if (!Objects.equals(transfer.getSchedulesType(), 1L)) throw new BusinessException("仅调店记录支持恢复原排班");
            if (transfer.getDay() == null || transfer.getDay().isBefore(LocalDate.now()))
                throw new BusinessException("历史调店记录不可恢复，请手动调整排班");
            List<MassagistSchedules> base = parseOriginSchedules(transfer.getOriginSchedules());
            if (base.isEmpty()) base.add(copyOriginalShift(transfer, transfer.getStartTime(), transfer.getEndTime()));
            if (base.isEmpty() || base.get(0).getStartTime() == null) throw new BusinessException("调店记录缺少原排班快照，请手动补排班");
            for (com.macro.mall.entity.OrderDetail d : orderDetailService.getBaseMapper()
                    .findSimpleListByStartDateAndShop(DateUtil.toYYYYMMDD(transfer.getDay()), transfer.getTargetShopId())) {
                if (!Objects.equals(d.getMassagistId(), transfer.getMassagistId())
                        || d.getStartTime() == null || d.getEndTime() == null) continue;
                LocalTime orderStart = d.getStartTime().toLocalTime();
                LocalTime orderEnd = d.getEndTime().toLocalTime();
                if (orderStart.isBefore(transfer.getEndTime()) && orderEnd.isAfter(transfer.getStartTime()))
                    throw new BusinessException("目标门店该时段已有该疗愈师的订单，请先改派后再恢复");
            }
            if (!removeById(transfer.getId())) throw new BusinessException("删除调店记录失败");
            if (!removeOriginalShifts(transfer.getMassagistId(), transfer.getShopId(), transfer.getDay()))
                throw new BusinessException("清除原店当天排班失败");
            for (MassagistSchedules shift : base) if (!save(shift)) throw new BusinessException("恢复原店排班失败");
            recordScheduleChange("恢复原排班", transfer.getShopId(), transfer.getMassagistId(), transfer, base);
            clearMassgistSortMap(transfer.getShopId());
            if (transfer.getTargetShopId() != null && transfer.getTargetShopId() > 0) clearMassgistSortMap(transfer.getTargetShopId());
            resetUnstartedRound(transfer.getDay(), transfer.getShopId());
            resetUnstartedRound(transfer.getDay(), transfer.getTargetShopId());
            return transfer;
        }
    }

    /** 当天原店普通排班（未被调店切分前）。 */
    private List<MassagistSchedules> listOriginalShifts(Long massagistId, Long shopId, LocalDate day) {
        return list(new LambdaQueryWrapper<MassagistSchedules>()
                .eq(MassagistSchedules::getMassagistId, massagistId)
                .eq(MassagistSchedules::getShopId, shopId)
                .eq(MassagistSchedules::getDay, day)
                .eq(MassagistSchedules::getSchedulesType, 0L))
                .stream().filter(s -> Objects.equals(s.getTargetShopId(), 0L) || s.getTargetShopId() == null)
                .collect(Collectors.toList());
    }

    /** 删除当天原店普通排班；没有可删记录也视为成功。 */
    private boolean removeOriginalShifts(Long massagistId, Long shopId, LocalDate day) {
        List<MassagistSchedules> rows = listOriginalShifts(massagistId, shopId, day);
        if (rows.isEmpty()) return true;
        return removeByIds(rows.stream().map(MassagistSchedules::getId).collect(Collectors.toList()));
    }

    /** 把基准班次按调店窗口切开，返回窗口之外仍需保留的原店班次。 */
    private List<MassagistSchedules> splitAroundWindow(List<MassagistSchedules> base, LocalTime windowStart, LocalTime windowEnd) {
        List<MassagistSchedules> result = new ArrayList<>();
        for (MassagistSchedules s : base) {
            LocalTime start = s.getStartTime();
            LocalTime end = s.getEndTime();
            if (start == null || end == null) continue;
            boolean overlap = windowStart.isBefore(end) && windowEnd.isAfter(start);
            if (!overlap) { result.add(copyOriginalShift(s, start, end)); continue; }
            if (start.isBefore(windowStart)) {
                LocalTime leftEnd = windowStart.isBefore(end) ? windowStart : end;
                if (leftEnd.isAfter(start)) result.add(copyOriginalShift(s, start, leftEnd));
            }
            if (end.isAfter(windowEnd)) {
                LocalTime rightStart = windowEnd.isAfter(start) ? windowEnd : start;
                if (end.isAfter(rightStart)) result.add(copyOriginalShift(s, rightStart, end));
            }
        }
        return result;
    }

    /** 复制成一条新的原店普通排班（不继承 id，避免覆盖原记录）。 */
    private MassagistSchedules copyOriginalShift(MassagistSchedules source, LocalTime start, LocalTime end) {
        MassagistSchedules row = new MassagistSchedules();
        row.setShopId(source.getShopId());
        row.setMassagistId(source.getMassagistId());
        row.setDay(source.getDay());
        row.setStartTime(start);
        row.setEndTime(end);
        row.setSchedulesType(0L);
        row.setTargetShopId(0L);
        return row;
    }

    /** 快照只保留恢复排班必需的字段，避免整实体序列化带出派生字段。 */
    private List<Map<String, Object>> snapshotOf(List<MassagistSchedules> rows) {
        List<Map<String, Object>> list = new ArrayList<>();
        for (MassagistSchedules s : rows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("shopId", s.getShopId());
            item.put("massagistId", s.getMassagistId());
            item.put("day", s.getDay() == null ? null : s.getDay().toString());
            item.put("startTime", s.getStartTime() == null ? null : s.getStartTime().toString());
            item.put("endTime", s.getEndTime() == null ? null : s.getEndTime().toString());
            list.add(item);
        }
        return list;
    }

    private List<MassagistSchedules> parseOriginSchedules(String json) {
        List<MassagistSchedules> rows = new ArrayList<>();
        if (!StringUtils.hasText(json)) return rows;
        JSONArray array;
        try {
            array = JSONArray.parseArray(json);
        } catch (Exception e) {
            return rows;
        }
        for (int i = 0; i < array.size(); i++) {
            JSONObject item = array.getJSONObject(i);
            if (item == null || item.getString("startTime") == null || item.getString("endTime") == null) continue;
            MassagistSchedules row = new MassagistSchedules();
            row.setShopId(item.getLong("shopId"));
            row.setMassagistId(item.getLong("massagistId"));
            row.setDay(item.getString("day") == null ? null : LocalDate.parse(item.getString("day")));
            row.setStartTime(LocalTime.parse(item.getString("startTime")));
            row.setEndTime(LocalTime.parse(item.getString("endTime")));
            row.setSchedulesType(0L);
            row.setTargetShopId(0L);
            rows.add(row);
        }
        return rows;
    }

    public List<MassagistSchedules> listNoPageNew(Map<String, Object> params) {
        List<MassagistSchedules> list = listNoPage(params);
        Map<String, Object> map = new HashMap<>();
        //map.put("",params.)
        return list;
    }

    public List<Massagist> getMassagistSchedulesListByDateShopId(LocalDate date, Long shopId) {
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.eq(MassagistSchedules::getDay, date);
        lqw.eq(MassagistSchedules::getTargetShopId, shopId);
        List<MassagistSchedules> massagistSchedulesList = list(lqw);
        List<Massagist> massagistList = new ArrayList<>();
        massagistSchedulesList.stream().forEach(e -> {
            List<MassagistSchedules> mas = new ArrayList<>();
            mas.add(e);
            // 调店技师的原店可能是别的门店，看板展示不能按当前门店作用域拦
            Massagist massagist = massagistService.getByIdAcrossShops(e.getMassagistId());
            massagist.setSchedulesList(mas);
            massagistList.add(massagist);
        });
        List<Long> massagistIds = massagistSchedulesList.stream().map(MassagistSchedules::getMassagistId).collect(Collectors.toList());
        return massagistList;
    }

    /**
     * 某天在原店（shop_id=本店）有排班的记录。
     *
     * <p>用于看板补列：技师档案可能挂在别的门店（例如长期驻店换了店但档案没改），
     * 只看档案会漏人，导致她当天看不到自己的排班列。</p>
     */
    public List<MassagistSchedules> listByDayAndShopId(LocalDate day, Long shopId) {
        if (day == null || shopId == null) {
            return new ArrayList<>();
        }
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.eq(MassagistSchedules::getDay, day);
        lqw.eq(MassagistSchedules::getShopId, shopId);
        return list(lqw);
    }

    public List<MassagistSchedules> listByMassagistIdAndShopIdAndDate(Long massagistId, Long shopId, LocalDate yyyymmdd) {
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.eq(MassagistSchedules::getMassagistId, massagistId);
        lqw.eq(MassagistSchedules::getShopId, shopId);
        lqw.eq(MassagistSchedules::getDay, yyyymmdd);
        return list(lqw);
    }
    /**
     * 某疗愈师某天排班涉及的门店：原店 + 调店目标店。
     *
     * <p>用于“按日期临时授权”：只有当天确有排班/调店的门店才进授权范围，
     * 不能拿任意一天的排班去读别家店。</p>
     */
    public List<Long> shopIdsByMassagistAndDay(Long massagistId, LocalDate day) {
        Set<Long> ids = new LinkedHashSet<>();
        if (massagistId == null || massagistId <= 0 || day == null) {
            return new ArrayList<>(ids);
        }
        List<MassagistSchedules> rows = list(new LambdaQueryWrapper<MassagistSchedules>()
                .eq(MassagistSchedules::getMassagistId, massagistId)
                .eq(MassagistSchedules::getDay, day));
        for (MassagistSchedules row : rows) {
            if (row.getShopId() != null && row.getShopId() > 0) {
                ids.add(row.getShopId());
            }
            if (row.getTargetShopId() != null && row.getTargetShopId() > 0) {
                ids.add(row.getTargetShopId());
            }
        }
        return new ArrayList<>(ids);
    }

    /** 某疗愈师某天的排班记录（可能分多段） */
    public List<MassagistSchedules> listByMassagistIdAndDay(Long massagistId, LocalDate day) {
        if (massagistId == null || massagistId <= 0 || day == null) {
            return Collections.emptyList();
        }
        return list(new LambdaQueryWrapper<MassagistSchedules>()
                .eq(MassagistSchedules::getMassagistId, massagistId)
                .eq(MassagistSchedules::getDay, day)
                .orderByAsc(MassagistSchedules::getStartTime));
    }

    public List<MassagistSchedules> listMassagistSchedulesByDate(String yyyymmdd, Long massagistId) {
        LambdaQueryWrapper<MassagistSchedules> lqw = new LambdaQueryWrapper<>();
        lqw.eq(MassagistSchedules::getDay, yyyymmdd);
        lqw.eq(MassagistSchedules::getMassagistId, massagistId);
        //根据end_time 降序排序
        lqw.orderByDesc(MassagistSchedules::getEndTime);
        return list(lqw);
    }

    /** 订单结束晚于当天下班时间时，按订单门店顺延对应排班的下班时间（只延长不缩短），返回实际更新条数。 */
    public int extendShiftForOrders(Collection<com.macro.mall.entity.OrderDetail> details) {
        if (CollectionUtils.isEmpty(details)) return 0;
        int updated = 0;
        for (com.macro.mall.entity.OrderDetail d : details) {
            if (d == null || d.getMassagistId() == null || d.getStartTime() == null) continue;
            List<MassagistSchedules> shifts = listMassagistSchedulesByDate(DateUtil.toYYYYMMDD(d.getStartTime()), d.getMassagistId());
            MassagistSchedules hit = com.macro.mall.utils.BookingAvailability.shiftToExtend(d, shifts);
            if (hit == null) continue;
            // 只写 end_time，避免实体默认值（sequence=0）覆盖排序
            com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<MassagistSchedules> uw =
                    new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<>();
            uw.set(MassagistSchedules::getEndTime, hit.getEndTime())
              .eq(MassagistSchedules::getId, hit.getId())
              .lt(MassagistSchedules::getEndTime, hit.getEndTime());
            if (update(uw)) updated++;
        }
        return updated;
    }

    private static final DateTimeFormatter WEEK_HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    /**
     * 门店周看板：一周排班 + 参排疗愈师（含本周被调到本店的人）。
     *
     * <p>周视图要一屏看完“谁在本店、谁被调走、谁被借调过来”，所以除了 shop_id=本店，
     * 还要带上 target_shop_id=本店的调店段；否则借调期间的人和班在两店都看不到。</p>
     *
     * <p>展示类读取，跨店只用于把班表拼全，不做写侧放行：门店授权由调用方先用
     * {@code access.resolveShopId(shopId)} 收敛，传进来的 shopId 必须已是授权门店。</p>
     */
    public JSONObject weekBoard(Long shopId, String dayStartStr, String dayEndStr) {
        if (shopId == null || shopId <= 0) throw new BusinessException("请选择门店");
        LocalDate dayStart;
        LocalDate dayEnd;
        try {
            dayStart = LocalDate.parse(dayStartStr);
            dayEnd = LocalDate.parse(dayEndStr);
        } catch (Exception e) {
            throw new BusinessException("查询日期格式不正确");
        }
        if (dayEnd.isBefore(dayStart)) throw new BusinessException("查询日期区间不正确");
        if (ChronoUnit.DAYS.between(dayStart, dayEnd) > 30) throw new BusinessException("单次最多查看 31 天");

        List<MassagistSchedules> shifts = list(new LambdaQueryWrapper<MassagistSchedules>()
                .between(MassagistSchedules::getDay, dayStart, dayEnd)
                .and(w -> w.eq(MassagistSchedules::getShopId, shopId)
                        .or().eq(MassagistSchedules::getTargetShopId, shopId)));
        shifts.sort(Comparator.comparing((MassagistSchedules s) -> s.getDay())
                .thenComparing(s -> s.getStartTime() == null ? LocalTime.MIN : s.getStartTime())
                .thenComparing(s -> s.getMassagistId() == null ? 0L : s.getMassagistId()));

        JSONArray shiftArray = new JSONArray();
        Set<Long> massagistIds = new LinkedHashSet<>();
        Set<Long> shopIds = new LinkedHashSet<>();
        shopIds.add(shopId);
        for (MassagistSchedules shift : shifts) {
            if (shift.getMassagistId() != null) massagistIds.add(shift.getMassagistId());
            if (shift.getShopId() != null && shift.getShopId() > 0) shopIds.add(shift.getShopId());
            if (shift.getTargetShopId() != null && shift.getTargetShopId() > 0) shopIds.add(shift.getTargetShopId());
            JSONObject item = new JSONObject();
            item.put("id", shift.getId());
            item.put("massagistId", shift.getMassagistId());
            item.put("shopId", shift.getShopId());
            item.put("targetShopId", shift.getTargetShopId());
            item.put("schedulesType", shift.getSchedulesType());
            item.put("day", shift.getDay() == null ? null : shift.getDay().toString());
            item.put("startTime", shift.getStartTime() == null ? null : shift.getStartTime().format(WEEK_HH_MM));
            item.put("endTime", shift.getEndTime() == null ? null : shift.getEndTime().format(WEEK_HH_MM));
            shiftArray.add(item);
        }

        // 名册 = 本店疗愈师（保持原有顺序）+ 本周借调到本店的人，名称跨店补齐
        Map<Long, Massagist> massagistMap = new LinkedHashMap<>();
        for (Massagist massagist : massagistService.list(new LambdaQueryWrapper<Massagist>()
                .eq(Massagist::getShopId, shopId))) {
            if (massagist.getId() != null) massagistMap.put(massagist.getId(), massagist);
        }
        List<Long> borrowedIds = massagistIds.stream()
                .filter(id -> !massagistMap.containsKey(id)).collect(Collectors.toList());
        for (Massagist massagist : massagistService.listByIdsAcrossShops(borrowedIds)) {
            if (massagist.getId() != null) massagistMap.put(massagist.getId(), massagist);
        }
        JSONArray massagistArray = new JSONArray();
        for (Massagist massagist : massagistMap.values()) {
            JSONObject item = new JSONObject();
            item.put("id", massagist.getId());
            item.put("name", massagist.getName());
            item.put("shopId", massagist.getShopId());
            item.put("status", massagist.getStatus());
            if (massagist.getShopId() != null && massagist.getShopId() > 0) shopIds.add(massagist.getShopId());
            massagistArray.add(item);
        }

        // 调店会跨店，看板上出现的门店名一次性下发，避免前端受门店授权列表限制显示成“其他门店”
        JSONObject shops = new JSONObject();
        for (Shop shop : shopService.listByIds(shopIds)) {
            if (shop.getId() != null) shops.put(String.valueOf(shop.getId()), shop.getName());
        }

        JSONObject result = new JSONObject();
        result.put("dayStart", dayStart.toString());
        result.put("dayEnd", dayEnd.toString());
        result.put("shifts", shiftArray);
        result.put("massagists", massagistArray);
        result.put("shops", shops);
        return result;
    }
}