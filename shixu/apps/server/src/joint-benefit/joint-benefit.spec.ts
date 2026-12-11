import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException
} from '@nestjs/common';
import {
  JointBenefitHookController,
  signJointBenefitHook
} from './joint-benefit-hook.controller';
import { JointBenefitService } from './joint-benefit.service';

const PATH = '/api/hooks/joint-benefit';
const SECRET = 'test-joint-secret-16chars';

const configure = () => {
  process.env.JOINT_BENEFIT_KEY_ID = 'ql-test';
  process.env.JOINT_BENEFIT_SECRET = SECRET;
  process.env.JOINT_BENEFIT_COUPON_ID = 'CP-joint-tea';
};

const pushBody = (override: Record<string, unknown> = {}) =>
  JSON.stringify({
    orderNo: 'J20261210001',
    phone: '13800138000',
    unionId: 'union-1',
    kind: 'TEAHOUR_FREE_DRINK',
    expiresAt: '2027-06-10T00:00:00.000Z',
    ...override
  });

const request = (
  options: { path?: string; body?: string; signature?: string; timestamp?: string } = {}
) => {
  const body = options.body ?? pushBody();
  const timestamp = options.timestamp ?? String(Math.floor(Date.now() / 1000));
  const nonce = 'nonce-1';
  return {
    headers: {
      'x-fy-key': 'ql-test',
      'x-fy-timestamp': timestamp,
      'x-fy-nonce': nonce,
      'x-fy-signature':
        options.signature ??
        signJointBenefitHook(SECRET, timestamp, nonce, options.path ?? PATH, body)
    },
    rawBody: body,
    originalUrl: options.path ?? PATH
  } as never;
};

describe('联合权益推送接收（时叙）', () => {
  const original = { ...process.env };
  let service: { receive: jest.Mock; revoke: jest.Mock };
  let controller: JointBenefitHookController;

  beforeEach(() => {
    configure();
    service = {
      receive: jest.fn().mockResolvedValue({ replayed: false, status: 'PENDING' }),
      revoke: jest
        .fn()
        .mockResolvedValue({ status: 'VOID', revokedVoucher: false, replayed: false })
    };
    controller = new JointBenefitHookController(service as never);
  });

  afterAll(() => {
    process.env = original;
  });

  it('签名正确时接收推送并返回状态', async () => {
    await expect(controller.receive(request(), JSON.parse(pushBody()))).resolves.toEqual({
      ok: true,
      replayed: false,
      status: 'PENDING'
    });
    expect(service.receive).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNo: 'J20261210001',
        phone: '13800138000',
        unionId: 'union-1',
        kind: 'TEAHOUR_FREE_DRINK'
      })
    );
  });

  it('签名错误、密钥不匹配、时间戳超窗、路径不符都拒绝', async () => {
    await expect(
      controller.receive(request({ signature: 'deadbeef' }), JSON.parse(pushBody()))
    ).rejects.toBeInstanceOf(UnauthorizedException);
    const stale = String(Math.floor(Date.now() / 1000) - 600);
    const body = pushBody();
    await expect(
      controller.receive(
        request({
          body,
          timestamp: stale,
          signature: signJointBenefitHook(SECRET, stale, 'nonce-1', PATH, body)
        }),
        JSON.parse(body)
      )
    ).rejects.toBeInstanceOf(UnauthorizedException);
    const mismatched = request();
    (mismatched as { headers: Record<string, string> }).headers['x-fy-key'] = 'zc-test';
    await expect(
      controller.receive(mismatched, JSON.parse(pushBody()))
    ).rejects.toBeInstanceOf(UnauthorizedException);
    const otherPath = '/api/other';
    const timestamp = String(Math.floor(Date.now() / 1000));
    await expect(
      controller.receive(
        request({
          body,
          timestamp,
          signature: signJointBenefitHook(SECRET, timestamp, 'nonce-1', otherPath, body)
        }),
        JSON.parse(body)
      )
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('未配置密钥时拒收', async () => {
    delete process.env.JOINT_BENEFIT_KEY_ID;
    delete process.env.JOINT_BENEFIT_SECRET;
    await expect(
      controller.receive(request(), JSON.parse(pushBody()))
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('推送内容不合法时返回 400', async () => {
    const cases = [
      pushBody({ orderNo: '' }),
      pushBody({ phone: '123' }),
      pushBody({ kind: 'PRESENCE_FREE_CLASS' }),
      pushBody({ expiresAt: 'not-a-date' }),
      pushBody({ unionId: '有中文' })
    ];
    for (const body of cases) {
      await expect(
        controller.receive(request({ body }), JSON.parse(body))
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(service.receive).not.toHaveBeenCalled();
  });

  it('撤销按订单号处理', async () => {
    const body = JSON.stringify({ orderNo: 'J20261210001' });
    await expect(controller.revoke(request({ body }), JSON.parse(body))).resolves.toEqual({
      ok: true,
      status: 'VOID',
      revokedVoucher: false,
      replayed: false
    });
    expect(service.revoke).toHaveBeenCalledWith('J20261210001');
  });
});

describe('联合权益领取与撤销（时叙服务）', () => {
  const original = { ...process.env };

  const build = () => {
    const claims = {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const coupons = {
      findUnique: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const prisma = {
      jointBenefitClaim: claims,
      customerCoupon: coupons,
      $transaction: jest.fn(async (fn: (tx: unknown) => unknown) =>
        fn({ jointBenefitClaim: claims, customerCoupon: coupons })
      )
    };
    const couponsService = {
      issueJointBenefit: jest.fn().mockResolvedValue({
        batchId: 'CB-1',
        replayed: false,
        recordId: 'CC-1'
      })
    };
    const service = new JointBenefitService(prisma as never, couponsService as never);
    return { service, claims, coupons, couponsService };
  };

  const row = (override: Record<string, unknown> = {}) => ({
    id: 'c-1',
    jointOrderNo: 'J20261210001',
    status: 'PENDING',
    couponRecordId: null,
    unionId: 'union-1',
    phone: '13800138000',
    expiresAt: new Date('2027-06-10T00:00:00.000Z'),
    ...override
  });

  beforeEach(() => {
    configure();
  });

  afterAll(() => {
    process.env = original;
  });

  it('接收：新订单落库 PENDING，重复投递回放状态', async () => {
    const { service, claims } = build();
    claims.create.mockResolvedValue({ status: 'PENDING' });
    await expect(
      service.receive({
        orderNo: 'J20261210001',
        phone: '13800138000',
        unionId: 'union-1',
        kind: 'TEAHOUR_FREE_DRINK',
        expiresAt: new Date()
      })
    ).resolves.toEqual({ replayed: false, status: 'PENDING' });

    claims.findUnique.mockResolvedValue({ status: 'CLAIMED' });
    await expect(
      service.receive({
        orderNo: 'J20261210001',
        phone: '13800138000',
        kind: 'TEAHOUR_FREE_DRINK',
        expiresAt: new Date()
      })
    ).resolves.toEqual({ replayed: true, status: 'CLAIMED' });
  });

  it('接收：并发唯一键冲突时按重放处理', async () => {
    const { service, claims } = build();
    claims.create.mockRejectedValue({ code: 'P2002' });
    claims.findUnique.mockResolvedValue({ status: 'PENDING' });
    await expect(
      service.receive({
        orderNo: 'J20261210001',
        phone: '13800138000',
        kind: 'TEAHOUR_FREE_DRINK',
        expiresAt: new Date()
      })
    ).resolves.toEqual({ replayed: true, status: 'PENDING' });
  });

  it('领取：unionId 命中时不再按手机号兜底，发券并按权益有效期截断', async () => {
    const { service, claims, coupons, couponsService } = build();
    claims.findMany.mockResolvedValue([row()]);
    const claimed = await service.claimPending({
      id: 'C-1',
      name: '顾客',
      phone: '13800138000',
      unionId: 'union-1'
    });
    expect(claimed).toBe(1);
    expect(claims.findMany).toHaveBeenCalledTimes(1);
    expect(claims.findMany.mock.calls[0][0].where.unionId).toBe('union-1');
    expect(couponsService.issueJointBenefit).toHaveBeenCalledWith({
      templateId: 'CP-joint-tea',
      customer: expect.objectContaining({ id: 'C-1', phone: '13800138000' }),
      orderNo: 'J20261210001',
      note: expect.stringContaining('J20261210001')
    });
    expect(coupons.updateMany).toHaveBeenCalledWith({
      where: { id: 'CC-1', validTo: { gt: new Date('2027-06-10T00:00:00.000Z') } },
      data: { validTo: new Date('2027-06-10T00:00:00.000Z') }
    });
    expect(claims.updateMany).toHaveBeenCalledWith({
      where: { id: 'c-1', status: 'PENDING' },
      data: expect.objectContaining({
        status: 'CLAIMED',
        customerId: 'C-1',
        couponRecordId: 'CC-1'
      })
    });
  });

  it('领取：unionId 未命中时按手机号兜底', async () => {
    const { service, claims } = build();
    claims.findMany.mockResolvedValue([]);
    await service.claimPending({ id: 'C-1', name: '顾客', phone: '13800138000', unionId: 'union-x' });
    expect(claims.findMany).toHaveBeenCalledTimes(2);
    expect(claims.findMany.mock.calls[1][0].where.phone).toBe('13800138000');
  });

  it('领取：券模板未配置时保持待领取，不标记已领取', async () => {
    const { service, claims, couponsService } = build();
    process.env.JOINT_BENEFIT_COUPON_ID = '';
    claims.findMany.mockResolvedValue([row()]);
    await expect(
      service.claimPending({ id: 'C-1', name: '顾客', phone: '13800138000' })
    ).resolves.toBe(0);
    expect(couponsService.issueJointBenefit).not.toHaveBeenCalled();
    expect(claims.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'CLAIMED' }) })
    );
  });

  it('领取：并发下条件更新落空时不计入本次领取', async () => {
    const { service, claims } = build();
    claims.findMany.mockResolvedValue([row()]);
    claims.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.claimPending({ id: 'C-1', name: '顾客', phone: '13800138000' })
    ).resolves.toBe(0);
  });

  it('领取：单条失败不影响其余记录', async () => {
    const { service, claims, couponsService } = build();
    claims.findMany.mockResolvedValue([
      row(),
      row({ id: 'c-2', jointOrderNo: 'J20261210002' })
    ]);
    couponsService.issueJointBenefit
      .mockRejectedValueOnce(new Error('coupon inactive'))
      .mockResolvedValueOnce({ batchId: 'CB-2', replayed: false, recordId: 'CC-2' });
    await expect(
      service.claimPending({ id: 'C-1', name: '顾客', phone: '13800138000' })
    ).resolves.toBe(1);
  });

  it('撤销：记录不存在返回 404', async () => {
    const { service, claims } = build();
    claims.findUnique.mockResolvedValue(null);
    await expect(service.revoke('J404')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('撤销：待领取直接作废', async () => {
    const { service, claims } = build();
    claims.findUnique.mockResolvedValue(row());
    await expect(service.revoke('J20261210001')).resolves.toEqual({
      status: 'VOID',
      revokedVoucher: false,
      replayed: false
    });
    expect(claims.updateMany).toHaveBeenCalledWith({
      where: { id: 'c-1', status: 'PENDING' },
      data: { status: 'VOID' }
    });
  });

  it('撤销：券已使用或锁单中拒绝并提示不能退款', async () => {
    const { service, claims, coupons } = build();
    claims.findUnique.mockResolvedValue(row({ status: 'CLAIMED', couponRecordId: 'CC-1' }));
    coupons.findUnique.mockResolvedValue({ id: 'CC-1', status: 'used', usedAt: new Date() });
    await expect(service.revoke('J20261210001')).rejects.toMatchObject({
      statusCode: 409
    });
    coupons.findUnique.mockResolvedValue({ id: 'CC-1', status: 'reserved', usedAt: null });
    await expect(service.revoke('J20261210001')).rejects.toMatchObject({
      statusCode: 409
    });
  });

  it('撤销：未使用券撤券并作废记录，重复撤销回放', async () => {
    const { service, claims, coupons } = build();
    claims.findUnique.mockResolvedValue(row({ status: 'CLAIMED', couponRecordId: 'CC-1' }));
    coupons.findUnique.mockResolvedValue({ id: 'CC-1', status: 'available', usedAt: null });
    await expect(service.revoke('J20261210001')).resolves.toEqual({
      status: 'VOID',
      revokedVoucher: true,
      replayed: false
    });
    expect(coupons.updateMany).toHaveBeenCalledWith({
      where: { id: 'CC-1', status: 'available' },
      data: expect.objectContaining({ status: 'revoked' })
    });
    expect(claims.updateMany).toHaveBeenCalledWith({
      where: { id: 'c-1', status: 'CLAIMED' },
      data: { status: 'VOID' }
    });

    claims.findUnique.mockResolvedValue(row({ status: 'VOID', couponRecordId: 'CC-1' }));
    await expect(service.revoke('J20261210001')).resolves.toMatchObject({ replayed: true });
  });

  it('撤销：查询后、作废前被核销时按冲突返回', async () => {
    const { service, claims, coupons } = build();
    claims.findUnique.mockResolvedValue(row({ status: 'CLAIMED', couponRecordId: 'CC-1' }));
    coupons.findUnique
      .mockResolvedValueOnce({ id: 'CC-1', status: 'available', usedAt: null })
      .mockResolvedValueOnce({ id: 'CC-1', status: 'used', usedAt: new Date() });
    coupons.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.revoke('J20261210001')).rejects.toMatchObject({ statusCode: 409 });
  });
});