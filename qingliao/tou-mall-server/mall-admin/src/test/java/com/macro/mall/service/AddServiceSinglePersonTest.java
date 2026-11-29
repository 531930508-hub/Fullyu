package com.macro.mall.service;

import com.macro.mall.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 加钟按人开单：人数恒为 1。
 * 到店支付路径会按人头拆单，若不拦住，2 位加钟会拆成两张都挂同一张原单的单子，
 * 第二位按第一位客人的原单定价、原疗愈师优先也指向对方。
 */
class AddServiceSinglePersonTest {

    @Test
    void addServiceWithOnePersonIsAllowed() {
        assertDoesNotThrow(() -> OrderDetailService.assertAddServiceSinglePerson(1, 100L, 1));
        assertDoesNotThrow(() -> OrderDetailService.assertAddServiceSinglePerson(1, null, 1));
    }

    @Test
    void addServiceWithTwoPersonsIsRejected() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> OrderDetailService.assertAddServiceSinglePerson(1, 100L, 2));
        assertTrue(ex.getMessage().contains("加钟按人开单"));
    }

    @Test
    void fromOrderIdAloneCountsAsAddService() {
        //小程序加钟只传 fromOrderId 不传 addType
        assertThrows(BusinessException.class,
                () -> OrderDetailService.assertAddServiceSinglePerson(null, 100L, 2));
        assertThrows(BusinessException.class,
                () -> OrderDetailService.assertAddServiceSinglePerson(null, 100L, 3));
    }

    @Test
    void normalMultiPersonBookingIsUntouched() {
        //多人同行新建：不挂来源订单、addType 为 0/空，照旧按人头拆单
        assertDoesNotThrow(() -> OrderDetailService.assertAddServiceSinglePerson(null, null, 3));
        assertDoesNotThrow(() -> OrderDetailService.assertAddServiceSinglePerson(0, 0L, 3));
        assertDoesNotThrow(() -> OrderDetailService.assertAddServiceSinglePerson(0, null, 2));
    }
}