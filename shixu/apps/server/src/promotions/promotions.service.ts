import { Injectable } from '@nestjs/common';
import type { Order, OrderItem, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { badRequest, notFound } from '../common/errors';
import { newId } from '../common/ids';
import { logAction } from '../common/logs';
import type { StaffContext } from '../common/auth.types';
import { computeValidity } from '../coupons/coupons.service';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_BOGO_VALID_DAYS = 7;
const DEFAULT_COUPON_TITLE = '买一送一 · 等额无门槛券';

export type PromotionInput = {
  name: string;
  productIds: string[];
  validDays?: number;
  startsOn: string;
  endsOn: string;
  enabled?: boolean;
  couponTitle?: string;
  note?: string;
};

export type ActivePromotion = {
  id: string;
  name: string;
  validDays: number;
  couponTitle: string;
  endsAt: number;
  productIds: Set<string>;
};

/** 顾客端券说明：写清面额口径、有效期与使用范围，避免「买一送一」被误读成即时折扣。 */
export function bogoCouponNote(validDays: number): string {
  return `买一杯送一张等额无门槛券：券面额为当杯实付金额，发放后 ${validDays} 天内有效，全场通用，下次消费可用；每单限用一张，使用赠券的订单不再返券。`;
}

function parsePromotionRange(startsOn: string, endsOn: string): { startsAt: Date; endsAt: Date } {
  const startsAt = new Date(`${String(startsOn || '').trim()}T00:00:00+08:00`);
  const endsAt = new Date(`${String(endsOn || '').trim()}T23:59:59.999+08:00`);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    throw badRequest('活动日期格式不正确，应为 YYYY-MM-DD');
  }
  if (endsAt.getTime() < startsAt.getTime()) throw badRequest('活动结束日期不能早于开始日期');
  return { startsAt, endsAt };
}

const dateOnly = (value: Date): string => {
  const shifted = new Date(value.getTime() + 8 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
};

@Injectable()
export class PromotionsService {
  constructor(private readonly prisma: PrismaService) {}

  private async normalize(
    input: PromotionInput,
    currentId: string | null
  ): Promise<{
    name: string;
    couponTitle: string;
    validDays: number;
    startsAt: Date;
    endsAt: Date;
    enabled: boolean;
    note: string;
    productIds: string[];
  }> {
    const name = String(input.name || '').trim();
    if (!name || name.length > 40) throw badRequest('活动名称需为 1–40 字');
    const couponTitle = String(input.couponTitle || '').trim() || DEFAULT_COUPON_TITLE;
    if (couponTitle.length > 40) throw badRequest('券名称需在 40 字以内');
    const productIds = [...new Set((input.productIds || []).map((id) => String(id).trim()).filter(Boolean))];
    if (!productIds.length) throw badRequest('请至少选择一个参与商品');
    if (productIds.length > 100) throw badRequest('单个活动最多选择 100 个商品');
    const validDays = Math.round(Number(input.validDays ?? DEFAULT_BOGO_VALID_DAYS));
    if (!Number.isInteger(validDays) || validDays < 1 || validDays > 365) {
      throw badRequest('券有效期天数需为 1–365 的整数');
    }
    const { startsAt, endsAt } = parsePromotionRange(input.startsOn, input.endsOn);
    // 停用历史活动允许保留原日期；启用中的活动结束日期必须晚于当前时间。
    if (Boolean(input.enabled) && endsAt.getTime() < Date.now()) {
      throw badRequest('活动结束日期需晚于当前时间');
    }
    const note = String(input.note || '').trim().slice(0, 200);
    const enabled = Boolean(input.enabled);

    const products = await this.prisma.product.findMany({ where: { id: { in: productIds } } });
    if (products.length !== productIds.length) throw badRequest('参与商品包含不存在的商品');
    const nonTea = products.find((row) => row.kind !== 'tea');
    if (nonTea) throw badRequest(`「${nonTea.name}」不是现制茶饮，不能参加买一送一活动`);

    if (enabled) {
      const nameOf = new Map(products.map((row) => [row.id, row.name]));
      const others = await this.prisma.promotion.findMany({
        where: {
          enabled: true,
          startsAt: { lte: endsAt },
          endsAt: { gte: startsAt },
          ...(currentId ? { id: { not: currentId } } : {})
        },
        include: { products: { select: { productId: true } } }
      });
      for (const other of others) {
        const conflictIds = other.products
          .map((row) => row.productId)
          .filter((productId) => productIds.includes(productId));
        if (conflictIds.length) {
          const names = conflictIds.map((id) => nameOf.get(id) || id).join('、');
          throw badRequest(`商品「${names}」已参加活动「${other.name}」，同一时段不能重复参加`);
        }
      }
    }

    return { name, couponTitle, validDays, startsAt, endsAt, enabled, note, productIds };
  }

  private async mapById(id: string) {
    const [row, stats] = await Promise.all([
      this.prisma.promotion.findUnique({
        where: { id },
        include: {
          coupon: true,
          products: {
            include: { product: { select: { id: true, name: true, kind: true } } }
          }
        }
      }),
      this.prisma.customerCoupon.groupBy({
        by: ['status'],
        where: { promotionId: id },
        _count: { _all: true }
      })
    ]);
    if (!row) throw notFound('买一送一活动不存在');
    const counts: Record<string, number> = {};
    for (const group of stats) counts[group.status] = group._count._all;
    const now = Date.now();
    return {
      id: row.id,
      name: row.name,
      enabled: row.enabled,
      running: row.enabled && now >= row.startsAt.getTime() && now <= row.endsAt.getTime(),
      validDays: row.validDays,
      startsAt: row.startsAt.getTime(),
      endsAt: row.endsAt.getTime(),
      startsOn: dateOnly(row.startsAt),
      endsOn: dateOnly(row.endsAt),
      couponId: row.couponId,
      couponTitle: row.coupon.title,
      note: row.note,
      productIds: row.products.map((item) => item.productId),
      products: row.products.map((item) => ({
        id: item.product.id,
        name: item.product.name,
        kind: item.product.kind
      })),
      issued: Object.values(counts).reduce((sum, value) => sum + value, 0),
      used: counts.used || 0,
      available: counts.available || 0,
      revoked: counts.revoked || 0,
      createdBy: row.createdBy,
      createdAt: row.createdAt.getTime(),
      updatedAt: row.updatedAt.getTime()
    };
  }

  async listAdmin() {
    const rows = await this.prisma.promotion.findMany({
      orderBy: [{ createdAt: 'desc' }],
      select: { id: true }
    });
    const items = [];
    for (const row of rows) items.push(await this.mapById(row.id));
    return items;
  }

  async getAdmin(id: string) {
    return this.mapById(id);
  }

  async create(input: PromotionInput, actor: StaffContext) {
    const data = await this.normalize(input, null);
    const id = newId('PM');
    const couponId = newId('CP');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.coupon.create({
        data: {
          id: couponId,
          title: data.couponTitle,
          scope: 'all',
          categoryId: null,
          productId: null,
          amountCents: 0,
          minSpendCents: 0,
          validFrom: data.startsAt,
          validTo: new Date(data.endsAt.getTime() + data.validDays * DAY_MS),
          validDays: data.validDays,
          claimable: false,
          claimLimit: 1,
          active: true,
          note: bogoCouponNote(data.validDays),
          createdBy: actor.name,
          createdAt: now
        }
      });
      await tx.promotion.create({
        data: {
          id,
          name: data.name,
          couponId,
          validDays: data.validDays,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
          enabled: data.enabled,
          note: data.note,
          createdBy: actor.name,
          createdAt: now,
          updatedAt: now
        }
      });
      await tx.promotionProduct.createMany({
        data: data.productIds.map((productId) => ({ promotionId: id, productId }))
      });
      await logAction(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: data.enabled ? '创建并启用买一送一活动' : '创建买一送一活动',
        detail: `${data.name} · ${data.productIds.length} 个商品 · 发放后 ${data.validDays} 天有效`,
        type: 'promotion'
      });
    });
    return this.mapById(id);
  }

  async update(id: string, input: PromotionInput, actor: StaffContext) {
    const existing = await this.prisma.promotion.findUnique({ where: { id } });
    if (!existing) throw notFound('买一送一活动不存在');
    const data = await this.normalize(input, id);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.promotion.update({
        where: { id },
        data: {
          name: data.name,
          validDays: data.validDays,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
          enabled: data.enabled,
          note: data.note,
          updatedAt: now
        }
      });
      // 券模板保持 active=true：停用活动只停止新发放，已发出的券仍可正常使用。
      await tx.coupon.update({
        where: { id: existing.couponId },
        data: {
          title: data.couponTitle,
          validDays: data.validDays,
          validFrom: data.startsAt,
          validTo: new Date(data.endsAt.getTime() + data.validDays * DAY_MS),
          note: bogoCouponNote(data.validDays),
          active: true
        }
      });
      await tx.promotionProduct.deleteMany({ where: { promotionId: id } });
      await tx.promotionProduct.createMany({
        data: data.productIds.map((productId) => ({ promotionId: id, productId }))
      });
      await logAction(tx, {
        actorId: actor.id,
        actorName: actor.name,
        action: data.enabled ? '更新买一送一活动' : '停用买一送一活动',
        detail: `${data.name} · ${data.productIds.length} 个商品 · 发放后 ${data.validDays} 天有效`,
        type: 'promotion'
      });
    });
    return this.mapById(id);
  }

  /** 当前生效的活动（启用且处于活动期）；用于商品角标与支付后发券。 */
  async activePromotion(now = new Date()): Promise<ActivePromotion | null> {
    const row = await this.prisma.promotion.findFirst({
      where: { enabled: true, startsAt: { lte: now }, endsAt: { gte: now } },
      include: { coupon: true, products: { select: { productId: true } } },
      orderBy: [{ createdAt: 'desc' }]
    });
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      validDays: row.validDays,
      couponTitle: row.coupon.title,
      endsAt: row.endsAt.getTime(),
      productIds: new Set(row.products.map((item) => item.productId))
    };
  }

  /**
   * 支付成功后按杯发放等额无门槛券（在 markPaid 事务内调用）。
   * 面额 = 该杯实付：行小计（已扣会员立减/自带杯）减去该行分摊的券抵扣后，按杯均分、余数给前几杯。
   * 用买一送一赠券的订单不再返券，避免赠券循环生成。
   * 幂等：同一订单行已有赠券则跳过；唯一键 (grant_order_item_id, grant_seq) 兜底。
   */
  async issueForPaidOrder(
    tx: Prisma.TransactionClient,
    order: Order,
    items: OrderItem[],
    couponShare: Map<string, number>,
    now: Date
  ): Promise<{ count: number; validDays: number; totalCents: number }> {
    if (order.business !== 'fresh') return { count: 0, validDays: 0, totalCents: 0 };
    if (order.channel !== 'mini' && order.channel !== 'assisted') return { count: 0, validDays: 0, totalCents: 0 };
    if (!order.customerId) return { count: 0, validDays: 0, totalCents: 0 };
    if (order.couponId) {
      const used = await tx.customerCoupon.findUnique({
        where: { id: order.couponId },
        select: { coupon: { select: { promotion: { select: { id: true } } } } }
      });
      if (used?.coupon.promotion) return { count: 0, validDays: 0, totalCents: 0 };
    }

    const promotions = await tx.promotion.findMany({
      where: { enabled: true, startsAt: { lte: now }, endsAt: { gte: now } },
      include: { products: { select: { productId: true } }, coupon: true },
      orderBy: [{ createdAt: 'desc' }]
    });
    if (!promotions.length) return { count: 0, validDays: 0, totalCents: 0 };
    const byProduct = new Map<string, (typeof promotions)[number]>();
    for (const promotion of promotions) {
      for (const product of promotion.products) {
        if (!byProduct.has(product.productId)) byProduct.set(product.productId, promotion);
      }
    }

    let count = 0;
    let totalCents = 0;
    let validDays = 0;
    for (const item of items) {
      if (item.kind !== 'tea') continue;
      const promotion = byProduct.get(item.productId);
      if (!promotion) continue;
      const existing = await tx.customerCoupon.count({ where: { grantOrderItemId: item.id } });
      if (existing > 0) continue;
      const effective = Math.max(0, item.totalCents - (couponShare.get(item.id) || 0));
      if (effective <= 0) continue;
      const base = Math.floor(effective / item.qty);
      const remainder = effective % item.qty;
      const validity = computeValidity(promotion.coupon, now);
      for (let seq = 1; seq <= item.qty; seq += 1) {
        const amountCents = base + (seq <= remainder ? 1 : 0);
        if (amountCents <= 0) continue;
        await tx.customerCoupon.create({
          data: {
            id: newId('CC'),
            couponId: promotion.couponId,
            customerId: order.customerId,
            status: 'available',
            issuedAt: now,
            validFrom: validity.validFrom,
            validTo: validity.validTo,
            amountCents,
            promotionId: promotion.id,
            grantOrderId: order.id,
            grantOrderItemId: item.id,
            grantSeq: seq
          }
        });
        count += 1;
        totalCents += amountCents;
        validDays = promotion.validDays;
      }
    }

    if (count > 0) {
      await logAction(tx, {
        actorName: '支付网关',
        action: '买一送一赠券',
        detail: `${order.number} · 发放 ${count} 张等额无门槛券，合计 ¥${(totalCents / 100).toFixed(2)}，每张发放后 ${validDays} 天有效`,
        type: 'promotion',
        storeId: order.storeId,
        orderId: order.id,
        at: now.getTime()
      });
    }
    return { count, validDays, totalCents };
  }
}
