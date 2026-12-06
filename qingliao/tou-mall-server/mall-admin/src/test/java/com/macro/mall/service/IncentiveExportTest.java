package com.macro.mall.service;

import com.alibaba.fastjson2.JSONObject;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.Massagist;
import com.macro.mall.entity.Shop;
import com.macro.mall.incentive.calc.TrainingCalculator;
import com.macro.mall.incentive.controller.IncentiveController;
import com.macro.mall.incentive.dto.IncentiveConfigBundle;
import com.macro.mall.incentive.dto.IncentiveDashboard;
import com.macro.mall.incentive.dto.ShopTargetProgress;
import com.macro.mall.incentive.dto.ShopTargetView;
import com.macro.mall.incentive.entity.ShopIncentiveTarget;
import com.macro.mall.incentive.mapper.*;
import com.macro.mall.incentive.model.IncentiveBoard;
import com.macro.mall.incentive.model.IncentiveRule;
import com.macro.mall.incentive.model.ShopRepeatAmount;
import com.macro.mall.incentive.model.TrainingProgress;
import com.macro.mall.incentive.model.TrainingSection;
import com.macro.mall.incentive.service.*;
import com.macro.mall.entity.SalaryOtherAmount;
import com.macro.mall.model.UmsAdmin;
import com.macro.mall.service.shop.ShopService;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.*;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.bind.annotation.RequestParam;

import java.lang.reflect.*;
import java.time.LocalDate;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

/** Real board calculation and CSV output; only data sources are synthetic. */
class IncentiveExportTest {
    IncentiveDataService service;
    IncentiveAccessService access;
    MassagistService people;
    IncentiveQueryMapper query;
    List<Massagist> persons;

    @BeforeEach void setup() {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), "export-test"), Massagist.class);
        service = new IncentiveDataService();
        access = mock(IncentiveAccessService.class);
        // 未显式指定门店时按全局账号处理，否则 Mockito 会把 Long 默认成 0、把列表默认成空，
        // 调整数据会被「门店范围」误过滤，看板只剩空行（也会让“有数据才展示”变成全员隐藏）。
        when(access.resolveShopId(any())).thenReturn(null);
        when(access.authorizedShopIds()).thenReturn(null);
        people = mock(MassagistService.class);
        query = mock(IncentiveQueryMapper.class);
        ReflectionTestUtils.setField(service, "accessService", access);
        ReflectionTestUtils.setField(service, "massagistService", people);
        ReflectionTestUtils.setField(service, "queryMapper", query);
        ReflectionTestUtils.setField(service, "certMapper", mock(MassagistTrainingCertMapper.class));
        ReflectionTestUtils.setField(service, "targetMapper", mock(ShopIncentiveTargetMapper.class));
        ReflectionTestUtils.setField(service, "adjustService", mock(AdjustService.class));
        SalaryOtherAmountService amounts = mock(SalaryOtherAmountService.class);
        ReflectionTestUtils.setField(service, "salaryOtherAmountService", amounts);
        ReflectionTestUtils.setField(service, "salaryRecordService", mock(SalaryRecordService.class));
        IncentiveConfigBundle bundle = new IncentiveConfigBundle();
        bundle.setRule(new IncentiveRule());
        IncentiveConfigService config = mock(IncentiveConfigService.class);
        when(config.bundleForMonth(anyString())).thenReturn(bundle);
        ReflectionTestUtils.setField(service, "configService", config);
        Shop shop = new Shop(); shop.setId(5L); shop.setName("合成门店甲");
        Shop other = new Shop(); other.setId(6L); other.setName("合成门店乙");
        ShopService shops = mock(ShopService.class);
        when(shops.listByIds(anyCollection())).thenReturn(Arrays.asList(shop, other));
        ReflectionTestUtils.setField(service, "shopService", shops);
        persons = new ArrayList<>();
        for (long id = 1; id <= 501; id++) {
            Massagist person = new Massagist();
            person.setId(id); person.setName("合成人员" + id);
            person.setShopId(id == 501 ? 6L : 5L); person.setStatus(1);
            person.setEntryDay(LocalDate.of(2020, 1, 1));
            persons.add(person);
        }
        when(people.list(any(LambdaQueryWrapper.class))).thenAnswer(inv -> {
            LambdaQueryWrapper<Massagist> wrapper = inv.getArgument(0);
            wrapper.getSqlSegment();
            Object status = wrapper.getParamNameValuePairs().values().stream().findFirst().orElse(null);
            List<Massagist> result = new ArrayList<>();
            for (Massagist person : persons) {
                if (status == null || status.equals(person.getStatus())) result.add(person);
            }
            return result;
        });
        when(people.listByIds(anyCollection())).thenAnswer(inv -> {
            Collection<?> ids = inv.getArgument(0);
            List<Massagist> result = new ArrayList<>();
            for (Massagist person : persons) {
                if (ids.contains(person.getId())) result.add(person);
            }
            return result;
        });
        when(people.listByIdsAcrossShops(anyCollection())).thenAnswer(inv -> {
            Collection<?> ids = inv.getArgument(0);
            List<Massagist> result = new ArrayList<>();
            for (Massagist person : persons) {
                if (ids.contains(person.getId())) result.add(person);
            }
            return result;
        });
        // 新口径：看板与导出只展示当月有数据的人；给每位合成人员一笔 ¥1 调整作为“有数据”。
        List<SalaryOtherAmount> monthData = new ArrayList<>();
        for (Massagist person : persons) {
            SalaryOtherAmount amount = new SalaryOtherAmount();
            amount.setId(1000L + person.getId());
            amount.setMassagistId(person.getId());
            amount.setShopId(person.getShopId());
            amount.setType(1);
            amount.setAmount(new java.math.BigDecimal("1"));
            amount.setTitle("合成调整");
            monthData.add(amount);
        }
        when(amounts.findSalaryOtherAmountList(anyString(), isNull())).thenReturn(monthData);
    }

    String export(Integer status) throws Throwable {
        Method method = null;
        try { method = IncentiveDataService.class.getMethod("exportCsv", String.class, Long.class, Integer.class); }
        catch (NoSuchMethodException ignored) { }
        assertNotNull(method, "CSV 必须保留合作状态筛选");
        try { return (String) method.invoke(service, "2026-11", null, status); }
        catch (InvocationTargetException e) { throw e.getCause(); }
    }

    @Test void legacyExportDoesNotSilentlyTruncateAfterFiveHundred() {
        String csv = service.exportCsv("2026-11", null);
        assertEquals(503, csv.split("\n").length);
        assertTrue(csv.contains("合成人员501"));
        // 导出走整月批量查询（基础工时 + 到店人次），不做分页/500 行截断。
        verify(query, times(1)).selectSalaryDetails(any(), any(), any(), any());
        verify(query, times(1)).selectVisits(any(), any(), any(), any());
    }

    @Test void exportHeaderCarriesRetentionConversionAndCertifiedParts() {
        String csv = service.exportCsv("2026-11", null);
        String[] lines = csv.split("\n");
        String header = lines[1];
        assertTrue(header.contains("认证通过部位"), header);
        assertTrue(header.contains("老客60天留存率(%)"), header);
        assertTrue(header.contains("新客30天复购率(%)"), header);
        assertTrue(header.contains("新客10天复购(单)"), header);
        assertTrue(header.contains("可观察老客到店人次"), header);
        assertTrue(header.contains("新客人数"), header);
        // 结算明细对外统一用「基础服务费单价」，别让导出表头退回旧词。
        assertTrue(header.contains("基础服务费单价(元/分钟)"), header);
        assertFalse(header.contains("基础薪资单价"), header);
        assertTrue(header.contains("调整明细"), header);
        assertTrue(header.contains("激励小计(调整前)"), header);
        assertTrue(header.contains("调整后合计"), header);
        int columns = header.split(",", -1).length;
        assertEquals(24, columns);
        assertEquals(columns, lines[2].split(",", -1).length, "数据行必须与表头列数一致");
    }

    @Test void adjustmentDetailsAppearOnBoardAndInExport() {
        SalaryOtherAmountService amounts = mock(SalaryOtherAmountService.class);
        SalaryOtherAmount plus = new SalaryOtherAmount();
        plus.setId(11L);
        plus.setMassagistId(1L);
        plus.setShopId(5L);
        plus.setType(1);
        plus.setAmount(new java.math.BigDecimal("100"));
        plus.setTitle("活动补发");
        plus.setContent("周末活动");
        plus.setCreateUser(9L);
        plus.setCreateTime(java.time.LocalDateTime.of(2026, 11, 20, 10, 0));
        SalaryOtherAmount minus = new SalaryOtherAmount();
        minus.setId(12L);
        minus.setMassagistId(1L);
        minus.setShopId(5L);
        minus.setType(0);
        minus.setAmount(new java.math.BigDecimal("30"));
        minus.setTitle("物料扣回");
        minus.setCreateUser(9L);
        minus.setCreateTime(java.time.LocalDateTime.of(2026, 11, 10, 9, 0));
        when(amounts.findSalaryOtherAmountList("2026-11", null)).thenReturn(Arrays.asList(plus, minus));
        ReflectionTestUtils.setField(service, "salaryOtherAmountService", amounts);
        UmsAdminService admins = mock(UmsAdminService.class);
        UmsAdmin admin = new UmsAdmin();
        admin.setId(9L);
        admin.setUsername("finance");
        admin.setNickName("财务甲");
        when(admins.getItem(9L)).thenReturn(admin);
        ReflectionTestUtils.setField(service, "adminService", admins);
        when(access.authorizedShopIds()).thenReturn(null);
        when(access.resolveShopId(any())).thenReturn(null);

        IncentiveBoard board = service.dashboard("2026-11", null, 1, 1, 20)
                .getTherapists().get(0);
        assertEquals(0, new java.math.BigDecimal("70").compareTo(board.getSettlement().getAdjustment()),
                "id=" + board.getMassagistId() + " adjustment=" + board.getSettlement().getAdjustment()
                        + " details=" + board.getAdjustments().size());
        assertEquals(2, board.getAdjustments().size());
        assertEquals("活动补发", board.getAdjustments().get(0).getTitle());
        assertEquals("财务甲", board.getAdjustments().get(0).getOperatorName());

        String csv = service.exportCsv("2026-11", null);
        assertTrue(csv.contains("活动补发 +¥100.00（财务甲）"), csv);
        assertTrue(csv.contains("物料扣回 -¥30.00（财务甲）"), csv);
    }

    @Test void dashboardShowsSuspendedAdjustmentOnlyAndHidesTherapistsWithoutMonthData() {
        SalaryOtherAmountService amounts = mock(SalaryOtherAmountService.class);
        SalaryOtherAmount only = new SalaryOtherAmount();
        only.setId(21L);
        only.setMassagistId(2L);
        only.setShopId(5L);
        only.setType(1);
        only.setAmount(new java.math.BigDecimal("500"));
        only.setTitle("暂挂单独调整");
        when(amounts.findSalaryOtherAmountList(anyString(), isNull()))
                .thenReturn(Collections.singletonList(only));
        ReflectionTestUtils.setField(service, "salaryOtherAmountService", amounts);
        persons.get(1).setStatus(2);

        // 默认 (-1) 不限合作状态：只留当月有数据的人，暂挂且只有人工调整的也要出现。
        IncentiveDashboard dashboard = service.dashboard("2026-11", null, -1, 1, 20);
        assertEquals(1, dashboard.getTherapistCount());
        IncentiveBoard board = dashboard.getTherapists().get(0);
        assertEquals(Long.valueOf(2), board.getMassagistId());
        assertEquals(0, new java.math.BigDecimal("500").compareTo(board.getSettlement().getAdjustment()));

        // 显式筛选合作状态时同样不展示无数据的人。
        assertEquals(0, service.dashboard("2026-11", null, 1, 1, 20).getTherapistCount());
        assertEquals(1, service.dashboard("2026-11", null, 2, 1, 20).getTherapistCount());
    }

    @Test void missingSampleLeavesRateBlankInsteadOfZero() throws Throwable {
        Method rate = IncentiveDataService.class
                .getDeclaredMethod("rateCell", java.math.BigDecimal.class, Integer.class);
        rate.setAccessible(true);
        assertEquals("", rate.invoke(null, new java.math.BigDecimal("0.00"), 0));
        assertEquals("", rate.invoke(null, new java.math.BigDecimal("55.55"), null));
        assertEquals("55.6", rate.invoke(null, new java.math.BigDecimal("55.55"), 7));
    }

    @Test void certifiedPartsSkipsUncertifiedProjectsAndJoinsWithDunhao() throws Throwable {
        TrainingSection training = new TrainingSection();
        training.setProjects(Arrays.asList(
                progress("面部", null, null, TrainingCalculator.STATUS_COMPLETED),
                progress("手部", null, null, TrainingCalculator.STATUS_ACTIVE),
                progress("头部", null, null, TrainingCalculator.STATUS_UNCERTIFIED),
                progress("头部水疗", 60, "头部水疗 · 60 分钟", TrainingCalculator.STATUS_UPCOMING),
                progress("`,=cmd", null, null, TrainingCalculator.STATUS_COMPLETED_THIS_MONTH)));
        IncentiveBoard board = new IncentiveBoard();
        board.setTraining(training);
        Method parts = IncentiveDataService.class.getDeclaredMethod("certifiedParts", IncentiveBoard.class);
        parts.setAccessible(true);
        assertEquals("面部、手部、`,=cmd", parts.invoke(null, board));
        assertEquals("", parts.invoke(null, new IncentiveBoard()));
    }

    private TrainingProgress progress(String partName, Integer duration, String projectName, String status) {
        TrainingProgress progress = new TrainingProgress();
        progress.setPartName(partName);
        progress.setDurationMinutes(duration);
        progress.setProjectName(projectName == null ? "合成项目" : projectName);
        progress.setStatus(status);
        return progress;
    }

    @Test void allShopExportUsesEachPersonsRealShop() {
        String csv = service.exportCsv("2026-11", null);
        assertTrue(csv.contains("\"合成门店甲\",\"合成人员1\""));
        assertTrue(csv.contains("\"合成门店乙\",\"合成人员501\""));
        assertFalse(csv.contains("\"全部门店\",\"合成人员"));
    }

    @Test void exportKeepsEndedCooperationFilter() throws Throwable {
        persons.get(500).setStatus(0);
        String csv = export(0);
        assertEquals(3, csv.split("\n").length);
        assertTrue(csv.contains("合成人员501"));
        assertFalse(csv.contains("\"合成人员1\""));
        verify(access).requireGlobal();
    }

    @Test void unsupportedStatusIsRejectedBeforeQueries() throws Throwable {
        assertThrows(BusinessException.class, () -> export(99));
        verifyNoInteractions(people, query);
    }

    @Test void unauthorizedExportDoesNotQueryBusinessData() {
        doThrow(new BusinessException("无权导出")).when(access).requireGlobal();
        assertThrows(BusinessException.class, () -> service.exportCsv("2026-11", null));
        verifyNoInteractions(people, query);
    }

    @Test void dashboardStillReturnsOnlyRequestedPageButWholeScopeTotals() {
        IncentiveDashboard dashboard = service.dashboard("2026-11", null, 1, 2, 20);
        assertEquals(501, dashboard.getTherapistCount());
        assertEquals(20, dashboard.getTherapists().size());
        assertEquals(Long.valueOf(21), dashboard.getTherapists().get(0).getMassagistId());
    }

    @Test void settlementDetailBandHintsUseBaseServiceFeeUnitPrice() {
        IncentiveDashboard highest = service.dashboard("2026-11", null, 1, 1, 1);
        assertEquals("已达最高时长档位，基础服务费单价 1.00 元/分钟",
                highest.getTherapists().get(0).getBase().getNextBandHint());

        IncentiveConfigService config = (IncentiveConfigService) ReflectionTestUtils.getField(service, "configService");
        IncentiveConfigBundle bundle = new IncentiveConfigBundle();
        IncentiveRule rule = new IncentiveRule();
        com.macro.mall.incentive.model.CoefficientBand band = new com.macro.mall.incentive.model.CoefficientBand();
        band.setMinMinutes(100);
        band.setCoefficient(new java.math.BigDecimal("1.20"));
        rule.setCoefficients(Collections.singletonList(band));
        bundle.setRule(rule);
        when(config.bundleForMonth(anyString())).thenReturn(bundle);

        IncentiveDashboard next = service.dashboard("2026-11", null, 1, 1, 1);
        assertEquals("再累计 100 分钟，基础服务费单价进入 1.20 元/分钟",
                next.getTherapists().get(0).getBase().getNextBandHint());
    }

    @Test void targetShopNamesAreLoadedInOneBatchNotPerShop() {
        ShopIncentiveTargetMapper targets = mock(ShopIncentiveTargetMapper.class);
        List<ShopIncentiveTarget> rows = new ArrayList<>();
        for (long shopId = 7; shopId <= 36; shopId++) {
            ShopIncentiveTarget target = new ShopIncentiveTarget();
            target.setShopId(shopId); target.setMonthCode("2026-11");
            target.setManagerMassagistId(shopId - 6);
            rows.add(target);
        }
        when(targets.selectList(any())).thenReturn(rows);
        ReflectionTestUtils.setField(service, "targetMapper", targets);
        ShopService shops = (ShopService) ReflectionTestUtils.getField(service, "shopService");
        IncentiveDashboard dashboard = service.dashboard("2026-11", null, 1, 1, 20);
        assertEquals(501, dashboard.getTherapistCount());
        verify(shops, never()).getById(any());
        verify(shops, atMost(2)).listByIds(anyCollection());
    }

    @Test void excessivePageNumberCannotOverflowIndex() {
        assertThrows(BusinessException.class, () -> service.dashboard("2026-11", null, 1, Integer.MAX_VALUE, 100));
        verifyNoInteractions(people, query);
    }

    @Test void repeatTargetIsJudgedByRepeatAmountNotWholeShopRevenue() {
        ShopIncentiveTargetMapper targets = mock(ShopIncentiveTargetMapper.class);
        when(targets.selectList(any())).thenReturn(Collections.singletonList(
                target(ShopIncentiveTarget.METRIC_REPEAT, "10000", "1")));
        ReflectionTestUtils.setField(service, "targetMapper", targets);
        when(access.resolveShopId(5L)).thenReturn(5L);
        when(query.selectShopRepeatAmounts(any(), any(), any()))
                .thenReturn(Collections.singletonList(new ShopRepeatAmount(5L, new java.math.BigDecimal("12000"))));
        IncentiveDashboard dashboard = service.dashboard("2026-11", 5L, 1, 1, 20);
        assertEquals(ShopIncentiveTarget.METRIC_REPEAT, dashboard.getMetricType());
        assertEquals(0, new java.math.BigDecimal("12000").compareTo(dashboard.getRepeatAmount()));
        assertEquals(0, new java.math.BigDecimal("120").compareTo(dashboard.getAchievementRate()));
        // 提点按复购金额计提：12000 × 1% = 120，而不是按（读不到的）整店实收。
        assertEquals(0, new java.math.BigDecimal("120").compareTo(dashboard.getManagerAmount()));
        verify(query).selectShopRepeatAmounts(eq(Collections.singletonList(5L)),
                eq(LocalDate.of(2026, 11, 1)), any());
    }

    @Test void repeatTargetBelowTargetPaysNothingButStillShowsAchievement() {
        ShopIncentiveTargetMapper targets = mock(ShopIncentiveTargetMapper.class);
        when(targets.selectList(any())).thenReturn(Collections.singletonList(
                target(ShopIncentiveTarget.METRIC_REPEAT, "10000", "1")));
        ReflectionTestUtils.setField(service, "targetMapper", targets);
        when(access.resolveShopId(5L)).thenReturn(5L);
        when(query.selectShopRepeatAmounts(any(), any(), any()))
                .thenReturn(Collections.singletonList(new ShopRepeatAmount(5L, new java.math.BigDecimal("9000"))));
        IncentiveDashboard dashboard = service.dashboard("2026-11", 5L, 1, 1, 20);
        assertEquals(0, new java.math.BigDecimal("90").compareTo(dashboard.getAchievementRate()));
        assertEquals(0, java.math.BigDecimal.ZERO.compareTo(dashboard.getManagerAmount()));
    }

    @Test void revenueTargetSkipsRepeatAmountQuery() {
        ShopIncentiveTargetMapper targets = mock(ShopIncentiveTargetMapper.class);
        // 老数据 metric_type 为 0（甚至可能为 null），必须继续按整店实收判定，且不查复购。
        ShopIncentiveTarget legacy = target(null, "100000", "1");
        when(targets.selectList(any())).thenReturn(Collections.singletonList(legacy));
        ReflectionTestUtils.setField(service, "targetMapper", targets);
        when(access.resolveShopId(5L)).thenReturn(5L);
        IncentiveDashboard dashboard = service.dashboard("2026-11", 5L, 1, 1, 20);
        assertEquals(ShopIncentiveTarget.METRIC_REVENUE, dashboard.getMetricType());
        assertNull(dashboard.getRepeatAmount());
        verify(query, never()).selectShopRepeatAmounts(any(), any(), any());
    }

    @Test void unknownMetricTypeFallsBackToRevenue() {
        ShopIncentiveTargetMapper targets = mock(ShopIncentiveTargetMapper.class);
        when(targets.selectList(any())).thenReturn(Collections.singletonList(
                target(99, "100000", "1")));
        ReflectionTestUtils.setField(service, "targetMapper", targets);
        when(access.resolveShopId(5L)).thenReturn(5L);
        IncentiveDashboard dashboard = service.dashboard("2026-11", 5L, 1, 1, 20);
        assertEquals(ShopIncentiveTarget.METRIC_REVENUE, dashboard.getMetricType());
        verify(query, never()).selectShopRepeatAmounts(any(), any(), any());
    }

    @Test void dashboardListsEveryShopTargetWithGapAndPotentialReward() {
        ShopIncentiveTargetMapper targets = mock(ShopIncentiveTargetMapper.class);
        ShopIncentiveTarget repeat = target(ShopIncentiveTarget.METRIC_REPEAT, "70000", "2");
        ShopIncentiveTarget revenue = target(ShopIncentiveTarget.METRIC_REVENUE, "50000", "1");
        revenue.setShopId(6L);
        revenue.setManagerMassagistId(501L);
        when(targets.selectList(any())).thenReturn(Arrays.asList(repeat, revenue));
        ReflectionTestUtils.setField(service, "targetMapper", targets);
        when(query.selectShopRepeatAmounts(any(), any(), any()))
                .thenReturn(Collections.singletonList(new ShopRepeatAmount(5L, new java.math.BigDecimal("41858.40"))));
        OrderService orders = mock(OrderService.class);
        JSONObject revenueTop = new JSONObject();
        revenueTop.put("totalActualAmount", new java.math.BigDecimal("55000"));
        when(orders.operatingRevenueTop(any())).thenReturn(revenueTop);
        ReflectionTestUtils.setField(service, "orderService", orders);

        IncentiveDashboard dashboard = service.dashboard("2026-11", null, 1, 1, 20);

        List<ShopTargetProgress> rows = dashboard.getShopTargets();
        assertEquals(2, rows.size());
        ShopTargetProgress repeatRow = rows.get(0);
        assertEquals(Long.valueOf(5), repeatRow.getShopId());
        assertEquals("合成门店甲", repeatRow.getShopName());
        assertEquals("合成人员1", repeatRow.getManagerName());
        assertEquals(ShopIncentiveTarget.METRIC_REPEAT, repeatRow.getMetricType());
        assertEquals("2026-11", repeatRow.getTargetMonth());
        assertEquals(0, new java.math.BigDecimal("41858.40").compareTo(repeatRow.getActualRevenue()));
        assertEquals(0, new java.math.BigDecimal("28141.60").compareTo(repeatRow.getGap()));
        assertEquals(0, new java.math.BigDecimal("59.80").compareTo(repeatRow.getAchievementRate()));
        assertFalse(repeatRow.getAchieved());
        assertEquals(0, java.math.BigDecimal.ZERO.compareTo(repeatRow.getAmount()));
        assertEquals(0, new java.math.BigDecimal("837.17").compareTo(repeatRow.getPotentialAmount()));

        ShopTargetProgress revenueRow = rows.get(1);
        assertEquals(Long.valueOf(6), revenueRow.getShopId());
        assertEquals("合成门店乙", revenueRow.getShopName());
        assertEquals(ShopIncentiveTarget.METRIC_REVENUE, revenueRow.getMetricType());
        assertEquals(0, new java.math.BigDecimal("55000").compareTo(revenueRow.getActualRevenue()));
        assertEquals(0, java.math.BigDecimal.ZERO.compareTo(revenueRow.getGap()));
        assertTrue(revenueRow.getAchieved());
        assertEquals(0, new java.math.BigDecimal("550").compareTo(revenueRow.getAmount()));
        assertEquals(0, new java.math.BigDecimal("550").compareTo(revenueRow.getPotentialAmount()));
    }

    @Test void targetProgressShowsManagerNameEvenWhenManagerIsSuspended() {
        ShopIncentiveTargetMapper targets = mock(ShopIncentiveTargetMapper.class);
        ShopIncentiveTarget repeat = target(ShopIncentiveTarget.METRIC_REPEAT, "70000", "2");
        repeat.setManagerMassagistId(2L);
        when(targets.selectList(any())).thenReturn(Collections.singletonList(repeat));
        ReflectionTestUtils.setField(service, "targetMapper", targets);
        Massagist manager = persons.get(1);
        manager.setName("合成店长乙");
        manager.setStatus(2);

        IncentiveDashboard dashboard = service.dashboard("2026-11", null, 1, 1, 20);

        ShopTargetProgress progress = dashboard.getShopTargets().get(0);
        assertEquals(Long.valueOf(2), progress.getManagerMassagistId());
        assertEquals("合成店长乙", progress.getManagerName());
    }

    private ShopIncentiveTarget target(Integer metricType, String targetRevenue, String rate) {
        ShopIncentiveTarget target = new ShopIncentiveTarget();
        target.setShopId(5L);
        target.setMonthCode("2026-11");
        target.setMetricType(metricType);
        target.setTargetRevenue(new java.math.BigDecimal(targetRevenue));
        target.setCommissionRate(new java.math.BigDecimal(rate));
        target.setManagerMassagistId(1L);
        return target;
    }

    @Test void shopTargetsInheritLatestSettingPerShop() {
        ShopIncentiveTargetMapper targets = mock(ShopIncentiveTargetMapper.class);
        List<ShopIncentiveTarget> rows = new ArrayList<>();
        rows.add(shopTarget(5L, "2026-10", "80000", "1"));
        rows.add(shopTarget(6L, "2026-10", "70000", "2"));
        rows.add(shopTarget(5L, "2026-11", "90000", "3"));
        rows.add(shopTarget(5L, "2026-12", "95000", "4"));
        when(targets.selectList(any())).thenReturn(rows);
        ReflectionTestUtils.setField(service, "targetMapper", targets);

        List<ShopTargetView> views = service.targets("2026-12", null);

        assertEquals(2, views.size());
        ShopTargetView explicit = views.get(0);
        assertEquals(Long.valueOf(5), explicit.getShopId());
        assertEquals("2026-12", explicit.getMonthCode());
        assertFalse(explicit.isInherited());
        assertEquals(0, new java.math.BigDecimal("95000").compareTo(explicit.getTargetRevenue()));
        ShopTargetView inherited = views.get(1);
        assertEquals(Long.valueOf(6), inherited.getShopId());
        assertEquals("2026-10", inherited.getMonthCode());
        assertTrue(inherited.isInherited());
        assertEquals(0, new java.math.BigDecimal("70000").compareTo(inherited.getTargetRevenue()));
    }

    @Test void personalBoardResolvesCrossShopManagerNamesWithoutScopedLookup() {
        // 生产复现：门店目标引用了非授权门店的店长，补姓名时走行级校验会让本人看板 500。
        when(access.currentMassagistId()).thenReturn(1L);
        when(people.getByIdAcrossShops(1L)).thenReturn(persons.get(0));
        when(access.authorizedShopIds()).thenReturn(Collections.singletonList(5L));
        ShopIncentiveTargetMapper targets = mock(ShopIncentiveTargetMapper.class);
        ShopIncentiveTarget row = new ShopIncentiveTarget();
        row.setShopId(5L);
        row.setMonthCode("2026-11");
        row.setMetricType(0);
        row.setTargetRevenue(new java.math.BigDecimal("1000"));
        row.setCommissionRate(new java.math.BigDecimal("1"));
        row.setManagerMassagistId(501L);
        when(targets.selectList(any())).thenReturn(Collections.singletonList(row));
        ReflectionTestUtils.setField(service, "targetMapper", targets);
        when(people.listByIds(anyCollection())).thenAnswer(inv -> {
            throw new BusinessException("无权访问该门店的数据");
        });

        IncentiveBoard board = service.currentTherapistBoard("2026-11");
        assertEquals(Long.valueOf(1), board.getMassagistId());

        List<ShopTargetView> views = service.targets("2026-11", null);
        assertEquals("合成人员501", views.get(0).getManagerName());
        verify(people, never()).listByIds(anyCollection());
    }

    private ShopIncentiveTarget shopTarget(Long shopId, String monthCode, String targetRevenue, String rate) {
        ShopIncentiveTarget target = new ShopIncentiveTarget();
        target.setShopId(shopId);
        target.setMonthCode(monthCode);
        target.setTargetRevenue(new java.math.BigDecimal(targetRevenue));
        target.setCommissionRate(new java.math.BigDecimal(rate));
        return target;
    }

    @Test void httpExportForwardsStatusAndReturnsCsv() throws Throwable {
        Method endpoint = Arrays.stream(IncentiveController.class.getMethods())
                .filter(m -> m.getName().equals("export") && Arrays.asList(m.getParameterTypes()).contains(Integer.class))
                .findFirst().orElse(null);
        assertNotNull(endpoint, "HTTP 导出必须接收合作状态");
        IncentiveDataService data = mock(IncentiveDataService.class);
        when(data.exportCsv(anyString(), any())).thenReturn("wrong");
        // Reflection permits a correct RED before the new service overload exists.
        List<Object> observed = new ArrayList<>();
        data = mock(IncentiveDataService.class, invocation -> {
            if (invocation.getMethod().getName().equals("exportCsv")) {
                observed.addAll(Arrays.asList(invocation.getArguments())); return "合成 CSV";
            }
            return org.mockito.Answers.RETURNS_DEFAULTS.answer(invocation);
        });
        IncentiveController controller = new IncentiveController();
        ReflectionTestUtils.setField(controller, "dataService", data);
        MockHttpServletResponse response = new MockHttpServletResponse();
        endpoint.invoke(controller, "2026-11", 5L, 0, response);
        assertEquals(Arrays.asList("2026-11", 5L, 0), observed);
        assertEquals("合成 CSV", response.getContentAsString());
        assertEquals("text/csv;charset=UTF-8", response.getContentType());
        RequestParam parameter = endpoint.getParameters()[2].getAnnotation(RequestParam.class);
        assertNotNull(parameter);
        assertEquals("1", parameter.defaultValue());
    }
}
