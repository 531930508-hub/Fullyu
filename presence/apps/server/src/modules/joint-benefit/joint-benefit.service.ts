import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../../common/prisma.service'
import { RedisService } from '../../common/redis.service'
import { BusinessException } from '../../common/exceptions/business.exception'

export const JOINT_BENEFIT_KIND_PRESENCE = 'PRESENCE_FREE_CLASS'
export const jointBenefitVoucherSource = (orderNo: string) => `联合权益 · ${orderNo}`

export interface JointBenefitPushInput {
  orderNo: string
  phone: string
  unionId?: string | null
  kind: string
  expiresAt: Date
  applicableAll: boolean
  applicableCourseIds: string[]
}

export interface JointBenefitPushResult {
  replayed: boolean
  status: string
}

export interface JointBenefitClaimUser {
  id: string
  phone: string
  unionId?: string | null
}

/** 同一用户并发登录时，条件更新失败的一方回滚本次发券，不算错误。 */
class ClaimRaceError extends Error {}

@Injectable()
export class JointBenefitService {
  private readonly logger = new Logger(JointBenefitService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** 接收轻疗推送：按联合订单号幂等，重复投递只回放状态。 */
  async receive(input: JointBenefitPushInput): Promise<JointBenefitPushResult> {
    const existing = await this.prisma.jointBenefitClaim.findUnique({
      where: { jointOrderNo: input.orderNo },
      select: { status: true },
    })
    if (existing) return { replayed: true, status: existing.status }

    try {
      const row = await this.prisma.jointBenefitClaim.create({
        data: {
          jointOrderNo: input.orderNo,
          phone: input.phone,
          unionId: input.unionId || null,
          kind: input.kind,
          applicableAll: input.applicableAll,
          applicableCourseIds: input.applicableCourseIds,
          expiresAt: input.expiresAt,
          status: 'PENDING',
        },
        select: { status: true },
      })
      return { replayed: false, status: row.status }
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        const row = await this.prisma.jointBenefitClaim.findUnique({
          where: { jointOrderNo: input.orderNo },
          select: { status: true },
        })
        if (row) return { replayed: true, status: row.status }
      }
      throw error
    }
  }

  /**
   * 登录后自动领取：unionId 优先、手机号兜底；逐条发券。
   * 单条失败不影响其余与登录本身，返回本次新领取的张数。
   */
  async claimPending(user: JointBenefitClaimUser): Promise<number> {
    const rows = await this.findPending(user)
    let claimed = 0
    for (const row of rows) {
      try {
        const done = await this.redis.withLock(
          `joint-benefit-claim:${user.id}`,
          () => this.claimOne(user, row),
          { ttlSeconds: 10, retries: 5, retryDelayMs: 80 },
        )
        if (done) claimed += 1
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        this.logger.warn(`联合权益领取失败 ${row.jointOrderNo} / ${user.id}：${message}`)
      }
    }
    return claimed
  }

  /**
   * 退款撤销：待领取直接作废；已发券且未使用则撤券。
   * 券已核销时返回冲突，由收银方据此拒绝退款。
   */
  async revoke(orderNo: string): Promise<{ status: string; revokedVoucher: boolean; replayed: boolean }> {
    const row = await this.prisma.jointBenefitClaim.findUnique({
      where: { jointOrderNo: orderNo },
      select: { id: true, status: true, voucherId: true },
    })
    if (!row) throw new BusinessException('联合权益记录不存在', 4091)

    if (row.status === 'VOID') {
      return { status: 'VOID', revokedVoucher: false, replayed: true }
    }
    if (row.status === 'PENDING' || !row.voucherId) {
      await this.prisma.jointBenefitClaim.updateMany({
        where: { id: row.id, status: 'PENDING' },
        data: { status: 'VOID' },
      })
      return { status: 'VOID', revokedVoucher: false, replayed: false }
    }

    const voucher = await this.prisma.voucher.findUnique({
      where: { id: row.voucherId },
      select: { id: true, status: true, usedAt: true },
    })
    if (voucher?.status === 'USED' || voucher?.usedAt) {
      throw new BusinessException('该用户的 299 元课程抵用券已核销，不能整单退款', 4092)
    }

    await this.prisma.$transaction(async (tx) => {
      if (voucher && voucher.status === 'UNUSED') {
        await tx.voucher.update({
          where: { id: voucher.id },
          data: { status: 'REVOKED' },
        })
      }
      await tx.jointBenefitClaim.updateMany({
        where: { id: row.id, status: 'CLAIMED' },
        data: { status: 'VOID' },
      })
    })
    return { status: 'VOID', revokedVoucher: Boolean(voucher && voucher.status === 'UNUSED'), replayed: false }
  }

  private async findPending(user: JointBenefitClaimUser) {
    const now = new Date()
    if (user.unionId) {
      const byUnion = await this.prisma.jointBenefitClaim.findMany({
        where: { status: 'PENDING', expiresAt: { gt: now }, unionId: user.unionId },
        orderBy: { createdAt: 'asc' },
      })
      // unionId 命中时不再按手机号兜底，避免把同一手机号下另一微信身份的权益跨界领取
      if (byUnion.length) return byUnion
    }
    return this.prisma.jointBenefitClaim.findMany({
      where: { status: 'PENDING', expiresAt: { gt: now }, phone: user.phone },
      orderBy: { createdAt: 'asc' },
    })
  }

  private async claimOne(
    user: JointBenefitClaimUser,
    row: {
      id: string
      jointOrderNo: string
      applicableAll: boolean
      applicableCourseIds: unknown
      expiresAt: Date
    },
  ): Promise<boolean> {
    const source = jointBenefitVoucherSource(row.jointOrderNo)
    const existing = await this.prisma.voucher.findFirst({
      where: { userId: user.id, source },
      select: { id: true },
    })
    if (existing) {
      // 上次发券成功但状态回写失败：补回写，避免重复发券
      await this.prisma.jointBenefitClaim.updateMany({
        where: { id: row.id, status: 'PENDING' },
        data: { status: 'CLAIMED', userId: user.id, voucherId: existing.id, claimedAt: new Date() },
      })
      return false
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const voucher = await tx.voucher.create({
          data: {
            userId: user.id,
            // 299 元课程抵用券：课程价不足 299 按实价全抵，超出部分补差价
            mode: 'REDUCE_BY',
            amount: 299,
            targetPrice: null,
            applicableCourseIds: (row.applicableCourseIds as string[]) ?? [],
            applicableAll: row.applicableAll,
            expiresAt: row.expiresAt,
            status: 'UNUSED',
            source,
          },
          select: { id: true },
        })
        const updated = await tx.jointBenefitClaim.updateMany({
          where: { id: row.id, status: 'PENDING' },
          data: { status: 'CLAIMED', userId: user.id, voucherId: voucher.id, claimedAt: new Date() },
        })
        if (updated.count === 0) throw new ClaimRaceError()
        return true
      })
    } catch (error) {
      if (error instanceof ClaimRaceError) return false
      throw error
    }
  }
}