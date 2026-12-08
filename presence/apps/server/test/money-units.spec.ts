import {
  isFenDenominatedOrder,
  orderAmountToFen,
  orderAmountToYuan,
  POINTS_TO_FEN_RATIO,
  POINTS_TO_YUAN_RATIO,
  voucherYuanToFen,
} from '@fullyu/shared'
import { TrainerPortalAdminService } from '../src/modules/trainer-portal/trainer-portal-admin.service'

describe('订单金额单位换算', () => {
  it('课程/候补订单金额列为分，会员卡为元', () => {
    expect(isFenDenominatedOrder('COURSE')).toBe(true)
    expect(isFenDenominatedOrder('WAITLIST')).toBe(true)
    expect(isFenDenominatedOrder('MEMBER_CARD')).toBe(false)
  })

  it('列值 → 分（支付网关口径）', () => {
    // 课程订单列值本身就是分，不能再乘 100（历史 bug：133 元课程被收 13300 元）
    expect(orderAmountToFen('COURSE', 13300)).toBe(13300)
    expect(orderAmountToFen('WAITLIST', 13300)).toBe(13300)
    // 会员卡列值是元，需乘 100
    expect(orderAmountToFen('MEMBER_CARD', 5980)).toBe(598000)
  })

  it('列值 → 元（展示/统计口径）', () => {
    expect(orderAmountToYuan('COURSE', 13300)).toBe(133)
    expect(orderAmountToYuan('WAITLIST', 26600)).toBe(266)
    expect(orderAmountToYuan('MEMBER_CARD', 5980)).toBe(5980)
  })

  it('积分与代金券进入课程链时按分口径放大 100 倍', () => {
    expect(POINTS_TO_YUAN_RATIO).toBe(1)
    expect(POINTS_TO_FEN_RATIO).toBe(100)
    // 50 积分 = 50 元 = 5000 分
    expect(50 * POINTS_TO_FEN_RATIO).toBe(5000)
    expect(voucherYuanToFen(50)).toBe(5000)
    expect(voucherYuanToFen(9.9)).toBe(990)
  })

  it('非法输入按 0 处理，不产生 NaN', () => {
    expect(orderAmountToFen('COURSE', Number('abc'))).toBe(0)
    expect(orderAmountToYuan('MEMBER_CARD', null as any)).toBe(0)
    expect(voucherYuanToFen(undefined as any)).toBe(0)
  })
})

describe('课程提案通过 → 课程价格单位', () => {
  const proposalRow = {
    id: 'proposal_test',
    status: 'SUBMITTED',
    title: '测试课程',
    coverImage: null,
    trainerId: 'trainer_test',
    totalSessions: 1,
    categories: ['放松'],
    targetAudience: [],
    description: '课程介绍',
    goals: null,
    materials: null,
    durationMinutes: 90,
    requirements: null,
  }

  function buildService() {
    const courseCreate = jest.fn(async (_args: any) => ({ id: 'course_test' }))
    const proposalUpdate = jest.fn(async (_args: any) => ({}))
    const tx = { course: { create: courseCreate }, courseProposal: { update: proposalUpdate } }
    const prisma = {
      courseProposal: {
        findUnique: jest.fn(async () => proposalRow),
        update: proposalUpdate,
      },
      venue: { findUnique: jest.fn(async () => ({ id: 'venue_test' })) },
      $transaction: jest.fn(async (fn: (t: any) => Promise<unknown>) => fn(tx)),
    }
    const service = new TrainerPortalAdminService(prisma as any, {} as any)
    return { service, courseCreate, proposalUpdate }
  }

  function approve(service: TrainerPortalAdminService, price: number) {
    return service.approveProposal(
      { adminId: 'admin_test', username: 'tester' } as any,
      proposalRow.id,
      { venueId: 'venue_test', date: '2099-01-01', startTime: '10:00', endTime: '11:30', price, maxCapacity: 10 },
    )
  }

  it('教务填的元换算成分写入课程 originalPrice，提案 finalPrice 仍按元存', async () => {
    const { service, courseCreate, proposalUpdate } = buildService()
    await approve(service, 299)

    const courseData = (courseCreate.mock.calls[0] as any[])[0].data
    expect(courseData.originalPrice).toBe(29900)
    expect(courseData.minCapacity).toBe(5)
    const proposalData = (proposalUpdate.mock.calls[0] as any[])[0].data
    expect(proposalData.finalPrice).toBe(299)
    expect(proposalData.status).toBe('APPROVED')
  })

  it('小数价格四舍五入到分', async () => {
    const { service, courseCreate } = buildService()
    await approve(service, 299.5)
    expect(((courseCreate.mock.calls[0] as any[])[0].data as any).originalPrice).toBe(29950)
  })
})
