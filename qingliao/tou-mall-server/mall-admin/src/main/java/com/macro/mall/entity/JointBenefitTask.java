package com.macro.mall.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * 联合权益发放/撤销任务。按 (order_sn, task_type) 唯一，调度器按 next_retry_at 重试。
 */
@Getter
@Setter
@TableName("s_joint_benefit_task")
public class JointBenefitTask extends BaseEntity {

    public static final String LOCAL_COUPONS = "LOCAL_COUPONS";
    public static final String CRM_CARD = "CRM_CARD";
    public static final String PUSH_PRESENCE = "PUSH_PRESENCE";
    public static final String PUSH_SHIXU = "PUSH_SHIXU";

    public static final String STATUS_PENDING = "PENDING";
    public static final String STATUS_RUNNING = "RUNNING";
    public static final String STATUS_SUCCESS = "SUCCESS";
    public static final String STATUS_FAILED = "FAILED";
    public static final String STATUS_CANCELED = "CANCELED";

    private String orderSn;
    private String taskType;
    private String status;
    private Integer attempts;
    private String lastError;
    private LocalDateTime nextRetryAt;

    @TableField(value = "update_time", fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
}