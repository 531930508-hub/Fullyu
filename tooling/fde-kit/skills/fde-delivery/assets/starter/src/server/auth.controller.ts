import { Body, Controller, Get, Inject, Post, Req, Res, UnauthorizedException, HttpException } from '@nestjs/common'
import { PrismaClient } from '@prisma/client'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { actor, createSession, digest, hashPassword, sessionToken, verifyPassword } from './security.js'

const passwordSchema = z.string().min(12).max(128)
const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: process.env.NODE_ENV === 'production', path: '/' }

@Controller('api')
export class AuthController {
  private attempts = new Map<string, { count: number; until: number }>()
  constructor(@Inject('DB') private readonly db: PrismaClient) {}

  @Post('auth/login')
  async login(@Body() input: unknown, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const body = z.object({ login: z.string().min(1).max(80), password: z.string().min(1).max(128) }).strict().parse(input)
    const now = Date.now()
    for (const [key, value] of this.attempts) if (value.until < now) this.attempts.delete(key)
    const keys = ['account:' + digest(body.login), 'ip:' + digest(request.ip ?? '')]
    if (this.attempts.size >= 10000 || keys.some(key => (this.attempts.get(key)?.count ?? 0) >= (key.startsWith('ip:') ? 100 : 10))) throw new HttpException('登录尝试过多，请15分钟后重试', 429)
    for (const key of keys) {
      const current = this.attempts.get(key) ?? { count: 0, until: now + 15 * 60 * 1000 }
      this.attempts.set(key, { ...current, count: current.count + 1 })
    }
    const user = await this.db.user.findUnique({ where: { login: body.login } })
    const hash = user?.passwordHash ?? '00000000000000000000000000000000:' + '00'.repeat(64)
    const valid = await verifyPassword(body.password, hash)
    if (!user || user.disabled || !valid) throw new UnauthorizedException('账号或密码不正确')
    const token = await createSession(this.db, user)
    this.attempts.delete(keys[0])
    response.cookie('fde_session', token, { ...cookieOptions, maxAge: 8 * 60 * 60 * 1000 })
    return { authenticated: true }
  }

  @Get('me')
  me(@Req() request: Request) { return actor(this.db, request) }

  @Post('auth/logout')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await actor(this.db, request)
    await this.db.session.deleteMany({ where: { id: digest(sessionToken(request)!) } })
    response.clearCookie('fde_session', cookieOptions)
    return { loggedOut: true }
  }

  @Post('auth/password')
  async changePassword(@Body() input: unknown, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const current = await actor(this.db, request)
    const body = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema }).strict().parse(input)
    const user = await this.db.user.findUniqueOrThrow({ where: { id: current.id } })
    if (!(await verifyPassword(body.currentPassword, user.passwordHash))) throw new UnauthorizedException('原密码不正确')
    const passwordHash = await hashPassword(body.newPassword)
    await this.db.$transaction(async tx => {
      const changed = await tx.user.updateMany({ where: { id: user.id, authVersion: user.authVersion }, data: { passwordHash, authVersion: { increment: 1 } } })
      if (!changed.count) throw new UnauthorizedException('会话已改变，请重新登录')
      await tx.session.deleteMany({ where: { userId: user.id } })
      await tx.audit.create({ data: { orgId: user.orgId, actorId: user.id, action: 'account.password-change', resourceId: user.id } })
    })
    response.clearCookie('fde_session', cookieOptions)
    return { reauthenticate: true }
  }
}
