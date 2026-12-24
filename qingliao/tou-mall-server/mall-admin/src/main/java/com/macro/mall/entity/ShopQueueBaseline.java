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
 * 门店轮牌基准顺序（版本化）：同一 effective_from 的行组成一版完整名单。
 *
 * @author reception
 * @date 2026/12/24
 */
@Getter
@Setter
@TableName("s_shop_queue_baseline")
@ApiModel(value = "ShopQueueBaseline对象", description = "门店轮牌基准顺序")
public class ShopQueueBaseline extends BaseEntity {

    @ApiModelProperty("门店id")
    private Long shopId;

    @ApiModelProperty("生效日期（含当天）")
    @JsonFormat(pattern = "yyyy-MM-dd")
    private LocalDate effectiveFrom;

    @ApiModelProperty("疗愈师id")
    private Long massagistId;

    @ApiModelProperty("基准顺序 1..n")
    private Integer position;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @TableField(value = "update_time", fill = FieldFill.UPDATE)
    @ApiModelProperty(hidden = true)
    private LocalDateTime updateTime;
}
