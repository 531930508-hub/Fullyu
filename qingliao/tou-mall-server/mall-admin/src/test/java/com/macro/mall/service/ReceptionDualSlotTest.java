package com.macro.mall.service;

import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.dto.OrderDetailDto;
import com.macro.mall.dto.SchedulingParam;
import com.macro.mall.entity.Bed;
import com.macro.mall.entity.MassagistSchedules;
import com.macro.mall.entity.OrderDetail;
import com.macro.mall.entity.Shop;
import com.macro.mall.enums.OrderType;
import com.macro.mall.enums.SchedulingType;
import com.macro.mall.mapper.MassagistSchedulesMapper;
import com.macro.mall.mapper.OrderDetailMapper;
import com.macro.mall.service.job.ReceptionScheduled;
import com.macro.mall.service.shop.BedService;
import com.macro.mall.service.shop.ShopService;
import com.macro.mall.utils.DateUtil;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 排班看板双接待位：门店可配接待位数（默认1），西岸云阶店这类大店配 2。
 *
 * <p>口径：接待位不进 s_bed；看板合成接待列 id = -(slot-1)（第 1 位仍是 0、名字仍是「接待」）；
 * 明细的 reception_slot 为 NULL 视为第 1 位；占位接待按位独立补、开单只收同一位的占位；
 * 改单不换接待位。</p>
 */
class ReceptionDualSlotTest {

    private static final Long SHOP_ID = 1L;
    private static final LocalDateTime START = LocalDateTime.of(2027, 1, 2, 14, 0);

    private OrderDetail receptionDetail(Long id, Integer slot, LocalDateTime start, int minutes, Long massagistId) {
        OrderDetail d = new OrderDetail();
        d.setId(id);
        d.setShopId(SHOP_ID);
        d.setProjectId(3L);
        d.setType(OrderType.RECEPTION.getValue());
        d.setReceptionSlot(slot);
        d.setMassagistId(massagistId);
        d.setStartTime(start);
        d.setEndTime(start.plusMinutes(minutes));
        return d;
    }

    // ---------- 合成接待列规则 ----------

    @Test
    void singleSlotStoreKeepsOriginalColumnIdAndName() {
        assertEquals(0L, OrderDetailService.receptionColumnId(1));
        assertEquals("接待", OrderDetailService.receptionColumnName(1, 1));
        assertEquals(1, OrderDetailService.receptionColumnCount(null, Collections.emptyList()));
        assertEquals(1, OrderDetailService.receptionColumnCount(0, Collections.emptyList()));
    }

    @Test
    void dualSlotColumnsHaveDistinctIdsAndNames() {
        assertEquals(-1L, OrderDetailService.receptionColumnId(2));
        assertEquals(-2L, OrderDetailService.receptionColumnId(3));
        assertEquals("接待位1", OrderDetailService.receptionColumnName(1, 2));
        assertEquals("接待位2", OrderDetailService.receptionColumnName(2, 2));
    }

    @Test
    void nullOrIllegalSlotFallsBackToFirstSlot() {
        assertEquals(1, OrderDetailService.normalizeReceptionSlot(null));
        assertEquals(1, OrderDetailService.normalizeReceptionSlot(0));
        assertEquals(1, OrderDetailService.normalizeReceptionSlot(-2));
        assertEquals(2, OrderDetailService.normalizeReceptionSlot(2));
    }

    @Test
    void columnCountNeverHidesExistingSlotsWhenConfigIsLowered() {
        List<OrderDetail> details = Arrays.asList(
                receptionDetail(1L, 2, START, 45, null),
                receptionDetail(2L, null, START, 45, null)
        );
        assertEquals(2, OrderDetailService.receptionColumnCount(1, details), "配置 1 但当天有接待位 2 的明细，仍要显示两列");
        assertEquals(2, OrderDetailService.receptionColumnCount(2, details));
    }

    @Test
    void nonReceptionDetailSlotDoesNotCreateReceptionColumn() {
        OrderDetail product = new OrderDetail();
        product.setType(OrderType.PRODUCT.getValue());
        product.setReceptionSlot(3);
        assertEquals(1, OrderDetailService.receptionColumnCount(1, Collections.singletonList(product)));
    }

    @Test
    void preservedSlotFollowsOldDetail() {
        assertEquals(2, OrderDetailService.preservedReceptionSlot(Collections.singletonList(receptionDetail(1L, 2, START, 45, null))));
        assertNull(OrderDetailService.preservedReceptionSlot(Collections.singletonList(receptionDetail(1L, null, START, 45, null))));
        assertNull(OrderDetailService.preservedReceptionSlot(Collections.emptyList()));
        assertEquals(2, OrderDetailService.preservedReceptionSlot(Arrays.asList(
                receptionDetail(1L, null, START, 45, null), receptionDetail(2L, 2, START, 45, null))));
    }

    // ---------- schedulingMap 床位视图 ----------

    private OrderDetailService schedulingMapService(Shop shop, List<OrderDetail> details) {
        OrderDetailService service = spy(new OrderDetailService());
        OrderDetailMapper mapper = mock(OrderDetailMapper.class);
        BedService bedService = mock(BedService.class);
        ShopService shopService = mock(ShopService.class);
        ProjectService projectService = mock(ProjectService.class);
        MassagistService massagistService = mock(MassagistService.class);
        ReflectionTestUtils.setField(service, "baseMapper", mapper);
        ReflectionTestUtils.setField(service, "bedService", bedService);
        ReflectionTestUtils.setField(service, "shopService", shopService);
        ReflectionTestUtils.setField(service, "projectService", projectService);
        ReflectionTestUtils.setField(service, "massagistService", massagistService);

        when(shopService.getById(SHOP_ID)).thenReturn(shop);
        when(projectService.listByIds(any())).thenReturn(Collections.emptyList());
        when(massagistService.listByIdsAcrossShops(any())).thenReturn(Collections.emptyList());
        Bed realBed = new Bed();
        realBed.setId(5L);
        realBed.setType(1);
        realBed.setName("床1");
        realBed.setShopId(SHOP_ID);
        when(bedService.listByShopId(SHOP_ID)).thenReturn(new ArrayList<>(Collections.singletonList(realBed)));
        when(bedService.listByIds(any())).thenReturn(Collections.emptyList());
        when(mapper.listBySchedulingParam(any())).thenReturn(details);
        return service;
    }

    private SchedulingParam bedParam() {
        SchedulingParam param = new SchedulingParam();
        param.setShopId(SHOP_ID);
        param.setType(SchedulingType.BED.getValue());
        param.setDate(LocalDate.of(2027, 1, 2));
        return param;
    }

    @SuppressWarnings("unchecked")
    @Test
    void schedulingMapSplitsReceptionDetailsIntoTwoColumns() {
        Shop shop = new Shop();
        shop.setId(SHOP_ID);
        shop.setReceptionSlotCount(2);

        OrderDetail slot2 = receptionDetail(11L, 2, START, 45, 22L);
        OrderDetail legacy = receptionDetail(12L, null, START.plusHours(1), 45, 11L);
        OrderDetail productNoBed = new OrderDetail();
        productNoBed.setId(13L);
        productNoBed.setShopId(SHOP_ID);
        productNoBed.setType(OrderType.PRODUCT.getValue());
        productNoBed.setStartTime(START.plusHours(2));
        productNoBed.setEndTime(START.plusHours(3));

        OrderDetailService service = schedulingMapService(shop, Arrays.asList(slot2, legacy, productNoBed));
        List<Bed> beds = (List<Bed>) service.schedulingMap(bedParam());

        assertEquals(3, beds.size());
        Bed col1 = beds.get(0);
        Bed col2 = beds.get(1);
        Bed realBed = beds.get(2);
        assertEquals(0L, col1.getId());
        assertEquals("接待位1", col1.getName());
        assertEquals(1, col1.getReceptionSlot());
        assertEquals(-1L, col2.getId());
        assertEquals("接待位2", col2.getName());
        assertEquals(2, col2.getReceptionSlot());
        assertEquals(5L, realBed.getId());

        assertEquals(Collections.singletonList(11L), col2.getOrderDetailList().stream().map(OrderDetail::getId).collect(Collectors.toList()));
        assertEquals(Arrays.asList(12L, 13L), col1.getOrderDetailList().stream().map(OrderDetail::getId).collect(Collectors.toList()));
        assertEquals(-1L, slot2.getBedId());
        assertEquals(0L, legacy.getBedId());
        assertEquals(0L, productNoBed.getBedId());
    }

    @SuppressWarnings("unchecked")
    @Test
    void schedulingMapKeepsSingleColumnForDefaultStore() {
        Shop shop = new Shop();
        shop.setId(SHOP_ID);

        OrderDetail legacy = receptionDetail(11L, null, START, 45, 11L);
        OrderDetailService service = schedulingMapService(shop, Collections.singletonList(legacy));
        List<Bed> beds = (List<Bed>) service.schedulingMap(bedParam());

        assertEquals(2, beds.size());
        Bed col = beds.get(0);
        assertEquals(0L, col.getId());
        assertEquals("接待", col.getName());
        assertEquals(1, col.getReceptionSlot());
        assertEquals(Collections.singletonList(11L), col.getOrderDetailList().stream().map(OrderDetail::getId).collect(Collectors.toList()));
        assertEquals(0L, legacy.getBedId());
    }

    @SuppressWarnings("unchecked")
    @Test
    void schedulingMapShowsExtraColumnWhenDetailSlotExceedsConfig() {
        Shop shop = new Shop();
        shop.setId(SHOP_ID);
        shop.setReceptionSlotCount(1);

        OrderDetail slot2 = receptionDetail(11L, 2, START, 45, 22L);
        OrderDetailService service = schedulingMapService(shop, Collections.singletonList(slot2));
        List<Bed> beds = (List<Bed>) service.schedulingMap(bedParam());

        List<Bed> receptionCols = beds.stream().filter(b -> Integer.valueOf(0).equals(b.getType())).collect(Collectors.toList());
        assertEquals(2, receptionCols.size());
        assertEquals(Collections.singletonList(11L),
                receptionCols.stream().filter(b -> Integer.valueOf(2).equals(b.getReceptionSlot()))
                        .findFirst().map(b -> b.getOrderDetailList().stream().map(OrderDetail::getId).collect(Collectors.toList()))
                        .orElse(null));
    }

    // ---------- 占位接待按位补 ----------

    private OrderDetail placeholder(Integer slot, LocalDateTime start, int minutes) {
        OrderDetail d = receptionDetail(null, slot, start, minutes, 11L);
        d.setState(1);
        return d;
    }

    @Test
    void missingSlotsAreComputedPerSlot() {
        LocalDateTime end = START.plusMinutes(45);
        assertEquals(Arrays.asList(1, 2), ReceptionScheduled.missingReceptionSlots(2, Collections.emptyList(), START, end));

        List<OrderDetail> slot1Covered = Collections.singletonList(placeholder(1, START, 45));
        assertEquals(Collections.singletonList(2), ReceptionScheduled.missingReceptionSlots(2, slot1Covered, START, end));

        List<OrderDetail> bothCovered = Arrays.asList(placeholder(1, START, 45), placeholder(2, START, 45));
        assertTrue(ReceptionScheduled.missingReceptionSlots(2, bothCovered, START, end).isEmpty());

        // 只有接待位 2 被盖住时，接待位 1 仍要补
        assertEquals(Collections.singletonList(1), ReceptionScheduled.missingReceptionSlots(2,
                Collections.singletonList(placeholder(2, START, 45)), START, end));

        // 历史占位没有 reception_slot，按第 1 位算
        assertEquals(Collections.singletonList(2), ReceptionScheduled.missingReceptionSlots(2,
                Collections.singletonList(placeholder(null, START, 45)), START, end));
    }

    @Test
    void missingSlotsKeepSingleSlotBehavior() {
        LocalDateTime end = START.plusMinutes(45);
        assertEquals(Collections.singletonList(1), ReceptionScheduled.missingReceptionSlots(1, Collections.emptyList(), START, end));
        assertEquals(Collections.singletonList(1), ReceptionScheduled.missingReceptionSlots(1,
                Collections.singletonList(placeholder(1, START.minusMinutes(60), 45)), START, end));
        assertTrue(ReceptionScheduled.missingReceptionSlots(1,
                Collections.singletonList(placeholder(1, START, 45)), START, end).isEmpty());
        // 恰好结束在窗口起点不算重叠
        assertEquals(Collections.singletonList(1), ReceptionScheduled.missingReceptionSlots(1,
                Collections.singletonList(placeholder(1, START.minusMinutes(45), 45)), START, end));
    }

    private ReceptionScheduled scheduledService(Shop shop, List<OrderDetail> dayDetails) {
        ReceptionScheduled scheduled = spy(new ReceptionScheduled());
        ShopService shopService = mock(ShopService.class);
        OrderDetailService detailService = spy(new OrderDetailService());
        OrderDetailMapper mapper = mock(OrderDetailMapper.class);
        ReflectionTestUtils.setField(detailService, "baseMapper", mapper);
        ReflectionTestUtils.setField(scheduled, "shopService", shopService);
        ReflectionTestUtils.setField(scheduled, "orderDetailService", detailService);
        when(shopService.findAvailableShopList()).thenReturn(Collections.singletonList(shop));
        when(mapper.findSimpleListByStartDateAndShop(anyString(), anyLong())).thenReturn(new ArrayList<>(dayDetails));
        doNothing().when(scheduled).appointmentReceptionOrder(any());
        return scheduled;
    }

    private List<OrderDetailDto> capturePlaceholders(ReceptionScheduled scheduled, int times) {
        ArgumentCaptor<OrderDetailDto> captor = ArgumentCaptor.forClass(OrderDetailDto.class);
        verify(scheduled, times(times)).appointmentReceptionOrder(captor.capture());
        return captor.getAllValues();
    }

    private Shop scheduledShop(Integer slotCount) {
        Shop shop = new Shop();
        shop.setId(SHOP_ID);
        shop.setReceptionSlotCount(slotCount);
        shop.setClockInTime("10:00");
        shop.setClockOutTime("22:00");
        return shop;
    }

    @Test
    void placeholderJobFillsBothSlotsForDualSlotStore() {
        ReceptionScheduled scheduled = scheduledService(scheduledShop(2), Collections.emptyList());
        scheduled.buildReceptionDataNew(START);
        List<OrderDetailDto> dtos = capturePlaceholders(scheduled, 2);
        assertEquals(Arrays.asList(1, 2), dtos.stream().map(OrderDetailDto::getReceptionSlot).collect(Collectors.toList()));
        dtos.forEach(dto -> {
            assertEquals(false, dto.getIsUpdateSort());
            assertEquals(Integer.valueOf(45), dto.getDurationMinutes());
            assertEquals(SHOP_ID, dto.getShopId());
        });
    }

    @Test
    void placeholderJobOnlyFillsTheMissingSlot() {
        Shop shop = scheduledShop(2);
        List<OrderDetail> details = Collections.singletonList(placeholder(1, START, 45));
        ReceptionScheduled scheduled = scheduledService(shop, details);
        scheduled.buildReceptionDataNew(START);
        List<OrderDetailDto> dtos = capturePlaceholders(scheduled, 1);
        assertEquals(Collections.singletonList(2), dtos.stream().map(OrderDetailDto::getReceptionSlot).collect(Collectors.toList()));
    }

    @Test
    void placeholderJobKeepsSingleSlotBehavior() {
        // 单接待位门店：窗口内有任意接待明细就不补
        Shop shop = scheduledShop(null);
        ReceptionScheduled covered = scheduledService(shop, Collections.singletonList(receptionDetail(1L, 1, START, 60, 11L)));
        covered.buildReceptionDataNew(START);
        verify(covered, never()).appointmentReceptionOrder(any());

        ReceptionScheduled empty = scheduledService(shop, Collections.emptyList());
        empty.buildReceptionDataNew(START);
        List<OrderDetailDto> dtos = capturePlaceholders(empty, 1);
        assertEquals(Collections.singletonList(1), dtos.stream().map(OrderDetailDto::getReceptionSlot).collect(Collectors.toList()));
    }

    // ---------- 开接待单：校验与按位收占位 ----------

    private OrderDetailService receptionOrderService(Shop shop, List<OrderDetail> occupied, List<OrderDetail> placeholders) {
        OrderDetailService service = spy(new OrderDetailService());
        OrderDetailMapper mapper = mock(OrderDetailMapper.class);
        ReflectionTestUtils.setField(service, "baseMapper", mapper);
        ProjectService projectService = mock(ProjectService.class);
        ReflectionTestUtils.setField(service, "projectService", projectService);
        ShopService shopService = mock(ShopService.class);
        ReflectionTestUtils.setField(service, "shopService", shopService);
        MassagistService massagistService = mock(MassagistService.class);
        ReflectionTestUtils.setField(service, "massagistService", massagistService);
        MassagistSchedulesService schedulesService = spy(new MassagistSchedulesService());
        MassagistSchedulesMapper schedulesMapper = mock(MassagistSchedulesMapper.class);
        ReflectionTestUtils.setField(schedulesService, "baseMapper", schedulesMapper);
        ReflectionTestUtils.setField(service, "massagistSchedulesService", schedulesService);
        RoundScheduleService roundScheduleService = mock(RoundScheduleService.class);
        ReflectionTestUtils.setField(service, "roundScheduleService", roundScheduleService);

        when(projectService.getReceptionProjectId()).thenReturn(3L);
        when(shopService.getById(SHOP_ID)).thenReturn(shop);
        when(shopService.findAvailableById(SHOP_ID)).thenReturn(shop);
        when(mapper.findOverlapListByShopAndTime(anyLong(), any(), any())).thenReturn(occupied);
        when(mapper.findOverlapPlaceholderReceptions(anyLong(), any(), any(), anyInt())).thenReturn(placeholders);
        doReturn(true).when(service).saveBatch(anyCollection());
        doReturn(true).when(service).removeById(any(java.io.Serializable.class));
        List<MassagistSchedules> schedules = Arrays.asList(
                schedule(11L, LocalTime.of(10, 0), LocalTime.of(22, 0)),
                schedule(22L, LocalTime.of(10, 0), LocalTime.of(22, 0)));
        doReturn(schedules).when(schedulesService).simpleListByDateAndShopId(anyString(), anyLong());
        when(schedulesMapper.findListByProjectIdAndShopId(anyLong(), anyString(), anyString())).thenReturn(schedules);
        when(roundScheduleService.receptionOrder(anyLong(), anyString(), anyInt())).thenReturn(Arrays.asList(11L, 22L));
        return service;
    }

    private MassagistSchedules schedule(Long massagistId, LocalTime start, LocalTime end) {
        MassagistSchedules s = new MassagistSchedules();
        s.setMassagistId(massagistId);
        s.setShopId(SHOP_ID);
        s.setStartTime(start);
        s.setEndTime(end);
        return s;
    }

    private OrderDetailDto receptionDto(Integer slot, Integer durationMinutes) {
        OrderDetailDto dto = new OrderDetailDto();
        dto.setShopId(SHOP_ID);
        dto.setType(2);
        dto.setDurationMinutes(durationMinutes);
        dto.setStartTime(START);
        dto.setReceptionSlot(slot);
        dto.setIsUpdateSort(true);
        dto.setMassagistIdList(new ArrayList<>());
        dto.setOrderId(555L);
        return dto;
    }

    @SuppressWarnings("unchecked")
    private List<OrderDetail> savedDetails(OrderDetailService service) {
        ArgumentCaptor<Collection<OrderDetail>> captor = ArgumentCaptor.forClass(Collection.class);
        verify(service).saveBatch(captor.capture());
        return new ArrayList<>(captor.getValue());
    }

    private Shop configuredShop(Integer slotCount) {
        Shop shop = new Shop();
        shop.setId(SHOP_ID);
        shop.setReceptionSlotCount(slotCount);
        shop.setClockInTime("10:00");
        shop.setClockOutTime("22:00");
        return shop;
    }

    @Test
    void createReceptionRejectsSlotBeyondShopConfig() {
        OrderDetailService service = receptionOrderService(configuredShop(1), Collections.emptyList(), Collections.emptyList());
        OrderDetailMapper mapper = (OrderDetailMapper) ReflectionTestUtils.getField(service, "baseMapper");
        assertThrows(BusinessException.class, () -> service.createReceptionDetail(receptionDto(2, 60)));
        verify(mapper, never()).findOverlapPlaceholderReceptions(anyLong(), any(), any(), anyInt());
        verify(service, never()).saveBatch(anyCollection());
    }

    @Test
    void oldCallerWithoutSlotFallsBackToFirstSlot() {
        OrderDetailService service = receptionOrderService(configuredShop(1), Collections.emptyList(), Collections.emptyList());
        OrderDetailMapper mapper = (OrderDetailMapper) ReflectionTestUtils.getField(service, "baseMapper");
        service.createReceptionDetail(receptionDto(null, 60));
        verify(mapper).findOverlapPlaceholderReceptions(eq(SHOP_ID), any(), any(), eq(1));
        List<OrderDetail> saved = savedDetails(service);
        assertEquals(1, saved.size());
        assertEquals(Integer.valueOf(1), saved.get(0).getReceptionSlot());
        assertNull(saved.get(0).getBedId());
    }

    @Test
    void slot2ReceptionOnlyTakesSlot2PlaceholderAndAdoptsItsMassagist() {
        OrderDetail duty = receptionDetail(900L, 2, START.minusMinutes(15), 45, 22L);
        OrderDetailService service = receptionOrderService(configuredShop(2), Collections.emptyList(), Collections.singletonList(duty));
        RoundScheduleService roundScheduleService = (RoundScheduleService) ReflectionTestUtils.getField(service, "roundScheduleService");
        OrderDetailMapper mapper = (OrderDetailMapper) ReflectionTestUtils.getField(service, "baseMapper");

        service.createReceptionDetail(receptionDto(2, 60));

        verify(mapper).findOverlapPlaceholderReceptions(eq(SHOP_ID), any(), any(), eq(2));
        verify(roundScheduleService).revertReceptionTurn(eq(DateUtil.toYYYYMMDD(duty.getStartTime())), eq(SHOP_ID), eq(900L), eq("占位接待转真实接待"));
        List<OrderDetail> saved = savedDetails(service);
        assertEquals(1, saved.size());
        assertEquals(Integer.valueOf(2), saved.get(0).getReceptionSlot());
        assertEquals(Long.valueOf(22L), saved.get(0).getMassagistId(), "谁在接待位2占位谁接客");
        assertNull(saved.get(0).getBedId());
    }

    @Test
    void concurrentReceptionInOtherSlotPicksTheFreeMassagist() {
        // 接待位1 已有 11 在接，接待位2 新开一张不指定人：只能派 22
        OrderDetail occupiedSlot1 = receptionDetail(800L, 1, START, 60, 11L);
        OrderDetailService service = receptionOrderService(configuredShop(2), Collections.singletonList(occupiedSlot1), Collections.emptyList());
        service.createReceptionDetail(receptionDto(2, 60));
        List<OrderDetail> saved = savedDetails(service);
        assertEquals(1, saved.size());
        assertEquals(Integer.valueOf(2), saved.get(0).getReceptionSlot());
        assertEquals(Long.valueOf(22L), saved.get(0).getMassagistId());
    }
}
