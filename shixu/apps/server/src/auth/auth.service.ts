import { randomInt } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma.service';
import { StaffService } from './staff.service';
import { HardwareService } from '../hardware/hardware.module';
import { ApiError, badRequest, tooManyRequests, unauthorized } from '../common/errors';
import { newId, dayStamp } from '../common/ids';
import { logAction } from '../common/logs';
import { mapCustomer, mapStaffSummary } from '../common/mappers';
import { assetUrl } from '../common/assets';
import { defaultMemberName, nameRank } from '../common/member-name';
import { LoginAttemptLimiter } from './login-attempts';
import { loginRateLimit } from '../config/config';
import { CrmClient, type CrmIdentity, type CrmMember } from '../crm/crm.client';
import { BrandPerksService, DEFAULT_PER_CUP_CENTS } from '../crm/brand-perks.service';
import { MembershipService } from '../crm/membership.service';
import { JointBenefitService } from '../joint-benefit/joint-benefit.service';

export type CustomerSessionInput = {
  memberCode?: string;
  name?: string;
  phone?: string;
};

/** 顾客档案行 + CRM 身份字段；积分展示以 CRM 为准，本地 points 仅在未接入时使用。 */
type CrmCustomer = Parameters<typeof customerPayload>[0] & {
  unionId?: string | null;
  openId?: string | null;
};

/** 微信返回的这些 code 表示登录/手机号授权 code 已用过或过期，需要顾客重新授权。 */
const WECHAT_EXPIRED_CODES = new Set([40029, 40163, 41008]);
/** 微信接口分钟级频率限制。 */
const WECHAT_RATE_LIMIT_CODES = new Set([45011]);

@Injectable()
export class AuthService {
  private readonly wechatLogger = new Logger('WechatAuth');
  private readonly logger = new Logger('AuthService');
  /** 后台登录失败计数：按「来源 IP + 账号」隔离，成功登录清零。 */
  private readonly loginAttempts = new LoginAttemptLimiter(loginRateLimit());

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly staffService: StaffService,
    private readonly hardware: HardwareService,
    private readonly crm: CrmClient,
    private readonly perkRates: BrandPerksService,
    private readonly membership: MembershipService,
    private readonly jointBenefit: JointBenefitService
  ) {}

  async login(username: string, password: string, sourceIp = 'unknown') {
    const attemptKey = `${sourceIp}|${username.trim().toLowerCase()}`;
    const retryAfterMs = this.loginAttempts.retryAfterMs(attemptKey);
    if (retryAfterMs > 0) {
      // 锁定期间即使密码正确也拒绝：否则限流对暴力破解没有意义。
      const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
      throw tooManyRequests(`登录尝试过于频繁，请 ${minutes} 分钟后再试`);
    }
    const row = await this.prisma.user.findUnique({ where: { username } });
    if (!row || !bcrypt.compareSync(password, row.passwordHash)) {
      this.loginAttempts.recordFailure(attemptKey);
      throw unauthorized('账号或密码不正确');
    }
    if (!row.active) {
      this.loginAttempts.recordFailure(attemptKey);
      throw unauthorized('账号已停用，请联系管理员');
    }
    const staff = await this.staffService.load(row.id);
    if (!staff) {
      this.loginAttempts.recordFailure(attemptKey);
      throw unauthorized('账号不存在');
    }
    this.loginAttempts.clear(attemptKey);
    const token = await this.jwt.signAsync(
      { kind: 'staff', sub: staff.id, ver: row.tokenVersion },
      { expiresIn: '12h' }
    );
    await logAction(this.prisma, {
      actorId: staff.id,
      actorName: staff.name,
      action: '登录后台',
      detail: staff.username,
      type: 'auth'
    });
    return { token, staff: mapStaffSummary(staff) };
  }

  async me(staffId: string) {
    const staff = await this.staffService.load(staffId);
    if (!staff) throw unauthorized();
    return { staff: mapStaffSummary(staff) };
  }

  /**
   * 自助修改密码：校验原密码后立即生效。
   * tokenVersion +1 让该账号所有设备上的旧登录（含当前这次）一起失效，必须重新登录。
   */
  async changePassword(staffId: string, oldPassword: string, newPassword: string) {
    const row = await this.prisma.user.findUnique({ where: { id: staffId } });
    if (!row) throw unauthorized('账号不存在');
    if (!bcrypt.compareSync(oldPassword, row.passwordHash)) throw badRequest('原密码不正确');
    if (oldPassword === newPassword) throw badRequest('新密码不能与原密码相同');

    await this.prisma.user.update({
      where: { id: staffId },
      data: {
        passwordHash: bcrypt.hashSync(newPassword, 10),
        tokenVersion: { increment: 1 }
      }
    });
    await logAction(this.prisma, {
      actorId: row.id,
      actorName: row.name,
      action: '修改密码',
      detail: '旧登录状态已失效',
      type: 'auth'
    });
    return { ok: true };
  }

  /**
   * H5 预览 / 隔离测试用的手机号会话：仅 mock 适配层开放，必须带合法手机号。
   * 手机号是顾客唯一身份，同一号码永远回到同一顾客，不会新建空白档案。
   */
  async createCustomerSession(input: CustomerSessionInput) {
    if (this.hardware.wechat.mode !== 'mock') {
      throw badRequest('请使用手机号授权登录');
    }
    const phone = normalizePhone(input?.phone);
    const customer = await this.upsertCustomerByPhone(phone, { name: input?.name });
    const jointBenefitClaimed = await this.claimJointBenefits(customer);
    const token = await this.jwt.signAsync(
      { kind: 'customer', sub: customer.id, ver: customer.sessionVersion },
      { expiresIn: '30d' }
    );
    return {
      token,
      customer: await this.customerView(customer),
      jointBenefit: { claimed: jointBenefitClaimed }
    };
  }

  /**
   * 微信小程序登录：wx.login 的 code 换 openId，微信手机号授权换手机号。
   * 手机号是唯一身份：同一手机号无论换几次微信授权都回到同一顾客；
   * 没有手机号就没有登录态，也不再提供「先匿名登录、以后再绑」的路径。
   */
  async createWechatSession(input: {
    code?: string;
    phoneCode?: string;
    phone?: string;
    name?: string;
  }) {
    const code = String(input.code || '').trim();
    let openId: string | undefined;
    let unionId: string | undefined;
    if (code) {
      const session = await this.callWechat('login', () => this.hardware.wechat.code2Session(code));
      openId = session.openId;
      unionId = session.unionId;
    }

    // 显式手机号只允许在 mock 适配层（H5 预览 / 隔离测试）使用；真实环境必须走微信授权。
    if (input.phone && this.hardware.wechat.mode !== 'mock') {
      throw badRequest('请使用手机号授权登录');
    }
    let phone = input.phone ? normalizePhone(input.phone) : '';
    if (!phone && input.phoneCode) {
      if (!openId) throw badRequest('请先完成登录，再授权手机号');
      const result = await this.callWechat('phone', () =>
        this.hardware.wechat.phoneNumber({
          openId,
          code: input.phoneCode
        })
      );
      phone = normalizePhone(result.phone, result.countryCode);
    }
    if (!phone) throw badRequest('请使用手机号登录，手机号是会员唯一身份');

    const customer = await this.upsertCustomerByPhone(phone, {
      name: input.name,
      openId,
      unionId
    });
    const jointBenefitClaimed = await this.claimJointBenefits(customer);
    const token = await this.jwt.signAsync(
      { kind: 'customer', sub: customer.id, ver: customer.sessionVersion },
      { expiresIn: '30d' }
    );
    return {
      token,
      customer: await this.customerView(customer),
      jointBenefit: { claimed: jointBenefitClaimed },
      provider: this.hardware.wechat.mode
    };
  }

  /**
   * 手机号是唯一身份：按号码找顾客，openId 只作为渠道绑定跟随更新。
   * 若同一 openId 之前挂在别的顾客下（例如换号），旧档案解绑，身份以手机号为准。
   */
  private async upsertCustomerByPhone(
    phone: string,
    profile: { name?: string; openId?: string; unionId?: string } = {}
  ) {
    const existing = await this.prisma.customer.findUnique({ where: { phone } });
    const name = profile.name ? String(profile.name).trim().slice(0, 30) : '';
    if (profile.openId) {
      await this.prisma.customer.updateMany({
        where: { openId: profile.openId, NOT: { id: existing?.id ?? '' } },
        data: { openId: null }
      });
    }
    if (existing) {
      return this.prisma.customer.update({
        where: { id: existing.id },
        data: {
          ...(profile.openId
            ? { openId: profile.openId, unionId: profile.unionId ?? existing.unionId }
            : {}),
          ...(name ? { name } : {})
        }
      });
    }
    return this.prisma.customer.create({
      data: {
        id: newId('C'),
        memberCode: await this.generateMemberCode(),
        // 默认昵称与 CRM 主档同口径：「会员+手机号后四位」，不再落「茶客」，
        // 否则顾客资料页显示的是个看不出是谁的名字。
        name: name || defaultMemberName(phone),
        phone,
        openId: profile.openId ?? null,
        unionId: profile.unionId ?? null,
        createdAt: new Date()
      }
    });
  }

  /**
   * getPhoneNumber 授权（兼容旧会话）：仅用于历史上没有手机号的档案补绑。
   * 已绑定手机号的顾客不允许直接改绑，避免会员身份被换号带走。
   */
  async bindWechatPhone(
    customerId: string,
    payload: { code?: string; encryptedData?: string; iv?: string }
  ) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw unauthorized('顾客会话不存在');
    if (customer.phone) throw badRequest('手机号已是会员唯一身份，不支持直接更换');
    const result = await this.callWechat('phone', () =>
      this.hardware.wechat.phoneNumber({
        openId: customer.openId || customer.id,
        code: payload.code,
        encryptedData: payload.encryptedData,
        iv: payload.iv
      })
    );
    const holder = await this.prisma.customer.findUnique({ where: { phone: result.phone } });
    if (holder && holder.id !== customer.id) throw badRequest('该手机号已绑定其他会员');
    const updated = await this.prisma.customer.update({
      where: { id: customer.id },
      data: { phone: result.phone }
    });
    const jointBenefitClaimed = await this.claimJointBenefits(updated);
    return {
      customer: await this.customerView(updated),
      jointBenefit: { claimed: jointBenefitClaimed },
      provider: this.hardware.wechat.mode
    };
  }

  /**
   * 登录后自动领取联合权益（轻疗 499 推送的免费茶饮券）。
   * 领取失败只记日志，不影响登录本身。
   */
  private async claimJointBenefits(customer: {
    id: string;
    name: string;
    phone: string | null;
    unionId?: string | null;
  }): Promise<number> {
    if (!customer.phone) return 0;
    try {
      return await this.jointBenefit.claimPending({
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        unionId: customer.unionId ?? null
      });
    } catch (error) {
      this.logger.warn(
        `联合权益自动领取失败，登录继续：customer=${customer.id} ${
          error instanceof Error ? error.message : '未知错误'
        }`
      );
      return 0;
    }
  }

  /**
   * 微信接口失败必须转成顾客看得懂的业务错误：
   * 授权 code 过期让顾客重试，频率限制提示稍后，凭证/网络异常按服务不可用处理。
   * 微信原始 errcode 只进服务端日志，不回给客户端。
   */
  private async callWechat<T>(action: 'login' | 'phone', task: () => Promise<T>): Promise<T> {
    try {
      return await task();
    } catch (error) {
      throw this.mapWechatError(action, error);
    }
  }

  private mapWechatError(action: 'login' | 'phone', error: unknown): ApiError {
    const raw = error instanceof Error ? error.message : String(error);
    const matched = raw.match(/（(\d{3,6})）/);
    const errcode = matched ? Number(matched[1]) : 0;

    if (WECHAT_EXPIRED_CODES.has(errcode)) {
      return badRequest(
        action === 'login' ? '登录信息已过期，请重新登录' : '手机号授权已过期，请重新授权'
      );
    }
    if (WECHAT_RATE_LIMIT_CODES.has(errcode)) {
      return new ApiError(429, '操作过于频繁，请稍后再试', { code: 'TOO_MANY_REQUESTS' });
    }
    if (process.env.NODE_ENV !== 'test') {
      const safe = raw.replace(/secret=[^&\s]+/gi, 'secret=***').replace(/rid: .*/i, 'rid: <hidden>');
      this.wechatLogger.warn(
        `微信${action === 'login' ? '登录' : '手机号授权'}失败（errcode=${errcode || 'n/a'}）：${safe}`
      );
    }
    return new ApiError(503, '登录服务暂时不可用，请稍后重试', { code: 'WECHAT_UNAVAILABLE' });
  }

  private async generateMemberCode(): Promise<string> {
    for (let i = 0; i < 50; i += 1) {
      const code = `TH-${dayStamp().slice(2)}-${String(randomInt(1000, 10000))}`;
      const exists = await this.prisma.customer.findUnique({ where: { memberCode: code } });
      if (!exists) return code;
    }
    return `TH-${dayStamp().slice(2)}-${newId('M').slice(-4).toUpperCase()}`;
  }

  async customerMe(id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw unauthorized('顾客会话不存在');
    return this.customerView(customer);
  }

  /** 支付等场景需要的顾客原始行（含 openId 等未对外字段）；不存在返回 null。 */
  async getCustomerRow(id: string) {
    return this.prisma.customer.findUnique({ where: { id } });
  }

  /**
   * 按会员码查询权益。门店代点扫的是顾客码，必须回到库内会籍判定，
   * 不能再由适配层（尤其是 mock）凭空授予年卡折扣；
   * 判定前先按 CRM 品牌卡刷新会籍快照，本地只做 5 分钟缓存。
   */
  async memberBenefitByCode(code: string) {
    const normalized = String(code || '').trim().toUpperCase();
    if (!normalized) return null;
    const found = await this.prisma.customer.findUnique({ where: { memberCode: normalized } });
    if (!found) return null;
    const row = await this.membership.refresh(found);
    const discountPerCupCents = await this.annualDiscountFor(row);
    return {
      customerId: row.id,
      code: row.memberCode,
      tier: discountPerCupCents ? 'annual' : 'standard',
      discountPerCupCents,
      name: row.name,
      birthday: row.birthday ? row.birthday.toISOString().slice(0, 10) : null,
      memberUntil: row.memberUntil ? row.memberUntil.toISOString() : null
    };
  }

  /**
   * 顾客资料维护：性别、生日。
   * 顾客可改：昵称、性别、生日。
   * 姓名同时回写会员中心统一账号，其他业务端与店员端立即看到同一个名字；
   * 字段口径与在场一致（gender 1=男 2=女 null=未填写，birthday 精确到日）。
   * 落库后交 syncProfile 外推到 CRM，CRM 不可用时只记日志，本地编辑不丢。
   */
  async updateCustomerProfile(
    customerId: string,
    input: { name?: string; gender?: number | null; birthday?: string | null }
  ) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw unauthorized('顾客会话不存在');

    const data: { name?: string; gender?: number | null; birthday?: Date | null } = {};
    if (input.name !== undefined) data.name = normalizeCustomerName(input.name);
    if (input.gender !== undefined) data.gender = normalizeGender(input.gender);
    if (input.birthday !== undefined) data.birthday = normalizeBirthday(input.birthday);
    if (!Object.keys(data).length) throw badRequest('没有需要更新的资料');

    const updated = await this.prisma.customer.update({ where: { id: customer.id }, data });
    await this.syncProfile(updated);
    await logAction(this.prisma, {
      actorId: updated.id,
      actorName: updated.name,
      action: '更新个人资料',
      detail: Object.keys(data).join(','),
      type: 'customer'
    });
    return this.customerView(updated);
  }

  /** 头像上传：base64 交 AvatarStorageProvider 落盘，库里只存 key。 */
  async updateCustomerAvatar(customerId: string, input: { base64: string; contentType: string }) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw unauthorized('顾客会话不存在');
    let stored: { key: string };
    try {
      stored = await this.hardware.avatar.put({
        customerId: customer.id,
        base64: input.base64.replace(/^data:[^;]+;base64,/, ''),
        contentType: input.contentType
      });
    } catch (error) {
      throw badRequest(error instanceof Error ? error.message : '头像上传失败');
    }
    const updated = await this.prisma.customer.update({
      where: { id: customer.id },
      data: { avatarKey: stored.key }
    });
    await this.syncProfile(updated);
    await logAction(this.prisma, {
      actorId: updated.id,
      actorName: updated.name,
      action: '更新头像',
      type: 'customer'
    });
    return this.customerView(updated);
  }

  /**
   * 顾客对外视图：积分以 CRM 为唯一账本。
   * 未开启 CRM 时沿用本地只读字段；开启后 CRM 不可用不再阻断登录，
   * 返回 memberSync='degraded'，前端把积分打码为「同步中」。
   * 会籍（memberTier/memberUntil）先按 CRM 品牌卡刷新，本地只做 5 分钟缓存。
   */
  private async customerView(customer: CrmCustomer): Promise<ReturnType<typeof customerPayload>> {
    const fresh = await this.membership.refresh(customer);
    const perCupCents = await this.perkRates.perCupCents();
    if (!this.crm.enabled) return customerPayload(fresh, undefined, perCupCents);
    let member: CrmMember;
    try {
      member = await this.crm.resolve(this.crmIdentity(fresh));
    } catch (error) {
      // 身份冲突是唯一要让顾客看到的 CRM 报错；其余一律降级，先进得来点得动单。
      if (error instanceof ApiError && error.code === 'IDENTITY_CONFLICT') throw error;
      this.logger.warn(
        `会员中心暂不可用，按降级视图返回：customer=${fresh.id} ${
          error instanceof Error ? error.message : '未知错误'
        }`
      );
      return customerPayload(fresh, undefined, perCupCents, 'degraded');
    }
    const synced = await this.adoptCrmProfile(
      await this.adoptCrmName(fresh, member.name),
      member
    );
    return customerPayload(synced, member.balance, perCupCents);
  }

  /**
   * CRM 资料版本比本地快照新时，把 CRM 上的性别/生日写回本地。
   * 头像以本地上传为准（CRM 只存对外 URL），避免远程地址反查不回存储 key。
   * 同版本时只写版本号，不覆盖本地刚提交、尚未回推的编辑。
   */
  private async adoptCrmProfile<T extends CrmCustomer>(customer: T, member: CrmMember): Promise<T> {
    const version = Number(member.profileVersion) || 0;
    const seen = Number(customer.crmProfileVersion) || 0;
    if (version <= seen) return customer;
    const gender = member.gender === 1 || member.gender === 2 ? member.gender : null;
    const birthday = member.birthday ? new Date(`${member.birthday}T00:00:00.000Z`) : null;
    const changes: { gender?: number | null; birthday?: Date | null } = {};
    if (gender !== (customer.gender ?? null)) changes.gender = gender;
    if ((birthday?.getTime() ?? null) !== (customer.birthday?.getTime() ?? null)) {
      changes.birthday = birthday;
    }
    try {
      await this.prisma.customer.update({
        where: { id: customer.id },
        data: {
          ...changes,
          crmProfileVersion: version
        }
      });
    } catch {
      // 快照写回失败不影响本次读取：先按 CRM 资料展示，下次回源再补写。
    }
    return { ...customer, ...changes, crmProfileVersion: version };
  }

  /**
   * 姓名以 CRM 统一账号为准：回源拿到姓名后写回本地快照，
   * 让小程序「我的」、店员扫码、小票等各处显示同一个名字。
   * CRM 尚未取名（空值）时保留本地值，不把顾客的名字清空；
   * CRM 只有占位名（会员 / 会员+后四位 / 用户+号 / 茶客）时也不许盖掉本地真名。
   */
  private async adoptCrmName<T extends CrmCustomer>(customer: T, crmName?: string | null): Promise<T> {
    const name = String(crmName ?? '')
      .replace(/[\r\n\t]/g, ' ')
      .trim()
      .slice(0, 30);
    if (!name || name === customer.name) return customer;
    if (nameRank(name) < nameRank(customer.name)) return customer;
    try {
      await this.prisma.customer.update({ where: { id: customer.id }, data: { name } });
    } catch {
      // 快照写回失败不影响本次读取：先按 CRM 姓名展示，下次回源再补写。
    }
    return { ...customer, name };
  }

  /**
   * 按库内会籍计算年卡每杯立减（分）。
   * 资格看本地 memberTier/memberUntil，金额取 CRM 卡版本，业务侧只认这一个入口。
   */
  async annualDiscountFor(customer: {
    memberTier?: string | null;
    memberUntil?: Date | null;
  }): Promise<number> {
    return annualDiscountCents(customer, await this.perkRates.perCupCents());
  }

  /** 只传业务端本地标识与档案字段；会员号由 CRM 生成，业务端不持有。 */
  private crmIdentity(customer: CrmCustomer): CrmIdentity {
    return {
      localUserId: customer.id,
      phone: customer.phone ?? null,
      name: customer.name,
      unionId: customer.unionId ?? null,
      openId: customer.openId ?? null,
      gender: customer.gender ?? null,
      birthday: customer.birthday ? customer.birthday.toISOString().slice(0, 10) : null,
      avatarUrl: crmAvatarUrl(customer.avatarKey)
    };
  }

  /**
   * 本地资料落库后外推会员中心；这是「时叙 → CRM」的唯一出口。
   * CRM 未开启时保持旧的 provider 行为（当前为 noop），失败只记日志不阻断顾客操作。
   */
  private async syncProfile(customer: {
    id: string;
    phone: string | null;
    name: string;
    gender: number | null;
    birthday: Date | null;
    avatarKey: string | null;
  }) {
    if (this.crm.enabled) {
      try {
        const avatarUrl = crmAvatarUrl(customer.avatarKey);
        const member = await this.crm.updateProfile(customer.id, {
          name: customer.name,
          gender: customer.gender,
          birthday: customer.birthday ? customer.birthday.toISOString().slice(0, 10) : null,
          // 未配置公网 ASSET_BASE_URL 时不推本地地址，避免 CRM 存下无法访问的 localhost 头像。
          ...(avatarUrl ? { avatarUrl } : {})
        });
        if (member.profileVersion) {
          await this.prisma.customer.update({
            where: { id: customer.id },
            data: { crmProfileVersion: member.profileVersion }
          });
        }
      } catch (error) {
        this.logger.warn(
          `资料回写会员中心失败：${error instanceof Error ? error.message : '未知错误'}`
        );
      }
      return;
    }
    await this.hardware.profileSync.pushProfile({
      customerId: customer.id,
      phone: customer.phone,
      name: customer.name,
      gender: customer.gender,
      birthday: customer.birthday ? customer.birthday.toISOString().slice(0, 10) : null,
      avatarKey: customer.avatarKey
    });
  }
}

/** 手机号是会员唯一身份：只接受中国大陆 11 位手机号，去空格后统一存库。 */
function normalizePhone(value: string | undefined | null, countryCode?: string): string {
  let phone = String(value || '').replace(/[\s\-()]/g, '');
  if (!phone) throw badRequest('请填写正确的手机号');
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
  const cc = String(countryCode || '').trim();
  if (cc && cc !== '86' && /^\d+$/.test(phone)) phone = `+${cc}${phone}`;
  if (/^\+861\d{10}$/.test(phone)) phone = phone.slice(3);
  if (/^1\d{10}$/.test(phone) || /^\+\d{7,15}$/.test(phone)) return phone;
  throw badRequest('请填写正确的手机号');
}

/** 推给 CRM 的头像地址必须是外网可达的；本地开发默认 localhost 时宁可不传。 */
function crmAvatarUrl(avatarKey: string | null | undefined): string | null {
  if (!avatarKey) return null;
  const url = assetUrl(avatarKey);
  try {
    const host = new URL(url).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return null;
    return url;
  } catch {
    return null;
  }
}

/** 昵称：1–20 字，去掉换行与首尾空白；空串视为不合法，避免把名字清空。 */
function normalizeCustomerName(value: string): string {
  const name = String(value ?? '')
    .replace(/[\r\n\t]/g, ' ')
    .trim();
  if (!name) throw badRequest('请填写昵称');
  if (name.length > 20) throw badRequest('昵称不能超过 20 个字');
  return name;
}

function normalizeGender(value: number | null): number | null {
  if (value === null) return null;
  if (value !== 1 && value !== 2) throw badRequest('性别取值不正确');
  return value;
}

function normalizeBirthday(value: string | null): Date | null {
  if (value === null || value === '') return null;
  const text = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw badRequest('生日格式应为 yyyy-MM-dd');
  const date = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw badRequest('生日不是有效日期');
  }
  if (date.getTime() < Date.UTC(1900, 0, 1)) throw badRequest('生日不能早于 1900 年');
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  if (date.getTime() > todayUtc) throw badRequest('生日不能晚于今天');
  return date;
}

/**
 * 年卡会员每杯减免（分）：会员身份与有效期以数据库为准（CRM 同步而来），
 * 金额由 CRM 卡版本下发（见 BrandPerksService），未接入 CRM 时用本地默认值。
 */
export function annualDiscountCents(
  customer: {
    memberTier?: string | null;
    memberUntil?: Date | null;
  },
  perCupCents: number = DEFAULT_PER_CUP_CENTS
): number {
  const active =
    customer.memberTier === 'annual' &&
    (!customer.memberUntil || customer.memberUntil.getTime() > Date.now());
  return active ? perCupCents : 0;
}

export function customerPayload(
  customer: {
    id: string;
    memberCode: string;
    name: string;
    phone: string | null;
    points?: number;
    avatarKey?: string | null;
    gender?: number | null;
    birthday?: Date | null;
    memberTier?: string | null;
    memberUntil?: Date | null;
    /** 本地已对齐的 CRM 资料版本，用于判断是否需要回写快照。 */
    crmProfileVersion?: number;
  },
  /** 会员中心余额；传入时以它为准，用于替换业务端本地只读积分。 */
  pointsOverride?: number,
  /** CRM 下发的每杯立减金额（分）；缺省用本地默认值。 */
  perCupCents?: number,
  /**
   * 会员数据是否可信：'degraded' 表示 CRM 故障、积分/会籍按本地快照展示，
   * 前端必须打码成「同步中」，不能把读不到渲染成 0 分。
   */
  memberSync: 'live' | 'degraded' = 'live'
) {
  // UI-02：会员等级与折扣由服务端按库内记录和有效期判定，不信任客户端申报。
  const discount = annualDiscountCents(customer, perCupCents);
  return {
    ...mapCustomer(customer),
    memberTier: discount ? 'annual' : 'standard',
    discountPerCupCents: discount,
    // 积分全平台共享，CRM 接入后余额来自会员中心；未接入时只展示本地余额。
    points: pointsOverride === undefined ? customer.points ?? 0 : pointsOverride,
    memberSync
  };
}
