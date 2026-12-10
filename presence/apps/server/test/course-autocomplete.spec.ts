import { CourseTasksService } from '../src/modules/course/course-tasks.service'

/**
 * 自动结课：已发布课程过了结束时刻 → 自动置为 COMPLETED。
 * 未达最低人数的课程已由 cancelUnformedCourses 提前取消，
 * 能走到结束时刻的已发布课程视为成功开课，无需人工点击「已结束」。
 */
describe('CourseTasksService.completeEndedCourses 自动结课', () => {
  function build(courses: any[], failIds: string[] = []) {
    const prisma: any = {
      course: { findMany: jest.fn().mockResolvedValue(courses) },
    }
    const setStatus = jest.fn(async (id: string) => {
      if (failIds.includes(id)) throw new Error('状态流转失败')
      return {}
    })
    const service = new CourseTasksService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      { setStatus } as any,
    )
    return { service, prisma, setStatus }
  }

  const course = (id: string, overrides: Record<string, any> = {}) => ({
    id,
    title: `课程-${id}`,
    status: 'PUBLISHED',
    startDate: new Date(2026, 11, 9),
    endDate: new Date(2026, 11, 9),
    startTime: '10:00',
    endTime: '11:00',
    enrollStartAt: null,
    enrollEndAt: null,
    groupDeadline: null,
    currentEnrolled: 3,
    minCapacity: 1,
    ...overrides,
  })

  afterEach(() => {
    jest.useRealTimers()
    delete process.env.TASKS_ENABLED
  })

  it('结束时刻已过的已发布课程自动结课，未结束的保持发布', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 10, 10, 0))
    const ended = course('ended')
    const future = course('future', {
      startDate: new Date(2026, 11, 11),
      endDate: new Date(2026, 11, 11),
    })
    const { service, prisma, setStatus } = build([ended, future])

    const count = await service.completeEndedCourses()

    expect(prisma.course.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'PUBLISHED' }),
      }),
    )
    expect(count).toBe(1)
    expect(setStatus).toHaveBeenCalledTimes(1)
    expect(setStatus).toHaveBeenCalledWith(
      'ended',
      'COMPLETED',
      expect.objectContaining({ source: 'SYSTEM_AUTO' }),
    )
  })

  it('23:00–00:00 的跨天课程到次日 00:00 才结课', async () => {
    const overnight = course('overnight', { startTime: '23:00', endTime: '00:00' })

    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 9, 23, 30))
    const beforeMidnight = build([overnight])
    expect(await beforeMidnight.service.completeEndedCourses()).toBe(0)
    expect(beforeMidnight.setStatus).not.toHaveBeenCalled()

    jest.setSystemTime(new Date(2026, 11, 10, 0, 1))
    const afterMidnight = build([overnight])
    expect(await afterMidnight.service.completeEndedCourses()).toBe(1)
    expect(afterMidnight.setStatus).toHaveBeenCalledWith(
      'overnight',
      'COMPLETED',
      expect.objectContaining({ source: 'SYSTEM_AUTO' }),
    )
  })

  it('成团截止已过且人数不足的课程不结课，交给未成团取消任务处理', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 10, 10, 0))
    const unformed = course('unformed', {
      groupDeadline: new Date(2026, 11, 9, 12, 0),
      currentEnrolled: 1,
      minCapacity: 3,
    })
    const { service, setStatus } = build([unformed])

    expect(await service.completeEndedCourses()).toBe(0)
    expect(setStatus).not.toHaveBeenCalled()
  })

  it('单门课程结课失败不影响其它课程，失败留待下一轮重试', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 10, 10, 0))
    const { service, setStatus } = build([course('bad'), course('ok')], ['bad'])

    const count = await service.completeEndedCourses()

    expect(count).toBe(1)
    expect(setStatus).toHaveBeenCalledTimes(2)
    expect(setStatus).toHaveBeenCalledWith('ok', 'COMPLETED', expect.any(Object))
  })

  it('备用机 TASKS_ENABLED=false 时不扫描不结课', async () => {
    process.env.TASKS_ENABLED = 'false'
    const { service, prisma, setStatus } = build([course('ended')])

    expect(await service.completeEndedCourses()).toBe(0)
    expect(prisma.course.findMany).not.toHaveBeenCalled()
    expect(setStatus).not.toHaveBeenCalled()
  })
})