import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { resolveRange, toDateString } from '@teahour/shared';
import { StaffGuard } from '../auth/staff.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePerm, Staff } from '../auth/decorators';
import { parseInput } from '../common/zod';
import { forbidden } from '../common/errors';
import { hasPerm, type StaffContext } from '../common/auth.types';
import { DashboardService } from '../finance/dashboard.service';
import { FinanceService } from '../finance/finance.service';
import { ExpensesService } from '../finance/expenses.service';
import { ApprovalsService } from '../approvals/approvals.service';
import { LossesService } from '../losses/losses.service';
import { AdminService } from '../admin/admin.service';
import { CatalogService } from '../catalog/catalog.service';
import { ContentService } from '../content/content.service';
import { CouponsService } from '../coupons/coupons.service';
import { CouponMonthlyService } from '../coupons/coupon-monthly.service';
import { CouponRulesService } from '../coupons/coupon-rules.service';
import { PromotionsService } from '../promotions/promotions.service';

const rangeSchema = z.object({
  range: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional()
});

const productSchema = z.object({
  name: z.string().max(80).optional(),
  nameEn: z.string().max(80).optional(),
  categoryId: z.string().max(40).optional(),
  series: z.string().max(20).optional(),
  kind: z.enum(['tea', 'retail', 'bottle']).optional(),
  priceCents: z.number().int().min(0).optional(),
  costCents: z.number().int().min(0).optional(),
  doseGrams: z.number().positive().optional(),
  status: z.enum(['published', 'draft', 'archived']).optional(),
  temps: z.array(z.string()).optional(),
  ice: z.boolean().optional(),
  memberEligible: z.boolean().optional(),
  desc: z.string().max(2000).optional(),
  descEn: z.string().max(2000).optional(),
  spec: z.string().max(300).optional(),
  specEn: z.string().max(300).optional(),
  tag: z.string().max(100).optional(),
  tagEn: z.string().max(100).optional(),
  unit: z.string().max(20).optional(),
  unitEn: z.string().max(20).optional(),
  shipEnabled: z.boolean().optional(),
  shipStock: z.number().int().min(0).max(100000).optional()
});

const productImageSchema = z.object({
  // 允许带 data URL 前缀，服务端会剥离；2MB 图片的 base64 约 2.8MB 字符
  base64: z.string().min(1).max(3_000_000),
  contentType: z.enum(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
});

const bannerSchema = z.object({
  title: z.string().max(40).optional(),
  // 图片与商品图同一套上传约束；编辑时不传则保留原图。
  base64: z.string().min(1).max(3_000_000).optional(),
  contentType: z.enum(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']).optional(),
  linkType: z.enum(['none', 'menu', 'series', 'retail', 'orders', 'profile', 'product']).optional(),
  linkValue: z.string().max(64).optional(),
  active: z.boolean().optional()
});

const expenseSchema = z.object({
  storeId: z.string().min(1),
  date: z.string().min(1),
  category: z.string().min(1),
  amount: z.union([z.string(), z.number()]),
  memo: z.string().max(120).optional()
});

const storeSchema = z.object({
  name: z.string().max(40).optional(),
  nameEn: z.string().max(80).optional(),
  short: z.string().max(20).optional(),
  city: z.string().max(20).optional(),
  cityEn: z.string().max(40).optional(),
  address: z.string().max(120).optional(),
  addressEn: z.string().max(200).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  open: z.boolean().optional(),
  retailPickup: z.boolean().optional(),
  printerStatus: z.enum(['online', 'offline']).optional(),
  channels: z.record(z.boolean()).optional(),
  positions: z.array(z.string()).optional(),
  hours: z.string().max(40).optional(),
  waitMinutes: z.number().int().min(0).max(180).optional()
});

const storeCreateSchema = storeSchema.extend({
  name: z.string().trim().min(1).max(40),
  city: z.string().trim().min(1).max(20),
  address: z.string().trim().min(1).max(120)
});

const seatQrSchema = z.object({
  baseUrl: z.string().max(300).optional()
});

const staffCreateSchema = z.object({
  name: z.string().trim().min(1, '请填写姓名').max(30, '姓名最多 30 个字'),
  username: z
    .string()
    .trim()
    .regex(/^\d{6,20}$/, '登录账号需为 6–20 位数字手机号'),
  // 密码不设长度下限（后台由总部发放初始密码，允许短口令）；仅限制 bcrypt 会截断的 72 字节。
  password: z.string().min(1, '请填写初始密码').max(72, '密码最多 72 位'),
  roleIds: z.array(z.string()).min(1, '请至少选择一个角色'),
  storeIds: z.array(z.string()).optional(),
  allStores: z.boolean().optional(),
  active: z.boolean().optional()
});

const staffUpdateSchema = z.object({
  name: z.string().trim().min(1, '请填写姓名').max(30, '姓名最多 30 个字'),
  password: z.string().min(1, '请填写密码').max(72, '密码最多 72 位').optional(),
  roleIds: z.array(z.string()).min(1, '请至少选择一个角色'),
  storeIds: z.array(z.string()).optional(),
  allStores: z.boolean().optional(),
  active: z.boolean().optional()
});

const roleSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(40),
  description: z.string().max(200).optional(),
  scope: z.enum(['ALL', 'STORES']).optional(),
  perms: z.array(z.string()).min(1)
});

const mappingSchema = z.object({
  id: z.string().optional(),
  externalId: z.string().min(1),
  productId: z.string().min(1),
  unit: z.string().max(20).optional(),
  factor: z.number().positive()
});

const couponCreateSchema = z.object({
  title: z.string().trim().min(1).max(40),
  scope: z.enum(['all', 'category', 'product']).default('all'),
  categoryId: z.string().trim().max(40).nullable().optional(),
  productId: z.string().trim().max(40).nullable().optional(),
  amountCents: z.number().int().min(1).max(1_000_000),
  minSpendCents: z.number().int().min(0).max(10_000_000).default(0),
  validFrom: z.string().trim().min(10).max(10),
  validTo: z.string().trim().min(10).max(10),
  /** 0=固定区间；>0=发放/领取后 N 天有效（且不晚于活动截止日）。 */
  validDays: z.number().int().min(0).max(365).default(0),
  claimable: z.boolean().default(false),
  claimLimit: z.number().int().min(1).max(99).default(1),
  note: z.string().max(200).optional()
});

const promotionSchema = z.object({
  name: z.string().trim().min(1).max(40),
  productIds: z.array(z.string().trim().min(1).max(60)).min(1).max(100),
  validDays: z.number().int().min(1).max(365).optional(),
  startsOn: z.string().trim().min(10).max(10),
  endsOn: z.string().trim().min(10).max(10),
  enabled: z.boolean().optional(),
  couponTitle: z.string().trim().min(1).max(40).optional(),
  note: z.string().max(200).optional()
});

const couponRunQuerySchema = z.object({
  ruleId: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});

const couponRuleSchema = z.object({
  couponId: z.string().trim().min(1).max(40),
  // 取值与 CouponRulesService 的 CouponRuleKind 一一对应；前端若写错枚举要给出中文提示。
  kind: z.enum(['birthday', 'welcome', 'winback', 'monthly'], {
    errorMap: () => ({ message: '规则类型不支持，可选生日关怀 / 新客欢迎 / 沉睡唤回 / 月度定向发放' })
  }),
  enabled: z.boolean().optional(),
  tier: z
    .enum(['all', 'standard', 'annual'], { errorMap: () => ({ message: '会员层级不支持' }) })
    .optional(),
  config: z
    .object({
      daysBefore: z.number().int().min(0).max(30).optional(),
      withinDays: z.number().int().min(1).max(30).optional(),
      inactiveDays: z.number().int().min(7).max(365).optional(),
      minOrders: z.number().int().min(0).max(100).optional(),
      // 月度：每月几号执行；只允许 1~28，保证每个月都有这一天
      dayOfMonth: z.number().int().min(1).max(28).optional()
    })
    .strict({ message: '规则配置包含未知字段' })
    .optional(),
  note: z.string().trim().max(200).optional()
});

const couponIssueSchema = z.object({
  phones: z.array(z.string().trim().min(1).max(20)).min(1).max(200),
  /** 幂等键：前端每次打开发放弹窗生成一次，重复提交不会重复发券。 */
  requestKey: z.string().trim().min(8).max(64).optional(),
  note: z.string().trim().max(100).optional()
});

const couponSegmentSchema = z.object({
  tier: z.enum(['all', 'standard', 'annual']).default('all'),
  registeredFrom: z.string().trim().length(10).optional(),
  registeredTo: z.string().trim().length(10).optional()
});

const couponSegmentIssueSchema = couponSegmentSchema.extend({
  requestKey: z.string().trim().min(8).max(64).optional(),
  note: z.string().trim().max(100).optional()
});

const couponRecordQuerySchema = z.object({
  couponId: z.string().trim().max(40).optional(),
  batchId: z.string().trim().max(40).optional(),
  status: z.enum(['available', 'pending', 'reserved', 'used', 'expired', 'inactive', 'revoked']).optional(),
  q: z.string().trim().max(40).optional(),
  from: z.string().trim().length(10).optional(),
  to: z.string().trim().length(10).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(10).max(200).default(20)
});

const couponBatchQuerySchema = z.object({
  couponId: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50)
});

const couponRevokeSchema = z.object({
  reason: z.string().trim().min(2).max(200)
});

@Controller('admin')
@UseGuards(StaffGuard, PermissionsGuard)
export class AdminController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly finance: FinanceService,
    private readonly expenses: ExpensesService,
    private readonly approvals: ApprovalsService,
    private readonly losses: LossesService,
    private readonly admin: AdminService,
    private readonly catalog: CatalogService,
    private readonly content: ContentService,
    private readonly coupons: CouponsService,
    private readonly couponRules: CouponRulesService,
    private readonly couponMonthly: CouponMonthlyService,
    private readonly promotions: PromotionsService
  ) {}

  private async allStoreIds(): Promise<string[]> {
    const stores = await this.catalog.listStores();
    return stores.map((store) => store.id);
  }

  private async storeIdsOf(staff: StaffContext): Promise<string[]> {
    return staff.allStores ? this.allStoreIds() : staff.storeIds;
  }

  private async financeScope(staff: StaffContext): Promise<string[]> {
    const ids = await this.storeIdsOf(staff);
    return staff.allStores ? [...ids, 'brand'] : ids;
  }

  @Get('overview')
  @RequirePerm('dashboard:view')
  async overview(@Query() query: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(rangeSchema, query ?? {});
    const range = resolveRange(input);
    return {
      overview: await this.dashboard.overview({ range, storeIds: await this.financeScope(staff) })
    };
  }

  @Get('finance')
  @RequirePerm('finance:view')
  async financeList(@Query() query: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      rangeSchema.extend({
        type: z.string().optional(),
        q: z.string().optional(),
        storeId: z.string().optional()
      }),
      query ?? {}
    );
    const range = resolveRange(input);
    let storeIds = await this.financeScope(staff);
    if (input.storeId) {
      if (!storeIds.includes(input.storeId)) throw forbidden('当前账号没有该门店的数据权限');
      storeIds = [input.storeId];
    }
    const entries = await this.finance.list({
      range,
      storeIds,
      type: input.type,
      q: input.q
    });
    return {
      entries,
      summary: this.finance.summary(entries),
      range: { from: range.fromDate, to: range.toDate }
    };
  }

  @Get('profit')
  @RequirePerm('dashboard:profit')
  async profit(@Query() query: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(rangeSchema, query ?? {});
    const range = resolveRange(input);
    const report = await this.finance.profitReport({
      range,
      storeIds: await this.storeIdsOf(staff),
      includeBrand: staff.allStores
    });
    return {
      ...report,
      range: { from: range.fromDate, to: range.toDate },
      includesBrand: staff.allStores
    };
  }

  @Get('expenses')
  @RequirePerm('finance:view')
  async expenseList(@Query() query: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      rangeSchema.extend({
        category: z.string().optional(),
        includeVoided: z.coerce.boolean().optional()
      }),
      query ?? {}
    );
    const range = resolveRange(input);
    const storeIds = await this.financeScope(staff);
    return {
      expenses: await this.expenses.list({
        storeIds,
        range,
        includeVoided: input.includeVoided,
        category: input.category
      }),
      summary: await this.expenses.summary({ storeIds, range }),
      range: { from: range.fromDate, to: range.toDate }
    };
  }

  @Get('expenses/sample')
  @RequirePerm('finance:expense')
  async expenseSample(@Staff() staff: StaffContext) {
    return { text: await this.expenses.sample(staff, toDateString()) };
  }

  @Post('expenses')
  @RequirePerm('finance:expense')
  async addExpense(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(expenseSchema, body);
    return { expense: await this.expenses.add(staff, input) };
  }

  @Post('expenses/preview')
  @RequirePerm('finance:expense')
  async previewExpenses(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(z.object({ text: z.string().min(1).max(200000) }), body);
    return this.expenses.preview(staff, input.text);
  }

  @Post('expenses/import')
  @RequirePerm('finance:expense')
  async importExpenses(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      z.object({ text: z.string().min(1).max(200000), source: z.string().max(20).optional() }),
      body
    );
    return this.expenses.commit(staff, input.text, input.source || 'import');
  }

  @Post('expenses/:id/void')
  @RequirePerm('finance:expense')
  async voidExpense(@Param('id') id: string, @Staff() staff: StaffContext) {
    return { expense: await this.expenses.void(staff, id) };
  }

  @Get('approvals')
  @RequirePerm('approval:view')
  async approvalList(@Query() query: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      z.object({
        view: z.enum(['todo', 'done', 'all']).optional(),
        status: z.string().optional(),
        kind: z.string().optional(),
        limit: z.coerce.number().optional()
      }),
      query ?? {}
    );
    const storeIds = await this.financeScope(staff);
    // 兼容旧调用：显式传 status（如 status=all）视为查全部记录；新前端用 view 三页签。
    const view = input.view || (input.status ? 'all' : 'todo');
    // 待我审批只收敛到当前账号真有审批权限的类型；无审批权限时为空，而不是展示点不动的按钮。
    const kinds = [
      ...(hasPerm(staff, 'order:refund:approve') ? ['REFUND'] : []),
      ...(hasPerm(staff, 'loss:approve') ? ['LOSS'] : []),
      ...(hasPerm(staff, 'attendance:approve') ? ['ATTENDANCE'] : [])
    ];
    const approvals = await this.approvals.list(
      view === 'all'
        ? { storeIds, status: input.status, kind: input.kind, limit: input.limit }
        : view === 'done'
          ? { storeIds, decidedBy: staff.id, status: input.status, kind: input.kind, limit: input.limit }
          : { storeIds, status: 'pending', kind: input.kind, kinds, limit: input.limit }
    );
    return {
      view,
      approvals,
      counts: await this.approvals.tabCounts(staff, storeIds, kinds)
    };
  }

  @Post('approvals/:id/decide')
  async decideApproval(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      z.object({ decision: z.enum(['approve', 'reject']), comment: z.string().max(200).optional() }),
      body
    );
    return { approval: await this.approvals.decide(staff, id, input) };
  }

  @Get('losses')
  @RequirePerm('loss:view')
  async lossList(@Query() query: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(rangeSchema.extend({ status: z.string().optional() }), query ?? {});
    const storeIds = await this.storeIdsOf(staff);
    const range = resolveRange(input);
    return {
      losses: await this.losses.list({ storeIds, range, status: input.status, limit: 300 }),
      summary: await this.losses.summary({ range, storeIds }),
      policy: await this.losses.getPolicy(),
      range: { from: range.fromDate, to: range.toDate }
    };
  }

  @Get('loss-policy')
  @RequirePerm('loss:view')
  async lossPolicy() {
    return { policy: await this.losses.getPolicy() };
  }

  @Put('loss-policy')
  @RequirePerm('loss:config')
  async saveLossPolicy(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      z.object({
        enabled: z.boolean().optional(),
        monthlyRatio: z.number().min(0).max(100).optional(),
        approvalThresholdCents: z.number().int().min(0).optional(),
        approvers: z.array(z.string()).optional()
      }),
      body
    );
    return { policy: await this.losses.savePolicy(staff, input) };
  }

  /** 零售快递运费设置：POST /store/retail/:id/ship 的运费按此规则在服务端计算。 */
  @Get('retail-shipping')
  @RequirePerm('retail:settings')
  async retailShipping() {
    return { policy: await this.admin.retailShippingSettings() };
  }

  @Put('retail-shipping')
  @RequirePerm('retail:settings')
  async saveRetailShipping(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      z.object({
        flatFeeCents: z.number().int().min(0).max(100000).optional(),
        freeThresholdCents: z.number().int().min(0).max(10000000).optional()
      }),
      body
    );
    return { policy: await this.admin.saveRetailShippingSettings(staff, input) };
  }

  @Get('products')
  @RequirePerm('product:view')
  async products() {
    return {
      products: await this.admin.listProducts(),
      categories: await this.admin.categoriesAdmin()
    };
  }

  @Post('products')
  @RequirePerm('product:edit')
  async createProduct(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(productSchema, body);
    return { product: await this.admin.createProduct(staff, input) };
  }

  /** 茶单顺序：同一系列同一分类内的商品整体提交新顺序。必须在 products/:id 之前注册。 */
  @Patch('products/order')
  @RequirePerm('product:edit')
  async reorderProducts(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(z.object({ ids: z.array(z.string().min(1)).min(1).max(200) }), body);
    return { products: await this.admin.reorderProducts(staff, input.ids) };
  }

  @Patch('products/:id')
  @RequirePerm('product:edit')
  async updateProduct(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(productSchema, body);
    return { product: await this.admin.updateProduct(staff, id, input) };
  }

  /** 商品图上传/移除：产品编辑权限即可，不需要价格权限。 */
  @Post('products/:id/image')
  @RequirePerm('product:edit')
  async uploadProductImage(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(productImageSchema, body);
    return { product: await this.admin.setProductImage(staff, id, input) };
  }

  @Delete('products/:id/image')
  @RequirePerm('product:edit')
  async removeProductImage(@Param('id') id: string, @Staff() staff: StaffContext) {
    return { product: await this.admin.clearProductImage(staff, id) };
  }

  @Post('categories')
  @RequirePerm('product:edit')
  async saveCategory(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      z.object({
        id: z.string().optional(),
        name: z.string().min(1),
        nameEn: z.string().optional(),
        kind: z.string().optional()
      }),
      body
    );
    return { category: await this.admin.saveCategory(staff, input) };
  }

  /** 首页内容：轮播与 8 个系列图槽位。沿用商品权限，不新增角色迁移。 */
  @Get('content')
  @RequirePerm('product:view')
  async homeContent() {
    return this.content.adminOverview();
  }

  @Post('banners')
  @RequirePerm('product:edit')
  async createBanner(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(bannerSchema, body);
    return this.content.createBanner(staff, input);
  }

  /** 顺序整体提交，必须在 banners/:id 之前注册。 */
  @Put('banners/order')
  @RequirePerm('product:edit')
  async reorderBanners(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(z.object({ ids: z.array(z.string().min(1)).min(1).max(8) }), body);
    return this.content.reorderBanners(staff, input.ids);
  }

  @Put('banners/:id')
  @RequirePerm('product:edit')
  async updateBanner(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(bannerSchema, body);
    return this.content.updateBanner(staff, id, input);
  }

  @Delete('banners/:id')
  @RequirePerm('product:edit')
  async deleteBanner(@Param('id') id: string, @Staff() staff: StaffContext) {
    return this.content.deleteBanner(staff, id);
  }

  @Put('content/series/:key')
  @RequirePerm('product:edit')
  async setSeriesImage(@Param('key') key: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(productImageSchema, body);
    return this.content.setSeriesImage(staff, key, input);
  }

  @Delete('content/series/:key')
  @RequirePerm('product:edit')
  async resetSeriesImage(@Param('key') key: string, @Staff() staff: StaffContext) {
    return this.content.resetSeriesImage(staff, key);
  }

  @Get('stores')
  @RequirePerm('store:config')
  async stores() {
    return { stores: await this.admin.listStoresAdmin() };
  }

  @Post('stores')
  @RequirePerm('store:config:edit')
  async createStore(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(storeCreateSchema, body);
    return { store: await this.admin.createStore(staff, input) };
  }

  @Patch('stores/:id')
  @RequirePerm('store:config:edit')
  async updateStore(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(storeSchema, body);
    return { store: await this.admin.updateStore(staff, id, input) };
  }

  @Get('seat-qr')
  @RequirePerm('store:config')
  async seatQr() {
    return this.admin.seatQrSettings();
  }

  @Put('seat-qr')
  @RequirePerm('store:config:edit')
  async saveSeatQr(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(seatQrSchema, body);
    return this.admin.saveSeatQrSettings(staff, input);
  }

  @Get('staff')
  @RequirePerm('rbac:view')
  async staffList() {
    return { staff: await this.admin.listStaff(), roles: await this.admin.listRoles() };
  }

  @Post('staff')
  @RequirePerm('rbac:edit')
  async createStaff(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(staffCreateSchema, body);
    return { staff: await this.admin.saveStaff(staff, input) };
  }

  @Patch('staff/:id')
  @RequirePerm('rbac:edit')
  async updateStaff(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(staffUpdateSchema, body);
    return { staff: await this.admin.saveStaff(staff, { ...input, id }) };
  }

  @Get('roles')
  @RequirePerm('rbac:view')
  async roles() {
    return { roles: await this.admin.listRoles(), catalog: this.admin.permissionCatalog() };
  }

  @Post('roles')
  @RequirePerm('rbac:edit')
  async saveRole(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(roleSchema, body);
    return { role: await this.admin.saveRole(staff, input) };
  }

  @Get('permissions')
  @RequirePerm('rbac:view')
  async permissions() {
    return this.admin.permissionCatalog();
  }

  @Get('logs')
  @RequirePerm('log:view')
  async logs(@Query() query: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      rangeSchema.extend({
        q: z.string().optional(),
        type: z.string().optional(),
        limit: z.coerce.number().int().optional()
      }),
      query ?? {}
    );
    const range = resolveRange(input);
    return {
      logs: await this.admin.listLogs({
        storeIds: staff.allStores ? null : staff.storeIds,
        q: input.q,
        type: input.type,
        limit: input.limit,
        from: range.from,
        to: range.to
      })
    };
  }

  @Get('mappings')
  @RequirePerm('mapping:view')
  async mappings() {
    return { mappings: await this.admin.listMappings(), products: await this.admin.listProducts() };
  }

  @Post('mappings')
  @RequirePerm('mapping:edit')
  async saveMapping(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(mappingSchema, body);
    return { mapping: await this.admin.saveMapping(staff, input) };
  }

  @Get('refund-flow')
  @RequirePerm('approval:view')
  async refundFlow() {
    return { flow: await this.finance.refundFlow() };
  }

  @Put('refund-flow')
  @RequirePerm('approval:config')
  async saveRefundFlow(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      z.object({
        enabled: z.boolean().optional(),
        thresholdCents: z.number().int().min(0).max(10_000_000).optional()
      }),
      body
    );
    return { flow: await this.finance.saveRefundFlow(staff, input) };
  }

  /** 优惠券模板：总部创建、限定品类与有效期，发放按手机号定位会员。 */
  @Get('coupons')
  @RequirePerm('coupon:view')
  async couponList() {
    return { coupons: await this.coupons.listTemplates() };
  }

  /** 买一送一活动：复用券查看/管理权限，支付成功后按杯自动发等额无门槛券。 */
  @Get('promotions')
  @RequirePerm('coupon:view')
  async promotionList() {
    return { promotions: await this.promotions.listAdmin() };
  }

  @Post('promotions')
  @RequirePerm('coupon:manage')
  async createPromotion(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(promotionSchema, body);
    return { promotion: await this.promotions.create(input, staff) };
  }

  @Patch('promotions/:id')
  @RequirePerm('coupon:manage')
  async updatePromotion(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(promotionSchema, body);
    return { promotion: await this.promotions.update(id, input, staff) };
  }

  @Post('coupons')
  @RequirePerm('coupon:manage')
  async createCoupon(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(couponCreateSchema, body);
    // zod 的 default 在类型上可能被推断成可选，这里补齐后交给服务层，运行时仍是默认值。
    return {
      coupon: await this.coupons.createTemplate(
        {
          ...input,
          scope: input.scope ?? 'all',
          minSpendCents: input.minSpendCents ?? 0,
          validDays: input.validDays ?? 0,
          claimable: input.claimable ?? false,
          claimLimit: input.claimLimit ?? 1
        },
        staff
      )
    };
  }

  @Patch('coupons/:id')
  @RequirePerm('coupon:manage')
  async updateCoupon(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      z.object({
        active: z.boolean().optional(),
        note: z.string().max(200).optional(),
        claimable: z.boolean().optional(),
        claimLimit: z.number().int().min(1).max(99).optional()
      }),
      body ?? {}
    );
    return { coupon: await this.coupons.updateTemplate(id, input, staff) };
  }

  @Post('coupons/:id/issue')
  @RequirePerm('coupon:manage')
  async issueCoupon(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(couponIssueSchema, body);
    return this.coupons.issue(id, input.phones, staff, {
      requestKey: input.requestKey,
      note: input.note
    });
  }

  /** 会员条件发放：先预览人数，再按同一条件发放；全量发放即 tier=all 且不带日期。 */
  @Post('coupons/:id/preview')
  @RequirePerm('coupon:view')
  async previewCouponSegment(@Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(couponSegmentSchema, body ?? {});
    return this.coupons.previewSegment(id, {
      tier: input.tier ?? 'all',
      registeredFrom: input.registeredFrom,
      registeredTo: input.registeredTo
    });
  }

  @Post('coupons/:id/issue-segment')
  @RequirePerm('coupon:manage')
  async issueCouponSegment(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(couponSegmentIssueSchema, body ?? {});
    return this.coupons.issueSegment(
      id,
      {
        tier: input.tier ?? 'all',
        registeredFrom: input.registeredFrom,
        registeredTo: input.registeredTo
      },
      staff,
      { requestKey: input.requestKey, note: input.note }
    );
  }

  /** 发券记录：分页 + 券/批次/状态/关键词/时间筛选，汇总数字跟随筛选。 */
  @Get('coupons/records')
  @RequirePerm('coupon:view')
  async couponRecords(@Query() query: Record<string, unknown>) {
    const input = parseInput(couponRecordQuerySchema, query ?? {});
    return this.coupons.listRecords(input);
  }

  @Get('coupons/batches')
  @RequirePerm('coupon:view')
  async couponBatches(@Query() query: Record<string, unknown>) {
    const input = parseInput(couponBatchQuerySchema, query ?? {});
    return this.coupons.listBatches(input);
  }

  /** 单张作废：只回收未使用的券，必须填原因并写审计日志。 */
  @Post('coupons/records/:id/revoke')
  @RequirePerm('coupon:manage')
  async revokeCouponRecord(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(couponRevokeSchema, body ?? {});
    return this.coupons.revoke(id, input.reason, staff);
  }

  /** 批次作废：整批回收未使用的券，已用与锁单中的券不受影响。 */
  @Post('coupons/batches/:id/revoke')
  @RequirePerm('coupon:manage')
  async revokeCouponBatch(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(couponRevokeSchema, body ?? {});
    return this.coupons.revokeBatch(id, input.reason, staff);
  }

  /** 自动发券规则：生日 / 新客 / 沉睡；预览看今日命中人数，执行走与人工发放同一套事务。 */
  @Get('coupons/rules')
  @RequirePerm('coupon:view')
  async couponRuleList() {
    return this.couponRules.listRules();
  }

  @Post('coupons/rules')
  @RequirePerm('coupon:manage')
  async createCouponRule(@Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(couponRuleSchema, body);
    return this.couponRules.createRule(
      {
        couponId: input.couponId,
        kind: input.kind,
        enabled: input.enabled,
        tier: input.tier,
        config: input.config,
        note: input.note
      },
      staff
    );
  }

  @Patch('coupons/rules/:id')
  @RequirePerm('coupon:manage')
  async updateCouponRule(@Param('id') id: string, @Body() body: unknown, @Staff() staff: StaffContext) {
    const input = parseInput(
      z.object({
        enabled: z.boolean().optional(),
        tier: z.enum(['all', 'standard', 'annual']).optional(),
        config: couponRuleSchema.shape.config,
        note: z.string().trim().max(200).optional()
      }),
      body ?? {}
    );
    return this.couponRules.updateRule(id, input, staff);
  }

  @Delete('coupons/rules/:id')
  @RequirePerm('coupon:manage')
  async deleteCouponRule(@Param('id') id: string, @Staff() staff: StaffContext) {
    return this.couponRules.deleteRule(id, staff);
  }

  @Post('coupons/rules/:id/preview')
  @RequirePerm('coupon:view')
  async previewCouponRule(@Param('id') id: string) {
    return this.couponRules.previewRule(id);
  }

  /** 立即执行单条规则：手动执行不受「今天已跑过」限制，券侧仍按天幂等。 */
  @Post('coupons/rules/:id/run')
  @RequirePerm('coupon:manage')
  async runCouponRule(@Param('id') id: string, @Staff() staff: StaffContext) {
    const result = await this.couponRules.runRule(id, staff);
    // 月度规则返回的是「已排队的执行记录」（后台按页推进），其他规则仍是当场跑完的结果。
    if ('run' in result) return result;
    return { result };
  }

  /** 月度发放的执行记录：列表页看历史，进度条轮询单条。 */
  @Get('coupons/runs')
  @RequirePerm('coupon:view')
  async couponRunList(@Query() query: Record<string, unknown>) {
    return this.couponMonthly.listRuns(parseInput(couponRunQuerySchema, query ?? {}));
  }

  @Get('coupons/runs/:id')
  @RequirePerm('coupon:view')
  async couponRunDetail(@Param('id') id: string) {
    return this.couponMonthly.getRun(id);
  }

  /** 失败后续跑：从断点继续，不会重复发已经发过的人。 */
  @Post('coupons/runs/:id/continue')
  @RequirePerm('coupon:manage')
  async continueCouponRun(@Param('id') id: string, @Staff() staff: StaffContext) {
    return this.couponMonthly.continueRun(id, staff);
  }

  @Get('me')
  async me(@Staff() staff: StaffContext) {
    return {
      permissions: Array.from(staff.perms),
      hasProfit: hasPerm(staff, 'dashboard:profit')
    };
  }
}
