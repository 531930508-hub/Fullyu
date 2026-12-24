import { CourseService } from '../src/modules/course/course.service'

function course(overrides: Record<string, any>) {
  return {
    id: overrides.id,
    status: 'PUBLISHED',
    startDate: new Date(2026, 9, 26),
    endDate: null,
    startTime: '16:00',
    endTime: '17:00',
    enrollStartAt: null,
    enrollEndAt: null,
    title: overrides.id,
    trainer: null,
    venue: null,
    ...overrides,
  }
}

function buildService(rows: any[], pending: Array<{ courseId: string; count: number }> = []) {
  const prisma = {
    course: {
      findMany: jest.fn().mockResolvedValue(rows),
    },
    // 后台列表附带心愿数聚合：本用例不关心，返回空即可
    courseWish: {
      groupBy: jest.fn().mockResolvedValue([]),
    },
    order: {
      groupBy: jest.fn().mockResolvedValue(
        pending.map((item) => ({ courseId: item.courseId, _count: { _all: item.count } })),
      ),
    },
  }
  return new CourseService(prisma as any, { reconcileCourse: jest.fn().mockResolvedValue({}) } as any, { courseWishReleased: jest.fn().mockResolvedValue(true) } as any)
}

describe('发现流课程生命周期过滤', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 9, 26, 18, 0, 0))
  })
  afterEach(() => jest.useRealTimers())

  it('16–17 点的课在 18 点不再出现在发现列表', async () => {
    const service = buildService([
      course({ id: 'ended' }),
      course({ id: 'ongoing', startTime: '17:30', endTime: '19:00' }),
    ])
    const result = await service.findPublished({ page: 1, pageSize: 10 })
    expect(result.items.map((item) => item.id)).toEqual(['ongoing'])
    expect(result.total).toBe(1)
    expect(result.items[0].phase).toBe('ONGOING')
  })

  it('往期回顾同时包含自然结束的发布课程与自动结课的 COMPLETED 课程', async () => {
    const service = buildService([
      course({ id: 'auto-completed', status: 'COMPLETED' }),
      course({ id: 'ended-published', status: 'PUBLISHED' }),
      course({ id: 'live', startTime: '17:30', endTime: '19:00' }),
      course({ id: 'cancelled', status: 'CANCELLED' }),
    ])
    const result = await service.findPublished({ page: 1, pageSize: 10, scope: 'history' })
    expect(result.items.map((item) => item.id).sort()).toEqual(['auto-completed', 'ended-published'])
    expect(result.items.find((item) => item.id === 'auto-completed')?.phase).toBe('COMPLETED')
  })

  it('报名截止的课程仍展示状态，草稿/已完成不进入发现流', async () => {
    const service = buildService([
      course({
        id: 'closed',
        startTime: '20:00',
        endTime: '21:00',
        enrollEndAt: new Date(2026, 9, 26, 11, 0, 0),
      }),
      course({ id: 'draft', status: 'DRAFT', startTime: '20:00', endTime: '21:00' }),
      course({ id: 'completed', status: 'COMPLETED' }),
    ])
    const result = await service.findPublished({ page: 1, pageSize: 10 })
    expect(result.items.map((item) => item.id)).toEqual(['closed'])
    expect(result.items[0].phase).toBe('ENROLL_CLOSED')
    expect(result.items[0].bookable).toBe(false)
  })

  it('过滤已结束课程后再分页，总数与实际可见课程一致', async () => {
    const service = buildService([
      course({ id: 'ended-1' }),
      course({ id: 'live-1', startTime: '17:30', endTime: '19:00' }),
      course({ id: 'ended-2' }),
      course({ id: 'live-2', startTime: '18:30', endTime: '20:00' }),
      course({ id: 'live-3', startTime: '19:00', endTime: '20:30' }),
    ])
    const first = await service.findPublished({ page: 1, pageSize: 2 })
    const second = await service.findPublished({ page: 2, pageSize: 2 })
    expect(first.total).toBe(3)
    expect(first.totalPages).toBe(2)
    expect(first.items.map((item) => item.id)).toEqual(['live-1', 'live-2'])
    expect(second.items.map((item) => item.id)).toEqual(['live-3'])
  })
})

describe('发现流卡片档位摘要', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 9, 26, 18, 0, 0))
  })
  afterEach(() => jest.useRealTimers())

  const tiers = [
    { seatFrom: 1, seatTo: 2, price: 30000 },
    { seatFrom: 3, seatTo: 4, price: 33000 },
    { seatFrom: 5, seatTo: 8, price: 36000 },
  ]

  it('按当前顺序位取档位价，并给出优惠档剩余席位', async () => {
    const service = buildService([
      course({
        id: 'tiered',
        startTime: '20:00',
        endTime: '21:00',
        originalPrice: 36000,
        currentEnrolled: 1,
        maxCapacity: 8,
        priceTiers: tiers,
      }),
    ])
    const item = (await service.findPublished({ page: 1, pageSize: 10 })).items[0]
    expect(item.currentPrice).toBe(30000)
    expect(item.availableSeats).toBe(7)
    expect(item.discountTier).toBe(true)
    expect(item.tierSeatsLeft).toBe(1)
  })

  it('待支付占位推进档位顺序位与可售余位', async () => {
    const service = buildService(
      [
        course({
          id: 'tiered',
          startTime: '20:00',
          endTime: '21:00',
          originalPrice: 36000,
          currentEnrolled: 1,
          maxCapacity: 8,
          priceTiers: tiers,
        }),
      ],
      [{ courseId: 'tiered', count: 1 }],
    )
    const item = (await service.findPublished({ page: 1, pageSize: 10 })).items[0]
    expect(item.currentPrice).toBe(33000)
    expect(item.availableSeats).toBe(6)
    expect(item.tierSeatsLeft).toBe(2)
  })

  it('课程席位先卖完时不算优惠档收尾', async () => {
    const service = buildService([
      course({
        id: 'small',
        startTime: '20:00',
        endTime: '21:00',
        originalPrice: 36000,
        currentEnrolled: 0,
        maxCapacity: 3,
        priceTiers: [
          { seatFrom: 1, seatTo: 8, price: 30000 },
          { seatFrom: 9, seatTo: 10, price: 36000 },
        ],
      }),
    ])
    const item = (await service.findPublished({ page: 1, pageSize: 10 })).items[0]
    expect(item.currentPrice).toBe(30000)
    expect(item.availableSeats).toBe(3)
    expect(item.discountTier).toBe(true)
    expect(item.tierSeatsLeft).toBeNull()
  })

  it('无阶梯价时回退原价，满员时可售余位为 0', async () => {
    const service = buildService([
      course({
        id: 'plain',
        startTime: '20:00',
        endTime: '21:00',
        originalPrice: 16000,
        currentEnrolled: 8,
        maxCapacity: 8,
      }),
    ])
    const item = (await service.findPublished({ page: 1, pageSize: 10 })).items[0]
    expect(item.currentPrice).toBe(16000)
    expect(item.availableSeats).toBe(0)
    expect(item.discountTier).toBe(false)
    expect(item.tierSeatsLeft).toBeNull()
  })
})
