package com.macro.mall.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.annotations.ApiModel;
import io.swagger.annotations.ApiModelProperty;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * 门店轮牌游标：记住最近一次轮牌的起点是哪个人，不是按日历天算相位。
 *
 * @author reception
 * @date 2026/12/24
 */
@Getter
@Setter
@TableName("s_shop_queue_cursor")
@ApiModel(value = "ShopQueueCursor对象", description = "门店轮牌游标")
public class ShopQueueCursor {

    @TableId(type = IdType.INPUT)
    @ApiModelProperty("门店id")
    private Long shopId;

    @ApiModelProperty("最近一次轮牌起点疗愈师id")
    private Long lastStartMassagistId;

    @ApiModelProperty("最近一次起点对应日期")
    @JsonFormat(pattern = "yyyy-MM-dd")
    private LocalDate lastStartDate;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @TableField(value = "update_time", fill = FieldFill.UPDATE)
    @ApiModelProperty(hidden = true)
    private LocalDateTime updateTime;
}
