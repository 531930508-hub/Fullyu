package com.macro.mall.controller;

import com.macro.mall.bo.AdminUserDetails;
import com.macro.mall.common.api.CommonResult;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.config.ContextMixin;
import com.macro.mall.service.JointBenefitService;
import io.swagger.annotations.Api;
import io.swagger.annotations.ApiOperation;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * 499 联合权益（轻疗售卖）。
 *
 * <p>小程序端：下单、模拟支付、权益中心状态。
 * 后台端：分页、退款试算、整单退款、失败任务补发。</p>
 */
@RestController
@RequestMapping("/jointBenefit")
@Api(tags = "联合权益")
public class JointBenefitController implements ContextMixin {

    private final JointBenefitService service;

    public JointBenefitController(JointBenefitService service) {
        this.service = service;
    }

    @PostMapping("/order")
    @ApiOperation("创建联合权益订单（汇付小程序支付）")
    public CommonResult order(@RequestBody(required = false) Map<String, Object> params) {
        return CommonResult.success(service.createOrder(requireCustomer(), params));
    }

    @PostMapping("/order/mock")
    @ApiOperation("测试环境模拟支付（仅 -Dfullyu.test-mode=true 可用）")
    public CommonResult mockPay(@RequestBody(required = false) Map<String, Object> params) {
        String orderSn = params == null ? null : stringValue(params.get("orderSn"));
        if (orderSn == null) {
            throw new BusinessException("缺少联合权益订单号");
        }
        return CommonResult.success(service.mockPay(requireCustomer(), orderSn));
    }

    @GetMapping("/status")
    @ApiOperation("联合权益权益中心状态")
    public CommonResult status(@RequestParam(required = false) String orderSn) {
        return CommonResult.success(service.status(requireCustomer(), orderSn));
    }

    @GetMapping("/admin/page")
    @ApiOperation("后台：联合权益订单分页")
    public CommonResult adminPage(@RequestParam Map<String, Object> params) {
        return CommonResult.success(service.adminPage(params));
    }

    @GetMapping("/admin/preview")
    @ApiOperation("后台：联合权益退款试算")
    public CommonResult adminPreview(@RequestParam String orderSn) {
        return CommonResult.success(service.adminPreview(orderSn));
    }

    @PostMapping("/admin/refund")
    @ApiOperation("后台：联合权益整单退款")
    public CommonResult adminRefund(@RequestBody Map<String, Object> params) {
        String orderSn = stringValue(params.get("orderSn"));
        if (orderSn == null) {
            throw new BusinessException("缺少联合权益订单号");
        }
        String reason = stringValue(params.get("reason"));
        return CommonResult.success(service.refund(orderSn, reason, currentAdminId()));
    }

    @PostMapping("/admin/retry")
    @ApiOperation("后台：补发失败的联合权益任务")
    public CommonResult adminRetry(@RequestBody Map<String, Object> params) {
        String orderSn = stringValue(params.get("orderSn"));
        if (orderSn == null) {
            throw new BusinessException("缺少联合权益订单号");
        }
        return CommonResult.success(service.adminRetry(orderSn));
    }

    private Long requireCustomer() {
        Long customerId = curCustomerId();
        if (customerId == null) {
            throw new BusinessException("请先登录", 401);
        }
        return customerId;
    }

    private Long currentAdminId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AdminUserDetails) {
            return ((AdminUserDetails) authentication.getPrincipal()).getUmsAdmin().getId();
        }
        return null;
    }

    private String stringValue(Object value) {
        if (value == null) {
            return null;
        }
        String text = value.toString().trim();
        return text.isEmpty() ? null : text;
    }
}