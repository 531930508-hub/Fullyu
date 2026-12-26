/**
 * 合作者名册：合作邀请、自助提交、审核、状态、账号绑定、敏感信息读取。
 *
 * 边界：
 * - 合作者是主数据，账号只是登录方式；排班/工时/结算都引用 employeeId；
 * - 身份证号/银行卡号只在库里存密文，能进名册（hr:view）即返回明文；证件照与审核仍限 hr:sensitive；
 * - 证件照落私有目录，只经鉴权接口流式返回，绝不静态托管。
 */
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PrismaService } from '../common/prisma.service';
import { badRequest, conflict, forbidden, gone, notFound } from '../common/errors';
import { assertStoreAccess, hasPerm, type StaffContext } from '../common/auth.types';
import { newId } from '../common/ids';
import { logAction } from '../common/logs';
import { PRIVATE_UPLOAD_ROOT } from '../common/assets';
import { IMAGE_CONTENT_TYPES, matchesImageSignature } from '../common/image';
import {
  birthdayFromIdNumber,
  decryptPii,
  encryptPii,
  hashPii,
  isValidIdNumber,
  maskPhone
} from '../common/pii';
import { shanghaiDate } from '../attendance/attendance.time';
import {
  EMPLOYEE_STATUS,
  EMPLOYEE_STATUS_VALUES,
  employeeDisplayName,
  statusRank,
  type EmployeeStatus
} from './employees.util';

const UNIFORM_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const SHOE_SIZES = ['34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47'];
const RESIDENCE_TYPES = ['dorm', 'self'];
const BUSINESS_LINES = ['teahour', 'qingliao', 'presence', 'other'];
const PHONE_RE = /^1[3-9]\d{9}$/;
const NICKNAME_RE = /^[\u4e00-\u9fa5]{2}$/;
const NICKNAME_EN_RE = /^[A-Za-z][A-Za-z .'-]{0,29}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CONSENT_VERSION = '2026-11-30';
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

const EMPLOYEE_INCLUDE = {
  stores: { include: { store: { select: { id: true, name: true } } } },
  user: { select: { id: true, name: true, username: true, active: true } },
  documents: {
    select: { id: true, kind: true, contentType: true, sizeBytes: true, createdAt: true },
    orderBy: { createdAt: 'asc' as const }
  },
  privacy: true
} satisfies Prisma.EmployeeInclude;

type EmployeeRow = Prisma.EmployeeGetPayload<{ include: typeof EMPLOYEE_INCLUDE }>;

export type PhotoInput = { base64: string; contentType: string };

export type OnboardSubmitInput = {
  realName: string;
  nickname: string;
  nicknameEn: string;
  phone: string;
  gender: 1 | 2;
  birthday: string;
  idNumber: string;
  bankAccount: string;
  uniformSize: string;
  shoeSize: string;
  residenceType: 'dorm' | 'self';
  address?: string;
  businessLine: 'teahour' | 'qingliao' | 'presence' | 'other';
  idFront: PhotoInput;
  idBack: PhotoInput;
  consent: true;
};

export type InviteInput = { phone: string; storeIds: string[]; expiresInDays?: number };

export type StatusInput = {
  status: 'active' | 'suspended' | 'left';
  reason?: string;
  clearFutureShifts?: boolean;
};

export type ApproveInput = { hireDate?: string; storeIds?: string[]; userId?: string | null };

/** 管理员改资料：只传需要改的字段；身份证/银行卡要 hr:sensitive，且改动写日志。 */
export type EmployeeUpdateInput = {
  realName?: string;
  nickname?: string;
  nicknameEn?: string;
  phone?: string;
  gender?: 1 | 2;
  birthday?: string;
  idNumber?: string;
  bankAccount?: string;
  uniformSize?: string;
  shoeSize?: string;
  residenceType?: 'dorm' | 'self';
  address?: string;
  businessLine?: 'teahour' | 'qingliao' | 'presence' | 'other';
  storeIds?: string[];
};

const tokenHash = (token: string): string => createHash('sha256').update(token).digest('hex');

const assertDate = (value: string, label: string, allowFuture = false): void => {
  const matched = DATE_RE.exec(value);
  if (!matched) throw badRequest(`${label}格式应为 YYYY-MM-DD`);
  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw badRequest(`${label}不是有效日期`);
  }
  if (!allowFuture && shanghaiDate(date.getTime()) > shanghaiDate()) {
    throw badRequest(`${label}不能晚于今天`);
  }
};

const ageOf = (birthday: string): number => {
  const [year, month, day] = birthday.split('-').map(Number);
  const [todayYear, todayMonth, todayDay] = shanghaiDate().split('-').map(Number);
  let age = todayYear - year;
  if (todayMonth < month || (todayMonth === month && todayDay < day)) age -= 1;
  return age;
};

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  /* ---------------------------------- 名册 ---------------------------------- */

  async list(
    staff: StaffContext,
    input: { status?: string; storeId?: string; keyword?: string }
  ): Promise<{ rows: unknown[]; summary: Record<string, number> }> {
    const where: Prisma.EmployeeWhereInput = {};
    if (input.status) {
      if (!EMPLOYEE_STATUS_VALUES.includes(input.status as EmployeeStatus)) throw badRequest('合作状态不正确');
      where.status = input.status;
    }
    if (input.storeId) {
      assertStoreAccess(staff, input.storeId);
      where.stores = { some: { storeId: input.storeId } };
    } else if (!staff.allStores) {
      where.stores = { some: { storeId: { in: staff.storeIds } } };
    }
    const keyword = (input.keyword || '').trim();
    if (keyword) {
      where.OR = [
        { realName: { contains: keyword } },
        { nickname: { contains: keyword } },
        { nicknameEn: { contains: keyword } },
        { phone: { contains: keyword } }
      ];
    }

    const rows = await this.prisma.employee.findMany({ where, include: EMPLOYEE_INCLUDE });
    rows.sort((a, b) => statusRank(a.status) - statusRank(b.status) || a.realName.localeCompare(b.realName));
    const mapped = rows.map((row) => this.mapEmployee(row, staff));
    return {
      rows: mapped,
      summary: {
        total: mapped.length,
        active: mapped.filter((row) => row.status === EMPLOYEE_STATUS.active).length,
        review: mapped.filter((row) => row.status === EMPLOYEE_STATUS.review).length,
        suspended: mapped.filter((row) => row.status === EMPLOYEE_STATUS.suspended).length,
        left: mapped.filter((row) => row.status === EMPLOYEE_STATUS.left).length
      }
    };
  }

  async exportRows(staff: StaffContext, input: { status?: string; storeId?: string; keyword?: string }) {
    const result = await this.list(staff, input);
    const keyword = (input.keyword || '').trim();
    await logAction(this.prisma, {
      actorId: staff.id,
      actorName: staff.name,
      action: '导出合作者名册',
      detail: `共 ${result.rows.length} 人｜状态=${input.status || '全部'}｜门店=${input.storeId || '全部'}｜关键词=${keyword || '无'}`
    });
    return { rows: result.rows, exportedAt: Date.now() };
  }

  async detail(staff: StaffContext, id: string) {
    const row = await this.accessibleEmployee(staff, id);
    const today = shanghaiDate();
    const [futureShifts, openSessions] = await Promise.all([
      this.prisma.plannedShift.count({ where: { employeeId: id, businessDate: { gt: today } } }),
      this.prisma.workSession.count({ where: { employeeId: id, status: { in: ['open', 'pending_close'] } } })
    ]);
    return {
      ...this.mapEmployee(row, staff),
      futureShifts,
      openSessions
    };
  }

  private async accessibleEmployee(staff: StaffContext, id: string): Promise<EmployeeRow> {
    const row = await this.prisma.employee.findUnique({ where: { id }, include: EMPLOYEE_INCLUDE });
    if (!row) throw notFound('合作者不存在');
    const visible = staff.allStores || row.stores.some((item) => staff.storeIds.includes(item.storeId));
    if (!visible) throw forbidden('当前账号没有该合作者的数据权限');
    return row;
  }

  private mapEmployee(row: EmployeeRow, staff: StaffContext) {
    let idNumber = '';
    let bankAccount = '';
    if (row.privacy) {
      try {
        idNumber = decryptPii(row.privacy.idNumberEnc);
        bankAccount = decryptPii(row.privacy.bankAccountEnc);
      } catch {
        // 密钥切换或历史脏数据不应该让整页打不开：脱敏位留空，由有权限的人单独排查。
        idNumber = '';
        bankAccount = '';
      }
    }
    const stores = row.stores.map((item) => ({ id: item.store.id, name: item.store.name }));
    return {
      id: row.id,
      realName: row.realName,
      nickname: row.nickname,
      displayName: employeeDisplayName(row),
      nicknameEn: row.nicknameEn,
      phone: row.phone,
      gender: row.gender,
      birthday: row.birthday,
      uniformSize: row.uniformSize,
      shoeSize: row.shoeSize,
      residenceType: row.residenceType,
      address: row.address,
      businessLine: row.businessLine,
      status: row.status,
      hireDate: row.hireDate,
      leaveDate: row.leaveDate,
      leaveReason: row.leaveReason,
      suspendReason: row.suspendReason,
      createdAt: row.createdAt.getTime(),
      stores,
      account: row.user
        ? { id: row.user.id, name: row.user.name, username: row.user.username, active: row.user.active }
        : null,
      documents: row.documents.map((doc) => ({
        id: doc.id,
        kind: doc.kind,
        contentType: doc.contentType,
        sizeBytes: doc.sizeBytes,
        createdAt: doc.createdAt.getTime()
      })),
      sensitive: {
        idNumber,
        bankAccount,
        canView: hasPerm(staff, 'hr:sensitive')
      }
    };
  }

  /* ---------------------------------- 邀请 ---------------------------------- */

  async createInvite(staff: StaffContext, input: InviteInput) {
    const phone = input.phone.trim();
    if (!PHONE_RE.test(phone)) throw badRequest('手机号格式不正确');
    const storeIds = [...new Set(input.storeIds.map((id) => id.trim()).filter(Boolean))];
    if (!storeIds.length) throw badRequest('请至少选择一家门店');
    for (const storeId of storeIds) assertStoreAccess(staff, storeId);
    const stores = await this.prisma.store.findMany({ where: { id: { in: storeIds } } });
    if (stores.length !== storeIds.length) throw badRequest('门店不存在');

    const existing = await this.prisma.employee.findFirst({
      where: { phone, status: { in: ['review', 'active', 'suspended'] } },
      select: { realName: true, status: true }
    });
    if (existing) throw conflict('该手机号已有合作资料（待审核/合作中/暂停合作），不能重复邀请');

    const days = input.expiresInDays ?? 7;
    if (!Number.isInteger(days) || days < 1 || days > 30) throw badRequest('有效期应为 1–30 天');
    const now = new Date();
    // 重发即作废旧链接：同一个手机号只保留最后一条可用邀请，避免两份资料同时提交。
    await this.prisma.employeeInvite.updateMany({
      where: { phone, usedAt: null, revokedAt: null },
      data: { revokedAt: now }
    });
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    const invite = await this.prisma.employeeInvite.create({
      data: {
        id: newId('INV'),
        tokenHash: tokenHash(token),
        phone,
        storeIdsJson: JSON.stringify(storeIds),
        expiresAt,
        createdBy: staff.id
      }
    });
    await logAction(this.prisma, {
      actorId: staff.id,
      actorName: staff.name,
      action: '生成合作邀请',
      detail: `${maskPhone(phone)}｜${stores.map((store) => store.name).join('、')}`
    });
    return {
      id: invite.id,
      token,
      path: `/onboard/${token}`,
      phone,
      stores: stores.map((store) => ({ id: store.id, name: store.name })),
      expiresAt: expiresAt.getTime()
    };
  }

  async listInvites(staff: StaffContext) {
    const rows = await this.prisma.employeeInvite.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { employee: { select: { id: true, realName: true, nickname: true, status: true } } }
    });
    const storeIds = [...new Set(rows.flatMap((row) => this.inviteStoreIds(row.storeIdsJson)))];
    const stores = storeIds.length
      ? await this.prisma.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, name: true } })
      : [];
    const storeNameOf = new Map(stores.map((store) => [store.id, store.name]));
    const now = Date.now();
    return {
      rows: rows
        .filter((row) => {
          if (staff.allStores) return true;
          return this.inviteStoreIds(row.storeIdsJson).some((id) => staff.storeIds.includes(id));
        })
        .map((row) => {
          const ids = this.inviteStoreIds(row.storeIdsJson);
          const status = row.revokedAt
            ? 'revoked'
            : row.usedAt || row.employeeId
              ? 'used'
              : row.expiresAt.getTime() < now
                ? 'expired'
                : 'pending';
          return {
            id: row.id,
            phone: row.phone,
            stores: ids.map((id) => ({ id, name: storeNameOf.get(id) || id })),
            status,
            expiresAt: row.expiresAt.getTime(),
            createdAt: row.createdAt.getTime(),
            employee: row.employee
              ? {
                  id: row.employee.id,
                  displayName: employeeDisplayName(row.employee),
                  status: row.employee.status
                }
              : null
          };
        })
    };
  }

  async revokeInvite(staff: StaffContext, id: string) {
    const invite = await this.prisma.employeeInvite.findUnique({ where: { id } });
    if (!invite) throw notFound('邀请不存在');
    const ids = this.inviteStoreIds(invite.storeIdsJson);
    if (!staff.allStores && !ids.some((storeId) => staff.storeIds.includes(storeId))) {
      throw forbidden('当前账号没有该门店的数据权限');
    }
    if (invite.usedAt || invite.employeeId) throw conflict('邀请已使用，不能作废');
    if (invite.revokedAt) return { ok: true };
    await this.prisma.employeeInvite.update({ where: { id }, data: { revokedAt: new Date() } });
    await logAction(this.prisma, {
      actorId: staff.id,
      actorName: staff.name,
      action: '作废合作邀请',
      detail: maskPhone(invite.phone)
    });
    return { ok: true };
  }

  private inviteStoreIds(json: string): string[] {
    try {
      const parsed = JSON.parse(json) as unknown;
      return Array.isArray(parsed) ? parsed.map((id) => String(id)) : [];
    } catch {
      return [];
    }
  }

  /* -------------------------------- 手机自助合作登记 -------------------------------- */

  async onboardInfo(token: string) {
    const invite = await this.findUsableInvite(token);
    const ids = this.inviteStoreIds(invite.storeIdsJson);
    const stores = await this.prisma.store.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, short: true },
      orderBy: { name: 'asc' }
    });
    return {
      phoneMasked: maskPhone(invite.phone),
      stores,
      expiresAt: invite.expiresAt.getTime()
    };
  }

  async onboardSubmit(token: string, input: OnboardSubmitInput) {
    const invite = await this.findUsableInvite(token);
    const phone = input.phone.trim();
    if (phone !== invite.phone) throw badRequest('手机号与邀请不一致，请使用收到邀请的号码');

    const realName = input.realName.trim();
    if (!realName) throw badRequest('请填写真实姓名');
    if (realName.length > 30) throw badRequest('真实姓名最多 30 个字');
    const nickname = input.nickname.trim();
    if (!NICKNAME_RE.test(nickname)) throw badRequest('花名必须是两个汉字');
    const nicknameEn = input.nicknameEn.trim();
    if (!NICKNAME_EN_RE.test(nicknameEn)) throw badRequest('花名英文需以字母开头，最多 30 位');
    if (input.gender !== 1 && input.gender !== 2) throw badRequest('请选择性别');
    const birthday = input.birthday.trim();
    assertDate(birthday, '生日');
    if (ageOf(birthday) < 16) throw badRequest('需年满 16 周岁才能登记合作');
    const idNumber = input.idNumber.trim().toUpperCase();
    if (!isValidIdNumber(idNumber)) throw badRequest('身份证号不正确');
    if (birthdayFromIdNumber(idNumber) !== birthday) throw badRequest('生日与身份证号不一致');
    const bankAccount = input.bankAccount.replace(/\s+/g, '');
    if (!/^\d{16,19}$/.test(bankAccount)) throw badRequest('银行卡号应为 16–19 位数字');
    const uniformSize = input.uniformSize.trim().toUpperCase();
    if (!UNIFORM_SIZES.includes(uniformSize)) throw badRequest('请选择衣服尺码');
    const shoeSize = input.shoeSize.trim();
    if (!SHOE_SIZES.includes(shoeSize)) throw badRequest('请选择鞋码');
    const residenceType = input.residenceType?.trim();
    if (!RESIDENCE_TYPES.includes(residenceType)) throw badRequest('请选择住宿方式');
    const address = residenceType === 'dorm' ? '' : (input.address || '').trim();
    if (residenceType === 'self' && !address) throw badRequest('请填写常住地址');
    if (address.length > 120) throw badRequest('常住地址最多 120 个字');
    const businessLine = input.businessLine?.trim();
    if (!BUSINESS_LINES.includes(businessLine)) throw badRequest('请选择所属业务');

    const nicknameTaken = await this.prisma.employee.findUnique({ where: { nicknameKey: nickname } });
    if (nicknameTaken) throw conflict('这个花名已经被使用，请换一个');
    const phoneTaken = await this.prisma.employee.findFirst({
      where: { phone, status: { notIn: ['left', 'rejected'] } },
      select: { id: true }
    });
    if (phoneTaken) throw conflict('该手机号已有合作资料，请联系店长');
    const idHash = hashPii(idNumber);
    const idTaken = await this.prisma.employeePrivate.findFirst({
      where: { idNumberHash: idHash, employee: { status: { notIn: ['left', 'rejected'] } } },
      select: { employeeId: true }
    });
    if (idTaken) throw conflict('该身份证号已有合作资料，请联系店长');

    const front = this.decodePhoto(input.idFront, '身份证正面');
    const back = this.decodePhoto(input.idBack, '身份证反面');

    const employeeId = newId('EMP');
    const dir = join(PRIVATE_UPLOAD_ROOT, 'employees', employeeId);
    const frontKey = `employees/${employeeId}/id-front.${front.ext}`;
    const backKey = `employees/${employeeId}/id-back.${back.ext}`;
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `id-front.${front.ext}`), front.buffer, { mode: 0o600 });
    writeFileSync(join(dir, `id-back.${back.ext}`), back.buffer, { mode: 0o600 });

    try {
      const storeIds = this.inviteStoreIds(invite.storeIdsJson);
      const now = new Date();
      const created = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.employeeInvite.updateMany({
          where: { id: invite.id, usedAt: null, revokedAt: null },
          data: { usedAt: now }
        });
        if (claimed.count !== 1) throw gone('这条邀请已经被使用，请联系店长重新发送');
        const employee = await tx.employee.create({
          data: {
            id: employeeId,
            realName,
            nickname,
            nicknameKey: nickname,
            nicknameEn,
            phone,
            gender: input.gender,
            birthday,
            uniformSize,
            shoeSize,
            residenceType,
            address,
            businessLine,
            status: EMPLOYEE_STATUS.review,
            stores: { create: storeIds.map((storeId) => ({ storeId })) }
          }
        });
        await tx.employeePrivate.create({
          data: {
            employeeId,
            idNumberEnc: encryptPii(idNumber),
            idNumberHash: idHash,
            bankAccountEnc: encryptPii(bankAccount),
            consentAt: now,
            consentVersion: CONSENT_VERSION
          }
        });
        await tx.employeeDocument.createMany({
          data: [
            {
              id: newId('DOC'),
              employeeId,
              kind: 'idFront',
              fileKey: frontKey,
              contentType: front.contentType,
              sizeBytes: front.buffer.length
            },
            {
              id: newId('DOC'),
              employeeId,
              kind: 'idBack',
              fileKey: backKey,
              contentType: back.contentType,
              sizeBytes: back.buffer.length
            }
          ]
        });
        await tx.employeeInvite.update({
          where: { id: invite.id },
          data: { employeeId: employee.id }
        });
        await logAction(tx, {
          action: '提交合作资料',
          detail: `${nickname}｜${storeIds.length} 家门店`
        });
        return employee;
      });
      return { ok: true, employeeId: created.id };
    } catch (error) {
      rmSync(dir, { recursive: true, force: true });
      throw error;
    }
  }

  private async findUsableInvite(token: string) {
    const normalized = (token || '').trim();
    if (!normalized || !/^[0-9a-f]{64}$/.test(normalized)) throw gone('邀请链接无效');
    const invite = await this.prisma.employeeInvite.findUnique({ where: { tokenHash: tokenHash(normalized) } });
    if (!invite) throw gone('邀请链接无效或已失效');
    if (invite.revokedAt) throw gone('邀请链接已被作废，请联系店长重新发送');
    if (invite.usedAt || invite.employeeId) throw gone('邀请链接已被使用，请联系店长');
    if (invite.expiresAt.getTime() < Date.now()) throw gone('邀请链接已过期，请联系店长重新发送');
    return invite;
  }

  private decodePhoto(input: PhotoInput, label: string): { buffer: Buffer; ext: string; contentType: string } {
    const contentType = (input.contentType || '').trim().toLowerCase();
    const ext = IMAGE_CONTENT_TYPES[contentType];
    if (!ext) throw badRequest(`${label}只支持 JPG / PNG / WebP 图片`);
    const raw = (input.base64 || '').replace(/^data:[^;]+;base64,/, '');
    if (!raw) throw badRequest(`请上传${label}`);
    let buffer: Buffer;
    try {
      buffer = Buffer.from(raw, 'base64');
    } catch {
      throw badRequest(`${label}图片数据不正确`);
    }
    if (!buffer.length) throw badRequest(`请上传${label}`);
    if (buffer.length > MAX_PHOTO_BYTES) throw badRequest(`${label}图片不能超过 3MB`);
    if (!matchesImageSignature(buffer, ext)) throw badRequest(`${label}图片格式与内容不一致`);
    return { buffer, ext, contentType };
  }

  /* ---------------------------------- 审核 ---------------------------------- */

  async approve(staff: StaffContext, id: string, input: ApproveInput) {
    if (!hasPerm(staff, 'hr:sensitive')) throw forbidden('审核合作资料需要证件查看权限');
    const row = await this.accessibleEmployee(staff, id);
    if (row.status !== EMPLOYEE_STATUS.review) throw conflict('只有待审核的合作资料需要审核');

    const storeIds = [...new Set((input.storeIds ?? row.stores.map((item) => item.storeId)).map((item) => item.trim()))];
    if (!storeIds.length) throw badRequest('请至少保留一家门店');
    for (const storeId of storeIds) assertStoreAccess(staff, storeId);
    const stores = await this.prisma.store.findMany({ where: { id: { in: storeIds } }, select: { id: true } });
    if (stores.length !== storeIds.length) throw badRequest('门店不存在');

    const hireDate = (input.hireDate || shanghaiDate()).trim();
    assertDate(hireDate, '加入日期', true);

    let userId: string | null = null;
    if (input.userId) {
      const user = await this.prisma.user.findUnique({ where: { id: input.userId } });
      if (!user) throw badRequest('账号不存在');
      if (!user.active) throw badRequest('账号已停用，请先启用或换一个账号');
      const bound = await this.prisma.employee.findUnique({ where: { userId: user.id } });
      if (bound && bound.id !== id) throw conflict('该账号已绑定其他合作者');
      userId = user.id;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id },
        data: {
          status: EMPLOYEE_STATUS.active,
          hireDate,
          suspendReason: '',
          userId,
          stores: { deleteMany: {}, create: storeIds.map((storeId) => ({ storeId })) }
        }
      });
      await logAction(tx, {
        actorId: staff.id,
        actorName: staff.name,
        action: '审核通过合作登记',
        detail: `${employeeDisplayName(row)}｜${storeIds.length} 家门店${userId ? '｜已绑定账号' : ''}`
      });
    });
    return this.detail(staff, id);
  }

  /**
   * 管理员改资料：只处理传入的字段。
   * - 基础字段要求 hr:edit；身份证/银行卡因为可还原明文，额外要求 hr:sensitive；
   * - 唯一性检查排除自己；已结束合作/已驳回的资料不允许再改；
   * - 日志只记「改了哪些字段」，不落明文。
   */
  async update(staff: StaffContext, id: string, input: EmployeeUpdateInput) {
    const row = await this.accessibleEmployee(staff, id);
    if ((['left', 'rejected'] as string[]).includes(row.status)) {
      throw conflict('已结束合作或已驳回的合作者不能修改资料');
    }

    const changes: string[] = [];
    const data: Prisma.EmployeeUpdateInput = {};
    const pii: { idNumberEnc?: string; idNumberHash?: string; bankAccountEnc?: string } = {};

    const realName = input.realName?.trim();
    if (realName !== undefined) {
      if (!realName) throw badRequest('请填写真实姓名');
      if (realName.length > 30) throw badRequest('真实姓名最多 30 个字');
      if (realName !== row.realName) {
        data.realName = realName;
        changes.push('真实姓名');
      }
    }

    const nickname = input.nickname?.trim();
    if (nickname !== undefined) {
      if (!NICKNAME_RE.test(nickname)) throw badRequest('花名必须是两个汉字');
      if (nickname !== row.nickname) {
        const taken = await this.prisma.employee.findUnique({ where: { nicknameKey: nickname }, select: { id: true } });
        if (taken && taken.id !== id) throw conflict('这个花名已经被使用，请换一个');
        data.nickname = nickname;
        data.nicknameKey = nickname;
        changes.push('花名');
      }
    }

    const nicknameEn = input.nicknameEn?.trim();
    if (nicknameEn !== undefined) {
      if (!NICKNAME_EN_RE.test(nicknameEn)) throw badRequest('花名英文需以字母开头，最多 30 位');
      if (nicknameEn !== row.nicknameEn) {
        data.nicknameEn = nicknameEn;
        changes.push('花名英文');
      }
    }

    const phone = input.phone?.trim();
    if (phone !== undefined) {
      if (!PHONE_RE.test(phone)) throw badRequest('手机号格式不正确');
      if (phone !== row.phone) {
        const taken = await this.prisma.employee.findFirst({
          where: { phone, status: { notIn: ['left', 'rejected'] }, id: { not: id } },
          select: { id: true }
        });
        if (taken) throw conflict('该手机号已有合作资料，不能重复使用');
        data.phone = phone;
        changes.push('手机号');
      }
    }

    if (input.gender !== undefined) {
      if (input.gender !== 1 && input.gender !== 2) throw badRequest('请选择性别');
      if (input.gender !== row.gender) {
        data.gender = input.gender;
        changes.push('性别');
      }
    }

    const birthday = input.birthday?.trim();
    if (birthday !== undefined) {
      assertDate(birthday, '生日');
      if (ageOf(birthday) < 16) throw badRequest('需年满 16 周岁才能登记合作');
      if (birthday !== row.birthday) {
        data.birthday = birthday;
        changes.push('生日');
      }
    }

    const uniformSize = input.uniformSize?.trim().toUpperCase();
    if (uniformSize !== undefined) {
      if (!UNIFORM_SIZES.includes(uniformSize)) throw badRequest('请选择衣服尺码');
      if (uniformSize !== row.uniformSize) {
        data.uniformSize = uniformSize;
        changes.push('衣服尺码');
      }
    }

    const shoeSize = input.shoeSize?.trim();
    if (shoeSize !== undefined) {
      if (!SHOE_SIZES.includes(shoeSize)) throw badRequest('请选择鞋码');
      if (shoeSize !== row.shoeSize) {
        data.shoeSize = shoeSize;
        changes.push('鞋码');
      }
    }

    const residenceType = input.residenceType?.trim();
    if (residenceType !== undefined && !RESIDENCE_TYPES.includes(residenceType)) {
      throw badRequest('请选择住宿方式');
    }
    const addressInput = input.address?.trim();
    if (residenceType !== undefined || addressInput !== undefined) {
      const nextType = residenceType ?? row.residenceType;
      const nextAddress = nextType === 'dorm' ? '' : (addressInput ?? row.address).trim();
      if (nextType === 'self' && !nextAddress) throw badRequest('请填写常住地址');
      if (nextAddress.length > 120) throw badRequest('常住地址最多 120 个字');
      if (nextType !== row.residenceType) {
        data.residenceType = nextType;
        changes.push('住宿方式');
      }
      if (nextAddress !== row.address) {
        data.address = nextAddress;
        changes.push('常住地址');
      }
    }

    const businessLine = input.businessLine?.trim();
    if (businessLine !== undefined) {
      if (!BUSINESS_LINES.includes(businessLine)) throw badRequest('请选择所属业务');
      if (businessLine !== row.businessLine) {
        data.businessLine = businessLine;
        changes.push('所属业务');
      }
    }

    const idNumber = input.idNumber?.trim().toUpperCase();
    if (idNumber !== undefined && idNumber !== '') {
      if (!hasPerm(staff, 'hr:sensitive')) throw forbidden('修改身份证号需要敏感信息查看权限');
      if (!isValidIdNumber(idNumber)) throw badRequest('身份证号不正确');
      const birthdayFinal = birthday ?? row.birthday ?? '';
      if (birthdayFromIdNumber(idNumber) !== birthdayFinal) throw badRequest('生日与身份证号不一致');
      const idHash = hashPii(idNumber);
      const taken = await this.prisma.employeePrivate.findFirst({
        where: {
          idNumberHash: idHash,
          employeeId: { not: id },
          employee: { status: { notIn: ['left', 'rejected'] } }
        },
        select: { employeeId: true }
      });
      if (taken) throw conflict('该身份证号已有合作资料，不能重复使用');
      pii.idNumberEnc = encryptPii(idNumber);
      pii.idNumberHash = idHash;
      changes.push('身份证号');
    } else if (birthday !== undefined && row.privacy) {
      // 只改生日时，已有身份证号的出生日期必须跟着一致，否则结算/合同对不上。
      let currentId = '';
      try {
        currentId = decryptPii(row.privacy.idNumberEnc);
      } catch {
        currentId = '';
      }
      if (currentId && birthdayFromIdNumber(currentId) !== birthday) throw badRequest('生日与身份证号不一致');
    }

    const bankAccount = input.bankAccount?.trim().replace(/\s+/g, '');
    if (bankAccount !== undefined && bankAccount !== '') {
      if (!hasPerm(staff, 'hr:sensitive')) throw forbidden('修改银行卡号需要敏感信息查看权限');
      if (!/^\d{16,19}$/.test(bankAccount)) throw badRequest('银行卡号应为 16–19 位数字');
      pii.bankAccountEnc = encryptPii(bankAccount);
      changes.push('银行卡号');
    }

    const storeIds = input.storeIds
      ? [...new Set(input.storeIds.map((item) => item.trim()).filter(Boolean))]
      : undefined;
    if (storeIds !== undefined) {
      if (!storeIds.length) throw badRequest('请至少保留一家门店');
      for (const storeId of storeIds) assertStoreAccess(staff, storeId);
      const stores = await this.prisma.store.findMany({ where: { id: { in: storeIds } }, select: { id: true } });
      if (stores.length !== storeIds.length) throw badRequest('门店不存在');
      const current = row.stores.map((item) => item.storeId).sort();
      const next = [...storeIds].sort();
      if (current.join(',') !== next.join(',')) {
        data.stores = { deleteMany: {}, create: storeIds.map((storeId) => ({ storeId })) };
        changes.push('合作门店');
      }
    }

    if (!changes.length) return this.detail(staff, id);

    await this.prisma.$transaction(async (tx) => {
      await tx.employee.update({ where: { id }, data });
      if (pii.idNumberEnc || pii.bankAccountEnc) {
        if (row.privacy) {
          await tx.employeePrivate.update({ where: { employeeId: id }, data: pii });
        } else {
          await tx.employeePrivate.create({
            data: {
              employeeId: id,
              idNumberEnc: pii.idNumberEnc || encryptPii(''),
              idNumberHash: pii.idNumberHash || '',
              bankAccountEnc: pii.bankAccountEnc || encryptPii('')
            }
          });
        }
      }
      await logAction(tx, {
        actorId: staff.id,
        actorName: staff.name,
        action: '修改合作者资料',
        detail: `${employeeDisplayName(row)}｜${changes.join('、')}`
      });
    });
    return this.detail(staff, id);
  }

  async remove(staff: StaffContext, id: string) {
    const row = await this.accessibleEmployee(staff, id);
    if (!(['review', 'rejected'] as string[]).includes(row.status)) {
      throw conflict('已审核通过的合作者不能删除，请改为结束合作');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.employee.delete({ where: { id } });
      await logAction(tx, {
        actorId: staff.id,
        actorName: staff.name,
        action: '驳回并删除合作资料',
        detail: employeeDisplayName(row)
      });
    });
    rmSync(join(PRIVATE_UPLOAD_ROOT, 'employees', id), { recursive: true, force: true });
    return { ok: true };
  }

  async changeStatus(staff: StaffContext, id: string, input: StatusInput) {
    const row = await this.accessibleEmployee(staff, id);
    if (row.status === EMPLOYEE_STATUS.review) throw badRequest('待审核的合作资料请先审核通过或驳回');
    if (row.status === EMPLOYEE_STATUS.left) throw conflict('已结束合作的不能改回，请重新发起合作邀请');
    if (input.status === 'active') {
      if (row.status === EMPLOYEE_STATUS.active) return this.detail(staff, id);
      await this.prisma.employee.update({ where: { id }, data: { status: 'active', suspendReason: '' } });
      await logAction(this.prisma, {
        actorId: staff.id,
        actorName: staff.name,
        action: '恢复合作',
        detail: employeeDisplayName(row)
      });
      return this.detail(staff, id);
    }

    const reason = (input.reason || '').trim();
    if (reason.length < 2) throw badRequest('请填写原因（至少 2 个字）');

    if (input.status === 'suspended') {
      if (row.status === EMPLOYEE_STATUS.suspended) return this.detail(staff, id);
      await this.prisma.employee.update({
        where: { id },
        data: { status: 'suspended', suspendReason: reason }
      });
      await logAction(this.prisma, {
        actorId: staff.id,
        actorName: staff.name,
        action: '暂停合作',
        detail: `${employeeDisplayName(row)}｜${reason}`
      });
      return this.detail(staff, id);
    }

    if (input.status !== 'left') throw badRequest('合作状态不正确');
    const openSessions = await this.prisma.workSession.count({
      where: { employeeId: id, status: { in: ['open', 'pending_close'] } }
    });
    if (openSessions > 0) throw conflict('该合作者还有未闭合的时段，请先在在店看板处理');
    const today = shanghaiDate();
    const user = row.userId ? await this.prisma.user.findUnique({ where: { id: row.userId } }) : null;

    await this.prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id },
        data: { status: 'left', leaveDate: today, leaveReason: reason, suspendReason: '' }
      });
      if (user) {
        await tx.user.update({
          where: { id: user.id },
          data: { active: false, tokenVersion: { increment: 1 } }
        });
      }
      let cleared = 0;
      if (input.clearFutureShifts) {
        cleared = (await tx.plannedShift.deleteMany({ where: { employeeId: id, businessDate: { gt: today } } })).count;
      }
      await logAction(tx, {
        actorId: staff.id,
        actorName: staff.name,
        action: '结束合作',
        detail: `${employeeDisplayName(row)}｜${reason}${user ? '｜账号已停用' : ''}${cleared ? `｜清未来班次 ${cleared} 条` : ''}`
      });
    });
    return this.detail(staff, id);
  }

  async bind(staff: StaffContext, id: string, userId: string | null) {
    const row = await this.accessibleEmployee(staff, id);
    if ((['left', 'rejected'] as string[]).includes(row.status)) {
      throw conflict('已结束合作或已驳回的合作者不能绑定账号');
    }
    const next = (userId || '').trim() || null;
    if (next) {
      const user = await this.prisma.user.findUnique({ where: { id: next } });
      if (!user) throw badRequest('账号不存在');
      if (!user.active) throw badRequest('账号已停用，请先在账号管理启用');
      const bound = await this.prisma.employee.findUnique({ where: { userId: next } });
      if (bound && bound.id !== id) throw conflict(`该账号已绑定合作者「${employeeDisplayName(bound)}」`);
    }
    await this.prisma.employee.update({ where: { id }, data: { userId: next } });
    await logAction(this.prisma, {
      actorId: staff.id,
      actorName: staff.name,
      action: next ? '绑定合作者与账号' : '解除合作者账号绑定',
      detail: employeeDisplayName(row)
    });
    return this.detail(staff, id);
  }

  async accounts(staff: StaffContext) {
    const users = await this.prisma.user.findMany({
      where: {
        active: true,
        ...(staff.allStores ? {} : { userStores: { some: { storeId: { in: staff.storeIds } } } })
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        username: true,
        employee: { select: { id: true, realName: true, nickname: true, status: true } }
      }
    });
    return {
      rows: users.map((user) => ({
        id: user.id,
        name: user.name,
        username: user.username,
        boundEmployee: user.employee
          ? {
              id: user.employee.id,
              displayName: employeeDisplayName(user.employee),
              status: user.employee.status
            }
          : null
      }))
    };
  }

  /* -------------------------------- 证件照 -------------------------------- */

  async document(staff: StaffContext, id: string, kind: string) {
    if (!hasPerm(staff, 'hr:sensitive')) throw forbidden('当前账号没有查看证件照的权限');
    const row = await this.accessibleEmployee(staff, id);
    if (!['idFront', 'idBack'].includes(kind)) throw badRequest('证件类型不正确');
    const doc = await this.prisma.employeeDocument.findFirst({ where: { employeeId: row.id, kind } });
    if (!doc) throw notFound('证件照不存在');
    const root = resolve(PRIVATE_UPLOAD_ROOT);
    const filePath = resolve(join(root, doc.fileKey));
    if (!filePath.startsWith(`${root}/`) || !existsSync(filePath)) throw notFound('证件照文件不存在');
    await logAction(this.prisma, {
      actorId: staff.id,
      actorName: staff.name,
      action: '查看合作者证件照',
      detail: `${employeeDisplayName(row)}｜${kind === 'idFront' ? '身份证正面' : '身份证反面'}`
    });
    return {
      stream: () => createReadStream(filePath),
      contentType: doc.contentType,
      filename: `${kind === 'idFront' ? 'id-front' : 'id-back'}.${IMAGE_CONTENT_TYPES[doc.contentType] || 'jpg'}`,
      sizeBytes: doc.sizeBytes
    };
  }
}