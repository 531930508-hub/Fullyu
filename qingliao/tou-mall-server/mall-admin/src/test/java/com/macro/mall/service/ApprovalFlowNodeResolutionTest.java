package com.macro.mall.service;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.dto.ApprovalFlowTarget;
import com.macro.mall.dto.ApprovalNodeCondition;
import com.macro.mall.dto.ApprovalResolvedNode;
import com.macro.mall.entity.ApprovalFlowNode;
import com.macro.mall.enums.MassagistIdentityCode;
import com.macro.mall.enums.approval.ApprovalNodeMode;
import com.macro.mall.enums.approval.ApprovalTargetScope;
import com.macro.mall.model.UmsAdmin;
import com.macro.mall.service.impl.UmsAdminServiceImpl;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * 审批节点解析与保存的边界用例。
 *
 * <p>解析结果会被快照进 f_approval_detail，因此这里重点保证：
 * 岗位解析走身份表、停用账号被剔除、发起人自己可以审批自己提交的单、空节点被跳过、配置非法时给出可读错误。</p>
 *
 * @author Full愈
 * @date 2026/11/09
 */
class ApprovalFlowNodeResolutionTest {

    ApprovalFlowNodeService service;

    @BeforeEach void setup() {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), "test"), ApprovalFlowNode.class);
        service = spy(new ApprovalFlowNodeService());
        service.massagistIdentityService = mock(MassagistIdentityService.class);
        service.umsAdminService = mock(UmsAdminServiceImpl.class);
        doReturn(true).when(service).remove(any(Wrapper.class));
        doReturn(true).when(service).save(any(ApprovalFlowNode.class));
    }

    private ApprovalFlowNode node(String name, String mode, ApprovalFlowTarget... targets) {
        ApprovalFlowNode node = new ApprovalFlowNode();
        node.setNodeName(name);
        node.setApproveMode(mode);
        node.setTargets(new ArrayList<>(Arrays.asList(targets)));
        return node;
    }

    private ApprovalFlowTarget identityTarget(String code, String scope) {
        ApprovalFlowTarget target = new ApprovalFlowTarget();
        target.setType(ApprovalFlowTarget.TYPE_IDENTITY);
        target.setCode(code);
        target.setScope(scope);
        return target;
    }

    private ApprovalFlowTarget userTarget(Long adminId) {
        ApprovalFlowTarget target = new ApprovalFlowTarget();
        target.setType(ApprovalFlowTarget.TYPE_USER);
        target.setAdminId(adminId);
        return target;
    }

    private UmsAdmin admin(Long id, Integer status) {
        UmsAdmin admin = new UmsAdmin();
        admin.setId(id);
        admin.setStatus(status);
        return admin;
    }

    private List<String> adminIds(ApprovalResolvedNode node) {
        return node.getAdminIds().stream().map(String::valueOf).collect(Collectors.toList());
    }

    /** 审批人账号查询统一走 list(wrapper)：按主键直查，不经过门店行级校验。 */
    private void adminAccounts(UmsAdmin... admins) {
        when(service.umsAdminService.list(any(Wrapper.class))).thenReturn(Arrays.asList(admins));
    }

    @Test void shopManagerIdentityResolvesToStoreAdmins() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Arrays.asList(7L, 8L));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(
                Collections.singletonList(node("店长审批", ApprovalNodeMode.ANY.getCode(),
                        identityTarget(MassagistIdentityCode.SHOP_MANAGER.getCode(), ApprovalTargetScope.SHOP.getCode()))),
                9L, 5L);
        assertEquals(1, resolved.size());
        assertEquals("店长审批", resolved.get(0).getNodeName());
        assertEquals(ApprovalNodeMode.ANY.getCode(), resolved.get(0).getApproveMode());
        assertEquals(Arrays.asList("7", "8"), adminIds(resolved.get(0)));
    }

    @Test void trainerIdentityWithoutShopUsesAllStoreScope() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.TRAINER, ApprovalTargetScope.ALL, null, null))
                .thenReturn(Collections.singletonList(12L));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(
                Collections.singletonList(node("内训师复核", ApprovalNodeMode.ALL.getCode(),
                        identityTarget(MassagistIdentityCode.TRAINER.getCode(), ApprovalTargetScope.ALL.getCode()))),
                null, null);
        assertEquals(1, resolved.size());
        assertEquals(ApprovalNodeMode.ALL.getCode(), resolved.get(0).getApproveMode());
        assertEquals(Collections.singletonList("12"), adminIds(resolved.get(0)));
    }

    @Test void inactiveAccountIsDroppedAndRequesterMayApproveOwnRequest() {
        adminAccounts(admin(5L, 1), admin(6L, 1), admin(11L, 0));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(
                Collections.singletonList(node("直属主管", ApprovalNodeMode.ANY.getCode(),
                        userTarget(5L), userTarget(6L), userTarget(11L))),
                9L, 5L);
        assertEquals(1, resolved.size());
        assertEquals(Arrays.asList("5", "6"), adminIds(resolved.get(0)));
    }

    @Test void nodeWithoutAnyApproverIsSkipped() {
        adminAccounts(admin(6L, 1), admin(11L, 0));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(Arrays.asList(
                node("空节点", ApprovalNodeMode.ANY.getCode(), userTarget(11L)),
                node("有效节点", ApprovalNodeMode.ANY.getCode(), userTarget(6L))), 9L, null);
        assertEquals(1, resolved.size());
        assertEquals("有效节点", resolved.get(0).getNodeName());
    }

    @Test void unknownIdentityIsIgnoredInsteadOfBlankingWholeFlow() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(7L));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(Arrays.asList(
                node("退场岗位", ApprovalNodeMode.ANY.getCode(), identityTarget("EX_EMPLOYEE", ApprovalTargetScope.SHOP.getCode())),
                node("保留节点", ApprovalNodeMode.ANY.getCode(), identityTarget(MassagistIdentityCode.SHOP_MANAGER.getCode(), null))),
                9L, null);
        assertEquals(1, resolved.size());
        assertEquals("保留节点", resolved.get(0).getNodeName());
        assertEquals(Collections.singletonList("7"), adminIds(resolved.get(0)));
        verify(service.massagistIdentityService, times(1))
                .resolveAdminIds(MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null);
    }

    @Test void blankApproveModeFallsBackToAnyWhileUnknownModeIsRejectedOnSave() {
        adminAccounts(admin(6L, 1));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(
                Collections.singletonList(node("历史节点", null, userTarget(6L))), 9L, null);
        assertEquals(ApprovalNodeMode.ANY.getCode(), resolved.get(0).getApproveMode());
        assertThrows(BusinessException.class, () -> service.replaceNodes(3L, "askForLeave",
                Collections.singletonList(node("异常节点", "HALF", userTarget(6L)))));
    }

    @Test void duplicateTargetsAreStoredOnce() {
        adminAccounts(admin(6L, 1));
        service.replaceNodes(3L, "askForLeave", Collections.singletonList(node("去重", ApprovalNodeMode.ANY.getCode(),
                userTarget(6L), userTarget(6L),
                identityTarget(MassagistIdentityCode.SHOP_MANAGER.getCode(), ApprovalTargetScope.SHOP.getCode()),
                identityTarget(MassagistIdentityCode.SHOP_MANAGER.getCode(), ApprovalTargetScope.SHOP.getCode()))));
        verify(service, times(1)).save(argThat(saved -> {
            List<ApprovalFlowTarget> targets = saved.getTargets();
            return targets.size() == 2 && saved.getSortOrder() == 0 && "3".equals(String.valueOf(saved.getCategoryId()));
        }));
    }

    @Test void emptyTargetNodeCannotBeSaved() {
        assertThrows(BusinessException.class,
                () -> service.replaceNodes(3L, "askForLeave", Collections.singletonList(node("空", ApprovalNodeMode.ANY.getCode()))));
        assertThrows(BusinessException.class,
                () -> service.replaceNodes(3L, "askForLeave", Collections.singletonList(
                        node("非法范围", ApprovalNodeMode.ANY.getCode(),
                                identityTarget(MassagistIdentityCode.TRAINER.getCode(), "REGION")))));
        assertThrows(BusinessException.class, () -> service.replaceNodes(null, "askForLeave",
                Collections.singletonList(node("无归属", ApprovalNodeMode.ANY.getCode(), userTarget(6L)))));
        verify(service, never()).save(any(ApprovalFlowNode.class));
    }

    @Test void clearingNodesFallsBackToLegacyApprovers() {
        service.replaceNodes(3L, "askForLeave", Collections.emptyList());
        verify(service, never()).save(any(ApprovalFlowNode.class));
    }

    private ApprovalResolvedNode resolved(String name, Long... ids) {
        ApprovalResolvedNode node = new ApprovalResolvedNode();
        node.setNodeName(name);
        node.setApproveMode(ApprovalNodeMode.ANY.getCode());
        node.setAdminIds(new ArrayList<>(Arrays.asList(ids)));
        return node;
    }

    @Test void earlyLeaveChainOnlyHasShopManager() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Arrays.asList(7L, 8L));
        List<ApprovalResolvedNode> chain = service.resolveLeaveChain(9L, 5L, false, null);
        assertEquals(1, chain.size());
        assertEquals("店长审批", chain.get(0).getNodeName());
        assertEquals(ApprovalNodeMode.ANY.getCode(), chain.get(0).getApproveMode());
        assertEquals(Arrays.asList("7", "8"), adminIds(chain.get(0)));
    }

    @Test void sameDayLeaveChainAppendsHqCeoAsSecondLevel() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(7L));
        adminAccounts(admin(20L, 1));

        List<ApprovalResolvedNode> chain = service.resolveLeaveChain(9L, 5L, true, 20L);
        assertEquals(2, chain.size());
        assertEquals("店长审批", chain.get(0).getNodeName());
        assertEquals(Arrays.asList("7"), adminIds(chain.get(0)));
        assertEquals("总部CEO审批", chain.get(1).getNodeName());
        assertEquals(Arrays.asList("20"), adminIds(chain.get(1)));
        assertEquals(ApprovalNodeMode.ANY.getCode(), chain.get(1).getApproveMode());
    }

    @Test void managerOwnLeaveGoesStraightToHqCeo() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(5L));
        adminAccounts(admin(20L, 1));

        List<ApprovalResolvedNode> chain = service.resolveLeaveChain(9L, 5L, false, 20L);
        assertEquals(1, chain.size());
        assertEquals("总部CEO审批", chain.get(0).getNodeName());
        assertEquals(Arrays.asList("20"), adminIds(chain.get(0)));
    }

    @Test void hqCeoOwnLeaveIsApprovedBySelf() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(20L));
        adminAccounts(admin(20L, 1));
        // 允许自己提交自己审批：CEO 请假时二级审批人就是本人，不再拦下
        List<ApprovalResolvedNode> chain = service.resolveLeaveChain(9L, 20L, false, 20L);
        assertEquals(1, chain.size());
        assertEquals("总部CEO审批", chain.get(0).getNodeName());
        assertEquals(Collections.singletonList("20"), adminIds(chain.get(0)));
    }

    @Test void leaveChainRejectedWhenShopHasNoManagerIdentity() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.emptyList());
        BusinessException e = assertThrows(BusinessException.class, () -> service.resolveLeaveChain(9L, 5L, false, null));
        assertTrue(e.getMessage().contains("店长"));
    }

    @Test void sameDayLeaveRejectedWhenSecondApproverNotConfigured() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(7L));
        BusinessException e = assertThrows(BusinessException.class, () -> service.resolveLeaveChain(9L, 5L, true, null));
        assertTrue(e.getMessage().contains("二级审批人"));
        // 报错要能把管理员指到页面上改，而不是让人去改配置文件
        assertTrue(e.getMessage().contains("审批设置"));
    }

    @Test void sameDayLeaveRejectedWhenSecondApproverDisabled() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(7L));
        adminAccounts(admin(20L, 0));
        BusinessException e = assertThrows(BusinessException.class, () -> service.resolveLeaveChain(9L, 5L, true, 20L));
        assertTrue(e.getMessage().contains("停用"));
    }

    @Test void sameDayLeaveSkipsSecondLevelWhenCeoIsTheShopManager() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(7L));
        adminAccounts(admin(7L, 1));
        List<ApprovalResolvedNode> chain = service.resolveLeaveChain(9L, 5L, true, 7L);
        assertEquals(1, chain.size());
        assertEquals("店长审批", chain.get(0).getNodeName());
    }

    @Test void hqCeoManagerOwnLeaveGoesToHimself() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Arrays.asList(7L, 20L));
        adminAccounts(admin(20L, 1));
        // CEO 兼店长自己请假：允许自己审批自己，落到本人这一级
        List<ApprovalResolvedNode> chain = service.resolveLeaveChain(9L, 20L, false, 20L);
        assertEquals(1, chain.size());
        assertEquals("总部CEO审批", chain.get(0).getNodeName());
        assertEquals(Collections.singletonList("20"), adminIds(chain.get(0)));
    }

    @Test void savingSecondApproverRequiresAnEnabledAdmin() {
        adminAccounts(admin(20L, 0));
        // 没填不拦（配了自定义节点的请假可以不填，置空也允许）
        assertDoesNotThrow(() -> service.validateSecondApprover(null));
        BusinessException disabled = assertThrows(BusinessException.class, () -> service.validateSecondApprover(20L));
        assertTrue(disabled.getMessage().contains("停用"));
        BusinessException missing = assertThrows(BusinessException.class, () -> service.validateSecondApprover(99L));
        assertTrue(missing.getMessage().contains("不存在"));
    }

    private ApprovalNodeCondition.Item condItem(String field, String op, Object value) {
        ApprovalNodeCondition.Item item = new ApprovalNodeCondition.Item();
        item.setField(field);
        item.setOp(op);
        item.setValue(value);
        return item;
    }

    private ApprovalNodeCondition cond(String logic, ApprovalNodeCondition.Item... items) {
        ApprovalNodeCondition condition = new ApprovalNodeCondition();
        condition.setLogic(logic);
        condition.setItems(new ArrayList<>(Arrays.asList(items)));
        return condition;
    }

    private ApprovalFlowNode condNode(String name, ApprovalNodeCondition condition, ApprovalFlowTarget... targets) {
        ApprovalFlowNode node = node(name, ApprovalNodeMode.ANY.getCode(), targets);
        node.setCondition(condition);
        return node;
    }

    /** 把请假内置规则等价写成两条带条件的节点，作为「请假可配置」的基准样例。 */
    private List<ApprovalFlowNode> leaveTemplateNodes(Long ceoId) {
        ApprovalFlowNode manager = condNode("店长审批",
                cond("ALL", condItem("requester.shopManager", "eq", false)),
                identityTarget(MassagistIdentityCode.SHOP_MANAGER.getCode(), ApprovalTargetScope.SHOP.getCode()));
        ApprovalFlowNode ceo = condNode("总部CEO审批",
                cond("OR", condItem("leave.sameDay", "eq", true), condItem("requester.shopManager", "eq", true)),
                userTarget(ceoId));
        return new ArrayList<>(Arrays.asList(manager, ceo));
    }

    @Test void configuredLeaveNodesMatchBuiltinEarlyLeaveRule() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(7L));
        adminAccounts(admin(20L, 1));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(leaveTemplateNodes(20L), 9L, 5L,
                "askForLeave", false, null);
        assertEquals(1, resolved.size());
        assertEquals("店长审批", resolved.get(0).getNodeName());
        assertEquals(Collections.singletonList("7"), adminIds(resolved.get(0)));
    }

    @Test void configuredLeaveNodesMatchBuiltinSameDayRule() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(7L));
        adminAccounts(admin(20L, 1));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(leaveTemplateNodes(20L), 9L, 5L,
                "askForLeave", true, null);
        assertEquals(2, resolved.size());
        assertEquals("店长审批", resolved.get(0).getNodeName());
        assertEquals(Arrays.asList("7"), adminIds(resolved.get(0)));
        assertEquals("总部CEO审批", resolved.get(1).getNodeName());
        assertEquals(Collections.singletonList("20"), adminIds(resolved.get(1)));
    }

    @Test void configuredLeaveNodesSendManagerStraightToCeo() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(5L));
        adminAccounts(admin(20L, 1));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(leaveTemplateNodes(20L), 9L, 5L,
                "askForLeave", false, null);
        assertEquals(1, resolved.size());
        assertEquals("总部CEO审批", resolved.get(0).getNodeName());
        assertEquals(Collections.singletonList("20"), adminIds(resolved.get(0)));
    }

    @Test void configuredLeaveNodesSkipSecondLevelWhenCeoIsAlsoShopManager() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(7L));
        adminAccounts(admin(7L, 1));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(leaveTemplateNodes(7L), 9L, 5L,
                "askForLeave", true, null);
        assertEquals(1, resolved.size());
        assertEquals("店长审批", resolved.get(0).getNodeName());
    }

    @Test void allNodesFilteredOutGivesReadableConfigurationError() {
        when(service.massagistIdentityService.resolveAdminIds(
                MassagistIdentityCode.SHOP_MANAGER, ApprovalTargetScope.SHOP, 9L, null))
                .thenReturn(Collections.singletonList(7L));
        ApprovalFlowNode onlySameDay = condNode("当天审批",
                cond("ALL", condItem("leave.sameDay", "eq", true)),
                identityTarget(MassagistIdentityCode.SHOP_MANAGER.getCode(), ApprovalTargetScope.SHOP.getCode()));
        BusinessException e = assertThrows(BusinessException.class, () -> service.resolveNodes(
                Collections.singletonList(onlySameDay), 9L, 5L, "askForLeave", false, null));
        assertTrue(e.getMessage().contains("审批设置"));
        assertTrue(e.getMessage().contains("生效条件"));
    }

    @Test void refundAmountConditionRoutesByThreshold() {
        adminAccounts(admin(6L, 1), admin(20L, 1));
        ApprovalFlowNode small = condNode("小额退款",
                cond("ALL", condItem("refund.amount", "lte", 500)), userTarget(6L));
        ApprovalFlowNode large = condNode("大额退款",
                cond("ALL", condItem("refund.amount", "gt", 500)), userTarget(20L));
        List<ApprovalFlowNode> nodes = Arrays.asList(small, large);

        List<ApprovalResolvedNode> low = service.resolveNodes(nodes, 9L, 5L, "refund", false, new BigDecimal("300"));
        assertEquals(1, low.size());
        assertEquals("小额退款", low.get(0).getNodeName());

        List<ApprovalResolvedNode> edge = service.resolveNodes(nodes, 9L, 5L, "refund", false, new BigDecimal("500"));
        assertEquals("小额退款", edge.get(0).getNodeName());

        List<ApprovalResolvedNode> high = service.resolveNodes(nodes, 9L, 5L, "refund", false, new BigDecimal("800"));
        assertEquals(1, high.size());
        assertEquals("大额退款", high.get(0).getNodeName());
        assertEquals(Collections.singletonList("20"), adminIds(high.get(0)));
    }

    @Test void unconditionalNodesStillAllApplyWithoutConditions() {
        adminAccounts(admin(6L, 1), admin(20L, 1));
        List<ApprovalResolvedNode> resolved = service.resolveNodes(Arrays.asList(
                node("一级", ApprovalNodeMode.ANY.getCode(), userTarget(6L)),
                node("二级", ApprovalNodeMode.ANY.getCode(), userTarget(20L))),
                9L, 5L, "refund", false, new BigDecimal("10"));
        assertEquals(2, resolved.size());
    }

    @Test void savingConditionStoresNormalizedJsonAndRejectsWrongCategoryField() {
        adminAccounts(admin(6L, 1));
        ApprovalFlowNode node = condNode("小额退款",
                cond("ALL", condItem("refund.amount", "gte", 100)), userTarget(6L));
        service.replaceNodes(3L, "refund", Collections.singletonList(node));
        verify(service, times(1)).save(argThat(saved -> saved.getConditionJson() != null
                && saved.getConditionJson().contains("\"field\":\"refund.amount\"")
                && saved.getConditionJson().contains("\"op\":\"gte\"")
                && saved.getCondition() != null && saved.getCondition().getItems().size() == 1));

        ApprovalFlowNode wrong = condNode("错配字段",
                cond("ALL", condItem("refund.amount", "gt", 100)), userTarget(6L));
        assertThrows(BusinessException.class, () -> service.replaceNodes(3L, "askForLeave", Collections.singletonList(wrong)));
    }

    @Test void clearingConditionOnNodeSavesNull() {
        adminAccounts(admin(6L, 1));
        ApprovalFlowNode node = condNode("无条件",
                cond("ALL"), userTarget(6L));
        service.replaceNodes(3L, "refund", Collections.singletonList(node));
        verify(service, times(1)).save(argThat(saved -> saved.getConditionJson() == null && saved.getCondition() == null));
    }
}
