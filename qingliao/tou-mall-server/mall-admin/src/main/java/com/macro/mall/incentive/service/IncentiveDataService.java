package com.macro.mall.incentive.service;

import com.alibaba.fastjson2.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.dto.OperatingRevenueDto;
import com.macro.mall.entity.Adjust;
import com.macro.mall.entity.Massagist;
import com.macro.mall.entity.SalaryOtherAmount;
import com.macro.mall.entity.SalaryRecord;
import com.macro.mall.entity.Shop;
import com.macro.mall.enums.AdjustStatus;
import com.macro.mall.incentive.calc.BaseMinutesCalculator;
import com.macro.mall.incentive.calc.BaseSalaryLadder;
import com.macro.mall.incentive.calc.IncentiveCalculator;
import com.macro.mall.incentive.calc.IncentiveMath;
import com.macro.mall.incentive.calc.RepurchaseBatchCalculator;
import com.macro.mall.incentive.calc.SettlementCalculator;
import com.macro.mall.incentive.calc.TaxWindow;
import com.macro.mall.incentive.calc.TrainingCalculator;
import com.macro.mall.incentive.dto.IncentiveConfigBundle;
import com.macro.mall.incentive.dto.IncentiveDashboard;
import com.macro.mall.incentive.dto.IncentiveMassagistOption;
import com.macro.mall.incentive.dto.IncentiveShopOption;
import com.macro.mall.incentive.dto.ShopTargetSaveRequest;
import com.macro.mall.incentive.dto.ShopTargetProgress;
import com.macro.mall.incentive.dto.ShopTargetView;
import com.macro.mall.incentive.dto.TrainingAssessmentDetail;
import com.macro.mall.incentive.dto.TrainingAssessmentSummary;
import com.macro.mall.incentive.dto.TrainingCertSaveRequest;
import com.macro.mall.incentive.dto.TrainingManualCertRequest;
import com.macro.mall.incentive.dto.TrainingRecordView;
import com.macro.mall.incentive.entity.MassagistTrainingAssessment;
import com.macro.mall.incentive.entity.MassagistTrainingCert;
import com.macro.mall.incentive.entity.MassagistTrainingCertLog;
import com.macro.mall.incentive.entity.ShopIncentiveTarget;
import com.macro.mall.incentive.entity.TrainingProjectConfig;
import com.macro.mall.incentive.mapper.IncentiveQueryMapper;
import com.macro.mall.incentive.mapper.MassagistTrainingAssessmentMapper;
import com.macro.mall.incentive.mapper.MassagistTrainingCertLogMapper;
import com.macro.mall.incentive.mapper.MassagistTrainingCertMapper;
import com.macro.mall.incentive.mapper.ShopIncentiveTargetMapper;
import com.macro.mall.incentive.mapper.TrainingRecordPageMapper;
import com.macro.mall.incentive.model.AchievementSummary;
import com.macro.mall.incentive.model.BaseIncentive;
import com.macro.mall.incentive.model.BaseMinutes;
import com.macro.mall.incentive.model.CoefficientBand;
import com.macro.mall.incentive.model.CustomerVisit;
import com.macro.mall.incentive.model.IncentiveBoard;
import com.macro.mall.incentive.model.ManagerIncentive;
import com.macro.mall.incentive.model.ManagerShopReward;
import com.macro.mall.incentive.model.RepurchaseMetrics;
import com.macro.mall.incentive.model.SalaryDetailRow;
import com.macro.mall.incentive.model.ServiceDetailRow;
import com.macro.mall.incentive.model.SettlementAdjustment;
import com.macro.mall.incentive.model.SettlementResult;
import com.macro.mall.incentive.model.ShopRepeatAmount;
import com.macro.mall.incentive.model.TrainingOrder;
import com.macro.mall.incentive.model.TrainingProgress;
import com.macro.mall.incentive.model.TrainingProjectRule;
import com.macro.mall.incentive.model.TrainingSection;
import com.macro.mall.model.UmsAdmin;
import com.macro.mall.service.AdjustService;
import com.macro.mall.service.MassagistSchedulesService;
import com.macro.mall.service.MassagistService;
import com.macro.mall.service.OrderService;
import com.macro.mall.service.SalaryOtherAmountService;
import com.macro.mall.service.SalaryRecordService;
import com.macro.mall.service.UmsAdminService;
import com.macro.mall.service.shop.ShopService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 激励看板的数据装配层。计算口径全部委托给 calc 包，本类只负责取数、归属和权限边界。
 */
@Service
public class IncentiveDataService {

    private static final LocalDate HISTORY_START = LocalDate.of(2015, 1, 1);

    private final IncentiveCalculator incentiveCalculator = new IncentiveCalculator();
    private final TrainingCalculator trainingCalculator = new TrainingCalculator();
    private final RepurchaseBatchCalculator repurchaseCalculator = new RepurchaseBatchCalculator();
    private final SettlementCalculator settlementCalculator = new SettlementCalculator();

    @Autowired
    private IncentiveConfigService configService;

    @Autowired
    private IncentiveAccessService accessService;

    @Autowired
    private IncentiveQueryMapper queryMapper;

    @Autowired
    private TrainingRecordPageMapper trainingPageMapper;

    @Autowired
    private MassagistTrainingCertMapper certMapper;

    @Autowired
    private MassagistTrainingAssessmentMapper assessmentMapper;

    @Autowired
    private MassagistTrainingCertLogMapper certLogMapper;

    @Autowired
    private TrainingCertificationService certificationService;

    @Autowired
    private TrainingAssessmentQueryService queryService;

    @Autowired
    private TrainingTeamCertProperties teamCertProperties;

    @Autowired
    private ShopIncentiveTargetMapper targetMapper;

    @Autowired
    private MassagistService massagistService;

    @Autowired
    private ShopService shopService;

    @Autowired
    private MassagistSchedulesService massagistSchedulesService;

    @Autowired
    private AdjustService adjustService;

    @Autowired
    private SalaryOtherAmountService salaryOtherAmountService;

    @Autowired
    private UmsAdminService adminService;

    @Autowired
    private SalaryRecordService salaryRecordService;

    @Autowired
    private OrderService orderService;

    /**
     * 个税累计起算月（yyyy-MM）。2026-08 起更换纳税服务商，历史收入与已缴税不再进本年累计，
     * 否则本月个税会把 1-7 月少缴的差额一次性补扣，技师侧看到「本月税特别多」。
     */
    @Value("${incentive.tax-accumulate-start-month:2026-08}")
    private String taxAccumulateStartMonth;

    public IncentiveDashboard dashboard(String month, Long requestedShopId, Integer status, Integer page, Integer size) {
        int pageNo = page == null ? 1 : page;
        int pageSize = size == null ? 20 : size;
        if (pageNo < 1 || pageNo > 100000 || pageSize < 1 || pageSize > 500) {
            throw new BusinessException("分页参数不正确");
        }
        IncentiveDashboard dashboard = fullDashboard(month, requestedShopId, status);
        // 汇总及排序仍覆盖全部筛选结果；HTTP 明细返回所选页。
        List<IncentiveBoard> allBoards = dashboard.getTherapists();
        int fromIndex = (int) Math.min((long) (pageNo - 1) * pageSize, allBoards.size());
        int toIndex = Math.min(fromIndex + pageSize, allBoards.size());
        dashboard.setTherapists(new ArrayList<>(allBoards.subList(fromIndex, toIndex)));
        return dashboard;
    }

    private IncentiveDashboard fullDashboard(String month, Long requestedShopId, Integer status) {
        // 看板默认不按合作状态过滤（null 与 -1 均为全部），是否展示由“当月是否有数据”决定。
        Integer selectedStatus = status == null ? null : normalizeStatus(status);
        String selected = IncentiveMath.normalizeMonth(month);
        requireNotFuture(selected);
        Long shopId = accessService.resolveShopId(requestedShopId);
        if (shopId != null) {
            accessService.requireShopAccess(shopId);
        }
        List<Long> scopeShopIds = shopId == null
                ? accessService.authorizedShopIds()
                : Collections.singletonList(shopId);

        List<Massagist> massagists = listMassagists(shopId, selectedStatus);
        LocalDate asOf = LocalDate.now();
        BoardContext context = loadContext(selected, asOf, massagists, scopeShopIds);

        IncentiveDashboard dashboard = new IncentiveDashboard();
        dashboard.setMonth(selected);
        dashboard.setAsOf(asOf);
        dashboard.setCutoff(context.cutoff);
        dashboard.setCurrentMonth(selected.equals(IncentiveMath.currentMonth()));
        dashboard.setShopId(shopId);
        dashboard.setShopName(shopId == null ? "全部门店" : context.shopNames.get(shopId));
        dashboard.setUsingDefaultConfig(context.bundle.isUsingDefault());
        dashboard.setWarnings(context.warnings);

        for (Massagist massagist : massagists) {
            IncentiveBoard board = buildBoard(context, massagist, false);
            if (!hasMonthData(board)) {
                // 当月没有服务分钟、薪资小计与人工调整的人不进看板，与结算单生成的跳过口径一致。
                continue;
            }
            dashboard.getTherapists().add(board);
            dashboard.setTotalBase(dashboard.getTotalBase().add(board.getBase().getAmount()));
            dashboard.setTotalManager(dashboard.getTotalManager().add(board.getManager().getTotalAmount()));
            dashboard.setTotalTraining(dashboard.getTotalTraining().add(board.getTraining().getEarnedAmount()));
            dashboard.setTotalRepurchase(dashboard.getTotalRepurchase().add(board.getRepurchase().getTotalAmount()));
            dashboard.setTotalPotential(dashboard.getTotalPotential().add(board.getRepurchase().getPotentialAmount()));
            dashboard.setTotalSettlement(dashboard.getTotalSettlement().add(board.getSettlement().getNet()));
        }
        dashboard.setTherapistCount(massagists.size());
        ShopIncentiveTarget target = shopId == null ? null : context.targets.stream()
                .filter(t -> shopId.equals(t.getShopId()))
                .findFirst().orElse(null);
        if (target != null) {
            int metricType = normalizeMetricType(target.getMetricType());
            BigDecimal actual = targetActual(context, target);
            BigDecimal targetRevenue = target.getTargetRevenue() == null
                    ? BigDecimal.ZERO : target.getTargetRevenue();
            BigDecimal rate = target.getCommissionRate() == null
                    ? BigDecimal.ZERO : target.getCommissionRate();
            dashboard.setMetricType(metricType);
            dashboard.setTargetRevenue(targetRevenue);
            dashboard.setActualRevenue(context.revenueByShop.getOrDefault(shopId, BigDecimal.ZERO));
            dashboard.setRepeatAmount(metricType == ShopIncentiveTarget.METRIC_REPEAT
                    ? actual : context.repeatByShop.get(shopId));
            dashboard.setAchievementRate(targetRevenue.compareTo(BigDecimal.ZERO) > 0
                    ? IncentiveMath.percent(actual, targetRevenue) : BigDecimal.ZERO);
            dashboard.setManagerAmount(target.getManagerMassagistId() == null
                    ? BigDecimal.ZERO
                    : incentiveCalculator.managerReward(true, actual, targetRevenue, rate));
            dashboard.setManagerName(target.getManagerMassagistId() == null
                    ? null : context.massagistNames.get(target.getManagerMassagistId()));
        } else if (shopId == null) {
            BigDecimal managerAmount = BigDecimal.ZERO;
            for (Massagist massagist : massagists) {
                managerAmount = managerAmount.add(managerRewardFor(context, massagist).getTotalAmount());
            }
            dashboard.setManagerAmount(managerAmount);
            dashboard.setActualRevenue(context.revenueByShop.values().stream()
                    .reduce(BigDecimal.ZERO, BigDecimal::add));
            // 全部门店总览没有单一门店目标，repeatByShop 只含复购目标门店，不能当汇总值展示。
        }
        dashboard.setShopTargets(shopTargetProgress(context));

        dashboard.getTherapists().sort(Comparator
                .comparing((IncentiveBoard b) -> b.getSettlement().getSubtotal())
                .reversed()
                .thenComparing(IncentiveBoard::getMassagistId));
        addConfigWarnings(dashboard.getWarnings(), context);
        addRepurchaseWarnings(dashboard.getWarnings(), dashboard.getTherapists());

        dashboard.setTherapistCount(dashboard.getTherapists().size());
        return dashboard;
    }

    /**
     * 按门店与在职状态筛选疗愈师。status 为 null 表示不限状态。
     */
    private List<Massagist> listMassagists(Long shopId, Integer status) {
        LambdaQueryWrapper<Massagist> lqw = new LambdaQueryWrapper<>();
        if (shopId != null) {
            lqw.eq(Massagist::getShopId, shopId);
        }
        if (status != null) {
            lqw.eq(Massagist::getStatus, status);
        }
        return massagistService.list(lqw);
    }

    /**
     * null 默认按在职（1）处理；-1 表示全部状态。
     */
    private Integer normalizeStatus(Integer status) {
        if (status == null) {
            return 1;
        }
        if (status < -1 || status > 2) {
            throw new BusinessException("合作状态不正确");
        }
        return status == -1 ? null : status;
    }

    /** 当月有服务分钟、有薪资小计或有调整（含负数）才算“有数据”，与结算单生成口径一致。 */
    private boolean hasMonthData(IncentiveBoard board) {
        return signum(board.getBase().getMinutes()) != 0
                || signum(board.getSettlement().getSubtotal()) != 0
                || signum(board.getSettlement().getAdjustment()) != 0;
    }

    private int signum(BigDecimal value) {
        return value == null ? 0 : value.signum();
    }

    public IncentiveBoard currentTherapistBoard(String month) {
        Long massagistId = accessService.currentMassagistId();
        return boardForMassagist(massagistId, month, null, false);
    }

    /**
     * 月度结算快照取数：全部门店、全部合作状态的疗愈师，口径与经营看板一致。
     * 不做门店范围过滤——调用方（财务生成 / 定时任务）必须自行校验权限。
     */
    public List<IncentiveBoard> settlementBoards(String month) {
        String selected = IncentiveMath.normalizeMonth(month);
        requireNotFuture(selected);
        List<Massagist> massagists = massagistService.list();
        if (massagists.isEmpty()) {
            return new ArrayList<>();
        }
        BoardContext context = loadContext(selected, LocalDate.now(), massagists, null);
        List<IncentiveBoard> boards = new ArrayList<>();
        for (Massagist massagist : massagists) {
            boards.add(buildBoard(context, massagist, false));
        }
        return boards;
    }

    public List<IncentiveShopOption> shopOptions() {
        List<Long> ids = accessService.authorizedShopIds();
        List<Shop> shops;
        if (ids == null) {
            shops = shopService.list();
        } else if (ids.isEmpty()) {
            shops = new ArrayList<>();
        } else {
            shops = shopService.listByIds(ids);
        }
        List<IncentiveShopOption> result = new ArrayList<>();
        for (Shop shop : shops) {
            result.add(new IncentiveShopOption(shop.getId(), shop.getName()));
        }
        result.sort(Comparator.comparing(IncentiveShopOption::getId,
                Comparator.nullsLast(Comparator.naturalOrder())));
        return result;
    }

    public List<IncentiveMassagistOption> massagistOptions(Long requestedShopId) {
        Long shopId = accessService.resolveShopId(requestedShopId);
        List<Massagist> massagists = shopId == null
                ? massagistService.list()
                : massagistService.listByShopId(shopId, null);
        Map<Long, Shop> shops = shopsOf(massagists);
        List<IncentiveMassagistOption> result = new ArrayList<>();
        for (Massagist massagist : massagists) {
            IncentiveMassagistOption option = new IncentiveMassagistOption();
            option.setId(massagist.getId());
            option.setName(massagist.getName());
            option.setShopId(massagist.getShopId());
            Shop shop = massagist.getShopId() == null ? null : shops.get(massagist.getShopId());
            option.setShopName(shop == null ? null : shop.getName());
            option.setCooperationStatus(cooperationStatus(massagist));
            result.add(option);
        }
        result.sort(Comparator.comparing(IncentiveMassagistOption::getShopId,
                        Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(IncentiveMassagistOption::getName,
                        Comparator.nullsLast(Comparator.naturalOrder())));
        return result;
    }

    public IncentiveConfigBundle config(String month) {
        String selected = IncentiveMath.normalizeMonth(month);
        return configService.bundleForMonth(selected);
    }

    public IncentiveBoard adminBoard(Long massagistId, String month, Long requestedShopId) {
        if (massagistId == null) {
            throw new BusinessException("疗愈师不能为空");
        }
        Long shopId = requestedShopId == null ? null : accessService.resolveShopId(requestedShopId);
        return boardForMassagist(massagistId, month, shopId, true);
    }

    private IncentiveBoard boardForMassagist(Long massagistId,
                                             String month,
                                             Long shopId,
                                             boolean requireAccess) {
        String selected = IncentiveMath.normalizeMonth(month);
        requireNotFuture(selected);
        // 本人视图（requireAccess=false）不做门店校验：massagistId 来自登录态，
        // 与账号授权门店（ums_admin.shop_id/shop_id_arr）是两套配置，一旦不一致，
        // getById 会被行级校验拒绝，页面只显示「无权访问该门店的数据」。
        Massagist massagist = requireAccess
                ? massagistService.getById(massagistId)
                : massagistService.getByIdAcrossShops(massagistId);
        if (massagist == null) {
            throw new BusinessException("疗愈师档案不存在");
        }
        if (requireAccess) {
            if (shopId != null) {
                accessService.requireShopAccess(shopId);
            } else {
                accessService.requireShopAccess(massagist.getShopId());
                // 非全局角色在未指定门店时，仍只按该疗愈师所属门店取数，避免跨店明细泄露。
                if (!accessService.isGlobal()) {
                    shopId = massagist.getShopId();
                }
            }
        }
        List<Long> scopeShopIds = shopId == null ? null : Collections.singletonList(shopId);
        List<Massagist> massagists = Collections.singletonList(massagist);
        BoardContext context = loadContext(selected, LocalDate.now(), massagists, scopeShopIds);
        IncentiveBoard board = buildBoard(context, massagist, true);
        addConfigWarnings(board.getWarnings(), context);
        return board;
    }

    public List<TrainingRecordView> trainingRecords(String month, Long requestedShopId, Integer status) {
        String selected = IncentiveMath.normalizeMonth(month);
        requireNotFuture(selected);
        Long shopId = accessService.resolveShopId(requestedShopId);
        if (shopId != null) {
            accessService.requireShopAccess(shopId);
        }
        // 默认只看合作中疗愈师，结束/暂停合作需显式筛选。
        List<Massagist> massagists = listMassagists(shopId, normalizeStatus(status));
        IncentiveConfigBundle bundle = configService.bundleForMonth(selected);
        List<MassagistTrainingCert> certs = massagists.isEmpty() ? new ArrayList<>()
                : certMapper.selectList(new LambdaQueryWrapper<MassagistTrainingCert>()
                .in(MassagistTrainingCert::getMassagistId,
                        massagists.stream().map(Massagist::getId).collect(Collectors.toList())));
        List<Long> ids = massagists.stream().map(Massagist::getId).collect(Collectors.toList());
        List<MassagistTrainingAssessment> assessments = ids.isEmpty() ? new ArrayList<>()
                : assessmentMapper.selectList(new LambdaQueryWrapper<MassagistTrainingAssessment>()
                .in(MassagistTrainingAssessment::getMassagistId, ids)
                .eq(MassagistTrainingAssessment::getVoided, 0));
        List<TrainingRecordView> result = trainingViews(massagists, bundle, certs, assessments);
        result.sort(Comparator.comparing(TrainingRecordView::getShopName,
                        Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(TrainingRecordView::getMassagistName,
                        Comparator.nullsLast(Comparator.naturalOrder())));
        return result;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> trainingRecordsPage(String month, Long requestedShopId,
                                                   Integer status, int page, int size, String keyword) {
        if (page < 1 || page > 100000 || size < 1 || size > 100) {
            throw new BusinessException("分页参数不正确");
        }
        Integer selectedStatus = normalizeStatus(status);
        String name = keyword == null ? null : keyword.trim();
        if (name != null && name.length() > 100) {
            throw new BusinessException("姓名查询不能超过100个字符");
        }
        String selected = IncentiveMath.normalizeMonth(month);
        requireNotFuture(selected);
        Long shopId = accessService.resolveShopId(requestedShopId);
        if (shopId != null) accessService.requireShopAccess(shopId);
        List<Long> scopeShopIds = shopId == null ? accessService.authorizedShopIds()
                : Collections.singletonList(shopId);
        IncentiveConfigBundle bundle = configService.bundleForMonth(selected);
        LocalDate asOf = LocalDate.now();
        LocalDate cutoff = IncentiveMath.cutoff(selected, asOf);
        boolean noScope = scopeShopIds != null && scopeShopIds.isEmpty();
        long total = noScope ? 0 : trainingPageMapper.countPeople(shopId, selectedStatus, name);
        long offset = (long) (page - 1) * size;
        List<Massagist> massagists = offset >= total ? new ArrayList<>()
                : trainingPageMapper.selectPeople(shopId, selectedStatus, name, (int) offset, size);
        List<TrainingRecordView> rows = new ArrayList<>();
        if (!massagists.isEmpty()) {
            List<Long> ids = massagists.stream().map(Massagist::getId).collect(Collectors.toList());
            List<MassagistTrainingCert> certs = certMapper.selectList(
                    new LambdaQueryWrapper<MassagistTrainingCert>()
                            .in(MassagistTrainingCert::getMassagistId, ids));
            List<MassagistTrainingAssessment> assessments = assessmentMapper.selectList(
                    new LambdaQueryWrapper<MassagistTrainingAssessment>()
                            .in(MassagistTrainingAssessment::getMassagistId, ids)
                            .eq(MassagistTrainingAssessment::getVoided, 0));
            rows = trainingViews(massagists, bundle, certs, assessments);
            // 仅构建培训进度所需上下文，不能调用包含薪资/复购/全店收入的 loadContext。
            BoardContext context = new BoardContext();
            context.month = selected;
            context.asOf = asOf;
            context.bundle = bundle;
            for (MassagistTrainingCert cert : certs) {
                context.certsByKey.put(cert.getMassagistId() + "|" + cert.getProjectKey(), cert);
            }
            LocalDate start = certs.stream().map(MassagistTrainingCert::getPassedAt)
                    .filter(d -> d != null).min(LocalDate::compareTo)
                    .map(d -> d.plusDays(1)).orElse(null);
            if (start != null && !start.isAfter(cutoff)) {
                for (ServiceDetailRow row : queryMapper.selectServiceDetailsForMassagists(
                        scopeShopIds, ids, start.atStartOfDay(), cutoff.plusDays(1).atStartOfDay())) {
                    if (row.getServiceDate() == null) continue;
                    TrainingOrder order = new TrainingOrder();
                    order.setOrderId(row.getOrderId());
                    order.setServiceDate(row.getServiceDate());
                    order.setMassagistId(row.getMassagistId());
                    order.setShopId(row.getShopId());
                    order.setProjectId(row.getProjectId());
                    order.setDuration(row.getDuration());
                    order.setProjectTitle(row.getProjectTitle());
                    order.setParts(row.getParts());
                    context.trainingOrdersByMassagist
                            .computeIfAbsent(row.getMassagistId(), k -> new ArrayList<>()).add(order);
                }
            }
            for (int i = 0; i < massagists.size(); i++) {
                rows.get(i).setProgress(trainingSection(context, massagists.get(i)).getProjects());
            }
        }
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("list", rows);
        response.put("total", total);
        response.put("pageNum", page);
        response.put("pageSize", size);
        response.put("month", selected);
        response.put("cutoff", cutoff);
        response.put("shopId", shopId);
        response.put("trainingProjects", bundle.getTrainingProjects());
        response.put("teamCertEnabled", teamCertProperties.enabled());
        return response;
    }

    public List<IncentiveMassagistOption> trainerOptions() {
        return queryService.trainerOptions();
    }

    private List<TrainingRecordView> trainingViews(List<Massagist> massagists,
                                                   IncentiveConfigBundle bundle,
                                                   List<MassagistTrainingCert> certs,
                                                   List<MassagistTrainingAssessment> assessments) {
        Map<Long, Shop> shops = shopsOf(massagists);
        Map<String, MassagistTrainingCert> certByKey = new HashMap<>();
        for (MassagistTrainingCert cert : certs) {
            certByKey.put(cert.getMassagistId() + "|" + cert.getProjectKey(), cert);
        }
        Map<String, List<MassagistTrainingAssessment>> votesByKey = new HashMap<>();
        for (MassagistTrainingAssessment row : assessments) {
            votesByKey.computeIfAbsent(row.getMassagistId() + "|" + row.getProjectKey(),
                    k -> new ArrayList<>()).add(row);
        }

        List<TrainingRecordView> result = new ArrayList<>();
        for (Massagist massagist : massagists) {
            TrainingRecordView view = new TrainingRecordView();
            view.setMassagistId(massagist.getId());
            view.setMassagistName(massagist.getName());
            view.setShopId(massagist.getShopId());
            Shop shop = massagist.getShopId() == null ? null : shops.get(massagist.getShopId());
            view.setShopName(shop == null ? null : shop.getName());
            view.setCooperationStatus(cooperationStatus(massagist));
            view.setEntryDay(massagist.getEntryDay());
            int certified = 0;
            for (TrainingProjectConfig project : bundle.getTrainingProjects()) {
                String key = massagist.getId() + "|" + project.getProjectKey();
                TrainingRecordView.CertItem item = new TrainingRecordView.CertItem();
                item.setProjectKey(project.getProjectKey());
                item.setProjectGroup(project.getProjectGroup());
                item.setProjectName(project.getProjectName());
                item.setProjectId(project.getProjectId());
                item.setDurationMinutes(project.getDurationMinutes());
                List<MassagistTrainingAssessment> votes = votesByKey.get(key);
                if (votes != null) {
                    int pass = 0;
                    int fail = 0;
                    LocalDate last = null;
                    for (MassagistTrainingAssessment vote : votes) {
                        if (Integer.valueOf(1).equals(vote.getResult())) {
                            pass++;
                        } else {
                            fail++;
                        }
                        if (vote.getAssessDate() != null
                                && (last == null || vote.getAssessDate().isAfter(last))) {
                            last = vote.getAssessDate();
                        }
                    }
                    item.setPassCount(pass);
                    item.setFailCount(fail);
                    item.setAttemptCount(pass + fail);
                    item.setLastAssessDate(last);
                }
                MassagistTrainingCert cert = certByKey.get(key);
                if (cert != null) {
                    certified++;
                    item.setCertId(cert.getId());
                    item.setPassedAt(cert.getPassedAt());
                    item.setCertifierName(cert.getCertifierName());
                    item.setRemark(cert.getRemark());
                    item.setCertSource(cert.getSource() == null ? "LEGACY" : cert.getSource());
                    item.setCertifiedAt(cert.getCertifiedAt());
                    item.setTeamSize(cert.getTeamSize() == null ? 0 : cert.getTeamSize());
                    item.setPaidMonth(cert.getPaidMonth());
                    item.setPaidAmount(cert.getPaidAmount());
                }
                view.getCerts().add(item);
            }
            view.setCertifiedCount(certified);
            result.add(view);
        }
        return result;
    }

    @Transactional(rollbackFor = Exception.class)
    public MassagistTrainingCert saveCert(TrainingCertSaveRequest request) {
        if (teamCertProperties.enabled()) {
            accessService.requireSuperAdmin();
            if (request == null || request.getRemark() == null
                    || request.getRemark().trim().isEmpty()) {
                throw new BusinessException("人工特批必须填写原因");
            }
            return saveCertInternal(request, true);
        }
        accessService.requireGlobal();
        return saveCertInternal(request, false);
    }

    private MassagistTrainingCert saveCertInternal(TrainingCertSaveRequest request, boolean manual) {
        if (request == null || request.getMassagistId() == null
                || request.getProjectKey() == null || request.getProjectKey().trim().isEmpty()
                || request.getPassedAt() == null) {
            throw new BusinessException("疗愈师、培训项目和认证日不能为空");
        }
        if (request.getPassedAt().isAfter(LocalDate.now())) {
            throw new BusinessException("认证日不能晚于今天");
        }
        Massagist massagist = massagistService.getById(request.getMassagistId());
        if (massagist == null) {
            throw new BusinessException("疗愈师档案不存在");
        }
        String projectKey = request.getProjectKey().trim();
        IncentiveConfigBundle bundle = configService.bundleForMonth(IncentiveMath.currentMonth());
        TrainingProjectConfig project = bundle.getTrainingProjects().stream()
                .filter(p -> projectKey.equals(p.getProjectKey()))
                .findFirst().orElse(null);
        if (project == null) {
            throw new BusinessException("培训项目不存在：" + projectKey);
        }

        MassagistTrainingCert existing = certMapper.selectOne(new LambdaQueryWrapper<MassagistTrainingCert>()
                .eq(MassagistTrainingCert::getMassagistId, massagist.getId())
                .eq(MassagistTrainingCert::getProjectKey, projectKey)
                .last("LIMIT 1"));
        UmsAdmin operator = accessService.currentAdmin();
        MassagistTrainingCertLog log = new MassagistTrainingCertLog();
        log.setMassagistId(massagist.getId());
        log.setShopId(massagist.getShopId());
        log.setProjectKey(projectKey);
        log.setOperatorId(operator.getId());
        log.setOperatorName(accessService.currentOperatorName());
        log.setRemark(request.getRemark());

        if (existing == null) {
            MassagistTrainingCert cert = new MassagistTrainingCert();
            cert.setMassagistId(massagist.getId());
            cert.setShopId(massagist.getShopId());
            cert.setProjectKey(projectKey);
            cert.setPassedAt(request.getPassedAt());
            cert.setCertifierId(operator.getId());
            cert.setCertifierName(accessService.currentOperatorName());
            cert.setRemark(request.getRemark());
            cert.setSource(manual ? "MANUAL" : "LEGACY");
            cert.setCertifiedAt(LocalDateTime.now());
            cert.setTeamSize(0);
            certMapper.insert(cert);
            log.setCertId(cert.getId());
            log.setAction(manual ? "MANUAL_CERTIFY" : "CREATE");
            log.setNewPassedAt(cert.getPassedAt());
            certLogMapper.insert(log);
            return cert;
        }
        log.setCertId(existing.getId());
        log.setAction("UPDATE");
        log.setOldPassedAt(existing.getPassedAt());
        existing.setPassedAt(request.getPassedAt());
        existing.setRemark(request.getRemark());
        existing.setCertifierId(operator.getId());
        existing.setCertifierName(accessService.currentOperatorName());
        if (manual) {
            existing.setSource("MANUAL");
            existing.setCertifiedAt(LocalDateTime.now());
            existing.setTeamSize(0);
        }
        certMapper.updateById(existing);
        log.setNewPassedAt(existing.getPassedAt());
        certLogMapper.insert(log);
        return existing;
    }

    @Transactional(rollbackFor = Exception.class)
    public void deleteCert(Long certId) {
        deleteCert(certId, null);
    }

    @Transactional(rollbackFor = Exception.class)
    public void deleteCert(Long certId, String reason) {
        if (teamCertProperties.enabled()) {
            accessService.requireSuperAdmin();
            certificationService.revoke(certId, reason);
            return;
        }
        accessService.requireGlobal();
        MassagistTrainingCert cert = certMapper.selectById(certId);
        if (cert == null) {
            throw new BusinessException("认证记录不存在");
        }
        if (cert.getPaidMonth() != null && !cert.getPaidMonth().trim().isEmpty()) {
            throw new BusinessException("该认证已于 " + cert.getPaidMonth()
                    + " 计入，删除会造成重复奖励；如确需删除，请先清除已计入标记");
        }
        MassagistTrainingCertLog log = new MassagistTrainingCertLog();
        log.setCertId(cert.getId());
        log.setMassagistId(cert.getMassagistId());
        log.setShopId(cert.getShopId());
        log.setProjectKey(cert.getProjectKey());
        log.setAction("DELETE");
        log.setOldPassedAt(cert.getPassedAt());
        log.setOperatorId(accessService.currentAdmin().getId());
        log.setOperatorName(accessService.currentOperatorName());
        certLogMapper.insert(log);
        certMapper.deleteById(certId);
    }

    @Transactional(rollbackFor = Exception.class)
    public MassagistTrainingCert manualCert(TrainingManualCertRequest request) {
        if (!teamCertProperties.enabled()) {
            throw new BusinessException("内训认证功能尚未开启");
        }
        accessService.requireSuperAdmin();
        if (request == null || request.getMassagistId() == null
                || request.getProjectKey() == null || request.getProjectKey().trim().isEmpty()
                || request.getPassedAt() == null) {
            throw new BusinessException("疗愈师、项目和通过日期不能为空");
        }
        Massagist massagist = massagistService.getById(request.getMassagistId());
        if (massagist == null) {
            throw new BusinessException("疗愈师档案不存在");
        }
        String projectKey = request.getProjectKey().trim();
        TrainingProjectConfig project = configService.bundleForMonth(IncentiveMath.currentMonth())
                .getTrainingProjects().stream()
                .filter(p -> projectKey.equals(p.getProjectKey()))
                .findFirst().orElse(null);
        if (project == null) {
            throw new BusinessException("培训项目不存在");
        }
        return certificationService.manualCert(massagist, project, request.getPassedAt(),
                request.getReason());
    }

    public void revokeCert(Long certId, String reason) {
        if (!teamCertProperties.enabled()) {
            throw new BusinessException("内训认证功能尚未开启");
        }
        certificationService.revoke(certId, reason);
    }

    public Map<String, Object> assessmentRecords(String month, Long shopId, Long trainerId,
                                                 Long massagistId, String projectKey,
                                                 Integer result, Integer voided, int page, int size) {
        return queryService.managementRecords(month, shopId, trainerId, massagistId,
                projectKey, result, voided, page, size);
    }

    public TrainingAssessmentSummary assessmentSummary(String month, Long shopId) {
        return queryService.summary(month, shopId);
    }

    public TrainingAssessmentDetail assessmentDetail(Long massagistId, String projectKey) {
        return queryService.detail(massagistId, projectKey);
    }

    public void voidAssessment(Long id, String reason) {
        if (!teamCertProperties.enabled()) {
            throw new BusinessException("内训认证功能尚未开启");
        }
        certificationService.voidAssessment(id, reason);
    }

    public String exportAssessments(String month, Long shopId, Long trainerId,
                                    Long massagistId, String projectKey, Integer result,
                                    Integer voided) {
        return queryService.exportAssessments(month, shopId, trainerId, massagistId,
                projectKey, result, voided);
    }

    public String exportCertifications(String month, Long shopId) {
        return queryService.exportCertifications(month, shopId);
    }

    public List<ShopTargetView> targets(String month, Long requestedShopId) {
        String selected = IncentiveMath.normalizeMonth(month);
        Long shopId = accessService.resolveShopId(requestedShopId);
        if (shopId != null) {
            accessService.requireShopAccess(shopId);
        }
        List<Long> scopeShopIds = shopId != null
                ? Collections.singletonList(shopId) : accessService.authorizedShopIds();
        List<ShopIncentiveTarget> list = effectiveTargets(selected, scopeShopIds);
        Map<Long, Shop> shops = shopsByIds(list.stream()
                .map(ShopIncentiveTarget::getShopId).collect(Collectors.toList()));
        Map<Long, Massagist> managers = massagistsByIds(list.stream()
                .map(ShopIncentiveTarget::getManagerMassagistId).collect(Collectors.toList()));
        List<ShopTargetView> result = new ArrayList<>();
        for (ShopIncentiveTarget target : list) {
            ShopTargetView view = new ShopTargetView();
            view.setId(target.getId());
            view.setShopId(target.getShopId());
            Shop shop = shops.get(target.getShopId());
            view.setShopName(shop == null ? null : shop.getName());
            view.setMonthCode(target.getMonthCode());
            view.setInherited(!selected.equals(target.getMonthCode()));
            view.setMetricType(normalizeMetricType(target.getMetricType()));
            view.setTargetRevenue(target.getTargetRevenue());
            view.setCommissionRate(target.getCommissionRate());
            view.setManagerMassagistId(target.getManagerMassagistId());
            Massagist manager = managers.get(target.getManagerMassagistId());
            view.setManagerName(manager == null ? null : manager.getName());
            view.setRemark(target.getRemark());
            result.add(view);
        }
        return result;
    }

    @Transactional(rollbackFor = Exception.class)
    public ShopIncentiveTarget saveTarget(ShopTargetSaveRequest request) {
        accessService.requireGlobal();
        if (request == null || request.getShopId() == null) {
            throw new BusinessException("门店不能为空");
        }
        IncentiveMath.requireMonth(request.getMonthCode());
        String month = IncentiveMath.normalizeMonth(request.getMonthCode());
        if (shopService.getById(request.getShopId()) == null) {
            throw new BusinessException("门店不存在");
        }
        int metricType = normalizeMetricType(request.getMetricType());
        if (request.getTargetRevenue() == null
                || request.getTargetRevenue().compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(metricTypeLabel(metricType) + "不能为负");
        }
        if (request.getCommissionRate() == null
                || request.getCommissionRate().compareTo(BigDecimal.ZERO) < 0
                || request.getCommissionRate().compareTo(new BigDecimal("100")) > 0) {
            throw new BusinessException("奖励比例必须在 0–100 之间");
        }
        if (request.getManagerMassagistId() != null
                && massagistService.getById(request.getManagerMassagistId()) == null) {
            throw new BusinessException("店长对应的疗愈师档案不存在");
        }
        String monthCode = month;
        ShopIncentiveTarget existing = targetMapper.selectOne(new LambdaQueryWrapper<ShopIncentiveTarget>()
                .eq(ShopIncentiveTarget::getShopId, request.getShopId())
                .eq(ShopIncentiveTarget::getMonthCode, monthCode)
                .last("LIMIT 1"));
        if (existing == null) {
            existing = new ShopIncentiveTarget();
            existing.setShopId(request.getShopId());
            existing.setMonthCode(monthCode);
            existing.setMetricType(metricType);
            existing.setCreateUserId(accessService.currentAdmin().getId());
            existing.setConfigId(configService.bundleForMonth(monthCode).getConfig().getId());
            existing.setTargetRevenue(request.getTargetRevenue());
            existing.setCommissionRate(request.getCommissionRate());
            existing.setManagerMassagistId(request.getManagerMassagistId());
            existing.setRemark(request.getRemark());
            targetMapper.insert(existing);
        } else {
            existing.setMetricType(metricType);
            existing.setTargetRevenue(request.getTargetRevenue());
            existing.setCommissionRate(request.getCommissionRate());
            existing.setManagerMassagistId(request.getManagerMassagistId());
            existing.setRemark(request.getRemark());
            targetMapper.updateById(existing);
        }
        return existing;
    }

    public String exportCsv(String month, Long shopId) {
        return exportCsv(month, shopId, 1);
    }

    @Transactional(readOnly = true)
    public String exportCsv(String month, Long shopId, Integer status) {
        accessService.requireGlobal();
        // 只装配一次完整筛选结果，不通过列表页循环重算，也不截断 500 行。
        IncentiveDashboard dashboard = fullDashboard(month, shopId, status);
        StringBuilder csv = new StringBuilder();
        csv.append('\ufeff');
        csv.append("数据月份,").append(csv(dashboard.getMonth()))
                .append(",数据截止,").append(csv(String.valueOf(dashboard.getCutoff())))
                .append('\n');
        csv.append("门店,疗愈师,合作状态,加入天数,折算时长(分钟),基础服务费单价(元/分钟),基础服务费,店长奖励,")
                .append("认证通过部位,培训奖励,复购激励,复购潜力,老客60天留存率(%),可观察老客到店人次,")
                .append("新客30天复购率(%),新客人数,新客10天复购(单),")
                .append("其他调整,调整明细,激励小计(调整前),调整后合计,税前预估,个税预估,结算预估\n");
        for (IncentiveBoard board : dashboard.getTherapists()) {
            csv.append(csv(board.getShopName())).append(',')
                    .append(csv(board.getMassagistName())).append(',')
                    .append(csv(board.getCooperationStatus())).append(',')
                    .append(board.getJoinDays() == null ? "" : board.getJoinDays()).append(',')
                    .append(board.getBase().getMinutes()).append(',')
                    .append(board.getBase().getCoefficient()).append(',')
                    .append(board.getBase().getAmount()).append(',')
                    .append(board.getManager().getTotalAmount()).append(',')
                    .append(csv(certifiedParts(board))).append(',')
                    .append(board.getTraining().getEarnedAmount()).append(',')
                    .append(board.getRepurchase().getTotalAmount()).append(',')
                    .append(board.getRepurchase().getPotentialAmount()).append(',')
                    .append(rateCell(board.getRepurchase().getRetentionRate(),
                            board.getRepurchase().getRetentionSample())).append(',')
                    .append(board.getRepurchase().getRetentionSample() == null
                            ? "" : board.getRepurchase().getRetentionSample()).append(',')
                    .append(rateCell(board.getRepurchase().getConversionRate(),
                            board.getRepurchase().getNewCustomerCount())).append(',')
                    .append(board.getRepurchase().getNewCustomerCount() == null
                            ? "" : board.getRepurchase().getNewCustomerCount()).append(',')
                    .append(board.getRepurchase().getTenDayHeadCount() == null
                            ? "" : board.getRepurchase().getTenDayHeadCount()).append(',')
                    .append(board.getSettlement().getAdjustment()).append(',')
                    .append(csv(adjustmentDetailText(board))).append(',')
                    .append(board.getSettlement().getSubtotal()).append(',')
                    .append(board.getSettlement().getGross()).append(',')
                    .append(board.getSettlement().getPreTax()).append(',')
                    .append(board.getSettlement().getTax()).append(',')
                    .append(board.getSettlement().getNet()).append('\n');
        }
        return csv.toString();
    }

    private BoardContext loadContext(String month,
                                     LocalDate asOf,
                                     List<Massagist> massagists,
                                     List<Long> scopeShopIds) {
        BoardContext context = new BoardContext();
        context.month = month;
        context.asOf = asOf;
        context.cutoff = IncentiveMath.cutoff(month, asOf);
        context.tenDayThrough = context.cutoff;
        context.scopeShopIds = scopeShopIds;
        context.scopeShopId = scopeShopIds != null && scopeShopIds.size() == 1
                ? scopeShopIds.get(0) : null;
        context.bundle = configService.bundleForMonth(month);
        context.massagistNames = massagists.stream()
                .filter(m -> m.getId() != null && m.getName() != null)
                .collect(Collectors.toMap(Massagist::getId, Massagist::getName, (a, b) -> a));
        context.shopNames = new HashMap<>();
        for (Shop shop : shopsOf(massagists).values()) {
            if (shop.getId() != null && shop.getName() != null) {
                context.shopNames.put(shop.getId(), shop.getName());
            }
        }
        context.massagists = massagists;
        if (massagists.isEmpty()) {
            return context;
        }

        List<Long> massagistIds = massagists.stream().map(Massagist::getId).collect(Collectors.toList());
        Long filterMassagistId = massagists.size() == 1 ? massagists.get(0).getId() : null;
        LocalDate monthStart = IncentiveMath.monthStart(month);
        boolean windowOpen = !context.cutoff.isBefore(monthStart);
        boolean noShop = scopeShopIds != null && scopeShopIds.isEmpty();

        if (windowOpen && !noShop) {
            LambdaQueryWrapper<Adjust> adjustQuery = new LambdaQueryWrapper<Adjust>()
                    .eq(Adjust::getStatus, AdjustStatus.DOING.getValue())
                    .in(Adjust::getMassagistId, massagistIds)
                    .between(Adjust::getAdjustDate, monthStart, context.cutoff);
            if (scopeShopIds != null) {
                adjustQuery.in(Adjust::getShopId, scopeShopIds);
            }
            for (Adjust adjust : adjustService.list(adjustQuery)) {
                int signed = adjust.getDuration() == null ? 0 : adjust.getDuration();
                if (adjust.getType() != null && adjust.getType() == 0) {
                    signed = -signed;
                }
                context.adjustmentsByMassagist.merge(adjust.getMassagistId(), BigDecimal.valueOf(signed), BigDecimal::add);
            }

            loadBaseMinutes(context, massagistIds, monthStart);
        }

        List<MassagistTrainingCert> certs = certMapper.selectList(
                new LambdaQueryWrapper<MassagistTrainingCert>()
                        .in(MassagistTrainingCert::getMassagistId, massagistIds));
        for (MassagistTrainingCert cert : certs) {
            context.certsByKey.put(cert.getMassagistId() + "|" + cert.getProjectKey(), cert);
        }

        LocalDate trainingStart = certs.stream()
                .map(MassagistTrainingCert::getPassedAt)
                .filter(d -> d != null)
                .min(LocalDate::compareTo)
                .map(d -> d.plusDays(1))
                .orElse(null);
        if (trainingStart != null && !trainingStart.isAfter(context.cutoff) && !noShop) {
            // 培训按“服务完成日”累计；支付在前、考核通过后才完成的订单也应计入。
            List<ServiceDetailRow> rows = queryMapper.selectServiceDetails(
                    scopeShopIds, filterMassagistId,
                    trainingStart.atStartOfDay(), context.cutoff.plusDays(1).atStartOfDay());
            for (ServiceDetailRow row : rows) {
                if (row.getServiceDate() == null) {
                    continue;
                }
                TrainingOrder order = new TrainingOrder();
                order.setOrderId(row.getOrderId());
                order.setServiceDate(row.getServiceDate());
                order.setMassagistId(row.getMassagistId());
                order.setShopId(row.getShopId());
                order.setProjectId(row.getProjectId());
                order.setDuration(row.getDuration());
                order.setProjectTitle(row.getProjectTitle());
                order.setParts(row.getParts());
                context.trainingOrdersByMassagist
                        .computeIfAbsent(row.getMassagistId(), k -> new ArrayList<>()).add(order);
            }
        }

        loadVisits(context, massagistIds, filterMassagistId, noShop);

        context.targets = noShop
                ? new ArrayList<>() : effectiveTargets(month, scopeShopIds);
        List<Long> missingShopIds = context.targets.stream()
                .map(ShopIncentiveTarget::getShopId)
                .filter(id -> id != null && !context.shopNames.containsKey(id))
                .collect(Collectors.toList());
        // 目标门店名称一次批量读取，避免门店越多查询越多。
        for (Shop shop : shopsByIds(missingShopIds).values()) {
            if (shop.getId() != null && shop.getName() != null) {
                context.shopNames.put(shop.getId(), shop.getName());
            }
        }
        // 店长可能不在当前合作状态/门店筛选的名单里，姓名要按目标引用的 id 单独补齐。
        List<Long> missingManagerIds = context.targets.stream()
                .map(ShopIncentiveTarget::getManagerMassagistId)
                .filter(id -> id != null && !context.massagistNames.containsKey(id))
                .distinct()
                .collect(Collectors.toList());
        for (Massagist manager : massagistsByIds(missingManagerIds).values()) {
            if (manager.getId() != null && manager.getName() != null) {
                context.massagistNames.put(manager.getId(), manager.getName());
            }
        }
        for (ShopIncentiveTarget target : context.targets) {
            if (target.getManagerMassagistId() != null) {
                context.targetsByManager
                        .computeIfAbsent(target.getManagerMassagistId(), k -> new ArrayList<>()).add(target);
            }
        }
        loadRevenue(context);
        loadRepeatAmounts(context);

        List<SalaryOtherAmount> otherAmounts = salaryOtherAmountService
                .findSalaryOtherAmountList(month, null);
        for (SalaryOtherAmount item : otherAmounts) {
            if (item.getMassagistId() == null || item.getAmount() == null
                    || !massagistIds.contains(item.getMassagistId())) {
                continue;
            }
            if (scopeShopIds != null && item.getShopId() > 0
                    && !scopeShopIds.contains(item.getShopId())) {
                continue;
            }
            BigDecimal signed = item.getType() != null && item.getType() == 0
                    ? item.getAmount().negate() : item.getAmount();
            context.otherAmounts.merge(item.getMassagistId(), signed, BigDecimal::add);
            context.otherAmountDetails
                    .computeIfAbsent(item.getMassagistId(), k -> new ArrayList<>()).add(item);
            if (item.getCreateUser() != null) {
                context.operatorNames.computeIfAbsent(item.getCreateUser(), id -> {
                    UmsAdmin admin = adminService.getItem(id);
                    if (admin == null) {
                        return null;
                    }
                    return StringUtils.hasText(admin.getNickName())
                            ? admin.getNickName().trim() : admin.getUsername();
                });
            }
        }

        String taxStart = taxStartMonth(month);
        List<SalaryRecord> priorRecords = salaryRecordService.list(new LambdaQueryWrapper<SalaryRecord>()
                .in(SalaryRecord::getMassagistId, massagistIds)
                .ge(SalaryRecord::getMonthCode, taxStart)
                .lt(SalaryRecord::getMonthCode, month));
        for (SalaryRecord record : priorRecords) {
            context.priorSalaryByMassagist
                    .computeIfAbsent(record.getMassagistId(), k -> new ArrayList<>()).add(record);
        }
        return context;
    }

    private void loadVisits(BoardContext context,
                            List<Long> massagistIds,
                            Long filterMassagistId,
                            boolean noShop) {
        if (noShop) {
            return;
        }
        IncentiveConfigBundle bundle = context.bundle;
        int retentionMonths = positive(bundle.getRule().getRetentionMonths(), 6);
        int retentionOffset = nonNegative(bundle.getRule().getRetentionEndOffset(), 2);
        YearMonth selected = IncentiveMath.parseMonth(context.month);
        LocalDate retentionStart = selected.minusMonths(retentionOffset + retentionMonths - 1L).atDay(1);
        // 历史月份统计到该月月末，当前月份统计到今天，避免用后续月份的数据回算历史看板。
        LocalDate cutoff = context.cutoff;
        // 10 天复购的第二次到店允许落在次月：历史月份补算到“月末 + 10 天”，当月不超过今天。
        int tenDayDays = positive(bundle.getRule().getTenDayDays(), 10);
        LocalDate tenDayEnd = selected.atEndOfMonth().plusDays(tenDayDays);
        context.tenDayThrough = tenDayEnd.isAfter(context.asOf) ? context.asOf : tenDayEnd;
        if (context.tenDayThrough.isBefore(cutoff)) {
            context.tenDayThrough = cutoff;
        }
        LocalDate visitEnd = (context.tenDayThrough.isAfter(cutoff) ? context.tenDayThrough : cutoff)
                .plusDays(1);
        if (retentionStart.isAfter(context.cutoff)) {
            return;
        }
        List<CustomerVisit> scoped = queryMapper.selectVisits(
                context.scopeShopIds, filterMassagistId,
                retentionStart.atStartOfDay(), visitEnd.atStartOfDay());
        Set<String> phones = new LinkedHashSet<>();
        for (CustomerVisit visit : scoped) {
            if (visit.getPhone() != null && !visit.getPhone().trim().isEmpty()) {
                phones.add(visit.getPhone().trim());
            }
        }
        if (phones.isEmpty()) {
            context.visits = new ArrayList<>();
            return;
        }
        List<String> phoneList = new ArrayList<>(phones);
        List<CustomerVisit> all = new ArrayList<>();
        int chunk = 500;
        for (int i = 0; i < phoneList.size(); i += chunk) {
            int end = Math.min(i + chunk, phoneList.size());
            all.addAll(queryMapper.selectVisitsByPhones(
                    phoneList.subList(i, end),
                    HISTORY_START.atStartOfDay(),
                    visitEnd.atStartOfDay()));
        }
        context.visits = all;
    }

    private void loadRevenue(BoardContext context) {
        Set<Long> shopIds = new LinkedHashSet<>();
        for (ShopIncentiveTarget target : context.targets) {
            if (target.getShopId() != null) {
                shopIds.add(target.getShopId());
            }
        }
        String end = context.cutoff.toString();
        String start = IncentiveMath.monthStart(context.month).toString();
        for (Long shopId : shopIds) {
            try {
                OperatingRevenueDto dto = new OperatingRevenueDto();
                dto.setShopId(shopId);
                dto.setStartPayTime(start);
                dto.setEndPayTime(end);
                JSONObject revenue = orderService.operatingRevenueTop(dto);
                BigDecimal actual = revenue == null ? BigDecimal.ZERO
                        : revenue.getBigDecimal("totalActualAmount");
                context.revenueByShop.put(shopId, actual == null ? BigDecimal.ZERO : actual);
            } catch (RuntimeException e) {
                context.revenueByShop.put(shopId, BigDecimal.ZERO);
                context.warnings.add("门店 " + shopId + " 实收款读取失败，店长奖励按 0 展示，请核对经营流水。");
            }
        }
    }

    /**
     * 复购目标的实际值：当月复购金额（按支付日落在当月统计窗口内的有效订单）。
     * 只有配置了复购目标的门店才查，业绩目标的门店不为它多付一次聚合开销。
     */
    private void loadRepeatAmounts(BoardContext context) {
        List<Long> shopIds = context.targets.stream()
                .filter(t -> t.getShopId() != null
                        && normalizeMetricType(t.getMetricType()) == ShopIncentiveTarget.METRIC_REPEAT)
                .map(ShopIncentiveTarget::getShopId)
                .distinct()
                .collect(Collectors.toList());
        if (shopIds.isEmpty()) {
            return;
        }
        try {
            List<ShopRepeatAmount> rows = queryMapper.selectShopRepeatAmounts(
                    shopIds, IncentiveMath.monthStart(context.month), context.cutoff);
            for (ShopRepeatAmount row : rows == null ? new ArrayList<ShopRepeatAmount>() : rows) {
                if (row == null || row.getShopId() == null) {
                    continue;
                }
                context.repeatByShop.merge(row.getShopId(),
                        row.getAmount() == null ? BigDecimal.ZERO : row.getAmount(), BigDecimal::add);
            }
            // 查询只返回有复购金额的门店，缺的门店补 0，前端不用再判空。
            for (Long shopId : shopIds) {
                context.repeatByShop.putIfAbsent(shopId, BigDecimal.ZERO);
            }
        } catch (RuntimeException e) {
            for (Long shopId : shopIds) {
                context.repeatByShop.put(shopId, BigDecimal.ZERO);
            }
            context.warnings.add("门店复购金额读取失败，复购目标的达成与店长奖励按 0 展示，请核对订单数据。");
        }
    }

    /**
     * 门店目标的实际值：业绩目标取整店实收，复购目标取当月复购金额。
     */
    private BigDecimal targetActual(BoardContext context, ShopIncentiveTarget target) {
        if (target == null || target.getShopId() == null) {
            return BigDecimal.ZERO;
        }
        return normalizeMetricType(target.getMetricType()) == ShopIncentiveTarget.METRIC_REPEAT
                ? context.repeatByShop.getOrDefault(target.getShopId(), BigDecimal.ZERO)
                : context.revenueByShop.getOrDefault(target.getShopId(), BigDecimal.ZERO);
    }

    /**
     * 逐店目标进度：目标、实际、还差多少、当前奖励与达成后可发奖励。
     * 奖励预演与店长奖励同一口径，未达成时当前奖励为 0。
     */
    private List<ShopTargetProgress> shopTargetProgress(BoardContext context) {
        List<ShopTargetProgress> rows = new ArrayList<>();
        for (ShopIncentiveTarget target : context.targets) {
            if (target == null || target.getShopId() == null) {
                continue;
            }
            int metricType = normalizeMetricType(target.getMetricType());
            BigDecimal actual = targetActual(context, target);
            BigDecimal targetRevenue = target.getTargetRevenue() == null
                    ? BigDecimal.ZERO : target.getTargetRevenue();
            BigDecimal rate = target.getCommissionRate() == null
                    ? BigDecimal.ZERO : target.getCommissionRate();
            ShopTargetProgress row = new ShopTargetProgress();
            row.setShopId(target.getShopId());
            row.setShopName(context.shopNames.get(target.getShopId()));
            row.setManagerMassagistId(target.getManagerMassagistId());
            row.setManagerName(target.getManagerMassagistId() == null
                    ? null : context.massagistNames.get(target.getManagerMassagistId()));
            row.setMetricType(metricType);
            row.setTargetMonth(target.getMonthCode());
            row.setTargetRevenue(IncentiveMath.money(targetRevenue));
            row.setActualRevenue(IncentiveMath.money(actual));
            row.setAchievementRate(targetRevenue.compareTo(BigDecimal.ZERO) > 0
                    ? IncentiveMath.percent(actual, targetRevenue)
                    : BigDecimal.ZERO.setScale(IncentiveMath.MONEY_SCALE));
            row.setGap(IncentiveMath.money(targetRevenue.subtract(actual).max(BigDecimal.ZERO)));
            row.setCommissionRate(rate);
            row.setAchieved(targetRevenue.compareTo(BigDecimal.ZERO) > 0
                    && actual.compareTo(targetRevenue) >= 0);
            row.setAmount(target.getManagerMassagistId() == null
                    ? BigDecimal.ZERO.setScale(IncentiveMath.MONEY_SCALE)
                    : incentiveCalculator.managerReward(true, actual, targetRevenue, rate));
            row.setPotentialAmount(target.getManagerMassagistId() == null
                    || targetRevenue.compareTo(BigDecimal.ZERO) <= 0
                    ? BigDecimal.ZERO.setScale(IncentiveMath.MONEY_SCALE)
                    : IncentiveMath.money(actual.multiply(rate)
                            .divide(IncentiveMath.HUNDRED, 8, IncentiveMath.MONEY_ROUNDING)));
            rows.add(row);
        }
        return rows;
    }

    private IncentiveBoard buildBoard(BoardContext context,
                                      Massagist massagist,
                                      boolean includeAchievements) {
        IncentiveBoard board = new IncentiveBoard();
        board.setMonth(context.month);
        board.setAsOf(context.asOf);
        board.setCutoff(context.cutoff);
        board.setCurrentMonth(context.month.equals(IncentiveMath.currentMonth()));
        board.setMassagistId(massagist.getId());
        board.setMassagistName(massagist.getName());
        board.setShopId(massagist.getShopId());
        board.setShopName(massagist.getShopId() == null ? null : context.shopNames.get(massagist.getShopId()));
        board.setCooperationStatus(cooperationStatus(massagist));

        LocalDate joinDate = massagist.getEntryDay();
        if (joinDate == null && includeAchievements) {
            joinDate = queryMapper.selectEarliestServiceDate(massagist.getId());
            if (joinDate != null) {
                board.getWarnings().add("加入日期未维护，累计成就从最早服务日 " + joinDate + " 起算。");
            }
        }
        board.setJoinDate(joinDate);
        board.setJoinDays(joinDate == null || joinDate.isAfter(context.cutoff)
                ? null : ChronoUnit.DAYS.between(joinDate, context.cutoff) + 1);
        if (includeAchievements) {
            board.setAchievements(achievements(context, massagist, joinDate, board.getWarnings()));
        } else {
            AchievementSummary summary = new AchievementSummary();
            summary.setJoinDate(joinDate);
            summary.setAsOf(context.cutoff);
            board.setAchievements(summary);
        }

        BaseIncentive base = baseIncentive(context, massagist);
        board.setBase(base);
        if (Boolean.TRUE.equals(base.getReceptionCapApplied())
                && base.getReceptionExcessMinutes() != null
                && base.getReceptionExcessMinutes().signum() > 0) {
            board.getWarnings().add("接待工时超过排班上限 " + plain(base.getReceptionCapMinutes())
                    + " 分钟，超出 " + plain(base.getReceptionExcessMinutes())
                    + " 分钟未计入基础服务费（接待不影响接待上限内的正常计提）。");
        }
        TrainingSection training = trainingSection(context, massagist);
        board.setTraining(training);
        RepurchaseMetrics repurchase = repurchaseCalculator.calculate(
                massagist.getId(), context.scopeShopId, context.visits, null,
                context.bundle.getRule(), context.month, context.cutoff, context.tenDayThrough);
        board.setRepurchase(repurchase);
        ManagerIncentive manager = managerRewardFor(context, massagist);
        board.setManager(manager);

        BigDecimal adjustment = context.otherAmounts.getOrDefault(massagist.getId(), BigDecimal.ZERO);
        List<SettlementAdjustment> adjustmentDetails = new ArrayList<>();
        for (SalaryOtherAmount item : context.otherAmountDetails
                .getOrDefault(massagist.getId(), new ArrayList<>())) {
            SettlementAdjustment detail = new SettlementAdjustment();
            detail.setId(item.getId());
            detail.setType(item.getType());
            detail.setAmount(item.getAmount());
            detail.setSignedAmount(item.getType() != null && item.getType() == 0
                    ? item.getAmount().negate() : item.getAmount());
            detail.setTitle(item.getTitle());
            detail.setContent(item.getContent());
            detail.setOperatorName(context.operatorNames.get(item.getCreateUser()));
            detail.setCreateTime(item.getCreateTime());
            adjustmentDetails.add(detail);
        }
        adjustmentDetails.sort(Comparator
                .comparing(SettlementAdjustment::getCreateTime,
                        Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(SettlementAdjustment::getId,
                        Comparator.nullsLast(Comparator.reverseOrder())));
        board.setAdjustments(adjustmentDetails);
        List<SalaryRecord> prior = context.priorSalaryByMassagist
                .getOrDefault(massagist.getId(), new ArrayList<>());
        BigDecimal priorAnnual = prior.stream()
                .map(r -> r.getPreTaxIncome() == null ? BigDecimal.ZERO : r.getPreTaxIncome())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal priorPaid = prior.stream()
                .map(r -> r.getPayableIncomeTax() == null ? BigDecimal.ZERO : r.getPayableIncomeTax())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        int continuousMonths = taxMonths(prior, context.month);
        SettlementResult settlement = settlementCalculator.calculate(
                base.getAmount(), manager.getTotalAmount(), training.getEarnedAmount(),
                repurchase.getTotalAmount(), adjustment, priorAnnual, priorPaid, continuousMonths);
        settlement.setTaxStartMonth(taxStartMonth(context.month));
        board.setSettlement(settlement);

        addRepurchaseBoardWarnings(board);
        if (includeAchievements && prior.isEmpty()) {
            board.getWarnings().add("未找到计税起算月 " + settlement.getTaxStartMonth()
                    + " 以来的历史结算记录，年度个税按本月单月起算，最终以财务结算为准。");
        }
        return board;
    }

    /**
     * 基础薪资口径有效订单：不要求客户手机号，只要订单已支付、明细服务完成即计入。
     * 接待工时按门店排班时长比例封顶，避免接待占用服务时间虚增工时。
     */
    private void loadBaseMinutes(BoardContext context, List<Long> massagistIds, LocalDate monthStart) {
        List<SalaryDetailRow> rows = queryMapper.selectSalaryDetails(
                context.scopeShopIds, null,
                monthStart.atStartOfDay(), context.cutoff.plusDays(1).atStartOfDay());
        if (rows == null) {
            rows = new ArrayList<>();
        }
        for (SalaryDetailRow row : rows) {
            context.salaryDetailsByMassagist
                    .computeIfAbsent(row.getMassagistId(), k -> new ArrayList<>()).add(row);
        }
        context.shopCapPercent = shopCapPercentMap();
        if (massagistSchedulesService == null || CollectionUtils.isEmpty(massagistIds)) {
            return;
        }
        // 一次查出全部疗愈师的排班分钟；没有订单的疗愈师也需要，用于展示本月在岗时长。
        Map<String, Integer> scheduleByKey = massagistSchedulesService.periodWorkMinutesByShop(
                monthStart.toString(), context.cutoff.toString(), massagistIds);
        if (scheduleByKey == null) {
            return;
        }
        for (Map.Entry<String, Integer> entry : scheduleByKey.entrySet()) {
            // key = yyyy-MM|massagistId|shopId
            if (entry.getKey() == null || entry.getValue() == null) {
                continue;
            }
            String[] parts = entry.getKey().split("\\|");
            if (parts.length != 3) {
                continue;
            }
            try {
                Long massagistId = Long.valueOf(parts[1]);
                Long shopId = Long.valueOf(parts[2]);
                context.scheduleMinutesByMassagist
                        .computeIfAbsent(massagistId, k -> new HashMap<>())
                        .merge(shopId, entry.getValue(), Integer::sum);
            } catch (NumberFormatException ignored) {
                // 非法 key 直接跳过，排班缺失时按不封顶处理
            }
        }
    }

    /** 门店接待工时上限百分比，未配置的门店使用默认 20%。 */
    private Map<Long, Integer> shopCapPercentMap() {
        Map<Long, Integer> result = new HashMap<>();
        if (shopService == null) {
            return result;
        }
        List<Shop> shops = shopService.list();
        if (CollectionUtils.isEmpty(shops)) {
            return result;
        }
        for (Shop shop : shops) {
            if (shop == null || shop.getId() == null) {
                continue;
            }
            result.put(shop.getId(), shop.getReceptionCapPercent() == null
                    ? BaseMinutesCalculator.DEFAULT_RECEPTION_CAP_PERCENT
                    : shop.getReceptionCapPercent());
        }
        return result;
    }

    private BaseIncentive baseIncentive(BoardContext context, Massagist massagist) {
        Map<Long, Integer> schedules = context.scheduleMinutesByMassagist
                .getOrDefault(massagist.getId(), new HashMap<>());
        BaseMinutes detail = BaseMinutesCalculator.calculate(
                context.salaryDetailsByMassagist.getOrDefault(massagist.getId(), new ArrayList<>()),
                schedules,
                context.shopCapPercent);
        BigDecimal adjustment = context.adjustmentsByMassagist
                .getOrDefault(massagist.getId(), BigDecimal.ZERO);
        BigDecimal minutes = IncentiveMath.nonNegative(detail.countedWeightedMinutes().add(adjustment));

        boolean newPartner = isNewPartner(massagist, context.month);
        BaseSalaryLadder ladder = BaseSalaryLadder.of(context.bundle.getRule().getCoefficients());
        BigDecimal unitPrice = ladder.unitPriceFor(minutes, newPartner,
                context.bundle.getRule().getNewCoefficient());
        BaseIncentive base = new BaseIncentive();
        base.setMinutes(IncentiveMath.money(minutes));
        base.setCoefficient(unitPrice);
        base.setAmount(ladder.amountFor(minutes, newPartner, context.bundle.getRule().getNewCoefficient()));
        base.setNewPartner(newPartner);
        base.setBands(ladder.getBands());
        base.setServiceMinutes(IncentiveMath.money(detail.getServiceMinutes()));
        base.setServiceWeightedMinutes(IncentiveMath.money(detail.getServiceWeightedMinutes()));
        base.setServiceOrderCount(detail.getServiceOrderCount());
        base.setReceptionMinutes(IncentiveMath.money(detail.getReceptionMinutes()));
        base.setReceptionCountedMinutes(IncentiveMath.money(detail.getReceptionCountedMinutes()));
        base.setReceptionExcessMinutes(IncentiveMath.money(detail.getReceptionExcessMinutes()));
        base.setReceptionCapMinutes(IncentiveMath.money(detail.getReceptionCapMinutes()));
        base.setReceptionCapApplied(detail.getReceptionCapApplied());
        base.setReceptionOrderCount(detail.getReceptionOrderCount());
        base.setAdjustMinutes(IncentiveMath.money(adjustment));
        int scheduleMinutes = 0;
        for (Integer value : schedules.values()) {
            if (value != null) {
                scheduleMinutes += value;
            }
        }
        base.setScheduleMinutes(BigDecimal.valueOf(scheduleMinutes));

        CoefficientBand current = ladder.currentBand(minutes);
        CoefficientBand next = ladder.nextBand(minutes);
        if (current != null) {
            base.setCurrentBandMinutes(current.getMinMinutes());
            base.setCurrentBandCoefficient(current.getCoefficient());
        }
        if (next != null) {
            base.setNextBandMinutes(next.getMinMinutes());
            base.setNextBandCoefficient(next.getCoefficient());
            BigDecimal needed = BigDecimal.valueOf(next.getMinMinutes()).subtract(minutes);
            base.setMinutesToNextBand(IncentiveMath.money(IncentiveMath.nonNegative(needed)));
            base.setNextBandHint(newPartner
                    ? "新人合作期按 " + priceText(unitPrice) + " 计算；累计 "
                    + base.getMinutesToNextBand().stripTrailingZeros().toPlainString()
                    + " 分钟可进入下一档（" + priceText(next.getCoefficient()) + "）"
                    : "再累计 " + base.getMinutesToNextBand().stripTrailingZeros().toPlainString()
                    + " 分钟，基础服务费单价进入 " + priceText(next.getCoefficient()));
        } else {
            base.setNextBandHint(newPartner
                    ? "新人合作期单价 " + priceText(unitPrice) + "，暂不参与档位累加"
                    : "已达最高时长档位，基础服务费单价 " + priceText(unitPrice));
        }
        return base;
    }

    /**
     * 基础薪资单价展示：保留两位小数并带单位，例如 1.20 元/分钟。
     */
    private String priceText(BigDecimal unitPrice) {
        BigDecimal value = unitPrice == null ? BigDecimal.ONE : unitPrice;
        return value.setScale(2, IncentiveMath.MONEY_ROUNDING).toPlainString() + " 元/分钟";
    }

    /** 分钟数展示：去掉无意义的小数 0。 */
    private String plain(BigDecimal value) {
        return value == null ? "0" : value.stripTrailingZeros().toPlainString();
    }

    private TrainingSection trainingSection(BoardContext context, Massagist massagist) {
        TrainingSection section = new TrainingSection();
        List<TrainingOrder> orders = context.trainingOrdersByMassagist
                .getOrDefault(massagist.getId(), new ArrayList<>());
        BigDecimal earned = BigDecimal.ZERO;
        int completed = 0;
        for (TrainingProjectRule project : context.bundle.getRule().getTrainingProjects()) {
            MassagistTrainingCert cert = context.certsByKey
                    .get(massagist.getId() + "|" + project.getProjectKey());
            TrainingProgress progress = trainingCalculator.calculate(
                    massagist.getId(), project,
                    cert == null ? null : cert.getId(),
                    cert == null ? null : cert.getPassedAt(),
                    cert == null ? null : cert.getPaidMonth(),
                    cert == null ? null : cert.getPaidAmount(),
                    orders, context.month, context.asOf);
            section.getProjects().add(progress);
            if (progress.getEarnedAmount() != null) {
                earned = earned.add(progress.getEarnedAmount());
            }
            if (progress.getStatus() != null
                    && (progress.getStatus().startsWith("completed")
                    || TrainingCalculator.STATUS_PAID.equals(progress.getStatus()))) {
                completed++;
            }
        }
        section.setEarnedAmount(IncentiveMath.money(earned));
        section.setCompletedCount(completed);
        section.setProjectCount(section.getProjects().size());
        return section;
    }

    private ManagerIncentive managerRewardFor(BoardContext context, Massagist massagist) {
        ManagerIncentive result = new ManagerIncentive();
        List<ShopIncentiveTarget> targets = context.targetsByManager
                .getOrDefault(massagist.getId(), new ArrayList<>());
        if (targets.isEmpty()) {
            return result;
        }
        result.setManager(true);
        BigDecimal total = BigDecimal.ZERO;
        for (ShopIncentiveTarget target : targets) {
            BigDecimal actual = targetActual(context, target);
            BigDecimal targetRevenue = target.getTargetRevenue() == null
                    ? BigDecimal.ZERO : target.getTargetRevenue();
            BigDecimal rate = target.getCommissionRate() == null
                    ? BigDecimal.ZERO : target.getCommissionRate();
            ManagerShopReward reward = new ManagerShopReward();
            reward.setShopId(target.getShopId());
            reward.setShopName(context.shopNames.get(target.getShopId()));
            reward.setMetricType(normalizeMetricType(target.getMetricType()));
            reward.setActualRevenue(IncentiveMath.money(actual));
            reward.setTargetRevenue(targetRevenue);
            reward.setCommissionRate(rate);
            reward.setAchieved(targetRevenue.compareTo(BigDecimal.ZERO) > 0
                    && actual.compareTo(targetRevenue) >= 0);
            reward.setAmount(incentiveCalculator.managerReward(true, actual, targetRevenue, rate));
            total = total.add(reward.getAmount());
            result.getShops().add(reward);
        }
        result.setTotalAmount(IncentiveMath.money(total));
        return result;
    }

    private AchievementSummary achievements(BoardContext context,
                                            Massagist massagist,
                                            LocalDate joinDate,
                                            List<String> warnings) {
        AchievementSummary summary = new AchievementSummary();
        summary.setJoinDate(joinDate);
        summary.setAsOf(context.cutoff);
        if (joinDate == null || joinDate.isAfter(context.cutoff)) {
            return summary;
        }
        List<ServiceDetailRow> details = queryMapper.selectServiceDetails(
                context.scopeShopIds, massagist.getId(),
                joinDate.atStartOfDay(), context.cutoff.plusDays(1).atStartOfDay());
        BigDecimal minutes = BigDecimal.ZERO;
        Map<String, Integer> visitsByPhone = new LinkedHashMap<>();
        for (ServiceDetailRow row : details) {
            if (row.getDuration() != null) {
                BigDecimal coefficient = row.getProjectCoefficient() == null
                        ? BigDecimal.ONE : row.getProjectCoefficient();
                minutes = minutes.add(coefficient.multiply(BigDecimal.valueOf(row.getDuration())));
            }
            String phone = row.getPhone() == null ? "" : row.getPhone().trim();
            if (!phone.isEmpty()) {
                visitsByPhone.merge(phone, 1, Integer::sum);
            }
        }
        summary.setTotalServiceMinutes(IncentiveMath.money(minutes));
        summary.setCustomerCount(visitsByPhone.size());
        String topPhone = null;
        int topVisits = 0;
        for (Map.Entry<String, Integer> entry : visitsByPhone.entrySet()) {
            if (entry.getValue() > topVisits) {
                topPhone = entry.getKey();
                topVisits = entry.getValue();
            }
        }
        summary.setTopFanMasked(topPhone == null ? null : IncentiveMath.maskPhone(topPhone));
        summary.setTopFanVisits(topVisits);
        return summary;
    }

    /**
     * 个税累计起算月。2026-08 起更换纳税服务商，起算月之前的收入与已缴税不进本年累计。
     */
    private String taxStartMonth(String month) {
        return TaxWindow.startMonth(month, taxAccumulateStartMonth);
    }

    /**
     * 计税月数（含本月）：自起算月与首个有效月份中较晚者起，按自然月连续计到本月。
     */
    private int taxMonths(List<SalaryRecord> prior, String month) {
        List<String> recordMonths = prior.stream()
                .map(SalaryRecord::getMonthCode)
                .collect(Collectors.toList());
        return TaxWindow.months(recordMonths, month, taxStartMonth(month));
    }

    private boolean isNewPartner(Massagist massagist, String month) {
        String formalMonth = massagist.getFormalMonth();
        return formalMonth != null && !formalMonth.trim().isEmpty()
                && month.compareTo(formalMonth.trim()) < 0;
    }

    private String cooperationStatus(Massagist massagist) {
        if (massagist.getStatus() == null) {
            return "合作中";
        }
        if (massagist.getStatus() == 0) {
            return "已结束合作";
        }
        if (massagist.getStatus() == 2) {
            return "暂挂合作";
        }
        return "合作中";
    }

    private void addRepurchaseBoardWarnings(IncentiveBoard board) {
        RepurchaseMetrics metrics = board.getRepurchase();
        if (metrics.getRetentionSample() == null || metrics.getRetentionSample() == 0) {
            board.getWarnings().add("老客留存暂无样本，复购激励暂不计入。");
        } else if (metrics.getMinRetentionSample() != null
                && metrics.getRetentionSample() < metrics.getMinRetentionSample()) {
            board.getWarnings().add("老客留存样本不足 " + metrics.getMinRetentionSample()
                    + " 人次，留存率仅供参考，复购激励暂不计入。");
        } else if (!Boolean.TRUE.equals(metrics.getRetentionEligible())) {
            board.getWarnings().add("老客 60 天留存未达标准，复购激励暂不计入，潜力金额仅供参考。");
        }
        if (Boolean.FALSE.equals(metrics.getConversionSampleSufficient())) {
            board.getWarnings().add("新客 30 天样本不足 " + metrics.getMinNewSample()
                    + " 人，30 天档位暂不计入；10 天复购不受此限制。");
        }
    }

    private void addRepurchaseWarnings(List<String> warnings, List<IncentiveBoard> boards) {
        Set<String> existing = new HashSet<>(warnings);
        for (IncentiveBoard board : boards) {
            for (String warning : board.getWarnings()) {
                if (warning.startsWith("老客") || warning.startsWith("新客")) {
                    existing.add(warning);
                }
            }
        }
        warnings.clear();
        warnings.addAll(existing);
    }

    private void addConfigWarnings(List<String> warnings, BoardContext context) {
        if (context.bundle.isUsingDefault()) {
            warnings.add("当前月份未配置激励参数，使用系统默认值；请在参数设置中保存一版正式参数。");
        }
        long unbound = context.bundle.getTrainingProjects().stream()
                .filter(p -> p.getProjectId() == null)
                .count();
        if (unbound > 0) {
            warnings.add("有 " + unbound + " 个培训项目尚未绑定线上项目 ID，暂按部位/时长匹配，建议绑定后复核。");
        }
        warnings.add("店长奖励、培训奖励与其他调整可能与现有手工结算重复，请财务在正式结算前核对。");
        warnings.add("复购按首单月归属，二次到店统计至 " + context.cutoff
                + "；个税为预估，最终以财务结算为准。");
    }

    private Map<Long, Shop> shopsOf(List<Massagist> massagists) {
        return shopsByIds(massagists.stream().map(Massagist::getShopId).collect(Collectors.toList()));
    }

    private Map<Long, Shop> shopsByIds(List<Long> ids) {
        List<Long> clean = ids.stream().filter(id -> id != null && id > 0).distinct()
                .collect(Collectors.toList());
        if (clean.isEmpty()) {
            return new HashMap<>();
        }
        return shopService.listByIds(clean).stream()
                .collect(Collectors.toMap(Shop::getId, s -> s, (a, b) -> a));
    }

    private Map<Long, Massagist> massagistsByIds(List<Long> ids) {
        List<Long> clean = ids.stream().filter(id -> id != null && id > 0).distinct()
                .collect(Collectors.toList());
        if (clean.isEmpty()) {
            return new HashMap<>();
        }
        // 这里只为补全店长姓名，目标引用的人可能不在当前账号授权门店内；
        // 走行级校验会让本人看板/门店目标页直接 500，显示用读取一律跨店。
        return massagistService.listByIdsAcrossShops(clean).stream()
                .collect(Collectors.toMap(Massagist::getId, m -> m, (a, b) -> a));
    }

    /**
     * 门店目标的月度继承：每个门店取「目标月份 ≤ 所选月份」的最新一条。
     * 当月未单独设置时沿用之前最近一次设置，与奖励参数按 effective_month 继承的口径一致。
     * scopeShopIds 为 null 表示不限门店，空列表表示无可用门店。
     */
    private List<ShopIncentiveTarget> effectiveTargets(String month, List<Long> scopeShopIds) {
        if (scopeShopIds != null && scopeShopIds.isEmpty()) {
            return new ArrayList<>();
        }
        LambdaQueryWrapper<ShopIncentiveTarget> wrapper = new LambdaQueryWrapper<ShopIncentiveTarget>()
                .le(ShopIncentiveTarget::getMonthCode, month)
                .orderByDesc(ShopIncentiveTarget::getMonthCode);
        if (scopeShopIds != null) {
            wrapper.in(ShopIncentiveTarget::getShopId, scopeShopIds);
        }
        Map<Long, ShopIncentiveTarget> latestByShop = new LinkedHashMap<>();
        for (ShopIncentiveTarget target : targetMapper.selectList(wrapper)) {
            if (target.getShopId() == null) {
                continue;
            }
            ShopIncentiveTarget current = latestByShop.get(target.getShopId());
            if (current == null || target.getMonthCode().compareTo(current.getMonthCode()) > 0) {
                latestByShop.put(target.getShopId(), target);
            }
        }
        List<ShopIncentiveTarget> result = new ArrayList<>(latestByShop.values());
        result.sort(Comparator.comparing(ShopIncentiveTarget::getShopId));
        return result;
    }

    private int positive(Integer value, int fallback) {
        return value == null || value < 1 ? fallback : value;
    }

    private void requireNotFuture(String month) {
        if (IncentiveMath.parseMonth(month).isAfter(YearMonth.now())) {
            throw new BusinessException("不能查看未来月份的数据");
        }
    }

    private int nonNegative(Integer value, int fallback) {
        return value == null || value < 0 ? fallback : value;
    }

    /**
     * 目标指标只认两个值：0 业绩、1 复购。空值与未知值一律按业绩处理，
     * 保证老数据与老前端（不传 metricType）行为不变。
     */
    private int normalizeMetricType(Integer value) {
        return value != null && value == ShopIncentiveTarget.METRIC_REPEAT
                ? ShopIncentiveTarget.METRIC_REPEAT
                : ShopIncentiveTarget.METRIC_REVENUE;
    }

    private String metricTypeLabel(int metricType) {
        return metricType == ShopIncentiveTarget.METRIC_REPEAT ? "复购目标" : "业绩目标";
    }

    static String adjustmentDetailText(IncentiveBoard board) {
        if (board == null || board.getAdjustments() == null || board.getAdjustments().isEmpty()) {
            return "";
        }
        return board.getAdjustments().stream().map(item -> {
            BigDecimal amount = item.getAmount() == null ? BigDecimal.ZERO : item.getAmount();
            BigDecimal signed = item.getSignedAmount() == null ? amount : item.getSignedAmount();
            StringBuilder text = new StringBuilder();
            if (StringUtils.hasText(item.getTitle())) {
                text.append(item.getTitle().trim()).append(' ');
            }
            text.append(signed.signum() < 0 ? "-¥" : "+¥")
                    .append(amount.abs().setScale(2, RoundingMode.HALF_UP).toPlainString());
            if (StringUtils.hasText(item.getOperatorName())) {
                text.append("（").append(item.getOperatorName().trim()).append("）");
            }
            return text.toString();
        }).collect(Collectors.joining("；"));
    }

    private String csv(String value) {
        if (value == null) {
            return "";
        }
        String safe = value.replace("\"", "\"\"");
        if (safe.startsWith("=") || safe.startsWith("+") || safe.startsWith("-")
                || safe.startsWith("@")) {
            safe = "'" + safe;
        }
        return "\"" + safe + "\"";
    }

    /**
     * 百分比单元格：没有样本时留空，避免把“无数据”写成 0%。
     */
    private static String rateCell(BigDecimal percent, Integer sample) {
        if (percent == null || sample == null || sample <= 0) {
            return "";
        }
        return percent.setScale(1, java.math.RoundingMode.HALF_UP).toPlainString();
    }

    /**
     * 截至数据月份的考核通过部位，多个部位用顿号连接；未通过考核的项目不计入。
     */
    private static String certifiedParts(IncentiveBoard board) {
        if (board.getTraining() == null || board.getTraining().getProjects() == null) {
            return "";
        }
        Set<String> parts = new LinkedHashSet<>();
        for (TrainingProgress project : board.getTraining().getProjects()) {
            if (project == null
                    || TrainingCalculator.STATUS_UNCERTIFIED.equals(project.getStatus())
                    || TrainingCalculator.STATUS_UPCOMING.equals(project.getStatus())) {
                continue;
            }
            String partName = project.getPartName() == null ? "" : project.getPartName().trim();
            String label = project.getDurationMinutes() == null && !partName.isEmpty()
                    ? partName : project.getProjectName();
            if (label != null && !label.trim().isEmpty()) {
                parts.add(label.trim());
            }
        }
        return String.join("、", parts);
    }

    private static class BoardContext {
        private String month;
        private LocalDate asOf;
        private LocalDate cutoff;
        /** 10 天复购的观察截止日，历史月份可到月末 + 10 天。 */
        private LocalDate tenDayThrough;
        private Long scopeShopId;
        private List<Long> scopeShopIds;
        private IncentiveConfigBundle bundle;
        private List<Massagist> massagists = new ArrayList<>();
        private Map<Long, String> massagistNames = new HashMap<>();
        private Map<Long, String> shopNames = new HashMap<>();
                /** 算薪口径有效订单（不要求手机号）。 */
        private Map<Long, List<SalaryDetailRow>> salaryDetailsByMassagist = new HashMap<>();
        /** 疗愈师 → 门店排班分钟，用于接待工时封顶。 */
        private Map<Long, Map<Long, Integer>> scheduleMinutesByMassagist = new HashMap<>();
        private Map<Long, Integer> shopCapPercent = new HashMap<>();
        private Map<Long, BigDecimal> adjustmentsByMassagist = new HashMap<>();
        private Map<String, MassagistTrainingCert> certsByKey = new HashMap<>();
        private Map<Long, List<TrainingOrder>> trainingOrdersByMassagist = new HashMap<>();
        private List<CustomerVisit> visits = new ArrayList<>();
        private List<ShopIncentiveTarget> targets = new ArrayList<>();
        private Map<Long, List<ShopIncentiveTarget>> targetsByManager = new HashMap<>();
        private Map<Long, BigDecimal> revenueByShop = new HashMap<>();
        /** 门店当月复购金额，只装复购目标的门店。 */
        private Map<Long, BigDecimal> repeatByShop = new HashMap<>();
        private Map<Long, BigDecimal> otherAmounts = new HashMap<>();
        private Map<Long, List<SalaryOtherAmount>> otherAmountDetails = new HashMap<>();
        private Map<Long, String> operatorNames = new HashMap<>();
        private Map<Long, List<SalaryRecord>> priorSalaryByMassagist = new HashMap<>();
        private List<String> warnings = new ArrayList<>();
    }
}
