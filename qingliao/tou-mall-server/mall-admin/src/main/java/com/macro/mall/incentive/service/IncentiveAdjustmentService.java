package com.macro.mall.incentive.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.github.pagehelper.PageHelper;
import com.github.pagehelper.PageInfo;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.Massagist;
import com.macro.mall.entity.SalaryOtherAmount;
import com.macro.mall.entity.Shop;
import com.macro.mall.incentive.calc.IncentiveMath;
import com.macro.mall.incentive.dto.IncentiveAdjustmentSaveRequest;
import com.macro.mall.incentive.dto.IncentiveAdjustmentView;
import com.macro.mall.model.UmsAdmin;
import com.macro.mall.service.MassagistService;
import com.macro.mall.service.SalaryOtherAmountService;
import com.macro.mall.service.UmsAdminService;
import com.macro.mall.service.shop.ShopService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 激励中心的薪资调整入口。底层仍落在 s_salary_other_amount，
 * 旧“劳务服务费设置”菜单保留兼容，但新入口以本服务为准。
 */
@Service
public class IncentiveAdjustmentService {

    @Autowired
    private SalaryOtherAmountService salaryOtherAmountService;

    @Autowired
    private MassagistService massagistService;

    @Autowired
    private ShopService shopService;

    @Autowired
    private UmsAdminService adminService;

    @Autowired
    private IncentiveAccessService accessService;

    public Map<String, Object> page(String month, Long requestedShopId, Long massagistId,
                                    String keyword, Integer pageNo, Integer pageSize) {
        accessService.requireAdjuster();
        String selected = selectedMonth(month);
        Long shopId = resolveShopId(requestedShopId);
        int no = pageNo == null || pageNo < 1 ? 1 : pageNo;
        int size = pageSize == null || pageSize < 1 ? 20 : Math.min(pageSize, 200);
        LambdaQueryWrapper<SalaryOtherAmount> wrapper = buildWrapper(selected, shopId, massagistId, keyword);
        PageHelper.startPage(no, size);
        List<SalaryOtherAmount> rows = salaryOtherAmountService.list(wrapper);
        long total = new PageInfo<>(rows).getTotal();
        List<IncentiveAdjustmentView> list = toViews(rows);

        List<SalaryOtherAmount> all = salaryOtherAmountService.list(wrapper);
        BigDecimal increase = BigDecimal.ZERO;
        BigDecimal decrease = BigDecimal.ZERO;
        for (SalaryOtherAmount row : all) {
            BigDecimal amount = money(row.getAmount());
            if (isIncrease(row.getType())) {
                increase = increase.add(amount);
            } else {
                decrease = decrease.add(amount);
            }
        }
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("count", all.size());
        summary.put("increase", scale(increase));
        summary.put("decrease", scale(decrease));
        summary.put("net", scale(increase.subtract(decrease)));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("month", selected);
        result.put("shopId", shopId);
        result.put("list", list);
        result.put("total", total);
        result.put("pageNum", no);
        result.put("pageSize", size);
        result.put("summary", summary);
        return result;
    }

    @Transactional(rollbackFor = Exception.class)
    public IncentiveAdjustmentView save(IncentiveAdjustmentSaveRequest request) {
        accessService.requireAdjuster();
        if (request == null || request.getMassagistId() == null) {
            throw new BusinessException("请选择疗愈师");
        }
        if (request.getType() == null || (request.getType() != 0 && request.getType() != 1)) {
            throw new BusinessException("请选择调整类型");
        }
        if (request.getAmount() == null || request.getAmount().signum() <= 0) {
            throw new BusinessException("调整金额必须大于 0");
        }
        if (!StringUtils.hasText(request.getTitle())) {
            throw new BusinessException("请填写动账标题");
        }
        String selected = selectedMonth(request.getMonthCode());
        Massagist massagist = massagistService.getByIdAcrossShops(request.getMassagistId());
        if (massagist == null) {
            throw new BusinessException("疗愈师档案不存在");
        }
        Long shopId = massagist.getShopId();
        if (shopId == null || shopId <= 0) {
            throw new BusinessException("疗愈师未绑定门店，无法录入调整");
        }
        accessService.requireShopAccess(shopId);
        if (request.getShopId() != null && !shopId.equals(request.getShopId())) {
            throw new BusinessException("疗愈师当前不属于所选门店，请刷新后重试");
        }
        SalaryOtherAmount entity = new SalaryOtherAmount();
        entity.setMonthCode(selected);
        entity.setMassagistId(massagist.getId());
        entity.setShopId(shopId);
        entity.setType(request.getType());
        entity.setAmount(request.getAmount().setScale(2, RoundingMode.HALF_UP));
        entity.setTitle(request.getTitle().trim());
        entity.setContent(request.getContent() == null ? null : request.getContent().trim());
        entity.setCreateUser(accessService.currentAdmin().getId());
        salaryOtherAmountService.save(entity);
        return toView(entity, Collections.singletonMap(massagist.getId(), massagist.getName()),
                Collections.singletonMap(shopId, shopName(shopId)));
    }

    @Transactional(rollbackFor = Exception.class)
    public boolean delete(Long id) {
        accessService.requireAdjuster();
        if (id == null) {
            throw new BusinessException("调整记录不能为空");
        }
        SalaryOtherAmount entity = salaryOtherAmountService.getById(id);
        if (entity == null) {
            throw new BusinessException("调整记录不存在");
        }
        accessService.requireShopAccess(entity.getShopId());
        return salaryOtherAmountService.removeById(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public int importExcel(MultipartFile file) {
        accessService.requireAdjuster();
        if (file == null || file.isEmpty()) {
            throw new BusinessException("请选择要导入的 Excel 文件");
        }
        return salaryOtherAmountService.importAdd(file, accessService.currentAdmin().getId());
    }

    public String exportCsv(String month, Long requestedShopId, Long massagistId, String keyword) {
        accessService.requireAdjuster();
        String selected = selectedMonth(month);
        Long shopId = resolveShopId(requestedShopId);
        List<SalaryOtherAmount> rows = salaryOtherAmountService.list(
                buildWrapper(selected, shopId, massagistId, keyword).last("limit 20000"));
        List<IncentiveAdjustmentView> views = toViews(rows);
        StringBuilder csv = new StringBuilder();
        csv.append('\ufeff');
        csv.append("结算月份,门店,疗愈师,调整类型,调整金额(元),带符号金额(元),动账标题,动账原因,录入人,录入时间\n");
        for (IncentiveAdjustmentView view : views) {
            csv.append(csv(view.getMonthCode())).append(',')
                    .append(csv(view.getShopName())).append(',')
                    .append(csv(view.getMassagistName())).append(',')
                    .append(isIncrease(view.getType()) ? "增加" : "减少").append(',')
                    .append(money(view.getAmount())).append(',')
                    .append(money(view.getSignedAmount())).append(',')
                    .append(csv(view.getTitle())).append(',')
                    .append(csv(view.getContent())).append(',')
                    .append(csv(view.getOperatorName())).append(',')
                    .append(view.getCreateTime() == null ? "" : view.getCreateTime()).append('\n');
        }
        return csv.toString();
    }

    /**
     * 结算服务生成草稿时使用：按月读取所有调整，不再做角色校验。
     */
    public Map<Long, BigDecimal> signedTotalsByMassagist(String month) {
        Map<Long, BigDecimal> result = new HashMap<>();
        if (!StringUtils.hasText(month)) {
            return result;
        }
        for (SalaryOtherAmount item : salaryOtherAmountService.findSalaryOtherAmountList(month, null)) {
            if (item.getMassagistId() == null || item.getAmount() == null) {
                continue;
            }
            BigDecimal signed = isIncrease(item.getType())
                    ? money(item.getAmount()) : money(item.getAmount()).negate();
            result.merge(item.getMassagistId(), signed, BigDecimal::add);
        }
        return result;
    }

    private LambdaQueryWrapper<SalaryOtherAmount> buildWrapper(String month, Long shopId,
                                                               Long massagistId, String keyword) {
        LambdaQueryWrapper<SalaryOtherAmount> wrapper = new LambdaQueryWrapper<SalaryOtherAmount>()
                .eq(SalaryOtherAmount::getMonthCode, month);
        if (shopId != null) {
            wrapper.eq(SalaryOtherAmount::getShopId, shopId);
        }
        if (massagistId != null) {
            wrapper.eq(SalaryOtherAmount::getMassagistId, massagistId);
        }
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            List<Long> matchedMassagistIds = massagistService.list(
                            new LambdaQueryWrapper<Massagist>()
                                    .select(Massagist::getId)
                                    .like(Massagist::getName, kw))
                    .stream().map(Massagist::getId).filter(Objects::nonNull).collect(Collectors.toList());
            wrapper.and(w -> {
                w.like(SalaryOtherAmount::getTitle, kw).or().like(SalaryOtherAmount::getContent, kw);
                if (!matchedMassagistIds.isEmpty()) {
                    w.or().in(SalaryOtherAmount::getMassagistId, matchedMassagistIds);
                }
            });
        }
        List<Long> scope = accessService.authorizedShopIds();
        if (scope != null) {
            if (scope.isEmpty()) {
                wrapper.eq(SalaryOtherAmount::getShopId, -1L);
            } else {
                wrapper.in(SalaryOtherAmount::getShopId, scope);
            }
        }
        wrapper.orderByDesc(SalaryOtherAmount::getCreateTime)
                .orderByDesc(SalaryOtherAmount::getId);
        return wrapper;
    }

    private List<IncentiveAdjustmentView> toViews(List<SalaryOtherAmount> rows) {
        if (CollectionUtils.isEmpty(rows)) {
            return new ArrayList<>();
        }
        Set<Long> massagistIds = new HashSet<>();
        Set<Long> shopIds = new HashSet<>();
        Set<Long> operatorIds = new HashSet<>();
        for (SalaryOtherAmount row : rows) {
            if (row.getMassagistId() != null) {
                massagistIds.add(row.getMassagistId());
            }
            if (row.getShopId() > 0) {
                shopIds.add(row.getShopId());
            }
            if (row.getCreateUser() != null) {
                operatorIds.add(row.getCreateUser());
            }
        }
        Map<Long, String> massagistNames = massagistService.listByIdsAcrossShops(massagistIds)
                .stream().filter(m -> m.getId() != null && m.getName() != null)
                .collect(Collectors.toMap(Massagist::getId, Massagist::getName, (a, b) -> a));
        Map<Long, String> shopNames = new HashMap<>();
        if (!shopIds.isEmpty()) {
            for (Shop shop : shopService.listByIds(shopIds)) {
                if (shop.getId() != null && shop.getName() != null) {
                    shopNames.put(shop.getId(), shop.getName());
                }
            }
        }
        Map<Long, String> operatorNames = operatorNames(operatorIds);
        List<IncentiveAdjustmentView> result = new ArrayList<>();
        for (SalaryOtherAmount row : rows) {
            result.add(toView(row, massagistNames, shopNames, operatorNames));
        }
        return result;
    }

    private IncentiveAdjustmentView toView(SalaryOtherAmount row, Map<Long, String> massagistNames,
                                           Map<Long, String> shopNames) {
        return toView(row, massagistNames, shopNames, operatorNames(
                row.getCreateUser() == null ? Collections.emptySet()
                        : Collections.singleton(row.getCreateUser())));
    }

    private IncentiveAdjustmentView toView(SalaryOtherAmount row, Map<Long, String> massagistNames,
                                           Map<Long, String> shopNames,
                                           Map<Long, String> operatorNames) {
        IncentiveAdjustmentView view = new IncentiveAdjustmentView();
        view.setId(row.getId());
        view.setMonthCode(row.getMonthCode());
        view.setShopId(row.getShopId() <= 0 ? null : row.getShopId());
        view.setShopName(row.getShopId() <= 0 ? null : shopNames.get(row.getShopId()));
        view.setMassagistId(row.getMassagistId());
        view.setMassagistName(massagistNames.get(row.getMassagistId()));
        view.setType(row.getType());
        view.setAmount(money(row.getAmount()));
        view.setSignedAmount(isIncrease(row.getType()) ? money(row.getAmount())
                : money(row.getAmount()).negate());
        view.setTitle(row.getTitle());
        view.setContent(row.getContent());
        view.setCreateUser(row.getCreateUser());
        view.setOperatorName(row.getCreateUser() == null ? null : operatorNames.get(row.getCreateUser()));
        view.setCreateTime(row.getCreateTime());
        return view;
    }

    private Map<Long, String> operatorNames(Collection<Long> ids) {
        Map<Long, String> result = new HashMap<>();
        for (Long id : ids) {
            if (id == null || result.containsKey(id)) {
                continue;
            }
            UmsAdmin admin = adminService.getItem(id);
            if (admin == null) {
                continue;
            }
            String name = StringUtils.hasText(admin.getNickName())
                    ? admin.getNickName().trim() : admin.getUsername();
            if (StringUtils.hasText(name)) {
                result.put(id, name);
            }
        }
        return result;
    }

    private Long resolveShopId(Long requested) {
        if (!accessService.isGlobal()) {
            return accessService.resolveShopId(requested);
        }
        if (requested != null) {
            accessService.requireShopAccess(requested);
        }
        return requested;
    }

    private String selectedMonth(String month) {
        return StringUtils.hasText(month)
                ? IncentiveMath.normalizeMonth(month.trim()) : IncentiveMath.currentMonth();
    }

    private String shopName(Long shopId) {
        Shop shop = shopService.getById(shopId);
        return shop == null ? "门店" + shopId : shop.getName();
    }

    private static boolean isIncrease(Integer type) {
        return type != null && type == 1;
    }

    private static BigDecimal money(BigDecimal value) {
        return value == null ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                : value.setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal scale(BigDecimal value) {
        return (value == null ? BigDecimal.ZERO : value).setScale(2, RoundingMode.HALF_UP);
    }

    private static String csv(String value) {
        if (value == null) {
            return "";
        }
        String safe = value.replace("\"", "\"\"");
        if (safe.startsWith("=") || safe.startsWith("+") || safe.startsWith("-")
                || safe.startsWith("@")) {
            safe = "'" + safe;
        }
        return "\"" + safe + "\"";
    }
}