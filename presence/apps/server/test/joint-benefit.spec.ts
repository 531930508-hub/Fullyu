import { BadRequestException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common'
import {
  JointBenefitHookController,
  signJointBenefitHook,
} from '../src/modules/joint-benefit/joint-benefit-hook.controller'
import { JointBenefitService } from '../src/modules/joint-benefit/joint-benefit.service'
import { BusinessException } from '../src/common/exceptions/business.exception'

const PATH = '/api/v1/hooks/joint-benefit'
const SECRET = 'test-joint-secret-16chars'

const configure = () => {
  process.env.JOINT_BENEFIT_KEY_ID = 'ql-test'
  process.env.JOINT_BENEFIT_SECRET = SECRET
}

const pushBody = (override: Record<string, unknown> = {}) =>
  JSON.stringify({
    orderNo: 'J20261210001',
    phone: '13800138000',
    unionId: 'union-1',
    kind: 'PRESENCE_FREE_CLASS',
    expiresAt: '2027-06-10T00:00:00.000Z',
    applicableAll: true,
    applicableCourseIds: [],
    ...override,
  })

const request = (
  options: { path?: string; body?: string; signature?: string; timestamp?: string } = {},
) => {
  const body = options.body ?? pushBody()
  const timestamp = options.timestamp ?? String(Math.floor(Date.now() / 1000))
  const nonce = 'nonce-1'
  return {
    headers: {
      'x-fy-key': 'ql-test',
      'x-fy-timestamp': timestamp,
      'x-fy-nonce': nonce,
      'x-fy-signature':
        options.signature ??
        signJointBenefitHook(SECRET, timestamp, nonce, options.path ?? PATH, body),
    },
    rawBody: Buffer.from(body, 'utf8'),
    originalUrl: options.path ?? PATH,
  } as never
}

describe('联合权益推送接收（在场）', () => {
  const original = { ...process.env }
  let service: { receive: jest.Mock; revoke: jest.Mock }
  let controller: JointBenefitHookController

  beforeEach(() => {
    configure()
    service = {
      receive: jest.fn().mockResolvedValue({ replayed: false, status: 'PENDING' }),
      revoke: jest.fn().mockResolvedValue({ status: 'VOID', revokedVoucher: false, replayed: false }),
    }
    controller = new JointBenefitHookController(service as never)
  })

  afterAll(() => {
    process.env = original
  })

  it('签名正确时接收推送并返回状态', async () => {
    await expect(controller.receive(request(), JSON.parse(pushBody()))).resolves.toEqual({
      ok: true,
      replayed: false,
      status: 'PENDING',
    })
    expect(service.receive).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNo: 'J20261210001',
        phone: '13800138000',
        unionId: 'union-1',
        kind: 'PRESENCE_FREE_CLASS',
        applicableAll: true,
      }),
    )
  })

  it('签名错误、密钥不匹配、时间戳超窗、路径不符都拒绝', async () => {
    await expect(
      controller.receive(request({ signature: 'deadbeef' }), JSON.parse(pushBody())),
    ).rejects.toBeInstanceOf(UnauthorizedException)
    const stale = String(Math.floor(Date.now() / 1000) - 600)
    const body = pushBody()
    await expect(
      controller.receive(
        request({
          body,
          timestamp: stale,
          signature: signJointBenefitHook(SECRET, stale, 'nonce-1', PATH, body),
        }),
        JSON.parse(body),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException)
    const mismatched = request()
    ;(mismatched as { headers: Record<string, string> }).headers['x-fy-key'] = 'zc-test'
    await expect(
      controller.receive(mismatched, JSON.parse(pushBody())),
    ).rejects.toBeInstanceOf(UnauthorizedException)
    const otherPath = '/api/v1/other'
    const timestamp = String(Math.floor(Date.now() / 1000))
    await expect(
      controller.receive(
        request({
          body,
          timestamp,
          signature: signJointBenefitHook(SECRET, timestamp, 'nonce-1', otherPath, body),
        }),
        JSON.parse(body),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException)
  })

  it('未配置密钥时拒收', async () => {
    delete process.env.JOINT_BENEFIT_KEY_ID
    delete process.env.JOINT_BENEFIT_SECRET
    await expect(
      controller.receive(request(), JSON.parse(pushBody())),
    ).rejects.toBeInstanceOf(ServiceUnavailableException)
  })

  it('推送内容不合法时返回 400', async () => {
    const cases = [
      pushBody({ orderNo: '' }),
      pushBody({ phone: '123' }),
      pushBody({ kind: 'OTHER' }),
      pushBody({ expiresAt: 'not-a-date' }),
      pushBody({ applicableCourseIds: 'c1' }),
    ]
    for (const body of cases) {
      await expect(
        controller.receive(request({ body }), JSON.parse(body)),
      ).rejects.toBeInstanceOf(BadRequestException)
    }
    expect(service.receive).not.toHaveBeenCalled()
  })

  it('撤销按订单号处理', async () => {
    const body = JSON.stringify({ orderNo: 'J20261210001' })
    await expect(controller.revoke(request({ body }), JSON.parse(body))).resolves.toEqual({
      ok: true,
      status: 'VOID',
      revokedVoucher: false,
      replayed: false,
    })
    expect(service.revoke).toHaveBeenCalledWith('J20261210001')
  })
})

describe('联合权益领取与撤销（服务）', () => {
  type ClaimRow = {
    id: string
    jointOrderNo: string
    status: string
    voucherId?: string | null
    applicableAll: boolean
    applicableCourseIds: string[]
    expiresAt: Date
  }

  const build = () => {
    const claims = {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    }
    const vouchers = {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'v-1' }),
      update: jest.fn(),
    }
    const prisma = {
      jointBenefitClaim: claims,
      voucher: vouchers,
      $transaction: jest.fn(async (fn: (tx: unknown) => unknown) =>
        fn({ jointBenefitClaim: claims, voucher: vouchers }),
      ),
    }
    const redis = {
      withLock: jest.fn(async (_key: string, fn: () => Promise<unknown>) => fn()),
    }
    const service = new JointBenefitService(prisma as never, redis as never)
    return { service, claims, vouchers, prisma, redis }
  }

  const row = (override: Partial<ClaimRow> = {}): ClaimRow => ({
    id: 'c-1',
    jointOrderNo: 'J20261210001',
    status: 'PENDING',
    voucherId: null,
    applicableAll: true,
    applicableCourseIds: [],
    expiresAt: new Date('2027-06-10T00:00:00.000Z'),
    ...override,
  })

  it('接收：新订单落库 PENDING，重复投递回放状态', async () => {
    const { service, claims } = build()
    claims.create.mockResolvedValue({ status: 'PENDING' })
    await expect(
      service.receive({
        orderNo: 'J20261210001',
        phone: '13800138000',
        unionId: 'union-1',
        kind: 'PRESENCE_FREE_CLASS',
        expiresAt: new Date(),
        applicableAll: true,
        applicableCourseIds: [],
      }),
    ).resolves.toEqual({ replayed: false, status: 'PENDING' })

    claims.findUnique.mockResolvedValue({ status: 'CLAIMED' })
    await expect(
      service.receive({
        orderNo: 'J20261210001',
        phone: '13800138000',
        kind: 'PRESENCE_FREE_CLASS',
        expiresAt: new Date(),
        applicableAll: true,
        applicableCourseIds: [],
      }),
    ).resolves.toEqual({ replayed: true, status: 'CLAIMED' })
  })

  it('接收：并发唯一键冲突时按重放处理', async () => {
    const { service, claims } = build()
    claims.create.mockRejectedValue({ code: 'P2002' })
    claims.findUnique.mockResolvedValue({ status: 'PENDING' })
    await expect(
      service.receive({
        orderNo: 'J20261210001',
        phone: '13800138000',
        kind: 'PRESENCE_FREE_CLASS',
        expiresAt: new Date(),
        applicableAll: true,
        applicableCourseIds: [],
      }),
    ).resolves.toEqual({ replayed: true, status: 'PENDING' })
  })

  it('领取：unionId 命中时不再按手机号兜底', async () => {
    const { service, claims, vouchers, redis } = build()
    claims.findMany.mockResolvedValue([row()])
    vouchers.findFirst.mockResolvedValue(null)
    const claimed = await service.claimPending({ id: 'u-1', phone: '13800138000', unionId: 'union-1' })
    expect(claimed).toBe(1)
    expect(claims.findMany).toHaveBeenCalledTimes(1)
    expect(claims.findMany.mock.calls[0][0].where.unionId).toBe('union-1')
    expect(redis.withLock).toHaveBeenCalledWith(
      'joint-benefit-claim:u-1',
      expect.any(Function),
      expect.objectContaining({ ttlSeconds: 10 }),
    )
    expect(vouchers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u-1',
          mode: 'REDUCE_BY',
          targetPrice: null,
          amount: 299,
          source: '联合权益 · J20261210001',
        }),
      }),
    )
    expect(claims.updateMany).toHaveBeenCalledWith({
      where: { id: 'c-1', status: 'PENDING' },
      data: expect.objectContaining({ status: 'CLAIMED', userId: 'u-1', voucherId: 'v-1' }),
    })
  })

  it('领取：无 unionId 或未命中时按手机号兜底', async () => {
    const { service, claims } = build()
    claims.findMany.mockResolvedValue([])
    await service.claimPending({ id: 'u-1', phone: '13800138000', unionId: 'union-1' })
    expect(claims.findMany).toHaveBeenCalledTimes(2)
    expect(claims.findMany.mock.calls[1][0].where.phone).toBe('13800138000')
  })

  it('领取：已有同来源券时只补回写，不重复发券', async () => {
    const { service, claims, vouchers } = build()
    claims.findMany.mockResolvedValue([row()])
    vouchers.findFirst.mockResolvedValue({ id: 'v-existing' })
    const claimed = await service.claimPending({ id: 'u-1', phone: '13800138000' })
    expect(claimed).toBe(0)
    expect(vouchers.create).not.toHaveBeenCalled()
    expect(claims.updateMany).toHaveBeenCalledWith({
      where: { id: 'c-1', status: 'PENDING' },
      data: expect.objectContaining({ status: 'CLAIMED', voucherId: 'v-existing' }),
    })
  })

  it('领取：并发导致条件更新落空时回滚本次发券', async () => {
    const { service, claims } = build()
    claims.findMany.mockResolvedValue([row()])
    claims.updateMany.mockResolvedValue({ count: 0 })
    await expect(service.claimPending({ id: 'u-1', phone: '13800138000' })).resolves.toBe(0)
  })

  it('领取：单条失败不影响其余记录', async () => {
    const { service, claims } = build()
    claims.findMany.mockResolvedValue([row(), row({ id: 'c-2', jointOrderNo: 'J20261210002' })])
    claims.updateMany
      .mockRejectedValueOnce(new Error('lock timeout'))
      .mockResolvedValue({ count: 1 })
    await expect(service.claimPending({ id: 'u-1', phone: '13800138000' })).resolves.toBe(1)
  })

  it('撤销：记录不存在返回业务错误', async () => {
    const { service, claims } = build()
    claims.findUnique.mockResolvedValue(null)
    await expect(service.revoke('J404')).rejects.toMatchObject({ bizCode: 4091 })
  })

  it('撤销：待领取直接作废', async () => {
    const { service, claims } = build()
    claims.findUnique.mockResolvedValue({ id: 'c-1', status: 'PENDING', voucherId: null })
    await expect(service.revoke('J20261210001')).resolves.toEqual({
      status: 'VOID',
      revokedVoucher: false,
      replayed: false,
    })
    expect(claims.updateMany).toHaveBeenCalledWith({
      where: { id: 'c-1', status: 'PENDING' },
      data: { status: 'VOID' },
    })
  })

  it('撤销：券已核销时拒绝撤销并提示不能退款', async () => {
    const { service, claims, vouchers } = build()
    claims.findUnique.mockResolvedValue({ id: 'c-1', status: 'CLAIMED', voucherId: 'v-1' })
    vouchers.findUnique.mockResolvedValue({ id: 'v-1', status: 'USED', usedAt: new Date() })
    await expect(service.revoke('J20261210001')).rejects.toMatchObject({ bizCode: 4092 })
  })

  it('撤销：未使用券撤券并作废记录，重复撤销回放', async () => {
    const { service, claims, vouchers } = build()
    claims.findUnique.mockResolvedValue({ id: 'c-1', status: 'CLAIMED', voucherId: 'v-1' })
    vouchers.findUnique.mockResolvedValue({ id: 'v-1', status: 'UNUSED', usedAt: null })
    await expect(service.revoke('J20261210001')).resolves.toEqual({
      status: 'VOID',
      revokedVoucher: true,
      replayed: false,
    })
    expect(vouchers.update).toHaveBeenCalledWith({
      where: { id: 'v-1' },
      data: { status: 'REVOKED' },
    })

    claims.findUnique.mockResolvedValue({ id: 'c-1', status: 'VOID', voucherId: 'v-1' })
    await expect(service.revoke('J20261210001')).resolves.toMatchObject({ replayed: true })
  })

  it('撤销：业务异常可被 BusinessException 捕获', async () => {
    const { service, claims } = build()
    claims.findUnique.mockResolvedValue(null)
    await expect(service.revoke('J404')).rejects.toBeInstanceOf(BusinessException)
  })
})