package com.macro.mall.mapper;

import com.macro.mall.entity.GiftCard;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

/**
 * 礼品卡表 Mapper 接口
 * @author zkl
 * @date 2025/07/10
 */
@Mapper
public interface GiftCardMapper extends BaseMapper<GiftCard> {

    @Select("SELECT * FROM s_gift_card WHERE id = #{id} FOR UPDATE")
    GiftCard selectForUpdateById(@Param("id") Long id);
}
