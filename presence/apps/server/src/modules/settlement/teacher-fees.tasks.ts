import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { tasksEnabled } from '../../common/tasks-enabled'
import { PrismaService } from '../../common/prisma.service'
import { TeacherFeesService } from './teacher-fees.service'

@Injectable()
export class TeacherFeesTasks {
  private readonly logger = new Logger(TeacherFeesTasks.name)
  private running = false
  constructor(private readonly db: PrismaService, private readonly fees: TeacherFeesService) {}

  /** 补偿支付/退款和课程变化；15日到期生成上月账单，漏跑后自动补齐，不发起转账。 */
  @Cron('0 */5 * * * *', { timeZone: 'Asia/Shanghai' })
  async reconcile() {
    if (!tasksEnabled() || this.running) return
    this.running = true
    try {
      const result = await this.fees.reconcileAll()
      if (result.errors.length) return
      const months = await this.db.teacherFeeEntry.findMany({ where: { batchId: null, dueAt: { lte: new Date() } }, distinct: ['month'], select: { month: true }, orderBy: { month: 'asc' } })
      for (const { month } of months) await this.fees.generateBatches(month)
    } catch (e) { this.logger.error(`老师结算定时核算失败：${(e as Error).message}`) }
    finally { this.running = false }
  }
}
