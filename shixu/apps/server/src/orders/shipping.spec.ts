/**
 * 零售快递闭环：品牌仓库存、运费口径、发货/确认收货、退款运费规则与配送设置。
 *
 * 覆盖：
 * - 后台商品开快递（茶饮拒绝）与品牌仓库存 upsert；
 * - 配送设置权限、输入范围与坏数据回落，bootstrap 下发运费政策；
 * - 快递下单必填收货信息、非 shipEnabled 拒绝、总价 = 商品 − 券 + 运费，券基数不含运费；
 * - 下单即占品牌仓库存、库存不足 409、并发只成功一单；
 * - 支付失败/取消回补库存，同幂等键重试复用原单且只记一笔销售；
 * - 支付成功 awaiting 无取货码，营业台队列与核销看不到快递单；
 * - 发货 awaiting→shipped 写公司/单号/时间，非 paid/非 awaiting 拒绝，无 retail:ship 403；
 * - 顾客确认收货仅本人、仅已发货，重复确认幂等；
 * - 退款：未发货整单退含运费并回补库存、未发货部分退不含运费、已发货只退商品不回补。
 */
import { ACCOUNTS, createHarness, type Harness } from '../testing/harness';
import { HardwareService } from '../hardware/hardware.module';
import type { PaymentGateway } from '@teahour/integrations';

type OrderView = {
  id: string;
  number: string;
  status: string;
  paymentStatus: string;
  totalCents: number;
  refundedCents: number;
  pickupCode: string | null;
  fulfillment: string;
  receiverName: string | null;
  receiverPhone: string | null;
  receiverAddress: string | null;
  couponDiscountCents: number;
  shippingFeeCents: number;
  shippingCompany: string | null;
  shippingNo: string | null;
  shippedAt: number | null;
  deliveredAt: number | null;
  items: Array<{ id: string; qty: number; refundedQty: number }>;
};

const RECEIVER = { name: '张测试', phone: '13866668888', address: '上海市徐汇区龙兰路 1 号 2 楼' };

describe('零售快递：品牌仓、发货与退款口径', () => {
  let h: Harness;
  let superToken: string;
  let managerToken: string;
  let customerA: { token: string; id: string; phone: string };
  let customerB: { token: string; id: string; phone: string };

  beforeAll(async () => {
    h = await createHarness();
    superToken = await h.login(ACCOUNTS.super);
    managerToken = await h.login(ACCOUNTS.managerSh);
    customerA = await h.customer('快递顾客甲');
    customerB = await h.customer('快递顾客乙');
  });

  afterAll(async () => {
    await h.close();
  });

  const shipBody = (overrides: Record<string, unknown> = {}) => ({
    business: 'retail',
    type: 'retail',
    fulfillment: 'ship',
    items: [{ productId: 'retail-0', qty: 1 }],
    receiver: { ...RECEIVER },
    ...overrides
  });

  const placeShip = (token: string, overrides: Record<string, unknown> = {}) =>
    h.api('post', '/customer/orders', token, shipBody(overrides));

  const brandStock = async (productId = 'retail-0') => {
    const row = await h.prisma.stock.findUnique({
      where: { storeId_productId: { storeId: 'brand', productId } }
    });
    return row?.grams ?? 0;
  };

  const setShipStock = async (productId: string, stock: number) => {
    const res = await h.api('patch', `/admin/products/${productId}`, superToken, {
      shipEnabled: true,
      shipStock: stock
    });
    expect(res.status).toBe(200);
    expect(res.body.product.shipStock).toBe(stock);
  };

  const setPolicy = async (flatFeeCents: number, freeThresholdCents: number) => {
    const res = await h.api('put', '/admin/retail-shipping', superToken, {
      flatFeeCents,
      freeThresholdCents
    });
    expect(res.status).toBe(200);
    expect(res.body.policy).toEqual({ flatFeeCents, freeThresholdCents });
  };

  let couponSeq = 0;
  const issueCoupon = async (customerId: string, amountCents: number): Promise<string> => {
    couponSeq += 1;
    const now = Date.now();
    const coupon = await h.prisma.coupon.create({
      data: {
        id: `CP-SHIP-${process.pid}-${couponSeq}`,
        title: '快递测试券',
        scope: 'all',
        amountCents,
        minSpendCents: 0,
        validFrom: new Date(now - 60_000),
        validTo: new Date(now + 86_400_000)
      }
    });
    const held = await h.prisma.customerCoupon.create({
      data: {
        id: `CC-SHIP-${process.pid}-${couponSeq}`,
        couponId: coupon.id,
        customerId,
        status: 'available',
        validFrom: coupon.validFrom,
        validTo: coupon.validTo
      }
    });
    return held.id;
  };

  it('后台维护商品快递开关与品牌仓库存，茶饮不能开启快递', async () => {
    const denied = await h.api('patch', '/admin/products/retail-0', managerToken, {
      shipEnabled: true,
      shipStock: 5
    });
    expect(denied.status).toBe(403);

    const saved = await h.api('patch', '/admin/products/retail-0', superToken, {
      shipEnabled: true,
      shipStock: 7
    });
    expect(saved.status).toBe(200);
    expect(saved.body.product.shipEnabled).toBe(true);
    expect(saved.body.product.shipStock).toBe(7);
    expect(await brandStock()).toBe(7);

    const adjusted = await h.api('patch', '/admin/products/retail-0', superToken, { shipStock: 20 });
    expect(adjusted.status).toBe(200);
    expect(adjusted.body.product.shipStock).toBe(20);
    expect(await brandStock()).toBe(20);

    const tea = await h.api('patch', '/admin/products/xing-0', superToken, { shipEnabled: true });
    expect(tea.status).toBe(400);
    expect(tea.body.message).toContain('茶饮不能开启快递');

    // 顾客端零售清单同步快递开关与品牌仓件数。
    const catalog = await h.api('get', '/customer/retail');
    const row = catalog.body.products.find((x: { id: string }) => x.id === 'retail-0');
    expect(row.shipEnabled).toBe(true);
    expect(row.shipStock).toBe(20);
  });

  it('配送设置只有零售设置权限可改，越界拒绝，坏数据回落默认值并下发 bootstrap', async () => {
    expect((await h.api('get', '/admin/retail-shipping', managerToken)).status).toBe(403);
    expect(
      (await h.api('put', '/admin/retail-shipping', managerToken, { flatFeeCents: 800 })).status
    ).toBe(403);

    await setPolicy(800, 2000);
    const loaded = await h.api('get', '/admin/retail-shipping', superToken);
    expect(loaded.body.policy).toEqual({ flatFeeCents: 800, freeThresholdCents: 2000 });

    expect(
      (await h.api('put', '/admin/retail-shipping', superToken, { flatFeeCents: -1 })).status
    ).toBe(400);
    expect(
      (await h.api('put', '/admin/retail-shipping', superToken, { freeThresholdCents: 10_000_001 }))
        .status
    ).toBe(400);

    // 库里被写入非法值（历史脏数据/手工改库）时按默认 0 读，不让结算页崩。
    const dirty = JSON.stringify({ flatFeeCents: 'abc', freeThresholdCents: -100 });
    await h.prisma.setting.upsert({
      where: { key: 'retail.shipping' },
      create: { key: 'retail.shipping', valueJson: dirty },
      update: { valueJson: dirty }
    });
    const fallback = await h.api('get', '/admin/retail-shipping', superToken);
    expect(fallback.body.policy).toEqual({ flatFeeCents: 0, freeThresholdCents: 0 });

    await setPolicy(800, 2000);
    const boot = await h.api('get', '/customer/bootstrap?storeId=sh');
    expect(boot.status).toBe(200);
    expect(boot.body.retailShipping).toEqual({ flatFeeCents: 800, freeThresholdCents: 2000 });
  });

  it('快递下单：必填收货信息、非快递商品拒绝、总价与券基数不含运费', async () => {
    await setPolicy(800, 2000);
    await setShipStock('retail-0', 20);

    const missing = await placeShip(customerA.token, { receiver: undefined });
    expect(missing.status).toBe(400);
    expect(missing.body.message).toContain('收货人姓名');

    const badPhone = await placeShip(customerA.token, {
      receiver: { ...RECEIVER, phone: '138' }
    });
    expect(badPhone.status).toBe(400);

    const badAddress = await placeShip(customerA.token, {
      receiver: { ...RECEIVER, address: '短' }
    });
    expect(badAddress.status).toBe(400);

    const fresh = await h.api('post', '/customer/orders', customerA.token, {
      storeId: 'sh',
      business: 'fresh',
      type: 'dine',
      items: [{ productId: 'xing-0', qty: 1, temp: '热', ice: null }],
      fulfillment: 'ship',
      receiver: { ...RECEIVER }
    });
    expect(fresh.status).toBe(400);
    expect(fresh.body.message).toContain('只有零售商品支持快递');

    const blocked = await placeShip(customerA.token, {
      items: [{ productId: 'retail-1', qty: 1 }]
    });
    expect(blocked.status).toBe(400);
    expect(blocked.body.message).toContain('不支持快递');

    const before = await brandStock();
    const one = await placeShip(customerA.token);
    expect(one.status).toBe(201);
    const single = one.body.order as OrderView;
    expect(single.status).toBe('awaiting');
    expect(single.paymentStatus).toBe('paid');
    expect(single.pickupCode).toBeNull();
    expect(single.fulfillment).toBe('ship');
    expect(single.receiverName).toBe(RECEIVER.name);
    expect(single.receiverPhone).toBe(RECEIVER.phone);
    expect(single.receiverAddress).toBe(RECEIVER.address);
    expect(single.shippingFeeCents).toBe(800);
    expect(single.totalCents).toBe(2000);
    expect(await brandStock()).toBe(before - 1);

    // 商品券后实付 2400 达到 2000 包邮门槛，运费为 0。
    const free = await placeShip(customerA.token, { items: [{ productId: 'retail-0', qty: 2 }] });
    expect(free.status).toBe(201);
    expect(free.body.order.shippingFeeCents).toBe(0);
    expect(free.body.order.totalCents).toBe(2400);

    // 券只抵商品：1200 − 500 = 700 未达包邮门槛，运费 800 照收，总价 1500。
    const couponId = await issueCoupon(customerA.id, 500);
    const withCoupon = await placeShip(customerA.token, { couponId });
    expect(withCoupon.status).toBe(201);
    expect(withCoupon.body.order.couponDiscountCents).toBe(500);
    expect(withCoupon.body.order.shippingFeeCents).toBe(800);
    expect(withCoupon.body.order.totalCents).toBe(1500);
  });

  it('品牌仓库存不足 409，并发下单只成功一单', async () => {
    await setPolicy(800, 0);
    await setShipStock('retail-0', 1);

    const [first, second] = await Promise.all([
      placeShip(customerA.token),
      placeShip(customerB.token)
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);
    const failed = first.status === 409 ? first : second;
    expect(failed.body.message).toContain('快递库存不足');
    expect(await brandStock()).toBe(0);
  });

  it('支付失败回补库存，同幂等键重试复用原单；未支付取消只回补一次', async () => {
    await setPolicy(800, 0);
    await setShipStock('retail-0', 5);
    const integrations = h.app.get(HardwareService).integrations as unknown as {
      payment: PaymentGateway & { simulateFailure?: () => void };
    };
    const original = integrations.payment;

    try {
      integrations.payment.simulateFailure?.();
      const failedRes = await placeShip(customerA.token, {
        items: [{ productId: 'retail-0', qty: 2 }],
        idempotencyKey: 'ship-fail-retry'
      });
      expect(failedRes.status).toBe(409);
      expect(await brandStock()).toBe(5);
      const failedOrder = await h.prisma.order.findFirst({
        where: { customerId: customerA.id, fulfillment: 'ship' },
        orderBy: { createdAt: 'desc' }
      });
      expect(failedOrder?.status).toBe('cancelled');
      expect(failedOrder?.paymentStatus).toBe('failed');

      const retried = await placeShip(customerA.token, {
        items: [{ productId: 'retail-0', qty: 2 }],
        idempotencyKey: 'ship-fail-retry'
      });
      expect(retried.status).toBe(201);
      expect(retried.body.order.id).toBe(failedOrder?.id);
      expect(retried.body.order.status).toBe('awaiting');
      expect(retried.body.order.paymentStatus).toBe('paid');
      expect(await brandStock()).toBe(3);
      expect(
        await h.prisma.financeEntry.count({ where: { orderId: failedOrder?.id, type: 'SALE' } })
      ).toBe(1);
    } finally {
      integrations.payment = original;
    }

    // 异步渠道：建单保持未支付，未支付不能发货；顾客取消回补一次库存。
    integrations.payment = {
      name: 'fake-async-ship',
      mode: 'live',
      displayName: '测试异步渠道',
      asyncPayments: true
    } as unknown as PaymentGateway;
    try {
      const unpaidRes = await placeShip(customerA.token);
      expect(unpaidRes.status).toBe(201);
      const unpaid = unpaidRes.body.order as OrderView;
      expect(unpaid.paymentStatus).toBe('unpaid');
      expect(unpaid.status).toBe('unpaid');
      expect(await brandStock()).toBe(2);

      const earlyShip = await h.api('post', `/store/retail/${unpaid.id}/ship`, superToken, {
        company: '顺丰速运',
        trackingNo: 'SF001'
      });
      expect(earlyShip.status).toBe(409);
      expect(earlyShip.body.message).toContain('尚未支付');

      const cancelled = await h.api('post', `/customer/orders/${unpaid.id}/cancel`, customerA.token);
      expect(cancelled.status).toBe(201);
      expect(cancelled.body.order.status).toBe('cancelled');
      expect(await brandStock()).toBe(3);

      const again = await h.api('post', `/customer/orders/${unpaid.id}/cancel`, customerA.token);
      expect(again.status).toBe(201);
      expect(again.body.order.status).toBe('cancelled');
      expect(await brandStock()).toBe(3);
    } finally {
      integrations.payment = original;
    }
  });

  it('发货列表与操作需要零售发货权限，发货写快递公司/单号/时间；快递单不进门店队列', async () => {
    await setPolicy(800, 0);
    await setShipStock('retail-0', 20);
    const placed = await placeShip(customerB.token);
    expect(placed.status).toBe(201);
    const orderId = placed.body.order.id as string;

    expect((await h.api('get', '/store/retail/shipments', managerToken)).status).toBe(403);
    expect(
      (
        await h.api('post', `/store/retail/${orderId}/ship`, managerToken, {
          company: '顺丰速运',
          trackingNo: 'SF1'
        })
      ).status
    ).toBe(403);

    const awaiting = await h.api('get', '/store/retail/shipments?status=awaiting', superToken);
    expect(awaiting.status).toBe(200);
    expect(awaiting.body.orders.map((x: { id: string }) => x.id)).toContain(orderId);

    // 空公司/空单号在控制器入参校验就被拦下（trim 后为空），不会进入发货状态机。
    const emptyCompany = await h.api('post', `/store/retail/${orderId}/ship`, superToken, {
      company: '  ',
      trackingNo: 'SF1'
    });
    expect(emptyCompany.status).toBe(400);
    const emptyNo = await h.api('post', `/store/retail/${orderId}/ship`, superToken, {
      company: '顺丰速运',
      trackingNo: '  '
    });
    expect(emptyNo.status).toBe(400);

    const shipped = await h.api('post', `/store/retail/${orderId}/ship`, superToken, {
      company: '顺丰速运',
      trackingNo: 'SF 123 456'
    });
    expect(shipped.status).toBe(201);
    expect(shipped.body.order.status).toBe('shipped');
    expect(shipped.body.order.shippingCompany).toBe('顺丰速运');
    expect(shipped.body.order.shippingNo).toBe('SF123456');
    expect(shipped.body.order.shippedAt).toEqual(expect.any(Number));

    const repeat = await h.api('post', `/store/retail/${orderId}/ship`, superToken, {
      company: '顺丰速运',
      trackingNo: 'SF1'
    });
    expect(repeat.status).toBe(409);

    const shippedList = await h.api('get', '/store/retail/shipments?status=shipped', superToken);
    expect(shippedList.body.orders.map((x: { id: string }) => x.id)).toContain(orderId);
    const awaitingAfter = await h.api('get', '/store/retail/shipments?status=awaiting', superToken);
    expect(awaitingAfter.body.orders.map((x: { id: string }) => x.id)).not.toContain(orderId);

    // 快递单不能按到店提货核销。
    const deliver = await h.api('post', `/store/retail/${orderId}/deliver`, managerToken, {
      storeId: 'sh',
      code: '0000'
    });
    expect(deliver.status).toBe(400);
    expect(deliver.body.message).toContain('快递订单请使用发货操作');

    const queue = await h.api('get', '/store/queue?storeId=sh', managerToken);
    expect(queue.body.retail.map((x: { id: string }) => x.id)).not.toContain(orderId);

    // 对照：到店自提的零售单仍按 4 位提货码进队列。
    const pickup = await h.api('post', '/customer/orders', customerB.token, {
      business: 'retail',
      type: 'retail',
      items: [{ productId: 'bottle', qty: 1 }]
    });
    expect(pickup.status).toBe(201);
    expect(pickup.body.order.pickupCode).toEqual(expect.any(String));
    const queueAfter = await h.api('get', '/store/queue?storeId=sh', managerToken);
    expect(queueAfter.body.retail.map((x: { id: string }) => x.id)).toContain(
      pickup.body.order.id
    );

    const customerView = await h.api('get', `/customer/orders/${orderId}`, customerB.token);
    expect(customerView.status).toBe(200);
    expect(customerView.body.order.fulfillment).toBe('ship');
    expect(customerView.body.order.shippingCompany).toBe('顺丰速运');
    expect(customerView.body.order.shippingNo).toBe('SF123456');
  });

  it('顾客确认收货：仅本人、仅已发货，重复确认幂等', async () => {
    await setPolicy(800, 0);
    await setShipStock('retail-0', 20);
    const placed = await placeShip(customerA.token);
    expect(placed.status).toBe(201);
    const orderId = placed.body.order.id as string;

    const early = await h.api('post', `/customer/orders/${orderId}/confirm-receipt`, customerA.token);
    expect(early.status).toBe(409);
    expect(early.body.message).toContain('尚未发货');

    const shipRes = await h.api('post', `/store/retail/${orderId}/ship`, superToken, {
      company: '中通快递',
      trackingNo: 'ZT123'
    });
    expect(shipRes.status).toBe(201);

    const stranger = await h.api('post', `/customer/orders/${orderId}/confirm-receipt`, customerB.token);
    expect(stranger.status).toBe(404);

    const confirmed = await h.api('post', `/customer/orders/${orderId}/confirm-receipt`, customerA.token);
    expect(confirmed.status).toBe(201);
    expect(confirmed.body.order.status).toBe('delivered');
    expect(confirmed.body.order.deliveredAt).toEqual(expect.any(Number));

    const repeat = await h.api('post', `/customer/orders/${orderId}/confirm-receipt`, customerA.token);
    expect(repeat.status).toBe(201);
    expect(repeat.body.order.status).toBe('delivered');

    const pickup = await h.api('post', '/customer/orders', customerA.token, {
      business: 'retail',
      type: 'retail',
      items: [{ productId: 'bottle', qty: 1 }]
    });
    const pickupEarly = await h.api(
      'post',
      `/customer/orders/${pickup.body.order.id}/confirm-receipt`,
      customerA.token
    );
    expect(pickupEarly.status).toBe(400);
    expect(pickupEarly.body.message).toContain('到店提货');
  });

  it('退款运费口径：未发货整单退含运费并回补，已发货只退商品不回补', async () => {
    await setPolicy(800, 0);

    // A 未发货整单退：1200 商品 + 800 运费，品牌仓回补 1 件。
    await setShipStock('retail-0', 10);
    const a = (await placeShip(customerA.token)).body.order as OrderView;
    expect(await brandStock()).toBe(9);
    const aRefund = await h.api('post', `/store/orders/${a.id}/refund`, superToken, {});
    expect(aRefund.status).toBe(201);
    expect(aRefund.body.mode).toBe('refunded');
    expect(aRefund.body.refundedCents).toBe(2000);
    expect(aRefund.body.order.status).toBe('refunded');
    expect(await brandStock()).toBe(10);

    // B 未发货部分退：不含运费，只回补所退件数；最后一件退完再退运费。
    const b = (
      await placeShip(customerA.token, { items: [{ productId: 'retail-0', qty: 2 }] })
    ).body.order as OrderView;
    expect(await brandStock()).toBe(8);
    const bFirst = await h.api('post', `/store/orders/${b.id}/refund`, superToken, {
      items: [{ itemId: b.items[0].id, qty: 1 }]
    });
    expect(bFirst.status).toBe(201);
    expect(bFirst.body.refundedCents).toBe(1200);
    expect(bFirst.body.order.status).toBe('awaiting');
    expect(await brandStock()).toBe(9);
    const bSecond = await h.api('post', `/store/orders/${b.id}/refund`, superToken, {
      items: [{ itemId: b.items[0].id, qty: 1 }]
    });
    expect(bSecond.status).toBe(201);
    expect(bSecond.body.refundedCents).toBe(2000);
    expect(bSecond.body.order.refundedCents).toBe(3200);
    expect(bSecond.body.order.status).toBe('refunded');
    expect(await brandStock()).toBe(10);

    // C 已发货整单退：只退商品 1200，运费不退，库存不回补。
    const c = (await placeShip(customerA.token)).body.order as OrderView;
    expect(await brandStock()).toBe(9);
    await h.api('post', `/store/retail/${c.id}/ship`, superToken, {
      company: '顺丰速运',
      trackingNo: 'SF-C'
    });
    const cRefund = await h.api('post', `/store/orders/${c.id}/refund`, superToken, {});
    expect(cRefund.status).toBe(201);
    expect(cRefund.body.refundedCents).toBe(1200);
    expect(cRefund.body.order.status).toBe('refunded');
    expect(await brandStock()).toBe(9);

    // D 已发货部分退：正常退商品，订单保持已发货。
    const d = (
      await placeShip(customerA.token, { items: [{ productId: 'retail-0', qty: 2 }] })
    ).body.order as OrderView;
    expect(await brandStock()).toBe(7);
    await h.api('post', `/store/retail/${d.id}/ship`, superToken, {
      company: '顺丰速运',
      trackingNo: 'SF-D'
    });
    const dRefund = await h.api('post', `/store/orders/${d.id}/refund`, superToken, {
      items: [{ itemId: d.items[0].id, qty: 1 }]
    });
    expect(dRefund.status).toBe(201);
    expect(dRefund.body.refundedCents).toBe(1200);
    expect(dRefund.body.order.status).toBe('shipped');
    expect(await brandStock()).toBe(7);
  });
});