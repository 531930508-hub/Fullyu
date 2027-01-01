package com.macro.mall.service;

import cn.hutool.core.util.ObjUtil;
import cn.hutool.core.util.StrUtil;
import com.alibaba.fastjson2.JSON;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.dto.ApprovalFlowTarget;
import com.macro.mall.dto.ApprovalNodeCondition;
import com.macro.mall.dto.ApprovalResolvedNode;
import com.macro.mall.entity.ApprovalFlowNode;
import com.macro.mall.enums.MassagistIdentityCode;
import com.macro.mall.enums.approval.ApprovalNodeMode;
import com.macro.mall.enums.approval.ApprovalTargetScope;
import com.macro.mall.enums.approval.FlowCategoryCode;
import com.macro.mall.mapper.ApprovalFlowNodeMapper;
import com.macro.mall.model.UmsAdmin;
import com.macro.mall.service.approval.ApprovalNodeConditions;
import com.macro.mall.service.base.BaseService;
import com.macro.mall.service.impl.UmsAdminServiceImpl;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 审批流程节点配置与解析。
 *
 * <p>节点按 sort_order 依次推进；每个节点可混合“指定人”和“岗位”，并选择或签/会签。
 * 提交审批时会把节点解析成具体审批人并快照到 f_approval_detail，之后改配置不影响在途审批。</p>
 *
 * @author Full愈
 * @date 2026/11/09
 */
@Service
public class ApprovalFlowNodeService extends BaseService<ApprovalFlowNodeMapper, ApprovalFlowNode> {

    @Autowired
    MassagistIdentityService massagistIdentityService;

    @Autowired
    @Lazy
    UmsAdminServiceImpl umsAdminService;

    public List<ApprovalFlowNode> listByCategoryId(Long categoryId) {
        if (ObjUtil.isEmpty(categoryId)) return Collections.emptyList();
        List<ApprovalFlowNode> nodes = list(new LambdaQueryWrapper<ApprovalFlowNode>()
                .eq(ApprovalFlowNode::getCategoryId, categoryId)
                .orderByAsc(ApprovalFlowNode::getSortOrder)
                .orderByAsc(ApprovalFlowNode::getId));
        nodes.forEach(node -> {
            parseTargets(node);
            parseCondition(node);
        });
        return nodes;
    }

    public Map<Long, List<ApprovalFlowNode>> byCategoryIds(Collection<Long> categoryIds) {
        Map<Long, List<ApprovalFlowNode>> result = new HashMap<>();
        if (CollectionUtils.isEmpty(categoryIds)) return result;
        for (ApprovalFlowNode node : list(new LambdaQueryWrapper<ApprovalFlowNode>()
                .in(ApprovalFlowNode::getCategoryId, categoryIds)
                .orderByAsc(ApprovalFlowNode::getSortOrder)
                .orderByAsc(ApprovalFlowNode::getId))) {
            parseTargets(node);
            parseCondition(node);
            result.computeIfAbsent(node.getCategoryId(), k -> new ArrayList<>()).add(node);
        }
        return result;
    }

    /**
     * 全量替换某个审批类型的节点。传空列表表示回到旧版“直接选审批人”模式。
     * 节点生效条件按审批类别校验字段白名单，空条件表示无条件生效。
     */
    @Transactional(rollbackFor = Exception.class)
    public void replaceNodes(Long categoryId, String categoryCode, List<ApprovalFlowNode> nodes) {
        if (ObjUtil.isEmpty(categoryId)) throw new BusinessException("审批配置不存在");
        remove(new LambdaQueryWrapper<ApprovalFlowNode>().eq(ApprovalFlowNode::getCategoryId, categoryId));
        if (CollectionUtils.isEmpty(nodes)) return;
        int sort = 0;
        for (ApprovalFlowNode input : nodes) {
            if (input == null) continue;
            ApprovalNodeMode mode = ApprovalNodeMode.of(input.getApproveMode());
            if (mode == null) throw new BusinessException("审批方式只能选择或签或会签");
            List<ApprovalFlowTarget> targets = normalizeTargets(input.getTargets());
            validateTargetsExist(targets);
            ApprovalNodeCondition rawCondition = input.getCondition() != null
                    ? input.getCondition() : ApprovalNodeConditions.parse(input.getConditionJson());
            ApprovalNodeCondition condition = ApprovalNodeConditions.normalize(rawCondition, categoryCode);
            ApprovalFlowNode node = new ApprovalFlowNode();
            node.setCategoryId(categoryId);
            node.setNodeName(StrUtil.isBlank(input.getNodeName()) ? "审批节点" + (sort + 1) : input.getNodeName().trim());
            node.setApproveMode(mode.getCode());
            node.setTargetsJson(JSON.toJSONString(targets));
            node.setConditionJson(condition == null ? null : JSON.toJSONString(condition));
            node.setSortOrder(sort++);
            node.setTargets(targets);
            node.setCondition(condition);
            if (!save(node)) throw new BusinessException("审批节点保存失败");
        }
        if (sort == 0) throw new BusinessException("请至少配置一个审批节点");
    }

    /**
     * 先按审批类别的节点生效条件过滤，再解析审批人：不满足条件的节点跳过；
     * 全部节点都不满足时报可读错误，避免绕开审批或静默放行。
     *
     * @param sameDayLeave 请假：勾选日期含今天（节点条件 leave.sameDay）
     * @param refundAmount 退款：退款金额元（节点条件 refund.amount）
     */
    public List<ApprovalResolvedNode> resolveNodes(List<ApprovalFlowNode> nodes, Long shopId, Long requesterAdminId,
                                                   String categoryCode, boolean sameDayLeave, BigDecimal refundAmount) {
        if (CollectionUtils.isEmpty(nodes)) return new ArrayList<>();
        Map<String, Object> context = new HashMap<>();
        if (FlowCategoryCode.ASK_FOR_LEAVE.getCode().equals(categoryCode)) {
            context.put(ApprovalNodeConditions.FIELD_LEAVE_SAME_DAY, sameDayLeave);
            context.put(ApprovalNodeConditions.FIELD_REQUESTER_SHOP_MANAGER, isShopManager(shopId, requesterAdminId));
        } else if (FlowCategoryCode.REFUND.getCode().equals(categoryCode)) {
            context.put(ApprovalNodeConditions.FIELD_REFUND_AMOUNT, refundAmount);
        }
        List<ApprovalFlowNode> active = new ArrayList<>();
        for (ApprovalFlowNode node : nodes) {
            if (node == null) continue;
            if (node.getCondition() == null && StrUtil.isNotBlank(node.getConditionJson())) parseCondition(node);
            if (ApprovalNodeConditions.matches(node.getCondition(), context)) active.add(node);
        }
        if (active.isEmpty()) {
            throw new BusinessException("当前申请不满足任何审批节点的生效条件，请到「审批设置」检查节点条件");
        }
        return mergeConsecutiveSameApprovers(resolveNodes(active, shopId, requesterAdminId));
    }

    /** 申请人本人是否本店店长（与请假内置规则取店长身份的口径一致）。 */
    private boolean isShopManager(Long shopId, Long requesterAdminId) {
        if (ObjUtil.isEmpty(shopId) || ObjUtil.isEmpty(requesterAdminId) || requesterAdminId <= 0) return false;
        List<Long> managers = massagistIdentityService.resolveAdminIds(MassagistIdentityCode.SHOP_MANAGER,
                ApprovalTargetScope.SHOP, shopId, null);
        return managers != null && managers.contains(requesterAdminId);
    }

    /** 相邻节点解析出同一批审批人（如店长兼总部CEO）时省掉后一节点，避免同一人连续审两遍。 */
    private List<ApprovalResolvedNode> mergeConsecutiveSameApprovers(List<ApprovalResolvedNode> resolved) {
        if (CollectionUtils.isEmpty(resolved)) return resolved;
        List<ApprovalResolvedNode> merged = new ArrayList<>();
        for (ApprovalResolvedNode node : resolved) {
            ApprovalResolvedNode prev = merged.isEmpty() ? null : merged.get(merged.size() - 1);
            if (prev != null && prev.getAdminIds() != null && node.getAdminIds() != null
                    && !node.getAdminIds().isEmpty()
                    && new LinkedHashSet<>(prev.getAdminIds()).containsAll(node.getAdminIds())) {
                continue;
            }
            merged.add(node);
        }
        return merged;
    }

    /**
     * 解析节点：「指定人员」只认后台账号（员工表 ums_admin）；「岗位」只认疗愈师身份（s_massagist + s_massagist_identity），
     * 两套人互不混用——指定人不会因为不是疗愈师而消失，岗位也不会把后台账号直接当店长。
     *
     * <p>发起人可以提交后由自己审批（不排除发起人），节点里没人可用才跳过；
     * 跳过的原因逐条带出去，免得最后统一报成“已离职”，把“账号停用”“岗位在本店没人”这类配置问题掩盖掉。</p>
     */
    public List<ApprovalResolvedNode> resolveNodes(List<ApprovalFlowNode> nodes, Long shopId, Long requesterAdminId) {
        List<ApprovalResolvedNode> result = new ArrayList<>();
        if (CollectionUtils.isEmpty(nodes)) return result;
        LinkedHashSet<String> skipReasons = new LinkedHashSet<>();
        for (ApprovalFlowNode node : nodes) {
            if (node.getTargets() == null || node.getTargets().isEmpty()) parseTargets(node);
            String nodeName = StrUtil.isBlank(node.getNodeName()) ? "审批节点" : node.getNodeName().trim();
            LinkedHashSet<Long> adminIds = new LinkedHashSet<>();
            List<Long> directUserIds = new ArrayList<>();
            List<String> emptyIdentities = new ArrayList<>();
            for (ApprovalFlowTarget target : node.getTargets()) {
                if (target == null) continue;
                if (target.isUser()) {
                    if (!ObjUtil.isEmpty(target.getAdminId()) && target.getAdminId() > 0) directUserIds.add(target.getAdminId());
                } else if (target.isIdentity()) {
                    MassagistIdentityCode code = MassagistIdentityCode.of(target.getCode());
                    ApprovalTargetScope scope = ApprovalTargetScope.of(target.getScope());
                    if (code == null || scope == null) continue;
                    // 岗位解析也不排除发起人：允许店长/内训师提交自己的单自己批
                    // resolveAdminIds 返回的是 List（服务端按 id 去重后保序），这里别声明成 Set，编译不过
                    List<Long> resolved = massagistIdentityService.resolveAdminIds(code, scope, shopId, null);
                    if (resolved.isEmpty()) {
                        emptyIdentities.add(code.getLabel()
                                + (scope == ApprovalTargetScope.ALL ? "（全部门店）" : "（本店）"));
                    }
                    adminIds.addAll(resolved);
                }
            }
            if (!directUserIds.isEmpty()) {
                Map<Long, UmsAdmin> adminMap = mapAdmins(directUserIds);
                for (Long id : directUserIds) {
                    UmsAdmin admin = adminMap.get(id);
                    if (admin == null || !Integer.valueOf(1).equals(admin.getStatus())) {
                        skipReasons.add("节点「" + nodeName + "」的指定审批人"
                                + (admin == null ? "（id=" + id + "）" : "「" + adminLabel(admin) + "」")
                                + "账号不存在或已停用");
                        continue;
                    }
                    adminIds.add(id);
                }
            }
            if (adminIds.isEmpty()) {
                for (String identity : emptyIdentities) {
                    skipReasons.add("节点「" + nodeName + "」的岗位" + identity + "没有在职或暂挂且已关联后台账号的人员");
                }
                continue;
            }
            ApprovalResolvedNode resolved = new ApprovalResolvedNode();
            resolved.setNodeName(nodeName);
            ApprovalNodeMode mode = ApprovalNodeMode.of(node.getApproveMode());
            resolved.setApproveMode((mode == null ? ApprovalNodeMode.ANY : mode).getCode());
            resolved.setAdminIds(new ArrayList<>(adminIds));
            result.add(resolved);
        }
        if (result.isEmpty() && !skipReasons.isEmpty()) {
            throw new BusinessException("审批流程里没有可用的审批人：" + String.join("；", skipReasons) + "。请到「审批设置」调整");
        }
        return result;
    }

    /**
     * 按主键批量取后台账号，不做门店行级校验。
     *
     * <p>审批人可以是总部账号（如 田昊 挂在总部门店）或别的门店的店长，门店账号提交单据时
     * 用 listByIds 读这些账号会被 BaseService 的门店校验判成越权，审批人凭空“消失”。</p>
     */
    private Map<Long, UmsAdmin> mapAdmins(Collection<Long> ids) {
        if (CollectionUtils.isEmpty(ids)) return Collections.emptyMap();
        return umsAdminService.list(new LambdaQueryWrapper<UmsAdmin>().in(UmsAdmin::getId, ids)).stream()
                .filter(admin -> admin != null && admin.getId() != null)
                .collect(Collectors.toMap(UmsAdmin::getId, admin -> admin, (a, b) -> a));
    }

    private String adminLabel(UmsAdmin admin) {
        if (!StrUtil.isBlank(admin.getNickName())) return admin.getNickName();
        return StrUtil.isBlank(admin.getUsername()) ? "id=" + admin.getId() : admin.getUsername();
    }

    /**
     * 保存审批设置时就把“找不到人”暴露出来：指定人必须是存在且启用的后台账号（员工）。
     * 岗位不在这里卡——岗位的人由疗愈师身份在提交时解析，允许先配流程后招人。
     */
    private void validateTargetsExist(List<ApprovalFlowTarget> targets) {
        List<Long> userIds = targets.stream()
                .filter(target -> target != null && target.isUser() && !ObjUtil.isEmpty(target.getAdminId()))
                .map(ApprovalFlowTarget::getAdminId)
                .distinct()
                .collect(Collectors.toList());
        if (userIds.isEmpty()) return;
        Map<Long, UmsAdmin> admins = mapAdmins(userIds);
        for (Long id : userIds) {
            UmsAdmin admin = admins.get(id);
            if (admin == null) throw new BusinessException("指定的审批人（id=" + id + "）不存在，请重新选择");
            if (!Integer.valueOf(1).equals(admin.getStatus())) {
                throw new BusinessException("指定的审批人「" + adminLabel(admin) + "」账号已停用，请重新选择");
            }
        }
    }

    /**
     * 请假流程的内置规则（审批设置里没给请假分类配节点时生效）：
     * <ul>
     *     <li>提前请假：本店店长审批（或签，一级结束）；</li>
     *     <li>当天请假：店长审批 → 二级审批人（总部CEO）。</li>
     * </ul>
     *
     * <p>二级审批人取自「审批设置 → 请假」里配置的总部CEO账号，不再走配置文件，
     * 管理员在页面上就能换人。店长取的是疗愈师身份里的“店长”，算本店在职或暂挂且后台账号启用的
     * （暂挂的店长仍在处理门店事务，不能因此卡住全店请假；离职不算）；取不到直接拦下，
     * 免得请假落不到人、单据自动完成。</p>
     */
    public List<ApprovalResolvedNode> resolveLeaveChain(Long shopId, Long requesterAdminId, boolean sameDayLeave,
                                                        Long secondApproverAdminId) {
        List<Long> shopManagers = massagistIdentityService.resolveAdminIds(MassagistIdentityCode.SHOP_MANAGER,
                ApprovalTargetScope.SHOP, shopId, null);
        if (CollectionUtils.isEmpty(shopManagers)) {
            throw new BusinessException("本店还没有可用店长（在职或暂挂，未在「疗愈师管理」里配置店长身份或未关联启用账号），请假无法提交，请联系管理员配置");
        }
        List<ApprovalResolvedNode> chain = new ArrayList<>();
        // 店长本人请假：本店没有更高层级，直接交总部CEO
        if (shopManagers.contains(requesterAdminId)) {
            Long ceoId = requireSecondApprover(secondApproverAdminId);
            chain.add(buildNode("总部CEO审批", Collections.singletonList(ceoId)));
            return chain;
        }
        List<Long> managerIds = new ArrayList<>(shopManagers);
        chain.add(buildNode("店长审批", managerIds));
        if (!sameDayLeave) return chain;
        Long ceoId = requireSecondApprover(secondApproverAdminId);
        // 二级审批人兼任本店店长时不再重复挂一级
        if (managerIds.contains(ceoId)) return chain;
        chain.add(buildNode("总部CEO审批", Collections.singletonList(ceoId)));
        return chain;
    }

    /** 当天请假/店长请假的二级审批人（总部CEO）：必须在「审批设置」里指定且账号启用。 */
    private Long requireSecondApprover(Long ceoId) {
        if (ObjUtil.isEmpty(ceoId) || ceoId <= 0) {
            throw new BusinessException("请假需要二级审批人（总部CEO）审批，但「审批设置 → 请假」里还没指定，请管理员先指定后再提交");
        }
        // 二级审批人一般挂在总部账号上，门店店长提交请假时不能被门店行级校验拦下
        UmsAdmin ceo = mapAdmins(Collections.singletonList(ceoId)).get(ceoId);
        if (ceo == null || !Integer.valueOf(1).equals(ceo.getStatus())) {
            throw new BusinessException("请假指定的二级审批人（总部CEO）账号不存在或已停用，请管理员到「审批设置 → 请假」重新指定");
        }
        // 允许自己提交自己审批：二级审批人就是请假人本人时不再拦，由本人审批即可
        return ceoId;
    }

    /**
     * 保存审批设置时校验「请假二级审批人」：必须是存在且启用的后台账号。
     * 空值交给调用方决定（内置规则必填，配了自定义节点的可以不填）。
     */
    public void validateSecondApprover(Long adminId) {
        if (ObjUtil.isEmpty(adminId)) return;
        if (adminId <= 0) throw new BusinessException("请选择有效的二级审批人（总部CEO）");
        UmsAdmin admin = mapAdmins(Collections.singletonList(adminId)).get(adminId);
        if (admin == null) throw new BusinessException("指定的二级审批人（总部CEO，id=" + adminId + "）不存在，请重新选择");
        if (!Integer.valueOf(1).equals(admin.getStatus())) {
            throw new BusinessException("指定的二级审批人（总部CEO）「" + adminLabel(admin) + "」账号已停用，请重新选择");
        }
    }

    private ApprovalResolvedNode buildNode(String nodeName, Collection<Long> adminIds) {
        ApprovalResolvedNode node = new ApprovalResolvedNode();
        node.setNodeName(nodeName);
        node.setApproveMode(ApprovalNodeMode.ANY.getCode());
        node.setAdminIds(new ArrayList<>(adminIds));
        return node;
    }

    private void parseTargets(ApprovalFlowNode node) {
        if (node == null) return;
        List<ApprovalFlowTarget> targets = new ArrayList<>();
        if (!ObjUtil.isEmpty(node.getTargetsJson())) {
            try {
                List<ApprovalFlowTarget> parsed = JSON.parseArray(node.getTargetsJson(), ApprovalFlowTarget.class);
                if (parsed != null) targets = parsed;
            } catch (Exception e) {
                throw new BusinessException("审批节点配置格式有误，请重新配置");
            }
        }
        node.setTargets(targets);
    }

    private void parseCondition(ApprovalFlowNode node) {
        if (node == null) return;
        node.setCondition(ApprovalNodeConditions.parse(node.getConditionJson()));
    }

    private List<ApprovalFlowTarget> normalizeTargets(List<ApprovalFlowTarget> targets) {
        if (CollectionUtils.isEmpty(targets)) throw new BusinessException("每个审批节点至少需要一位审批人或一个岗位");
        LinkedHashSet<ApprovalFlowTarget> distinct = new LinkedHashSet<>();
        for (ApprovalFlowTarget target : targets) {
            if (target == null) continue;
            if (target.isUser()) {
                if (ObjUtil.isEmpty(target.getAdminId()) || target.getAdminId() <= 0)
                    throw new BusinessException("指定审批人无效，请重新选择");
                ApprovalFlowTarget normalized = new ApprovalFlowTarget();
                normalized.setType(ApprovalFlowTarget.TYPE_USER);
                normalized.setAdminId(target.getAdminId());
                distinct.add(normalized);
            } else if (target.isIdentity()) {
                MassagistIdentityCode code = MassagistIdentityCode.of(target.getCode());
                if (code == null) throw new BusinessException("不支持的岗位：" + target.getCode());
                ApprovalTargetScope scope = ApprovalTargetScope.of(target.getScope());
                if (scope == null) throw new BusinessException("岗位范围只能选择本店或全部门店");
                ApprovalFlowTarget normalized = new ApprovalFlowTarget();
                normalized.setType(ApprovalFlowTarget.TYPE_IDENTITY);
                normalized.setCode(code.getCode());
                normalized.setScope(scope.getCode());
                distinct.add(normalized);
            } else {
                throw new BusinessException("审批对象类型无效，请重新配置");
            }
        }
        if (distinct.isEmpty()) throw new BusinessException("每个审批节点至少需要一位审批人或一个岗位");
        return new ArrayList<>(distinct);
    }
}
