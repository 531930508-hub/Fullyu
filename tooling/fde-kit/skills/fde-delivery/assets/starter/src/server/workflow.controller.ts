import { BadRequestException, Body, ConflictException, Controller, Get, Inject, NotFoundException, Param, Post, Put, Query, Req } from '@nestjs/common'
import { PrismaClient, type Prisma, type BusinessRequest } from '@prisma/client'
import type { Request } from 'express'
import { z } from 'zod'
import { actor } from './security.js'
import { yuanToFen, fenToYuan } from '../core/money.js'
import { validateBusinessDate } from '../core/time.js'

const workflowBody = z.object({ name: z.string().trim().min(1).max(80), steps: z.array(z.string().min(1)).min(1).max(10) })
const present = (item: BusinessRequest) => ({ ...item, amountYuan: fenToYuan(item.amountFen) })
const pagination = (value: unknown) => z.coerce.number().int().min(0).max(1000000).default(0).parse(value)

async function validateSteps(tx: Prisma.TransactionClient, orgId: string, steps: string[]) {
  const users = await tx.user.findMany({ where: { orgId, disabled: false, id: { in: steps } }, include: { role: true } })
  if (steps.some(id => !users.some(user => user.id === id && user.role.orgId === orgId && JSON.parse(user.role.permissions).includes('workflow:task:approve')))) throw new BadRequestException('审批人须为本组织启用且有审批权限的账号')
}

@Controller('api')
export class WorkflowController {
  constructor(@Inject('DB') private readonly db: PrismaClient) {}

  @Get('workflows')
  async workflows(@Req() request: Request) {
    const user = await actor(this.db, request)
    return (await this.db.workflow.findMany({ where: { orgId: user.orgId, enabled: true }, orderBy: { name: 'asc' } })).map(item => ({ ...item, steps: JSON.parse(item.steps) }))
  }

  @Post('workflows')
  async createWorkflow(@Req() request: Request, @Body() input: unknown) {
    const user = await actor(this.db, request, 'workflow:config:write')
    const body = workflowBody.strict().parse(input)
    return this.db.$transaction(async tx => {
      await validateSteps(tx, user.orgId, body.steps)
      const item = await tx.workflow.create({ data: { orgId: user.orgId, name: body.name, steps: JSON.stringify(body.steps) } })
      await tx.audit.create({ data: { orgId: user.orgId, actorId: user.id, action: 'workflow.create', resourceId: item.id } })
      return item
    })
  }

  @Put('workflows/:id')
  async updateWorkflow(@Req() request: Request, @Param('id') id: string, @Body() input: unknown) {
    const user = await actor(this.db, request, 'workflow:config:write')
    const body = workflowBody.extend({ version: z.number().int().positive() }).strict().parse(input)
    return this.db.$transaction(async tx => {
      await validateSteps(tx, user.orgId, body.steps)
      const updated = await tx.workflow.updateMany({ where: { id, orgId: user.orgId, version: body.version }, data: { name: body.name, steps: JSON.stringify(body.steps), version: { increment: 1 } } })
      if (!updated.count) throw new ConflictException('配置已更新或不存在，请刷新后重试')
      await tx.audit.create({ data: { orgId: user.orgId, actorId: user.id, action: 'workflow.update', resourceId: id } })
      return { updated: true }
    })
  }

  @Get('requests')
  async requests(@Req() request: Request, @Query('offset') offset?: string) {
    const user = await actor(this.db, request, 'demo:request:read')
    return (await this.db.businessRequest.findMany({ where: { orgId: user.orgId }, skip: pagination(offset), take: 50, orderBy: { createdAt: 'desc' } })).map(present)
  }

  @Get('requests/:id')
  async detail(@Req() request: Request, @Param('id') id: string) {
    const user = await actor(this.db, request, 'demo:request:read')
    const item = await this.db.businessRequest.findFirst({ where: { id, orgId: user.orgId } })
    if (!item) throw new NotFoundException('申请不存在')
    return present(item)
  }

  @Post('requests')
  async submit(@Req() request: Request, @Body() input: unknown) {
    const user = await actor(this.db, request, 'demo:request:create')
    const body = z.object({ title: z.string().trim().min(1).max(100), amountYuan: z.string().max(18), businessDate: z.string(), workflowId: z.string(), idempotencyKey: z.string().min(8).max(100) }).strict().parse(input)
    let amountFen: number
    try {
      amountFen = yuanToFen(body.amountYuan)
      validateBusinessDate(body.businessDate)
    } catch (error) { throw new BadRequestException((error as Error).message) }
    if (amountFen > 2147483647) throw new BadRequestException('单笔金额超出演示数据库上限')
    return this.db.$transaction(async tx => {
      const existing = await tx.businessRequest.findUnique({ where: { orgId_creatorId_idempotencyKey: { orgId: user.orgId, creatorId: user.id, idempotencyKey: body.idempotencyKey } } })
      if (existing) {
        if (existing.amountFen !== amountFen || existing.title !== body.title || existing.businessDate !== body.businessDate || existing.workflowId !== body.workflowId) throw new ConflictException('同一请求编号不能用于不同内容')
        return present(existing)
      }
      const flow = await tx.workflow.findFirst({ where: { id: body.workflowId, orgId: user.orgId, enabled: true } })
      if (!flow) throw new BadRequestException('审批配置不存在')
      const steps: string[] = JSON.parse(flow.steps)
      await validateSteps(tx, user.orgId, steps)
      const item = await tx.businessRequest.create({ data: { orgId: user.orgId, creatorId: user.id, workflowId: flow.id, workflowVersion: flow.version, stepsSnapshot: flow.steps, idempotencyKey: body.idempotencyKey, title: body.title, amountFen, businessDate: body.businessDate } })
      await tx.task.create({ data: { requestId: item.id, assigneeId: steps[0], step: 0 } })
      await tx.audit.create({ data: { orgId: user.orgId, actorId: user.id, action: 'request.submit', resourceId: item.id } })
      return present(item)
    })
  }

  @Get('inbox')
  async inbox(@Req() request: Request, @Query('offset') offset?: string) {
    const user = await actor(this.db, request, 'workflow:inbox:read')
    const tasks = await this.db.task.findMany({ where: { assigneeId: user.id, status: 'PENDING', request: { orgId: user.orgId, status: 'PENDING' } }, include: { request: true }, orderBy: { id: 'asc' }, skip: pagination(offset), take: 50 })
    return tasks.map(task => ({ ...task, source: 'demo.request', businessKey: task.requestId, permission: 'workflow:task:approve', request: present(task.request) }))
  }

  @Post('tasks/:id/decision')
  async decide(@Req() request: Request, @Param('id') id: string, @Body() input: unknown) {
    const user = await actor(this.db, request, 'workflow:task:approve')
    const { decision } = z.object({ decision: z.enum(['APPROVE', 'REJECT']) }).strict().parse(input)
    return this.db.$transaction(async tx => {
      const task = await tx.task.findFirst({ where: { id, assigneeId: user.id, request: { orgId: user.orgId } }, include: { request: true } })
      if (!task) throw new NotFoundException('待办不存在')
      if (task.status === 'DONE') {
        if (task.decision !== decision) throw new ConflictException('待办已按不同结果处理')
        return { alreadyProcessed: true }
      }
      if (task.request.status !== 'PENDING') throw new ConflictException('申请状态已改变')
      const claimed = await tx.task.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'DONE', decision, completedAt: new Date() } })
      if (!claimed.count) throw new ConflictException('待办已被处理，请刷新')
      const steps: string[] = JSON.parse(task.request.stepsSnapshot)
      if (decision === 'APPROVE' && task.step + 1 < steps.length) {
        await validateSteps(tx, user.orgId, [steps[task.step + 1]])
        await tx.task.create({ data: { requestId: task.requestId, assigneeId: steps[task.step + 1], step: task.step + 1 } })
      } else {
        await tx.businessRequest.update({ where: { id: task.requestId }, data: { status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED' } })
      }
      await tx.audit.create({ data: { orgId: user.orgId, actorId: user.id, action: 'task.' + decision, resourceId: id } })
      return { processed: true }
    })
  }
}
