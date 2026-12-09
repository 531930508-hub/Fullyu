import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { ForbiddenException, UnauthorizedException } from '@nestjs/common'
import type { PrismaClient } from '@prisma/client'
import type { Request } from 'express'

const derive = promisify(scrypt)
export const permissions = ['demo:request:read', 'demo:request:create', 'workflow:inbox:read', 'workflow:task:approve', 'workflow:config:write', 'system:iam:read', 'system:iam:write', 'system:audit:read'] as const
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const key = await derive(password, salt, 64) as Buffer
  return `${salt}:${key.toString('hex')}`
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, encoded] = stored.split(':')
  const actual = await derive(password, salt, 64) as Buffer
  const expected = Buffer.from(encoded, 'hex')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export function sessionToken(request: Request) {
  if (request.headers.authorization) return /^Bearer [a-f0-9]{64}$/.test(request.headers.authorization) ? request.headers.authorization.slice(7) : undefined
  const cookie = request.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith('fde_session='))?.slice('fde_session='.length)
  return cookie && /^[a-f0-9]{64}$/.test(cookie) ? cookie : undefined
}

export async function actor(db: PrismaClient, request: Request, permission?: string) {
  const token = sessionToken(request)
  if (!token) throw new UnauthorizedException('请先登录')
  const session = await db.session.findUnique({ where: { id: digest(token) }, include: { user: { include: { role: true } } } })
  if (!session || session.expiresAt <= new Date() || session.user.disabled || session.authVersion !== session.user.authVersion) throw new UnauthorizedException('会话已失效，请重新登录')
  const user = session.user
  const granted: string[] = JSON.parse(user.role.permissions)
  if (user.orgId !== user.role.orgId || (permission && !granted.includes(permission))) throw new ForbiddenException('没有操作权限')
  return { id: user.id, orgId: user.orgId, roleId: user.roleId, name: user.name, login: user.login, authVersion: user.authVersion, permissions: granted }
}

export async function createSession(db: PrismaClient, user: { id: string; authVersion: number }) {
  const token = randomBytes(32).toString('hex')
  await db.session.create({ data: { id: digest(token), userId: user.id, authVersion: user.authVersion, expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000) } })
  return token
}
