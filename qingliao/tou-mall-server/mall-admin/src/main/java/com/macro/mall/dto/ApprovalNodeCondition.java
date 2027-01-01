package com.macro.mall.dto;

import io.swagger.annotations.ApiModel;
import io.swagger.annotations.ApiModelProperty;
import lombok.Getter;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;

/**
 * 审批节点生效条件：节点内条件按 logic（ALL 满足全部 / OR 满足任一）组合，空表示无条件生效。
 *
 * @author Full愈
 * @date 2027/01/01
 */
@Getter
@Setter
@ApiModel(value = "ApprovalNodeCondition", description = "审批节点生效条件")
public class ApprovalNodeCondition {

    public static final String LOGIC_ALL = "ALL";
    public static final String LOGIC_OR = "OR";

    @ApiModelProperty("ALL 满足全部 / OR 满足任一")
    private String logic;

    @ApiModelProperty("条件列表")
    private List<Item> items = new ArrayList<>();

    @Getter
    @Setter
    @ApiModel(value = "ApprovalNodeConditionItem", description = "单条节点条件")
    public static class Item {

        @ApiModelProperty("条件字段：leave.sameDay / requester.shopManager / refund.amount")
        private String field;

        @ApiModelProperty("比较方式：eq / gt / gte / lt / lte")
        private String op;

        @ApiModelProperty("比较值")
        private Object value;
    }
}
