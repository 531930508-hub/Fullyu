package com.macro.mall.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.annotations.ApiModel;
import io.swagger.annotations.ApiModelProperty;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * 门店某天的服务队基准顺序快照。
 *
 * @author reception
 * @date 2026/12/27
 */
@Getter
@Setter
@TableName("s_shop_queue_day_order")
@ApiModel(value = "ShopQueueDayOrder对象", description = "门店每日轮牌顺序快照")
public class ShopQueueDayOrder extends BaseEntity {

    @ApiModelProperty("门店id")
    private Long shopId;

    @ApiModelProperty("排班日期")
    @JsonFormat(pattern = "yyyy-MM-dd")
    private LocalDate day;

    @ApiModelProperty("疗愈师id")
    private Long massagistId;

    @ApiModelProperty("当天基准顺序 1..n")
    private Integer position;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @TableField(value = "update_time", fill = FieldFill.UPDATE)
    @ApiModelProperty(hidden = true)
    private LocalDateTime updateTime;
}
