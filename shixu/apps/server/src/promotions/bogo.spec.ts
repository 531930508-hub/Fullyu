import { ACCOUNTS, createHarness, freshOrderBody, type Harness } from '../testing/harness';

const DAY_MS = 24 * 60 * 60 * 1000;

const day = (offset = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
};

type Promo = {
  id: string;
  name: string;
  enabled: boolean;
  running: boolean;
  validDays: number;
  couponId: string;
  couponTitle: string;
  productIds: string[];
  issued: number;
  used: number;
  available: number;
  revoked: number;
};

describe('买一送一（支付后按杯发等额无门槛券）', () => {
  let h: Harness;
  let admin: string;
  let manager: string;
  let promo: Promo;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.login(ACCOUNTS.super);
    manager = await h.login(ACCOUNTS.managerSh);
  });

  afterAll(async () => {
    await h.close();
  });

  const payload = (overrides: Record<string, unknown> = {}) => ({
    name: '醒系列买一送一',
    productIds: ['xing-0'],
    validDays: 7,
    startsOn: day(0),
    endsOn: day(5),
    enabled: true,
    ...overrides
  });

  const togglePromotion = async (enabled: boolean) => {
    const res = await h.api('patch', `/admin/promotions/${promo.id}`, admin, payload({ enabled }));
    expect(res.status).toBe(200);
    promo = res.body.promotion;
    return promo;
  };

  it('总部创建活动：校验品类/重叠/有效期，目录返回买一送一角标与动态天数，活动券不能单独维护或手动发放', async () => {
    const created = await h.api('post', '/admin/promotions', admin, payload());
    expect(created.status).toBe(201);
    promo = created.body.promotion;
    expect(promo).toMatchObject({
      name: '醒系列买一送一',
      enabled: true,
      running: true,
      validDays: 7,
      couponTitle: '买一送一 · 等额无门槛券',
      productIds: ['xing-0'],
      issued: 0
    });

    const overlap = await h.api('post', '/admin/promotions', admin, payload({ name: '重叠活动' }));
    expect(overlap.status).toBe(400);
    expect(overlap.body.message).toMatch(/已参加活动/);

    const nonTea = await h.prisma.product.findFirst({ where: { kind: { not: 'tea' } } });
    expect(nonTea).toBeTruthy();
    const badKind = await h.api(
      'post',
      '/admin/promotions',
      admin,
      payload({ name: '非茶饮', productIds: [nonTea?.id || 'bottle'], startsOn: day(10), endsOn: day(12) })
    );
    expect(badKind.status).toBe(400);
    expect(badKind.body.message).toMatch(/不是现制茶饮/);

    const badDays = await h.api(
      'post',
      '/admin/promotions',
      admin,
      payload({ name: '天数非法', productIds: ['song-0'], validDays: 0, startsOn: day(10), endsOn: day(12) })
    );
    expect(badDays.status).toBe(400);

    const forbiddenList = await h.api('get', '/admin/promotions', manager);
    expect(forbiddenList.status).toBe(403);
    const forbiddenCreate = await h.api(
      'post',
      '/admin/promotions',
      manager,
      payload({ name: '越权活动', productIds: ['qing-0'], startsOn: day(10), endsOn: day(12) })
    );
    expect(forbiddenCreate.status).toBe(403);

    const list = await h.api('get', '/admin/promotions', admin);
    expect(list.status).toBe(200);
    expect(list.body.promotions.some((row: Promo) => row.id === promo.id)).toBe(true);

    const boots = await h.api('get', '/customer/bootstrap?storeId=sh');
    expect(boots.status).toBe(200);
    expect(boots.body.bogoPromotion).toMatchObject({ id: promo.id, validDays: 7 });
    const xing = boots.body.products.find((row: { id: string }) => row.id === 'xing-0');
    const song = boots.body.products.find((row: { id: string }) => row.id === 'song-0');
    expect(xing.bogo).toBe(true);
    expect(song.bogo).toBe(false);

    const staffCatalog = await h.api('get', '/store/catalog?storeId=sh', manager);
    expect(staffCatalog.status).toBe(200);
    expect(staffCatalog.body.bogoPromotion?.validDays).toBe(7);
    expect(staffCatalog.body.products.find((row: { id: string }) => row.id === 'xing-0').bogo).toBe(true);

    const coupons = await h.api('get', '/admin/coupons', admin);
    const giftTemplate = coupons.body.coupons.find((row: { id: string }) => row.id === promo.couponId);
    expect(giftTemplate).toMatchObject({ gift: true, promotionId: promo.id, amountCents: 0, minSpendCents: 0, scope: 'all' });

    const patchTemplate = await h.api('patch', `/admin/coupons/${promo.couponId}`, admin, { active: false });
    expect(patchTemplate.status).toBe(400);
    expect(patchTemplate.body.message).toMatch(/买一送一活动/);
    const issueTemplate = await h.api('post', `/admin/coupons/${promo.couponId}/issue`, admin, { phones: ['13999999999'] });
    expect(issueTemplate.status).toBe(400);
    expect(issueTemplate.body.message).toMatch(/自动发放/);
  });

  it('支付后按杯发等额券：面额按本杯实付（会员价后），7 天有效，多杯多张；券可下一单全场抵扣、用券订单不返券', async () => {
    const annual = await h.customer('买一送一年卡');
    await h.prisma.customer.update({ where: { id: annual.id }, data: { memberTier: 'annual' } });

    const first = await h.api('post', '/customer/orders', annual.token, {
      ...freshOrderBody(),
      idempotencyKey: 'bogo-first-0001'
    });
    expect(first.status).toBe(201);
    // 年卡每杯减 2 元 → 实付 18 元，赠券面额按实付 1800 分。
    expect(first.body.order.totalCents).toBe(1800);
    expect(first.body.order.gifts).toHaveLength(1);
    expect(first.body.order.gifts[0]).toMatchObject({
      title: '买一送一 · 等额无门槛券',
      amountCents: 1800,
      status: 'available'
    });
    const giftRow = await h.prisma.customerCoupon.findFirst({ where: { grantOrderId: first.body.order.id } });
    expect(giftRow).toBeTruthy();
    expect(giftRow?.amountCents).toBe(1800);
    expect(giftRow?.status).toBe('available');
    expect(Math.abs((giftRow?.validTo.getTime() || 0) - ((giftRow?.issuedAt.getTime() || 0) + 7 * DAY_MS))).toBeLessThan(5000);

    const mine = await h.api('get', '/customer/coupons', annual.token);
    expect(mine.body.coupons).toHaveLength(1);
    expect(mine.body.coupons[0]).toMatchObject({
      amountCents: 1800,
      minSpendCents: 0,
      scope: 'all',
      status: 'available',
      source: 'gift',
      promotionId: promo.id
    });

    const detail = await h.api('get', `/customer/orders/${first.body.order.id}`, annual.token);
    expect(detail.body.order.gifts).toHaveLength(1);

    // 下一单买 2 杯并用掉这张券：2 杯 3600 − 券 1800 = 实付 1800；用买一送一赠券的订单不再返券，赠券不循环。
    const second = await h.api('post', '/customer/orders', annual.token, {
      ...freshOrderBody(),
      items: [{ productId: 'xing-0', qty: 2, temp: '热', ice: null }],
      couponId: mine.body.coupons[0].id,
      idempotencyKey: 'bogo-second-0001'
    });
    expect(second.status).toBe(201);
    expect(second.body.order.totalCents).toBe(1800);
    expect(second.body.order.couponDiscountCents).toBe(1800);
    expect(second.body.order.gifts).toEqual([]);
    expect(await h.prisma.customerCoupon.count({ where: { grantOrderId: second.body.order.id } })).toBe(0);

    // 券用掉后，再按原价买参与商品仍正常返券。
    const third = await h.api('post', '/customer/orders', annual.token, {
      ...freshOrderBody(),
      idempotencyKey: 'bogo-third-0001'
    });
    expect(third.status).toBe(201);
    expect(third.body.order.totalCents).toBe(1800);
    expect(third.body.order.gifts).toHaveLength(1);
    expect(third.body.order.gifts[0].amountCents).toBe(1800);

    // 非参与商品不赠券。
    const other = await h.api('post', '/customer/orders', annual.token, {
      ...freshOrderBody(),
      items: [{ productId: 'song-0', qty: 1, temp: '热', ice: null }],
      idempotencyKey: 'bogo-song-0001'
    });
    expect(other.status).toBe(201);
    expect(other.body.order.gifts).toEqual([]);
  });

  it('普通优惠券抵扣的订单仍按本杯实付返券（只有买一送一赠券不返）', async () => {
    const customer = await h.customer('普通券顾客');
    const created = await h.api('post', '/admin/coupons', admin, {
      title: '新客立减 5 元',
      scope: 'all',
      amountCents: 500,
      minSpendCents: 0,
      validFrom: day(0),
      validTo: day(7)
    });
    expect(created.status).toBe(201);
    const issued = await h.api('post', `/admin/coupons/${created.body.coupon.id}/issue`, admin, {
      phones: [customer.phone]
    });
    expect(issued.status).toBe(201);
    const mine = await h.api('get', '/customer/coupons', customer.token);
    const ordinary = mine.body.coupons.find((row: { source: string }) => row.source !== 'gift');
    expect(ordinary).toBeTruthy();

    const placed = await h.api('post', '/customer/orders', customer.token, {
      ...freshOrderBody(),
      couponId: ordinary.id,
      idempotencyKey: 'bogo-ordinary-coupon-0001'
    });
    expect(placed.status).toBe(201);
    // 单杯 2000 − 普通券 500 = 实付 1500，仍按实付发一张 1500 元券。
    expect(placed.body.order.totalCents).toBe(1500);
    expect(placed.body.order.gifts).toHaveLength(1);
    expect(placed.body.order.gifts[0].amountCents).toBe(1500);
  });

  it('营业台代点：扫会员码才发券；未识别会员按标准价收款不发券', async () => {
    const member = await h.customer('代点会员');
    const anonymous = await h.api('post', '/store/orders', manager, {
      storeId: 'sh',
      type: 'takeaway',
      paymentMethod: 'cash',
      items: [{ productId: 'xing-0', qty: 1, temp: '热' }]
    });
    expect(anonymous.status).toBe(201);
    expect(anonymous.body.order.gifts || []).toHaveLength(0);
    expect(await h.prisma.customerCoupon.count({ where: { grantOrderId: anonymous.body.order.id } })).toBe(0);

    const assisted = await h.api('post', '/store/orders', manager, {
      storeId: 'sh',
      type: 'takeaway',
      paymentMethod: 'cash',
      memberCode: member.memberCode,
      items: [{ productId: 'xing-0', qty: 2, temp: '热' }]
    });
    expect(assisted.status).toBe(201);
    expect(assisted.body.order.totalCents).toBe(4000);
    expect(assisted.body.order.gifts).toHaveLength(2);
    expect(assisted.body.order.gifts.map((gift: { amountCents: number }) => gift.amountCents)).toEqual([2000, 2000]);
    const stored = await h.prisma.customerCoupon.findMany({ where: { grantOrderId: assisted.body.order.id } });
    expect(stored).toHaveLength(2);
    expect(stored.every((row) => row.customerId === member.id && row.promotionId === promo.id)).toBe(true);
  });

  it('停用活动只停止新发放：已发出的券仍可全场使用', async () => {
    const customer = await h.customer('停用后持券');
    await h.prisma.customer.update({ where: { id: customer.id }, data: { memberTier: 'annual' } });
    const placed = await h.api('post', '/customer/orders', customer.token, {
      ...freshOrderBody(),
      idempotencyKey: 'bogo-disable-source'
    });
    expect(placed.status).toBe(201);
    expect(placed.body.order.gifts).toHaveLength(1);
    const gift = placed.body.order.gifts[0];
    expect(gift.amountCents).toBe(1800);

    await togglePromotion(false);
    expect(promo.enabled).toBe(false);

    const afterDisable = await h.api('post', '/customer/orders', customer.token, {
      ...freshOrderBody(),
      idempotencyKey: 'bogo-disabled-new'
    });
    expect(afterDisable.status).toBe(201);
    expect(afterDisable.body.order.gifts).toEqual([]);

    const use = await h.api('post', '/customer/orders', customer.token, {
      ...freshOrderBody(),
      items: [{ productId: 'song-0', qty: 1, temp: '热', ice: null }],
      couponId: gift.id,
      idempotencyKey: 'bogo-disabled-use'
    });
    expect(use.status).toBe(201);
    expect(use.body.order.couponDiscountCents).toBe(1800);
    expect(use.body.order.totalCents).toBe(0);

    await togglePromotion(true);
  });

  it('退款作废赠券：每退 1 杯回收 1 张未使用赠券，已使用的不追回', async () => {
    if (!promo.enabled) await togglePromotion(true);
    const customer = await h.customer('退款收券');
    const placed = await h.api('post', '/customer/orders', customer.token, {
      ...freshOrderBody(),
      type: 'takeaway',
      seat: null,
      items: [{ productId: 'xing-0', qty: 2, temp: '热', ice: null }],
      idempotencyKey: 'bogo-refund-source'
    });
    expect(placed.status).toBe(201);
    expect(placed.body.order.totalCents).toBe(4000);
    expect(placed.body.order.gifts).toHaveLength(2);
    const gifts = await h.prisma.customerCoupon.findMany({
      where: { grantOrderId: placed.body.order.id },
      orderBy: { grantSeq: 'asc' }
    });
    // 模拟第 1 杯的赠券已被顾客用掉，退款时只回收仍未使用的赠券。
    await h.prisma.customerCoupon.update({ where: { id: gifts[0].id }, data: { status: 'used', usedAt: new Date() } });

    const item = placed.body.order.items[0];
    const refund = await h.api('post', `/store/orders/${placed.body.order.id}/refund`, manager, {
      items: [{ itemId: item.id, qty: 1 }],
      reason: '少做一杯'
    });
    expect(refund.status).toBe(201);
    expect(refund.body.mode).toBe('refunded');

    const after = await h.prisma.customerCoupon.findMany({
      where: { grantOrderId: placed.body.order.id },
      orderBy: { grantSeq: 'asc' }
    });
    expect(after[0].status).toBe('used');
    expect(after[1].status).toBe('revoked');
    expect(after[1].revokeReason).toContain('订单退款自动作废');

    const detail = await h.api('get', `/customer/orders/${placed.body.order.id}`, customer.token);
    expect(detail.body.order.gifts.map((gift: { status: string }) => gift.status)).toEqual(['used', 'revoked']);

    const log = await h.prisma.log.findFirst({
      where: { orderId: placed.body.order.id, action: '执行退款' },
      orderBy: { at: 'desc' }
    });
    expect(log?.detail).toContain('作废买一送一赠券 1 张');
  });
});
