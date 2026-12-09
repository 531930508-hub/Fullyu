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

  /**
   * 补偿近 45 天课程的退款/设置变化与推荐渠道费；
   * 次月 3 号（dueAt）后自动生成到期账单，漏跑后每 10 分钟自动补齐，不发起转账。
   */
  @Cron('0 */10 * * * *', { timeZone: 'Asia/Shanghai' })
  async reconcile() {
    if (!tasksEnabled() || this.running) return
    this.running = true
    try {
      const recent = await this.fees.reconcileRecent(45)
      const referrals = await this.fees.reconcileReferrals()
      if (recent.errors.length || referrals.errors.length) return
      const months = await this.db.teacherFeeEntry.findMany({ where: { batchId: null, dueAt: { lte: new Date() } }, distinct: ['month'], select: { month: true }, orderBy: { month: 'asc' } })
      for (const { month } of months) await this.fees.generateBatches(month)
    } catch (e) { this.logger.error(`老师结算定时核算失败：${(e as Error).message}`) }
    finally { this.running = false }
  }
}