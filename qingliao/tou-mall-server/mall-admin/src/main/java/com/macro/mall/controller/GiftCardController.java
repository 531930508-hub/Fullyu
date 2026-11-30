package com.macro.mall.controller;

import com.macro.mall.annotation.ExportLog;
import com.macro.mall.bo.AdminUserDetails;
import com.macro.mall.common.api.CommonResult;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.config.ContextMixin;
import com.macro.mall.entity.GiftCard;
import com.macro.mall.service.GiftCardPaymentService;
import com.macro.mall.service.GiftCardService;
import io.swagger.annotations.Api;
import io.swagger.annotations.ApiOperation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * 礼品卡表
 *
 * @author zkl
 * @date 2025/07/10
 */
@RestController
@RequestMapping("/giftCard")
@Api(tags = "礼品卡表")
public class GiftCardController implements ContextMixin {
    @Autowired
    GiftCardService giftCardService;
    @Autowired
    GiftCardPaymentService giftCardPaymentService;

    @GetMapping("/page")
    @ApiOperation("分页查询")
    public CommonResult page(@RequestParam Map<String, Object> params) {
        return CommonResult.success(giftCardService.pageInfo(params));
    }

    @PostMapping("/batch/save")
    @ApiOperation("批量添加")
    public CommonResult batchSave(@RequestBody GiftCard giftCard) {
        giftCardService.batchAdd(giftCard);
        return CommonResult.success();
    }

    @PostMapping("/import/batch/save")
    @ApiOperation("excel批量添加")
    public CommonResult importBatchSave(@RequestPart("file") MultipartFile file, @RequestParam Long shopId, @RequestParam Long createUser) {
        giftCardService.importBatchSave(file, shopId, createUser);
        return CommonResult.success();
    }

    @PostMapping("/distribution")
    @ApiOperation("发放礼品卡")
    public CommonResult distribution(@RequestParam Long id, @RequestParam Long distributionUser) {
        giftCardService.distribution(id, distributionUser);
        return CommonResult.success();
    }

    @PostMapping("/batch/distribution")
    @ApiOperation("批量发放礼品卡")
    public CommonResult batchDistribution(@RequestParam Long distributionUser, @RequestBody List<Long> ids) {
        giftCardService.batchDistribution(ids, distributionUser);
        return CommonResult.success();
    }

    @PostMapping("/failure")
    @ApiOperation("失效礼品卡")
    public CommonResult failure(@RequestParam Long id) {
        giftCardService.failure(id);
        return CommonResult.success();
    }

    @PostMapping("/batch/failure")
    @ApiOperation("失效礼品卡")
    public CommonResult batchFailure(@RequestBody List<Long> ids) {
        giftCardService.batchFailure(ids);
        return CommonResult.success();
    }


    @PostMapping("/receive")
    @ApiOperation("客户通过卡密接收礼品卡")
    public CommonResult receive(@RequestParam String password) {
        Long customerId = curCustomerId();
        return CommonResult.success(giftCardService.receive(customerId, password));
    }

    @GetMapping("/prepaid/page")
    @ApiOperation("礼品卡预收台账")
    public CommonResult prepaidPage(@RequestParam Map<String, Object> params) {
        return CommonResult.success(giftCardService.prepaidPage(params));
    }

    @GetMapping("/export")
    @ApiOperation("导出")
    @ExportLog(module = "gift_card", value = "礼品卡列表")
    public void export(@RequestParam Map<String, Object> params) {
        giftCardService.export(params);
    }

    @PostMapping("/pay/create")
    @ApiOperation("发起二维码收款（支付宝/微信）")
    public CommonResult payCreate(@RequestBody Map<String, Object> body) {
        return CommonResult.success(giftCardPaymentService.createQrPayment(
                parseLong(body.get("giftCardId")), (String) body.get("method"),
                parseAmount(body.get("amount")), currentAdminId()));
    }

    @PostMapping("/pay/bank")
    @ApiOperation("银行转账登记收款")
    public CommonResult payBank(@RequestBody Map<String, Object> body) {
        return CommonResult.success(giftCardPaymentService.bankConfirm(
                parseLong(body.get("giftCardId")), parseAmount(body.get("amount")),
                body.get("receiveDate") == null ? null : String.valueOf(body.get("receiveDate")),
                body.get("remark") == null ? null : String.valueOf(body.get("remark")),
                currentAdminId()));
    }

    @GetMapping("/pay/status")
    @ApiOperation("查询收款单状态（前端轮询）")
    public CommonResult payStatus(@RequestParam String orderSn) {
        return CommonResult.success(giftCardPaymentService.payStatus(orderSn));
    }

    @PostMapping("/pay/cancel")
    @ApiOperation("取消未支付的收款码")
    public CommonResult payCancel(@RequestBody Map<String, Object> body) {
        giftCardPaymentService.cancel(String.valueOf(body.get("orderSn")), currentAdminId());
        return CommonResult.success();
    }

    @PostMapping("/pay/mock")
    @ApiOperation("测试环境模拟支付")
    public CommonResult payMock(@RequestBody Map<String, Object> body) {
        return CommonResult.success(giftCardPaymentService.mockPay(String.valueOf(body.get("orderSn"))));
    }

    @GetMapping("/payment/page")
    @ApiOperation("收款记录")
    public CommonResult paymentPage(@RequestParam Map<String, Object> params) {
        return CommonResult.success(giftCardPaymentService.paymentPage(params));
    }

    @PostMapping("/payment/void")
    @ApiOperation("作废待核对的收款记录")
    public CommonResult paymentVoid(@RequestBody Map<String, Object> body) {
        giftCardPaymentService.voidReview(parseLong(body.get("id")),
                body.get("reason") == null ? null : String.valueOf(body.get("reason")),
                currentAdminId());
        return CommonResult.success();
    }

    private Long currentAdminId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AdminUserDetails) {
            return ((AdminUserDetails) authentication.getPrincipal()).getUmsAdmin().getId();
        }
        return null;
    }

    private Long parseLong(Object value) {
        if (value == null || String.valueOf(value).trim().isEmpty()) {
            return null;
        }
        try {
            return Long.valueOf(String.valueOf(value).trim());
        } catch (NumberFormatException e) {
            throw new BusinessException("参数格式错误");
        }
    }

    private BigDecimal parseAmount(Object value) {
        if (value == null || String.valueOf(value).trim().isEmpty()) {
            return null;
        }
        try {
            return new BigDecimal(String.valueOf(value).trim());
        } catch (NumberFormatException e) {
            throw new BusinessException("收款金额格式错误");
        }
    }
}
