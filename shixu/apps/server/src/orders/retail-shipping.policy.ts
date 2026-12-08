import type { PrismaService } from '../common/prisma.service';

/**
 * 零售快递运费策略，配置放在 settings 表 retail.shipping：
 *   { flatFeeCents: number, freeThresholdCents: number }
 *
 * - flatFeeCents：每单固定运费（分）；0 表示包邮。
 * - freeThresholdCents：商品实付满额包邮门槛（分）；0 表示不启用满额包邮。
 * 运费只按优惠后的商品金额判断门槛，不含运费本身，也不受优惠券影响重复计算。
 */
export const RETAIL_SHIPPING_SETTING_KEY = 'retail.shipping';

export interface RetailShippingPolicy {
  flatFeeCents: number;
  freeThresholdCents: number;
}

const DEFAULT_POLICY: RetailShippingPolicy = {
  flatFeeCents: 0,
  freeThresholdCents: 0
};

const MAX_FEE_CENTS = 100_000;
const MAX_THRESHOLD_CENTS = 10_000_000;

function clampInt(value: unknown, fallback: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.round(value), 0), max);
}

export function normalizeRetailShippingPolicy(input: unknown): RetailShippingPolicy {
  const raw = (input || {}) as { flatFeeCents?: unknown; freeThresholdCents?: unknown };
  return {
    flatFeeCents: clampInt(raw.flatFeeCents, DEFAULT_POLICY.flatFeeCents, MAX_FEE_CENTS),
    freeThresholdCents: clampInt(
      raw.freeThresholdCents,
      DEFAULT_POLICY.freeThresholdCents,
      MAX_THRESHOLD_CENTS
    )
  };
}

type SettingReader = Pick<PrismaService, 'setting'>;

export async function loadRetailShippingPolicy(db: SettingReader): Promise<RetailShippingPolicy> {
  const row = await db.setting.findUnique({ where: { key: RETAIL_SHIPPING_SETTING_KEY } });
  if (!row) return { ...DEFAULT_POLICY };
  try {
    return normalizeRetailShippingPolicy(JSON.parse(row.valueJson));
  } catch {
    return { ...DEFAULT_POLICY };
  }
}

/** 商品实付（券后）达到门槛时免运费；门槛为 0 表示不启用满额包邮。 */
export function retailShippingFeeCents(policy: RetailShippingPolicy, goodsNetCents: number): number {
  if (policy.freeThresholdCents > 0 && goodsNetCents >= policy.freeThresholdCents) return 0;
  return policy.flatFeeCents;
}