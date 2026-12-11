package com.macro.mall.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.macro.mall.entity.JointBenefitOrder;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

/** 联合权益订单。 */
@Mapper
public interface JointBenefitOrderMapper extends BaseMapper<JointBenefitOrder> {

    @Select("SELECT * FROM s_joint_benefit_order WHERE order_sn=#{orderSn} FOR UPDATE")
    JointBenefitOrder selectForUpdateBySn(@Param("orderSn") String orderSn);

    @Select("SELECT * FROM s_joint_benefit_order WHERE order_sn=#{orderSn}")
    JointBenefitOrder selectBySn(@Param("orderSn") String orderSn);
}