import { buildTestContext, Seeder, TestContext } from './helpers'
import { CheckinService } from '../src/modules/checkin/checkin.service'
import { ReviewService } from '../src/modules/review/review.service'
import { BusinessException } from '../src/common/exceptions/business.exception'
import { BadRequestException } from '@nestjs/common'

/**
 * 非资金流程：签到名单与手工签到、课程评价。
 */
describe('签到/评价非资金流程', () => {
  let ctx: TestContext
  let seeder: Seeder
  let checkin: CheckinService
  let review: ReviewService
  const courseIds: string[] = []
  let dimensionVersion: string
  let dimensionKeys: string[]
  const scoring = (score: number) => ({ dimensionVersion, scores: Object.fromEntries(dimensionKeys.map(key => [key, score])) })

  beforeAll(async () => {
    ctx = await buildTestContext()
    seeder = new Seeder(ctx.prisma)
    // CheckinService 第 2 个构造参数是 CrmClient（生日回填）；CRM 未配置时它就返回空 Map，
    // 这里给同样的桩，避免把「CRM 连不上」和「签到逻辑」混在一起断言。
    const crm = { getBirthdays: async () => new Map<string, string | null>() } as never
    checkin = new CheckinService(ctx.prisma, crm)
    review = new ReviewService(ctx.prisma)
    const dimensions = (await review.dimensions())!
    dimensionVersion = dimensions.id
    dimensionKeys = (dimensions.dimensions as Array<{ key: string }>).map(d => d.key)
  })

  afterAll(async () => {
    await ctx.prisma.review.deleteMany({ where: { courseId: { in: courseIds } } })
    await ctx.prisma.checkIn.deleteMany({ where: { courseId: { in: courseIds } } })
    await seeder.cleanup()
    await ctx.app.close()
  })

  const paidCourseOrder = async (userId: string, courseId: string, status: 'PAID' | 'CANCELLED' = 'PAID') => {
    const orderNo = await ctx.order.generateOrderNo('COURSE')
    return ctx.prisma.order.create({
      data: {
        orderNo,
        userId,
        courseId,
        orderType: 'COURSE',
        originalPrice: 100,
        actualPaid: 100,
        status,
        paymentTime: status === 'PAID' ? new Date() : null,
      },
    })
  }

  it('签到名单只含有效报名并标记会员卡，手工签到防重复，取消后可重签', async () => {
    const user = await seeder.user()
    const cancelledUser = await seeder.user()
    const start = new Date(Date.now() + 30 * 60 * 1000)
    const hhmm = (d: Date) => `${`${d.getHours()}`.padStart(2, '0')}:${`${d.getMinutes()}`.padStart(2, '0')}`
    const course = await seeder.course({
      startDate: start,
      endDate: new Date(start.getTime() + 3600 * 1000),
      startTime: hhmm(start),
      endTime: hhmm(new Date(start.getTime() + 3600 * 1000)),
    })
    courseIds.push(course!.id)
    await paidCourseOrder(user.id, course!.id)
    await paidCourseOrder(cancelledUser.id, course!.id, 'CANCELLED')

    const roster = await checkin.courseRoster(course!.id)
    expect(roster).toHaveLength(1)
    expect(roster[0]).toMatchObject({ checkedIn: false })
    expect(roster[0].user.id).toBe(user.id)

    // 学员端订单列表也必须回读真实签到状态，否则已完成订单永远显示「待同步」
    const memberOrder = async () =>
      (await ctx.order.findByUser(user.id)).find((o) => o.courseId === course!.id)
    expect((await memberOrder())?.checkedIn).toBe(false)

    await expect(checkin.manualCheckIn(course!.id, cancelledUser.id)).rejects.toBeInstanceOf(
      BusinessException,
    )
    const record = await checkin.manualCheckIn(course!.id, user.id)
    expect(record.method).toBe('MANUAL')
    await expect(checkin.manualCheckIn(course!.id, user.id)).rejects.toBeInstanceOf(BusinessException)
    expect((await checkin.courseRoster(course!.id))[0].checkedIn).toBe(true)
    expect((await memberOrder())?.checkedIn).toBe(true)

    await checkin.cancelCheckIn(course!.id, user.id)
    expect((await checkin.courseRoster(course!.id))[0].checkedIn).toBe(false)
    expect((await memberOrder())?.checkedIn).toBe(false)
    await checkin.cancelCheckIn(course!.id, user.id)
    expect((await checkin.manualCheckIn(course!.id, user.id)).id).toBeTruthy()

    const upcoming = await checkin.upcomingCheckins()
    const entry = upcoming.find((u) => u.course.id === course!.id)
    expect(entry).toBeTruthy()
    expect(entry!.roster[0].checkedIn).toBe(true)

    const searchable = await checkin.checkinCourses(course!.title)
    expect(searchable.some((c) => c.id === course!.id)).toBe(true)
  })

  it('课程评价：仅已报名可评，评分边界，重复提交覆盖，导师统计与删除', async () => {
    const user = await seeder.user()
    const course = await seeder.course()
    courseIds.push(course!.id)

    await expect(
      review.submitReview(user.id, { courseId: course!.id, ...scoring(5) }),
    ).rejects.toBeInstanceOf(BusinessException)
    await paidCourseOrder(user.id, course!.id)

    await expect(
      review.submitReview(user.id, { courseId: course!.id, ...scoring(0) }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      review.submitReview(user.id, { courseId: course!.id, ...scoring(6) }),
    ).rejects.toBeInstanceOf(BadRequestException)

    const first = await review.submitReview(user.id, {
      courseId: course!.id,
      ...scoring(4),
      content: '不错',
    })
    const second = await review.submitReview(user.id, {
      courseId: course!.id,
      ...scoring(5),
      content: '很好',
    })
    expect(second.id).toBe(first.id)
    expect(second).toMatchObject({ rating: 5, content: '很好' })
    expect(await review.courseReviews(course!.id)).toHaveLength(1)
    expect(await review.myReviews(user.id)).toHaveLength(1)

    const trainerStats = await review.trainerReviews(course!.trainerId)
    expect(trainerStats.count).toBe(1)
    expect(trainerStats.avgRating).toBe(5)

    await review.remove(second.id)
    expect(await review.courseReviews(course!.id)).toHaveLength(0)
  })
})
