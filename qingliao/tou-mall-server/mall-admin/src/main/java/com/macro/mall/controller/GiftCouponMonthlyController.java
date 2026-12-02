package com.macro.mall.controller;

import com.macro.mall.bo.AdminUserDetails;
import com.macro.mall.common.api.CommonResult;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.GiftCouponMonthlyRule;
import com.macro.mall.model.UmsAdmin;
import com.macro.mall.model.UmsRole;
import com.macro.mall.service.GiftCouponMonthlyService;
import com.macro.mall.service.UmsAdminService;
import io.swagger.annotations.Api;
import io.swagger.annotations.ApiOperation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 月度自动赠券（免审批）
 *
 * @author fullyu
 * @date 2026/12/02
 */
@RestController
@RequestMapping("/giftCouponMonthly")
@Api(tags = "月度自动赠券")
public class GiftCouponMonthlyController {

    @Autowired
    GiftCouponMonthlyService service;
    @Autowired
    private UmsAdminService umsAdminService;

    /** 名单含客户手机号且免审批直发券，仅超级管理员可维护（与前端按钮可见性保持一致） */
    private UmsAdmin requireSuperAdmin() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || !(auth.getPrincipal() instanceof AdminUserDetails)) {
            throw new BusinessException("请先登录后台");
        }
        UmsAdmin admin = ((AdminUserDetails) auth.getPrincipal()).getUmsAdmin();
        if (admin == null || admin.getId() == null) {
            throw new BusinessException("请先登录后台");
        }
        List<UmsRole> roles = umsAdminService.getRoleList(admin.getId());
        boolean superAdmin = roles != null && roles.stream()
                .anyMatch(role -> role.getName() != null && "超级管理员".equals(role.getName().trim()));
        if (!superAdmin) {
            throw new BusinessException("仅超级管理员可维护月度赠券");
        }
        return admin;
    }

    @GetMapping("/rules")
    @ApiOperation("规则列表（含本月发放状态）")
    public CommonResult rules() {
        requireSuperAdmin();
        return CommonResult.success(service.listRules());
    }

    @PostMapping("/rules")
    @ApiOperation("新增规则")
    public CommonResult addRule(@RequestBody GiftCouponMonthlyRule rule) {
        UmsAdmin admin = requireSuperAdmin();
        return CommonResult.success(service.addRule(rule, admin.getId()));
    }

    @PutMapping("/rules/{id}")
    @ApiOperation("修改规则（手机号/张数/单券价值/启停）")
    public CommonResult updateRule(@PathVariable Long id, @RequestBody GiftCouponMonthlyRule rule) {
        requireSuperAdmin();
        return CommonResult.success(service.updateRule(id, rule));
    }

    @DeleteMapping("/rules/{id}")
    @ApiOperation("删除规则（历史发放记录保留）")
    public CommonResult deleteRule(@PathVariable Long id) {
        requireSuperAdmin();
        service.removeRule(id);
        return CommonResult.success();
    }

    @PostMapping("/run")
    @ApiOperation("立即发放本月（补发当月尚未成功的规则）")
    public CommonResult run() {
        requireSuperAdmin();
        return CommonResult.success(service.issueCurrentMonth());
    }

    @GetMapping("/issues")
    @ApiOperation("发放记录")
    public CommonResult issues(@RequestParam(required = false) String period,
                               @RequestParam(defaultValue = "1") int page,
                               @RequestParam(defaultValue = "20") int size) {
        requireSuperAdmin();
        return CommonResult.success(service.listIssues(period, page, size));
    }
}