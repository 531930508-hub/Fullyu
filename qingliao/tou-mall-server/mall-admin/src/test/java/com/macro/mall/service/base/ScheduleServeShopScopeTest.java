package com.macro.mall.service.base;

import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.Massagist;
import com.macro.mall.entity.MassagistSchedules;
import com.macro.mall.service.MassagistSchedulesService;
import com.macro.mall.service.MassagistService;
import com.macro.mall.utils.DateUtil;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 排班可见性按「接单门店」：调入本店的调店段要能看到，跨店档案也不能把整页拒掉。
 */
class ScheduleServeShopScopeTest {

    private static final LocalDate DAY = LocalDate.of(2026, 12, 6);
    private static final String DAY_TEXT = DateUtil.toYYYYMMDD(DAY);

    @AfterEach
    void clearScope() {
        ShopScopeHolder.clear();
    }

    private static MassagistSchedules transferRow() {
        MassagistSchedules row = new MassagistSchedules();
        row.setId(6066L);
        row.setMassagistId(5L);
        row.setShopId(8L);
        row.setTargetShopId(1L);
        row.setSchedulesType(1L);
        row.setDay(DAY);
        return row;
    }

    @Test
    void 受限账号_可见条件同时覆盖所属店和接单门店() {
        ShopScopeHolder.set(new ShopScope(false, Collections.singletonList(1L), null));
        QueryWrapper<MassagistSchedules> wrapper = new QueryWrapper<>();

        new ExposedService().applyScope(wrapper, new HashMap<>());

        String sql = wrapper.getSqlSegment().toUpperCase();
        assertTrue(sql.contains("SHOP_ID"), sql);
        assertTrue(sql.contains("TARGET_SHOP_ID"), sql);
        assertTrue(sql.contains("OR"), sql);
    }

    @Test
    void 全局账号_不加门店条件() {
        ShopScopeHolder.set(ShopScope.allShops());
        QueryWrapper<MassagistSchedules> wrapper = new QueryWrapper<>();

        new ExposedService().applyScope(wrapper, new HashMap<>());

        assertFalse(wrapper.getSqlSegment().toUpperCase().contains("TARGET_SHOP_ID"));
    }

    @Test
    void 没有授权门店_仍然拒绝() {
        ShopScopeHolder.set(new ShopScope(false, Collections.emptyList(), null));

        BusinessException error = assertThrows(BusinessException.class,
                () -> new ExposedService().applyScope(new QueryWrapper<>(), new HashMap<>()));

        assertEquals("当前账号尚未配置可查看门店", error.getMessage());
    }

    @Test
    void 明细补齐_跨店档案走展示型读取不触发实体校验() {
        MassagistSchedulesService service = spy(new MassagistSchedulesService());
        MassagistService massagists = mock(MassagistService.class);
        ReflectionTestUtils.setField(service, "massagistService", massagists);

        Massagist ashe = new Massagist();
        ashe.setId(5L);
        ashe.setName("阿舍");
        ashe.setShopId(8L);
        when(massagists.listByIdsAcrossShops(anyCollection())).thenReturn(Collections.singletonList(ashe));

        MassagistSchedules row = transferRow();
        doReturn(Collections.singletonList(5L)).when(service).getMassagistSchedulesList(DAY_TEXT, 1L);

        service.buildDetail(new ArrayList<>(Collections.singletonList(row)));

        assertEquals("阿舍", row.getMassagistName());
        assertEquals(8L, row.getMassagistShopId());
        assertEquals(1, row.getSequence());
        verify(massagists, never()).listByIds(anyCollection());
    }

    @Test
    void 排序列表_并入当天调入本店的在职人员() {
        MassagistService service = spy(new MassagistService());
        MassagistSchedulesService schedules = mock(MassagistSchedulesService.class);
        ReflectionTestUtils.setField(service, "massagistSchedulesService", schedules);

        Massagist own = new Massagist();
        own.setId(7L);
        own.setShopId(1L);
        own.setName("阿蓝");
        own.setStatus(1);
        doReturn(Collections.singletonList(own)).when(service).list(any(Wrapper.class));

        Massagist inbound = new Massagist();
        inbound.setId(5L);
        inbound.setShopId(8L);
        inbound.setName("阿舍");
        inbound.setStatus(1);
        doReturn(Collections.singletonList(inbound)).when(service).listByIdsAcrossShops(anyCollection());
        when(schedules.getMassagistSchedulesList(DAY_TEXT, 1L)).thenReturn(java.util.Arrays.asList(5L, 7L));

        List<Massagist> result = service.sortListNew(DAY_TEXT, 1L);

        assertEquals(java.util.Arrays.asList(5L, 7L),
                result.stream().map(Massagist::getId).collect(Collectors.toList()));
        assertEquals(1, result.get(0).getSequence());
        assertEquals(2, result.get(1).getSequence());
    }

    /** 把 protected 的 applyShopScope 暴露给测试 */
    static class ExposedService extends MassagistSchedulesService {
        void applyScope(QueryWrapper<MassagistSchedules> wrapper, Map<String, Object> params) {
            applyShopScope(wrapper, params);
        }
    }
}