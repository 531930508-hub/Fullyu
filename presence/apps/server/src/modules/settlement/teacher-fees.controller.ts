import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { PrismaService } from '../../common/prisma.service'
import { TeacherFeesService } from './teacher-fees.service'
import { assertMonth, cstMonth, integer } from './teacher-fees.rules'

/** 老师可跨门店合作，整张账单只能由全组织结算权限核对；不能拼接部分门店金额冒充完整账单。 */
export function assertTeacherFinanceScope(admin: { dataScope?: string }) {
  if (admin.dataScope !== 'ALL') throw new ForbiddenException('老师跨门店结算需全组织数据范围；门店请在在场业务看板查看所属组织费用')
}

@Controller('teacher-fees')
export class TeacherFeesController {
  constructor(private readonly db: PrismaService, private readonly fees: TeacherFeesService) {}

  @Get()
  @AdminAuth('settlement:view')
  async list(@Req() req: any, @Query() query: { month?: string; trainerId?: string; courseId?: string; page?: string }) {
    assertTeacherFinanceScope(req.user)
    const month = query.month || cstMonth(new Date())
    assertMonth(month)
    const skip = (integer(query.page || 1, '页码', 1, 10000) - 1) * 100
    const filter = { ...(query.trainerId ? { trainerId: query.trainerId } : {}), ...(query.courseId ? { courseId: query.courseId } : {}) }
    const itemWhere = { ...filter, serviceMonth: { lte: month } }
    const [settings, trainers, courses, rules, sessions, items, total, entries, batches, referrals] = await Promise.all([
      this.fees.settings(),
      this.db.trainerProfile.findMany({ select: { id: true, displayName: true, status: true }, orderBy: { displayName: 'asc' } }),
      this.db.course.findMany({ select: { id: true, title: true, trainerId: true, totalSessions: true, startDate: true, endDate: true, startTime: true, endTime: true, status: true }, orderBy: { startDate: 'desc' }, take: 500 }),
      this.db.teacherFeeRule.findMany({ orderBy: [{ effectiveAt: 'desc' }, { id: 'desc' }], take: 500 }),
      this.db.teacherSession.findMany({ where: filter, orderBy: { startAt: 'desc' }, skip, take: 100 }),
      this.db.teacherFeeItem.findMany({ where: itemWhere, orderBy: { updatedAt: 'desc' }, skip, take: 100 }),
      this.db.teacherFeeItem.count({ where: itemWhere }),
      this.db.teacherFeeEntry.findMany({ where: { ...filter, month }, orderBy: { createdAt: 'desc' }, skip, take: 100 }),
      this.db.teacherSettlementBatch.findMany({ where: { month, ...(query.trainerId ? { trainerId: query.trainerId } : {}) }, orderBy: { createdAt: 'desc' }, skip, take: 100 }),
      this.db.teacherReferral.findMany({ where: query.trainerId ? { trainerId: query.trainerId } : {}, orderBy: { registeredAt: 'desc' }, skip, take: 100 }),
    ])
    return { month, settings, trainers, courses, rules, sessions, items, total, entries, batches, referrals, pageSize: 100 }
  }

  @Post('rules')
  @AdminAuth('settlement:create')
  async rule(@Req() req: any, @Body() body: { scopeKey: string; policy: unknown }) {
    assertTeacherFinanceScope(req.user)
    return this.fees.saveRule(body.scopeKey, body.policy, req.user.adminId)
  }

  @Post('courses/:id/sessions')
  @AdminAuth('settlement:create')
  async sessions(@Req() req: any, @Param('id') id: string, @Body() body: { dates: Array<{ startAt: string; endAt: string }> }) {
    assertTeacherFinanceScope(req.user)
    return this.fees.createSessions(id, body.dates, req.user.adminId)
  }

  @Post('sessions/:id')
  @AdminAuth('settlement:create')
  async session(@Req() req: any, @Param('id') id: string, @Body() body: unknown) {
    assertTeacherFinanceScope(req.user)
    const row = await this.fees.updateSession(id, body, req.user.adminId)
    await this.fees.reconcileCourse(row.courseId)
    return row
  }

  @Post('reconcile')
  @AdminAuth('settlement:create')
  async reconcile(@Req() req: any) {
    assertTeacherFinanceScope(req.user)
    return this.fees.reconcileAll()
  }

  @Post('batches')
  @AdminAuth('settlement:create')
  async batches(@Req() req: any, @Body() body: { month: string }) {
    assertTeacherFinanceScope(req.user)
    const result = await this.fees.reconcileAll()
    if (result.errors.length) return { ...result, batches: [] }
    return { ...result, batches: await this.fees.generateBatches(body.month) }
  }

  @Post('batches/:id/confirm')
  @AdminAuth('settlement:create')
  async confirm(@Req() req: any, @Param('id') id: string) {
    assertTeacherFinanceScope(req.user)
    return this.fees.confirmBatch(id, req.user.adminId)
  }

  @Post('adjustments')
  @AdminAuth('settlement:create')
  async adjust(@Req() req: any, @Body() body: { itemId: string; amountFen: number; reason: string; requestId: string }) {
    assertTeacherFinanceScope(req.user)
    return this.fees.adjustment(body, req.user.adminId)
  }
}

@Controller('trainer-portal/fees')
@UseGuards(AuthGuard('trainer-jwt'))
export class TeacherOwnFeesController {
  constructor(private readonly db: PrismaService, private readonly fees: TeacherFeesService) {}

  @Get()
  async mine(@Req() req: any, @Query('month') rawMonth?: string) {
    const trainerId = req.user.trainerId
    const month = rawMonth || cstMonth(new Date())
    assertMonth(month)
    const [items, entries, batches, referralCount] = await Promise.all([
      this.db.teacherFeeItem.findMany({ where: { trainerId, serviceMonth: month }, orderBy: { updatedAt: 'desc' } }),
      this.db.teacherFeeEntry.findMany({ where: { trainerId, month }, orderBy: { createdAt: 'desc' } }),
      this.db.teacherSettlementBatch.findMany({ where: { trainerId, month } }),
      this.db.teacherReferral.count({ where: { trainerId } }),
    ])
    // 不把课上其他学员订单、用户ID等明细发给老师。
    return { month, referralCount, batches, amountFen: entries.reduce((s, e) => s + e.amountFen, 0), items: items.map(i => ({ id: i.id, kind: i.kind, courseId: i.courseId, amountFen: i.amountFen, heldReason: i.heldReason, formula: (i.snapshot as any).formula })), entries: entries.map(e => ({ id: e.id, kind: e.kind, amountFen: e.amountFen, dueAt: e.dueAt, serviceMonth: e.serviceMonth, courseName: (e.snapshot as any).courseName })) }
  }

  @Post('invite')
  async invite(@Req() req: any) { return this.fees.invite(req.user.trainerId) }
}
