import { ReviewService } from '../src/modules/review/review.service'
import { AuthService } from '../src/modules/auth/auth.service'

const version = { id: 'v1', dimensions: [{ key: 'teaching', label: '教学质量' }, { key: 'content', label: '课程内容' }, { key: 'environment', label: '环境体验' }, { key: 'service', label: '服务态度' }] }
describe('四维评价与注册归因契约', () => {
  const upsert = jest.fn(async (a: any) => a.create)
  const db: any = { reviewDimensionVersion: { findFirst: async () => version, findUnique: async () => version }, order: { findFirst: async () => ({ id: 'paid' }) }, review: { upsert } }
  const review = new ReviewService(db)
  it('等权平均保留精确分数与维度名称快照，不能被单维rating覆盖', async () => {
    const result = await review.submitReview('u', { courseId: 'c', rating: 1, dimensionVersion: 'v1', scores: { teaching: 5, content: 4, environment: 4, service: 2 } } as any)
    expect(result.rating).toBe(4)
    expect((result.dimensionScores as any).average).toBe(3.75)
    expect((result.dimensionScores as any).dimensions).toEqual(version.dimensions)
  })
  it('启用维度后缺维度和小数/越界评分拒绝，而不是默认五星', async () => {
    await expect(review.submitReview('u', { courseId: 'c', rating: 5 } as any)).rejects.toThrow()
    await expect(review.submitReview('u', { courseId: 'c', dimensionVersion: 'v1', scores: { teaching: 5, content: 4, environment: 4, service: 5.1 } } as any)).rejects.toThrow()
  })
  it('提交时版本过期明确提示重新评分', async () => {
    await expect(review.submitReview('u', { courseId: 'c', rating: 4, dimensionVersion: 'old', scores: { teaching: 4, content: 4, environment: 4, service: 4 } } as any)).rejects.toThrow(/更新/)
  })
  it('新注册和邀请码绑定同一事务；老账号不会重新归因', async () => {
    let user: any = null
    const createReferral = jest.fn(async (v: any) => v.data)
    const tx: any = {
      user: { create: async ({ data }: any) => (user = { id: 'new', ...data }), findFirst: async () => user },
      teacherInvite: { findUnique: async () => ({ trainerId: 't', enabled: true }) },
      trainerProfile: { findUnique: async () => ({ id: 't', userId: 'teacher', status: 'ACTIVE' }) },
      teacherReferral: { create: createReferral },
    }
    const prisma: any = { ...tx, $transaction: async (f: any) => f(tx) }
    const auth = new AuthService(prisma, { sign: () => 'synthetic' } as any, { get: () => undefined } as any, { code2Session: async () => ({ openid: 'test-open' }), getPhoneNumber: async () => '19900000001' } as any, {} as any, {} as any)
    jest.spyOn(auth as any, 'syncCrmIdentity').mockResolvedValue(false)
    await (auth.wechatPhoneLogin as any)('l', 'p', 'ABCDEFGH')
    expect(createReferral).toHaveBeenCalledTimes(1)
    await (auth.wechatPhoneLogin as any)('l', 'p', 'ZZZZZZZZ')
    expect(createReferral).toHaveBeenCalledTimes(1)
  })
})
