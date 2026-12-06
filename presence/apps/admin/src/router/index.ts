import { createRouter, createWebHashHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { MENU_CONFIG, filterMenu, flattenPaths } from '@/config/menu'

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/login/index.vue'),
    meta: { title: '登录', public: true },
  },
  {
    path: '/403',
    name: 'Forbidden',
    component: () => import('@/views/error/403.vue'),
    meta: { title: '无访问权限' },
  },
  {
    path: '/screen/:id',
    name: 'ScreenPlayer',
    component: () => import('@/views/screen/player/index.vue'),
    meta: { title: '屏幕播放', allowPlayToken: true },
  },
  {
    path: '/',
    component: () => import('@/layouts/MainLayout.vue'),
    redirect: '/dashboard',
    children: [
      // Dashboard（所有登录用户可见）
      {
        path: 'dashboard',
        name: 'Dashboard',
        component: () => import('@/views/dashboard/index.vue'),
        meta: { title: '工作台', icon: 'DashboardOutlined' },
      },
      // 待办中心（审批 / 退款跟进 / 入群审核 / 库存预警）
      {
        path: 'todos',
        name: 'TodoCenter',
        component: () => import('@/views/todo/index.vue'),
        meta: {
          title: '待办中心',
          icon: 'CheckSquareOutlined',
          perm: ['flow:todo:view', 'order:view', 'community:view', 'scm:stock:view'],
        },
      },
      // 教务模块
      {
        path: 'education/trainers',
        name: 'Trainers',
        component: () => import('@/views/education/trainer/index.vue'),
        meta: { title: '导师管理', icon: 'TeamOutlined', module: 'education', perm: ['trainer:view'] },
      },
      {
        path: 'education/trainer-applications',
        name: 'TrainerApplications',
        component: () => import('@/views/education/trainer-application/index.vue'),
        meta: { title: '导师入驻审核', icon: 'IdcardOutlined', module: 'education', perm: ['trainer:view'] },
      },
      {
        path: 'education/course-proposals',
        name: 'CourseProposals',
        component: () => import('@/views/education/course-proposal/index.vue'),
        meta: { title: '课程提案审核', icon: 'FileDoneOutlined', module: 'education', perm: ['course:view'] },
      },
      {
        path: 'education/courses',
        name: 'Courses',
        component: () => import('@/views/education/course/index.vue'),
        meta: { title: '课程管理', icon: 'ReadOutlined', module: 'education', perm: ['course:view'] },
      },
      {
        path: 'education/checkin',
        name: 'CheckIn',
        component: () => import('@/views/education/checkin/index.vue'),
        meta: { title: '课程签到', icon: 'CheckCircleOutlined', module: 'education', perm: ['checkin:view'] },
      },
      {
        path: 'education/reviews',
        name: 'Reviews',
        component: () => import('@/views/education/review/index.vue'),
        meta: { title: '课程评价', icon: 'StarOutlined', module: 'education', perm: ['review:view'] },
      },
      {
        path: 'education/tasks',
        name: 'Tasks',
        component: () => import('@/views/education/task/index.vue'),
        meta: { title: '任务管理', icon: 'CarryOutOutlined', module: 'education', perm: ['task:view'] },
      },
      {
        path: 'education/materials',
        name: 'Materials',
        component: () => import('@/views/education/material/index.vue'),
        meta: { title: '物料管理', icon: 'AppstoreOutlined', module: 'education', perm: ['material:view'] },
      },
      {
        path: 'education/venues',
        name: 'Venues',
        component: () => import('@/views/education/venue/index.vue'),
        meta: { title: '场地管理', icon: 'HomeOutlined', module: 'education', perm: ['venue:view'] },
      },
      // 销售模块
      {
        path: 'sales/users',
        name: 'Users',
        component: () => import('@/views/sales/user/index.vue'),
        meta: { title: '用户管理', icon: 'UserOutlined', module: 'sales', perm: ['user:view'] },
      },
      {
        path: 'sales/vouchers',
        name: 'Vouchers',
        component: () => import('@/views/sales/voucher/index.vue'),
        meta: { title: '代金券与发券', icon: 'GiftOutlined', module: 'sales', perm: ['voucher:view'] },
      },
      {
        path: 'sales/orders',
        name: 'Orders',
        component: () => import('@/views/sales/order/index.vue'),
        meta: { title: '订单管理', icon: 'ShoppingOutlined', module: 'sales', perm: ['order:view'] },
      },
      // 组织架构（全系统主数据）
      {
        path: 'org/setting',
        name: 'OrgSetting',
        component: () => import('@/views/org/setting/index.vue'),
        meta: { title: '组织架构设置', icon: 'ApartmentOutlined', module: 'org', perm: ['org:view'] },
      },
      // 社群模块（国内版 Skool）
      {
        path: 'community/workspace',
        name: 'CommunityWorkspace',
        component: () => import('@/views/community/workspace/index.vue'),
        meta: { title: '社群工作台', icon: 'DashboardOutlined', module: 'community', perm: ['community:view'] },
      },
      {
        path: 'community/list',
        name: 'CommunityList',
        component: () => import('@/views/community/list/index.vue'),
        meta: { title: '社群管理', icon: 'TeamOutlined', module: 'community', perm: ['community:view'] },
      },
      {
        path: 'community/hosts',
        name: 'CommunityHosts',
        component: () => import('@/views/community/hosts/index.vue'),
        meta: { title: '主理人角色', icon: 'CrownOutlined', module: 'community', perm: ['community:view'] },
      },
      {
        path: 'community/events',
        name: 'CommunityEvents',
        component: () => import('@/views/community/events/index.vue'),
        meta: { title: '活动管理', icon: 'CalendarOutlined', module: 'community', perm: ['community:view'] },
      },
      {
        path: 'community/posts',
        name: 'CommunityPosts',
        component: () => import('@/views/community/posts/index.vue'),
        meta: { title: '内容治理', icon: 'AuditOutlined', module: 'community', perm: ['community:view'] },
      },
      // 进销存模块
      {
        path: 'scm/basic',
        name: 'ScmBasic',
        component: () => import('@/views/scm/basic/index.vue'),
        meta: { title: '基础档案', icon: 'ProfileOutlined', module: 'scm', perm: ['scm:po:view'] },
      },
      {
        path: 'scm/purchase-orders',
        name: 'PurchaseOrders',
        component: () => import('@/views/scm/purchase-order/index.vue'),
        meta: { title: '采购订单', icon: 'ShoppingCartOutlined', module: 'scm', perm: ['scm:po:view'] },
      },
      {
        path: 'scm/inbound',
        name: 'Inbound',
        component: () => import('@/views/scm/inbound/index.vue'),
        meta: { title: '验收入库', icon: 'InboxOutlined', module: 'scm', perm: ['scm:inbound:view'] },
      },
      {
        path: 'scm/stock',
        name: 'Stock',
        component: () => import('@/views/scm/stock/index.vue'),
        meta: { title: '库存管理', icon: 'DatabaseOutlined', module: 'scm', perm: ['scm:stock:view'] },
      },
      {
        path: 'scm/adjust',
        name: 'StockAdjust',
        component: () => import('@/views/scm/adjust/index.vue'),
        meta: { title: '库存调整', icon: 'DiffOutlined', module: 'scm', perm: ['scm:stock:view'] },
      },
      {
        path: 'scm/transfer',
        name: 'StockTransfer',
        component: () => import('@/views/scm/transfer/index.vue'),
        meta: { title: '库存调拨', icon: 'SwapOutlined', module: 'scm', perm: ['scm:transfer:view'] },
      },
      {
        path: 'scm/production',
        name: 'ProductionOrders',
        component: () => import('@/views/scm/production/index.vue'),
        meta: { title: '生产工单', icon: 'BuildOutlined', module: 'scm', perm: ['scm:production:view'] },
      },
      // 财务模块
      {
        path: 'finance/dashboard',
        name: 'FinanceDashboard',
        component: () => import('@/views/finance/dashboard/index.vue'),
        meta: { title: '全业务财务看板', icon: 'FundOutlined', module: 'finance', perm: ['finance:dashboard:view'] },
      },
      {
        path: 'finance/presence',
        name: 'FinancePresence',
        component: () => import('@/views/finance/presence/index.vue'),
        meta: { title: '在场业务看板', icon: 'LineChartOutlined', module: 'finance', perm: ['finance:presence:view'] },
      },
      {
        path: 'finance/revenue',
        name: 'FinanceRevenue',
        component: () => import('@/views/finance/revenue/index.vue'),
        meta: { title: '收入数据源', icon: 'ApiOutlined', module: 'finance', perm: ['finance:revenue:view'] },
      },
      {
        path: 'finance/expenses',
        name: 'FinanceExpenses',
        component: () => import('@/views/finance/expense/index.vue'),
        meta: { title: '月度支出录入', icon: 'PayCircleOutlined', module: 'finance', perm: ['finance:expense:view'] },
      },
      {
        path: 'finance/group/overview',
        name: 'FinanceGroupOverview',
        component: () => import('@/views/finance/group/overview/index.vue'),
        meta: { title: '集团财务总览', icon: 'ApartmentOutlined', module: 'finance', perm: ['finance:group:view'] },
      },
      {
        path: 'finance/group/bank',
        name: 'FinanceGroupBank',
        component: () => import('@/views/finance/group/bank/index.vue'),
        meta: { title: '流水中心', icon: 'BankOutlined', module: 'finance', perm: ['finance:group:view'] },
      },
      {
        path: 'finance/group/reimbursement',
        name: 'FinanceGroupReimbursement',
        component: () => import('@/views/finance/group/reimbursement/index.vue'),
        meta: { title: '报销管理', icon: 'FileTextOutlined', module: 'finance', perm: ['finance:group:view'] },
      },
      {
        path: 'finance/group/supplier',
        name: 'FinanceGroupSupplier',
        component: () => import('@/views/finance/group/supplier/index.vue'),
        meta: { title: '供应商支付', icon: 'ShopOutlined', module: 'finance', perm: ['finance:group:view'] },
      },
      {
        path: 'finance/group/match',
        name: 'FinanceGroupMatch',
        component: () => import('@/views/finance/group/match/index.vue'),
        meta: { title: '勾稽中心', icon: 'NodeIndexOutlined', module: 'finance', perm: ['finance:group:view'] },
      },
      {
        path: 'finance/group/import',
        name: 'FinanceGroupImport',
        component: () => import('@/views/finance/group/import/index.vue'),
        meta: { title: '导入中心', icon: 'CloudUploadOutlined', module: 'finance', perm: ['finance:group:import'] },
      },
      {
        path: 'finance/group/exceptions',
        name: 'FinanceGroupExceptions',
        component: () => import('@/views/finance/group/exception/index.vue'),
        meta: { title: '异常与待确认', icon: 'WarningOutlined', module: 'finance', perm: ['finance:group:view'] },
      },
      {
        path: 'finance/group/gl',
        name: 'FinanceGroupGl',
        component: () => import('@/views/finance/group/gl/index.vue'),
        meta: { title: '总账凭证', icon: 'AccountBookOutlined', module: 'finance', perm: ['finance:voucher:generate'] },
      },
      {
        path: 'finance/group/vouchers',
        name: 'FinanceGroupVouchers',
        component: () => import('@/views/finance/group/vouchers/index.vue'),
        meta: { title: '凭证中心', icon: 'FileDoneOutlined', module: 'finance', perm: ['finance:voucher:generate'] },
      },
      {
        path: 'finance/group/intercompany',
        name: 'FinanceGroupIntercompany',
        component: () => import('@/views/finance/group/intercompany/index.vue'),
        meta: { title: '公司间往来', icon: 'SwapOutlined', module: 'finance', perm: ['finance:group:view'] },
      },
      {
        path: 'finance/group/pnl',
        redirect: '/finance/reports/pnl',
        meta: { title: '损益看板' },
      },
      {
        path: 'finance/reports/overview',
        name: 'FinanceReportsOverview',
        component: () => import('@/views/finance/reports/overview/index.vue'),
        meta: { title: '财务健康总览', icon: 'DashboardOutlined', module: 'finance', perm: ['finance:report:view'] },
      },
      {
        path: 'finance/reports/management-dashboard',
        name: 'FinanceReportsManagementDashboard',
        component: () => import('@/views/finance/reports/management-dashboard/index.vue'),
        meta: { title: '管理损益看板', icon: 'FundViewOutlined', module: 'finance', perm: ['finance:report:view'] },
      },
      {
        path: 'finance/reports/pnl',
        name: 'FinanceReportsPnl',
        component: () => import('@/views/finance/reports/pnl/index.vue'),
        meta: { title: '门店月度P&L', icon: 'FundViewOutlined', module: 'finance', perm: ['finance:report:view'] },
      },
      {
        path: 'finance/reports/cash-flow',
        name: 'FinanceReportsCashFlow',
        component: () => import('@/views/finance/reports/cash-flow/index.vue'),
        meta: { title: '现金流量表', icon: 'TransactionOutlined', module: 'finance', perm: ['finance:report:view'] },
      },
      {
        path: 'finance/reports/channel',
        name: 'FinanceReportsChannel',
        component: () => import('@/views/finance/reports/channel/index.vue'),
        meta: { title: '渠道成本', icon: 'PieChartOutlined', module: 'finance', perm: ['finance:report:view'] },
      },
      {
        path: 'finance/reports/labor',
        name: 'FinanceReportsLabor',
        component: () => import('@/views/finance/reports/labor/index.vue'),
        meta: { title: '劳务成本', icon: 'TeamOutlined', module: 'finance', perm: ['finance:report:view'] },
      },
      {
        path: 'finance/reports/intercompany',
        name: 'FinanceReportsIntercompany',
        component: () => import('@/views/finance/reports/intercompany/index.vue'),
        meta: { title: '公司间往来', icon: 'SwapOutlined', module: 'finance', perm: ['finance:report:view'] },
      },
      {
        path: 'finance/reports/data-quality',
        name: 'FinanceReportsDataQuality',
        component: () => import('@/views/finance/reports/data-quality/index.vue'),
        meta: { title: '数据质量与税务风险', icon: 'SafetyCertificateOutlined', module: 'finance', perm: ['finance:report:view'] },
      },
      {
        path: 'finance/reports/exports',
        name: 'FinanceReportsExports',
        component: () => import('@/views/finance/reports/exports/index.vue'),
        meta: { title: '导出中心', icon: 'DownloadOutlined', module: 'finance', perm: ['finance:report:view'] },
      },
      // 系统管理模块
      {
        path: 'system/trainer-level',
        name: 'TrainerLevel',
        component: () => import('@/views/education/trainer-level/index.vue'),
        meta: { title: '导师等级', icon: 'TeamOutlined', module: 'system', perm: ['trainer:view'] },
      },
      {
        path: 'system/settlement',
        name: 'Settlement',
        component: () => import('@/views/system/settlement/index.vue'),
        meta: { title: '结算管理', icon: 'AccountBookOutlined', module: 'system', perm: ['settlement:view'] },
      },
      {
        path: 'system/analytics',
        name: 'Analytics',
        component: () => import('@/views/system/analytics/index.vue'),
        meta: { title: '数据分析', icon: 'LineChartOutlined', module: 'system', perm: ['analytics:view'] },
      },
      {
        path: 'system/rbac',
        name: 'RBAC',
        component: () => import('@/views/system/rbac/index.vue'),
        meta: { title: '权限管理', icon: 'SafetyOutlined', module: 'system', perm: ['rbac:view'] },
      },
      {
        path: 'system/users',
        name: 'SystemUsers',
        component: () => import('@/views/system/system-user/index.vue'),
        meta: { title: '系统用户', icon: 'UserOutlined', module: 'system', perm: ['rbac:view'] },
      },
      {
        path: 'system/dict',
        name: 'Dict',
        component: () => import('@/views/system/dict/index.vue'),
        meta: { title: '值集管理', icon: 'DatabaseOutlined', module: 'system', perm: ['dict:view'] },
      },
      {
        path: 'system/approval-flow',
        name: 'ApprovalFlow',
        component: () => import('@/views/system/approval-flow/index.vue'),
        meta: {
          title: '审批中心',
          icon: 'NodeIndexOutlined',
          module: 'system',
          perm: ['flow:config:view', 'flow:todo:view', 'flow:instance:view'],
        },
      },
      {
        path: 'system/banner',
        name: 'Banner',
        component: () => import('@/views/system/banner/index.vue'),
        meta: { title: '首页Banner', icon: 'PictureOutlined', module: 'system', perm: ['banner:view'] },
      },
      {
        path: 'screen',
        name: 'ScreenManage',
        component: () => import('@/views/screen/index.vue'),
        meta: { title: '屏幕播放', icon: 'DesktopOutlined', module: 'system', perm: ['screen:content:view'] },
      },
    ],
  },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

/** 当前身份第一个可访问的菜单路径，供登录落地与 403 兜底使用 */
export function firstAvailablePath(hasAny: (codes: string[]) => boolean): string {
  const visible = filterMenu(MENU_CONFIG, (codes) => hasAny(codes ?? []))
  return flattenPaths(visible)[0] || '/403'
}

/**
 * 路由守卫：登录态 -> 权限画像 -> 页面级权限码
 * 前端拦截只为体验，真正的鉴权在后端 Guard。
 */
router.beforeEach(async (to, _from, next) => {
  const auth = useAuthStore()

  // 屏幕播放页：带播放密钥时免登录（密钥由播放接口校验）
  if (to.meta?.allowPlayToken && typeof to.query.k === 'string' && to.query.k) {
    next()
    return
  }

  if (to.meta?.public) {
    if (auth.isLoggedIn && to.name === 'Login') {
      next('/dashboard')
      return
    }
    next()
    return
  }

  if (!auth.isLoggedIn) {
    next({ name: 'Login', query: { redirect: to.fullPath } })
    return
  }

  // 首次进入或刷新后拉一次权限画像，失败时放行由 401/403 拦截器处理
  if (!auth.loaded) {
    try {
      await auth.ensureProfile()
    } catch {
      next()
      return
    }
  }

  const perm = to.meta?.perm as string[] | undefined
  if (perm?.length && !auth.hasAny(perm)) {
    next({ name: 'Forbidden' })
    return
  }

  next()
})

export default router
