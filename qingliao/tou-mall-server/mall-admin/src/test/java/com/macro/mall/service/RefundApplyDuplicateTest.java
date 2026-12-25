package com.macro.mall.service;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.Order;
import com.macro.mall.entity.RefundApply;
import com.macro.mall.enums.OrderState;
import com.macro.mall.mapper.RefundApplyMapper;
import com.macro.mall.service.approval.RefundApplyService;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 同一订单已有审批中的退款申请时，即使订单状态被外部改乱也不能再生成第二张审批和待办。
 */
@ExtendWith(MockitoExtension.class)
class RefundApplyDuplicateTest {

    private static final long ORDER_ID = 9301L;

    @Mock
    private OrderService orderService;
    @Mock
    private RefundApplyMapper refundApplyMapper;

    private RefundApplyService service;

    @BeforeEach
    void setUp() {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), ""), RefundApply.class);
        service = new RefundApplyService();
        ReflectionTestUtils.setField(service, "baseMapper", refundApplyMapper);
        ReflectionTestUtils.setField(service, "orderService", orderService);
    }

    @Test
    @DisplayName("订单已有审批中的退款申请：再次提交直接拒绝，不建第二张审批")
    void rejectsDuplicateRefundApplyWhenApprovingExists() {
        Order order = new Order();
        order.setId(ORDER_ID);
        order.setState(OrderState.PAID_NOT_COMMENT.getValue());
        when(orderService.getById(ORDER_ID)).thenReturn(order);
        when(refundApplyMapper.selectCount(any())).thenReturn(1L);

        RefundApply apply = new RefundApply();
        apply.setOrderId(ORDER_ID);

        BusinessException ex = assertThrows(BusinessException.class, () -> service.add(apply));

        assertEquals("已存在退款审批，无需重复提交", ex.getMessage());
        verify(orderService, never()).updateById(any());
    }
}
