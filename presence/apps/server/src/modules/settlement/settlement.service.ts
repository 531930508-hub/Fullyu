import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../common/prisma.service'
import { BusinessException } from '../../common/exceptions/business.exception'

/**
 * 历史结算记录（settlements 表）：生成与自动结算已由课程结算设置 + 老师月度账单接管，
 * 这里只保留查询与单笔人工调整，用于旧数据核对与纠错。
 */
@Injectable()
export class SettlementService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: { trainerId?: string; courseId?: string }) {
    const where: any = {}
    if (query.trainerId) where.trainerId = query.trainerId
    if (query.courseId) where.courseId = query.courseId
    return this.prisma.settlement.findMany({ where, orderBy: { settledAt: 'desc' } })
  }

  /** 人工调整历史结算金额（单笔） */
  async adjust(id: string, data: { adjustedAmount: number; adjustNote: string }) {
    const settlement = await this.prisma.settlement.findUnique({ where: { id } })
    if (!settlement) throw new BusinessException('结算记录不存在', 4094)
    return this.prisma.settlement.update({
      where: { id },
      data: {
        adjustedAmount: data.adjustedAmount,
        adjustNote: data.adjustNote,
        status: 'ADJUSTED',
      },
    })
  }
}