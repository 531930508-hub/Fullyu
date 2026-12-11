package com.macro.mall.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.macro.mall.entity.JointBenefitTask;
import org.apache.ibatis.annotations.Mapper;

/** 联合权益发放/撤销任务。 */
@Mapper
public interface JointBenefitTaskMapper extends BaseMapper<JointBenefitTask> {
}