package com.macro.mall.incentive.controller;

import com.macro.mall.annotation.ExportLog;
import com.macro.mall.common.api.CommonResult;
import com.macro.mall.incentive.calc.IncentiveMath;
import com.macro.mall.incentive.dto.IncentiveAdjustmentSaveRequest;
import com.macro.mall.incentive.dto.IncentiveAdjustmentView;
import com.macro.mall.incentive.service.IncentiveAdjustmentService;
import io.swagger.annotations.Api;
import io.swagger.annotations.ApiOperation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URLEncoder;
import java.util.Map;

/**
 * 激励中心结算调整接口。维护角色与门店范围统一在 IncentiveAdjustmentService 中校验。
 */
@RestController
@RequestMapping("/incentive/adjustments")
@Api(tags = "激励中心结算调整")
public class IncentiveAdjustmentController {

    @Autowired
    private IncentiveAdjustmentService adjustmentService;

    @GetMapping
    @ApiOperation("分页查询结算调整")
    public CommonResult<Map<String, Object>> page(
            @RequestParam(required = false) String month,
            @RequestParam(required = false) Long shopId,
            @RequestParam(required = false) Long massagistId,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") Integer page,
            @RequestParam(defaultValue = "20") Integer size) {
        return CommonResult.success(adjustmentService.page(month, shopId, massagistId, keyword, page, size));
    }

    @PostMapping
    @ApiOperation("新增结算调整")
    public CommonResult<IncentiveAdjustmentView> save(@RequestBody IncentiveAdjustmentSaveRequest request) {
        return CommonResult.success(adjustmentService.save(request));
    }

    @DeleteMapping("/{id}")
    @ApiOperation("删除结算调整")
    public CommonResult<Boolean> delete(@PathVariable Long id) {
        return CommonResult.success(adjustmentService.delete(id));
    }

    @PostMapping("/import")
    @ApiOperation("导入结算调整")
    public CommonResult<Integer> importExcel(@RequestPart("file") MultipartFile file) {
        return CommonResult.success(adjustmentService.importExcel(file));
    }

    @GetMapping("/export")
    @ApiOperation("导出结算调整 CSV")
    @ExportLog(module = "incentive_salary_adjustment", value = "结算调整")
    public void export(@RequestParam(required = false) String month,
                       @RequestParam(required = false) Long shopId,
                       @RequestParam(required = false) Long massagistId,
                       @RequestParam(required = false) String keyword,
                       HttpServletResponse response) throws IOException {
        String csv = adjustmentService.exportCsv(month, shopId, massagistId, keyword);
        String selected = month == null || month.trim().isEmpty()
                ? IncentiveMath.currentMonth() : IncentiveMath.normalizeMonth(month.trim());
        String filename = URLEncoder.encode("结算调整-" + selected + ".csv", "UTF-8")
                .replace("+", "%20");
        response.setCharacterEncoding("UTF-8");
        response.setContentType("text/csv;charset=UTF-8");
        response.setHeader("Content-Disposition", "attachment; filename*=UTF-8''" + filename);
        response.getWriter().write(csv);
        response.getWriter().flush();
    }
}