import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Logger,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { SkipThrottle } from '@nestjs/throttler'
import type { Request } from 'express'
import { readJointBenefitConfig } from '../../common/joint-benefit/joint-benefit.config'
import {
  JOINT_BENEFIT_KIND_PRESENCE,
  JointBenefitPushInput,
  JointBenefitService,
} from './joint-benefit.service'

/**
 * 轻疗 499 联合权益推送接收（X-Fy 推送契约）。
 *
 * - 幂等：按联合订单号；重复投递只回放状态。
 * - 退款撤销：待领取直接作废；已发券未使用则撤券；已核销返回冲突。
 * - 签名覆盖完整 originalUrl（含 /api/v1 前缀）与原始 body。
 */

const MAX_SKEW_SECONDS = 300
const ORDER_NO = /^[A-Za-z0-9._:-]{4,64}$/
const PHONE = /^1\d{10}$/
const UNION_ID = /^[A-Za-z0-9_-]{1,64}$/

type RawRequest = Request & { rawBody?: Buffer | string }

export function signJointBenefitHook(
  secret: string,
  timestamp: string,
  nonce: string,
  path: string,
  rawBody: string,
): string {
  const bodyHash = createHash('sha256').update(rawBody, 'utf8').digest('hex')
  return createHmac('sha256', secret)
    .update(`${timestamp}\n${nonce}\nPOST\n${path}\n${bodyHash}`, 'utf8')
    .digest('hex')
}

const header = (req: RawRequest, name: string): string => {
  const value = req.headers[name]
  return Array.isArray(value) ? value[0] || '' : String(value || '')
}

const safeEqual = (given: string, expected: string): boolean => {
  const a = Buffer.from(given, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

const recordOf = (body: unknown): Record<string, unknown> =>
  body && typeof body === 'object' ? (body as Record<string, unknown>) : {}

function readOrderNo(body: unknown): string {
  const orderNo = recordOf(body).orderNo
  if (typeof orderNo !== 'string' || !ORDER_NO.test(orderNo.trim())) {
    throw new BadRequestException('orderNo 缺失或格式不正确')
  }
  return orderNo.trim()
}

function readPush(body: unknown): JointBenefitPushInput {
  const record = recordOf(body)
  const orderNo = readOrderNo(body)

  const phone = typeof record.phone === 'string' ? record.phone.trim() : ''
  if (!PHONE.test(phone)) throw new BadRequestException('phone 缺失或格式不正确')

  const kind = typeof record.kind === 'string' ? record.kind.trim() : ''
  if (kind !== JOINT_BENEFIT_KIND_PRESENCE) {
    throw new BadRequestException(`kind 不支持：${kind || '(空)'}`)
  }

  let unionId: string | null = null
  if (record.unionId !== undefined && record.unionId !== null && record.unionId !== '') {
    if (typeof record.unionId !== 'string' || !UNION_ID.test(record.unionId.trim())) {
      throw new BadRequestException('unionId 格式不正确')
    }
    unionId = record.unionId.trim()
  }

  const expiresAt = new Date(typeof record.expiresAt === 'string' ? record.expiresAt : '')
  if (Number.isNaN(expiresAt.getTime())) throw new BadRequestException('expiresAt 缺失或格式不正确')

  let applicableCourseIds: string[] = []
  if (record.applicableCourseIds !== undefined) {
    if (!Array.isArray(record.applicableCourseIds)) {
      throw new BadRequestException('applicableCourseIds 必须是数组')
    }
    applicableCourseIds = record.applicableCourseIds
      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      .map((id) => id.trim())
    if (applicableCourseIds.length > 200) {
      throw new BadRequestException('applicableCourseIds 超过上限')
    }
  }

  const applicableAll = typeof record.applicableAll === 'boolean' ? record.applicableAll : true

  return {
    orderNo,
    phone,
    unionId,
    kind,
    expiresAt,
    applicableAll,
    applicableCourseIds,
  }
}

// 推送已用签名鉴权；单轮补投可能超过全局限流阈值，单独免限流。
@SkipThrottle()
@Controller('hooks')
export class JointBenefitHookController {
  private readonly logger = new Logger('JointBenefitHook')

  constructor(private readonly service: JointBenefitService) {}

  @Post('joint-benefit')
  @HttpCode(200)
  async receive(@Req() req: RawRequest, @Body() body: unknown) {
    this.verify(req)
    const payload = readPush(body)
    const result = await this.service.receive(payload)
    this.logger.log(
      `联合权益推送 ${payload.orderNo} ${result.replayed ? '重放' : '已接收'}（${result.status}）`,
    )
    return { ok: true, ...result }
  }

  @Post('joint-benefit/revoke')
  @HttpCode(200)
  async revoke(@Req() req: RawRequest, @Body() body: unknown) {
    this.verify(req)
    const orderNo = readOrderNo(body)
    const result = await this.service.revoke(orderNo)
    this.logger.log(
      `联合权益撤销 ${orderNo} → ${result.status}${result.revokedVoucher ? '（已撤券）' : ''}`,
    )
    return { ok: true, ...result }
  }

  private verify(req: RawRequest): void {
    const config = readJointBenefitConfig({
      JOINT_BENEFIT_KEY_ID: process.env.JOINT_BENEFIT_KEY_ID,
      JOINT_BENEFIT_SECRET: process.env.JOINT_BENEFIT_SECRET,
    })
    if (!config) throw new ServiceUnavailableException('联合权益推送未配置接收密钥')

    const keyId = header(req, 'x-fy-key')
    const timestamp = header(req, 'x-fy-timestamp')
    const nonce = header(req, 'x-fy-nonce')
    const signature = header(req, 'x-fy-signature')
    if (keyId !== config.keyId || !timestamp || !nonce || !signature) {
      throw new UnauthorizedException('推送签名缺失或密钥不匹配')
    }

    const seconds = Number(timestamp)
    if (!Number.isInteger(seconds) || Math.abs(Date.now() / 1000 - seconds) > MAX_SKEW_SECONDS) {
      throw new UnauthorizedException('推送时间戳超出允许范围')
    }

    const rawBody = req.rawBody ? req.rawBody.toString() : ''
    const path = req.originalUrl || ''
    const expected = signJointBenefitHook(config.secret, timestamp, nonce, path, rawBody)
    if (!safeEqual(signature, expected)) throw new UnauthorizedException('推送签名校验失败')
  }
}