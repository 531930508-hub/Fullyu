import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../common/prisma.service'
import { BusinessException } from '../../common/exceptions/business.exception'
import { integer, validateDimensions } from '../settlement/teacher-fees.rules'

@Injectable()
export class ReviewService {
  constructor(private readonly prisma: PrismaService) {}

  /** 后台评价列表（可按课程过滤） */
  async adminList(courseId?: string) {
    const where: any = {}
    if (courseId) where.courseId = courseId
    return this.prisma.review.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { nickname: true, avatar: true } },
        course: { select: { title: true } },
      },
    })
  }

  /** 课程评价（小程序端） */
  async courseReviews(courseId: string) {
    return this.prisma.review.findMany({
      where: { courseId },
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { nickname: true, avatar: true } } },
    })
  }

  async remove(id: string) {
    await this.prisma.review.delete({ where: { id } })
    return { success: true }
  }

  async dimensions() {
    return this.prisma.reviewDimensionVersion.findFirst({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })
  }

  async setDimensions(input: unknown, operator: string) {
    return this.prisma.reviewDimensionVersion.create({ data: { dimensions: validateDimensions(input), createdBy: operator } })
  }

  /** 新评价按版本保存维度及均分，历史单一星级不伪造维度。 */
  async submitReview(userId: string, dto: { courseId: string; rating?: number; content?: string; dimensionVersion?: string; scores?: Record<string, number> }) {
    if (!dto?.courseId) throw new BusinessException('缺少课程ID', 4001)
    const current = await this.dimensions()
    if (!current || dto.dimensionVersion !== current.id) throw new BusinessException('评价维度已更新，请刷新后重新评分', 4002)
    const dimensions = validateDimensions(current.dimensions)
    if (!dto.scores || Object.keys(dto.scores).length !== dimensions.length || dimensions.some(d => !(d.key in dto.scores!))) throw new BusinessException('请完整填写所有评分维度', 4002)
    const scores = Object.fromEntries(dimensions.map(d => [d.key, integer(dto.scores![d.key], d.label, 1, 5)]))
    const average = Object.values(scores).reduce((sum, n) => sum + n, 0) / dimensions.length
    const rating = Math.round(average)
    const dimensional = { dimensionVersion: current.id, dimensionScores: { dimensions, scores, average } }
    if (typeof dto.content !== 'undefined' && (typeof dto.content !== 'string' || dto.content.length > 2000)) throw new BusinessException('评价文字最多2000字', 4002)
    const order = await this.prisma.order.findFirst({
      where: { userId, courseId: dto.courseId, orderType: 'COURSE', status: { in: ['PAID', 'COMPLETED'] } },
    })
    if (!order) throw new BusinessException('未报名该课程，无法评价', 4090)
    const content = dto.content?.trim() || null
    return this.prisma.review.upsert({
      where: { userId_courseId: { userId, courseId: dto.courseId } },
      create: { userId, courseId: dto.courseId, rating, content, ...dimensional },
      update: { rating, content, ...dimensional },
    })
  }

  /** 我的评价列表（小程序端） */
  async myReviews(userId: string) {
    return this.prisma.review.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { course: { select: { id: true, title: true, coverImage: true } } },
    })
  }

  /** 导师评价与评分统计（该导师所有课程的评价） */
  async trainerReviews(trainerId: string) {
    const reviews = await this.prisma.review.findMany({
      where: { course: { trainerId } },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { nickname: true, avatar: true } },
        course: { select: { title: true } },
      },
    })
    const count = reviews.length
    const avg = count ? reviews.reduce((s, r) => s + (Number((r.dimensionScores as any)?.average) || r.rating), 0) / count : 0
    return { count, avgRating: Number(avg.toFixed(1)), reviews }
  }
}
