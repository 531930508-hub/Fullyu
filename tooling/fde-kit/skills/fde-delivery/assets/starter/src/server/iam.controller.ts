import { BadRequestException, Body, Controller, Get, Inject, NotFoundException, Param, Post, Put, Req } from '@nestjs/common'
import { PrismaClient } from '@prisma/client'
import type { Request } from 'express'
import { z } from 'zod'
import { actor, hashPassword, permissions } from './security.js'

@Controller('api')
export class IamController {
  constructor(@Inject('DB') private readonly db: PrismaClient) {}

  @Get('iam')
  async list(@Req() request: Request) {
    const user = await actor(this.db, request, 'system:iam:read')
    const [users, roles, organization] = await Promise.all([
      this.db.user.findMany({ where: { orgId: user.orgId }, select: { id: true, name: true, login: true, roleId: true, disabled: true }, orderBy: { name: 'asc' } }),
      this.db.role.findMany({ where: { orgId: user.orgId } }),
      this.db.organization.findUniqueOrThrow({ where: { id: user.orgId }, select: { name: true } }),
    ])
    return { users, roles: roles.map(role => ({ ...role, permissions: JSON.parse(role.permissions) })), organization, permissions }
  }

  @Post('iam/roles')
  async createRole(@Req() request: Request, @Body() input: unknown) {
    const user = await actor(this.db, request, 'system:iam:write')
    const body = z.object({ name: z.string().trim().min(1).max(60), permissions: z.array(z.enum(permissions)).max(permissions.length) }).strict().parse(input)
    if (body.permissions.some(permission => !user.permissions.includes(permission))) throw new BadRequestException('不能授予自己不具备的权限')
    return this.db.$transaction(async tx => {
      const role = await tx.role.create({ data: { orgId: user.orgId, name: body.name, permissions: JSON.stringify([...new Set(body.permissions)]) } })
      await tx.audit.create({ data: { orgId: user.orgId, actorId: user.id, action: 'role.create', resourceId: role.id } })
      return { id: role.id }
    })
  }

  @Post('iam/users')
  async createUser(@Req() request: Request, @Body() input: unknown) {
    const user = await actor(this.db, request, 'system:iam:write')
    const body = z.object({ login: z.string().regex(/^[a-zA-Z0-9-]{3,60}$/), name: z.string().trim().min(1).max(60), roleId: z.string(), password: z.string().min(12).max(128) }).strict().parse(input)
    const role = await this.db.role.findFirst({ where: { id: body.roleId, orgId: user.orgId } })
    if (!role || JSON.parse(role.permissions).some((permission: string) => !user.permissions.includes(permission))) throw new BadRequestException('角色不可分配')
    const passwordHash = await hashPassword(body.password)
    return this.db.$transaction(async tx => {
      const created = await tx.user.create({ data: { login: body.login, name: body.name, orgId: user.orgId, roleId: role.id, passwordHash } })
      await tx.audit.create({ data: { orgId: user.orgId, actorId: user.id, action: 'user.create', resourceId: created.id } })
      return { id: created.id }
    })
  }

  @Put('iam/users/:id')
  async updateUser(@Req() request: Request, @Param('id') id: string, @Body() input: unknown) {
    const user = await actor(this.db, request, 'system:iam:write')
    const body = z.object({ roleId: z.string(), disabled: z.boolean() }).strict().parse(input)
    if (id === user.id) throw new BadRequestException('不能修改自己的管理角色或停用自己')
    return this.db.$transaction(async tx => {
      const role = await tx.role.findFirst({ where: { id: body.roleId, orgId: user.orgId } })
      if (!role || JSON.parse(role.permissions).some((permission: string) => !user.permissions.includes(permission))) throw new BadRequestException('角色不可分配')
      const changed = await tx.user.updateMany({ where: { id, orgId: user.orgId }, data: { ...body, authVersion: { increment: 1 } } })
      if (!changed.count) throw new NotFoundException('账号不存在')
      await tx.session.deleteMany({ where: { userId: id } })
      await tx.audit.create({ data: { orgId: user.orgId, actorId: user.id, action: 'user.access-change', resourceId: id } })
      return { updated: true }
    })
  }

  @Get('audit')
  async audit(@Req() request: Request) {
    const user = await actor(this.db, request, 'system:audit:read')
    return this.db.audit.findMany({ where: { orgId: user.orgId }, take: 100, orderBy: { createdAt: 'desc' }, include: { actor: { select: { name: true } } } })
  }
}
