import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { CouponsService } from '../coupons/coupons.service';
import { conflict, notFound } from '../common/errors';
import { newId } from '../common/ids';
import { readJointBenefitConfig } from './joint-benefit.config';

export const JOINT_BENEFIT_KIND_TEAHOUR = 'TEAHOUR_FREE_DRINK';

export interface JointBenefitPushInput {
  orderNo: string;
  phone: string;
  unionId?: string | null;
  kind: string;
  expiresAt: Date;
}

export interface JointBenefitPushResult {
  replayed: boolean;
  status: string;
}

export interface JointBenefitCustomer {
  id: string;
  name: string;
  phone: string | null;
  unionId?: string | null;
}

/**
 * 联合权益（轻疗 499）在时叙的一杯免费茶饮券。
 *
 * 轻疗支付后推送待领取记录（按订单号幂等）；顾客登录时自动发券。
 * 发券走 CouponsService 批次事务，requestKey=joint:<订单号> 保证一单一张；
 * 退款撤销只回收未使用的券，已核销/使用中返回 409 由收银方拒绝退款。
 */
@Injectable()
export class JointBenefitService {
  private readonly logger = new Logger(JointBenefitService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly coupons: CouponsService
  ) {}

  /** 接收轻疗推送：按联合订单号幂等，重复投递只回放状态。 */
  async receive(input: JointBenefitPushInput): Promise<JointBenefitPushResult> {
    const existing = await this.prisma.jointBenefitClaim.findUnique({
      where: { jointOrderNo: input.orderNo },
      select: { status: true }
    });
    if (existing) return { replayed: true, status: existing.status };

    try {
      const row = await this.prisma.jointBenefitClaim.create({
        data: {
          id: newId('JB'),
          jointOrderNo: input.orderNo,
          phone: input.phone,
          unionId: input.unionId || null,
          kind: input.kind,
          expiresAt: input.expiresAt,
          status: 'PENDING'
        },
        select: { status: true }
      });
      return { replayed: false, status: row.status };
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        const row = await this.prisma.jointBenefitClaim.findUnique({
          where: { jointOrderNo: input.orderNo },
          select: { status: true }
        });
        if (row) return { replayed: true, status: row.status };
      }
      throw error;
    }
  }

  /**
   * 登录后自动领取：unionId 优先、手机号兜底；逐条发券。
   * 单条失败不影响其余与登录本身，返回本次新领取的张数。
   */
  async claimPending(customer: JointBenefitCustomer): Promise<number> {
    if (!customer.phone) return 0;
    const rows = await this.findPending(customer);
    let claimed = 0;
    for (const row of rows) {
      try {
        if (await this.claimOne(customer, row)) claimed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`联合权益领取失败 ${row.jointOrderNo} / ${customer.id}：${message}`);
      }
    }
    return claimed;
  }

  /**
   * 退款撤销：待领取直接作废；已发券且未使用则撤券。
   * 券已核销或锁单中返回 409，由收银方据此拒绝整单退款。
   */
  async revoke(
    orderNo: string
  ): Promise<{ status: string; revokedVoucher: boolean; replayed: boolean }> {
    const row = await this.prisma.jointBenefitClaim.findUnique({
      where: { jointOrderNo: orderNo }
    });
    if (!row) throw notFound('联合权益记录不存在');

    if (row.status === 'VOID') {
      return { status: 'VOID', revokedVoucher: false, replayed: true };
    }
    if (row.status === 'PENDING' || !row.couponRecordId) {
      await this.prisma.jointBenefitClaim.updateMany({
        where: { id: row.id, status: 'PENDING' },
        data: { status: 'VOID' }
      });
      return { status: 'VOID', revokedVoucher: false, replayed: false };
    }

    const coupon = await this.prisma.customerCoupon.findUnique({
      where: { id: row.couponRecordId },
      select: { id: true, status: true, usedAt: true }
    });
    this.assertRevocable(coupon ? { status: coupon.status, usedAt: coupon.usedAt } : null);

    let revokedVoucher = false;
    await this.prisma.$transaction(async (tx) => {
      if (coupon && coupon.status === 'available') {
        const revoked = await tx.customerCoupon.updateMany({
          where: { id: coupon.id, status: 'available' },
          data: {
            status: 'revoked',
            revokedAt: new Date(),
            revokeReason: '联合权益整单退款',
            revokedBy: 'system:联合权益'
          }
        });
        revokedVoucher = revoked.count > 0;
        if (!revokedVoucher) {
          // 查询后、作废前被核销或锁单：按最新状态返回冲突
          const latest = await tx.customerCoupon.findUnique({
            where: { id: coupon.id },
            select: { status: true, usedAt: true }
          });
          this.assertRevocable(latest);
        }
      }
      await tx.jointBenefitClaim.updateMany({
        where: { id: row.id, status: 'CLAIMED' },
        data: { status: 'VOID' }
      });
    });
    return { status: 'VOID', revokedVoucher, replayed: false };
  }

  private assertRevocable(
    coupon: { status: string; usedAt: Date | null } | null
  ): void {
    if (coupon?.status === 'used' || coupon?.usedAt) {
      throw conflict('该用户的免费茶饮券已使用，不能整单退款');
    }
    if (coupon?.status === 'reserved') {
      throw conflict('该用户的免费茶饮券正在使用中，不能整单退款');
    }
  }

  private async findPending(customer: JointBenefitCustomer) {
    const now = new Date();
    if (customer.unionId) {
      const byUnion = await this.prisma.jointBenefitClaim.findMany({
        where: { status: 'PENDING', expiresAt: { gt: now }, unionId: customer.unionId },
        orderBy: { createdAt: 'asc' }
      });
      // unionId 命中时不再按手机号兜底，避免把同一手机号下另一微信身份的权益跨界领取
      if (byUnion.length) return byUnion;
    }
    return this.prisma.jointBenefitClaim.findMany({
      where: { status: 'PENDING', expiresAt: { gt: now }, phone: customer.phone! },
      orderBy: { createdAt: 'asc' }
    });
  }

  private async claimOne(
    customer: JointBenefitCustomer,
    row: { id: string; jointOrderNo: string; expiresAt: Date }
  ): Promise<boolean> {
    const templateId = readJointBenefitConfig()?.couponId || '';
    if (!templateId) throw new Error('JOINT_BENEFIT_COUPON_ID 未配置');
    const issued = await this.coupons.issueJointBenefit({
      templateId,
      customer,
      orderNo: row.jointOrderNo,
      note: `联合权益订单 ${row.jointOrderNo}`
    });
    if (!issued.recordId) {
      this.logger.warn(`联合权益发券未产生券记录：${row.jointOrderNo}`);
      return false;
    }
    // 券有效期不晚于权益有效期（自支付日 180 天）
    await this.prisma.customerCoupon.updateMany({
      where: { id: issued.recordId, validTo: { gt: row.expiresAt } },
      data: { validTo: row.expiresAt }
    });
    const updated = await this.prisma.jointBenefitClaim.updateMany({
      where: { id: row.id, status: 'PENDING' },
      data: {
        status: 'CLAIMED',
        customerId: customer.id,
        couponRecordId: issued.recordId,
        claimedAt: new Date()
      }
    });
    return updated.count > 0;
  }
}