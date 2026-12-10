import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { PrismaService } from '../../common/prisma.service'
import { TeacherFeesService } from './teacher-fees.service'
import { assertMonth, cstMonth, previousMonth } from './teacher-fees.rules'

/** 老师可跨门店合作，整张账单只能由全组织结算权限核对；不能拼接部分门店金额冒充完整账单。 */
export function assertTeacherFinanceScope(admin: { dataScope?: string }) {
  if (admin.dataScope !== 'ALL') throw new ForbiddenException('老师跨门店结算需全组织数据范围；门店请在在场业务看板查看所属组织费用')
}

const operatorOf = (req: any) => ({
  id: req.user?.adminId ?? 'SYSTEM',
  name: req.user?.username ?? '系统',
})

@Controller('teacher-fees')
export class TeacherFeesController {
  constructor(private readonly db: PrismaService, private readonly fees: TeacherFeesService) {}

  @Get()
  @AdminAuth('settlement:view')
  async list(@Req() req: any, @Query() query: { month?: string; trainerId?: string; courseId?: string }) {
    assertTeacherFinanceScope(req.user)
    const month = query.month || previousMonth(cstMonth(new Date()))
    assertMonth(month)
    return this.fees.overview(month, { trainerId: query.trainerId, courseId: query.courseId })
  }

  /** 手动出账：核算所选月份课程与渠道费，按老师生成或更新未确认账单。 */
  @Post('batches')
  @AdminAuth('settlement:create')
  async batches(@Req() req: any, @Body() body: { month: string; trainerId?: string }) {
    assertTeacherFinanceScope(req.user)
    assertMonth(body.month)
    return this.fees.billMonth(body.month, body.trainerId)
  }

  @Post('batches/:id/confirm')
  @AdminAuth('settlement:create')
  async confirm(@Req() req: any, @Param('id') id: string) {
    assertTeacherFinanceScope(req.user)
    return this.fees.confirmBatch(id, operatorOf(req).name)
  }

  /** 人工调整课程结算：设为最终金额并锁定，不再按课程设置重算。 */
  @Post('adjustments')
  @AdminAuth('settlement:create')
  async adjust(@Req() req: any, @Body() body: { itemId: string; amountFen: number; reason: string; requestId: string }) {
    assertTeacherFinanceScope(req.user)
    return this.fees.adjustment(body, operatorOf(req).name)
  }

  /** 分成课程的直接成本：按月登记并确认；未确认时该课程当月分成挂起。 */
  @Post('costs')
  @AdminAuth('settlement:create')
  async costs(@Req() req: any, @Body() body: { courseId: string; month: string; items: unknown; confirmed?: boolean }) {
    assertTeacherFinanceScope(req.user)
    return this.fees.saveCourseCost(body, operatorOf(req))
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
    return {
      month,
      referralCount,
      batches,
      amountFen: entries.reduce((sum, entry) => sum + entry.amountFen, 0),
      items: items.map((item) => ({
        id: item.id,
        kind: item.kind,
        courseId: item.courseId,
        amountFen: item.amountFen,
        heldReason: item.heldReason,
        locked: item.locked,
        formula: (item.snapshot as any).formula,
      })),
      entries: entries.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        amountFen: entry.amountFen,
        dueAt: entry.dueAt,
        serviceMonth: entry.serviceMonth,
        courseName: (entry.snapshot as any).courseName,
      })),
    }
  }

  @Post('invite')
  async invite(@Req() req: any) { return this.fees.invite(req.user.trainerId) }
}