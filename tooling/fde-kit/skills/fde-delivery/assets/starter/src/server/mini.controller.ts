import { Body, Controller, Inject, Post, ServiceUnavailableException, UnauthorizedException, BadRequestException } from '@nestjs/common'
import { PrismaClient } from '@prisma/client'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { createSession, digest, hashPassword } from './security.js'

export interface MiniIdentityConfig {
  orgId: string
  roleId: string
  privacyVersion: string
  exchange: (code: string) => Promise<{ subject: string }>
}

@Controller('api/mini')
export class MiniController {
  constructor(@Inject('DB') private readonly db: PrismaClient, @Inject('MINI_IDENTITY') private readonly identity: MiniIdentityConfig | null) {}

  @Post('session')
  async login(@Body() input: unknown) {
    const body = z.object({ code: z.string().min(1).max(256), consent: z.literal(true), privacyVersion: z.string().min(1).max(100) }).strict().parse(input)
    if (!this.identity) throw new ServiceUnavailableException('微信身份服务尚未配置，不能创建登录会话')
    if (body.privacyVersion !== this.identity.privacyVersion) throw new BadRequestException('隐私说明已更新，请重新阅读并同意')
    const result = await this.identity.exchange(body.code)
    if (!result.subject || result.subject.length > 256) throw new UnauthorizedException('微信身份校验失败')
    const login = 'wx-' + digest(result.subject)
    const passwordHash = await hashPassword(randomBytes(32).toString('hex'))
    const user = await this.db.$transaction(async tx => {
      const role = await tx.role.findFirst({ where: { id: this.identity!.roleId, orgId: this.identity!.orgId } })
      if (!role) throw new ServiceUnavailableException('小程序组织角色尚未配置')
      if (JSON.parse(role.permissions).length !== 0) throw new ServiceUnavailableException('公开注册角色不得包含后台权限')
      const account = await tx.user.upsert({ where: { login }, update: {}, create: { login, name: '小程序用户', passwordHash, orgId: role.orgId, roleId: role.id } })
      if (account.disabled || account.orgId !== role.orgId) throw new UnauthorizedException('账号不可用')
      await tx.audit.create({ data: { orgId: account.orgId, actorId: account.id, action: 'mini.consent:' + body.privacyVersion, resourceId: account.id } })
      return account
    })
    const token = await createSession(this.db, user)
    return { token, expiresIn: 28800 }
  }
}

export function wechatIdentity(appId: string, secret: string): MiniIdentityConfig['exchange'] {
  if (!appId || !secret) throw new Error('微信身份服务缺少配置')
  return async code => {
    const query = new URLSearchParams({ appid: appId, secret, js_code: code, grant_type: 'authorization_code' })
    const response = await fetch('https://api.weixin.qq.com/sns/jscode2session?' + query.toString(), { signal: AbortSignal.timeout(10000) })
    if (!response.ok) throw new ServiceUnavailableException('微信身份服务暂时不可用')
    const result = z.object({ openid: z.string().min(1).max(128).optional(), errcode: z.number().optional() }).safeParse(await response.json())
    if (!result.success || !result.data.openid || result.data.errcode) throw new UnauthorizedException('微信授权码无效或已过期，请重新授权')
    return { subject: appId + ':' + result.data.openid }
  }
}
