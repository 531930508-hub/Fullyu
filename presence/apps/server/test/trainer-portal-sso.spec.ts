import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { TrainerPortalService } from '../src/modules/trainer-portal/trainer-portal.service'
import { PasswordPolicyService } from '../src/common/password-policy.service'
import { StorageService } from '../src/common/storage/storage.service'

/**
 * 导师门户免密进门户（微信已登录小程序时用会员会话换导师令牌）。
 * 准入必须与手机号密码登录一致：只认同一用户记录上的 isTrainer + ACTIVE 导师档案。
 */
describe('导师门户：微信登录态免密进门户（ssoLogin）', () => {
  const SECRET = 'sso-unit-test-secret'
  const config = new ConfigService({ JWT_SECRET: SECRET })
  const jwt = new JwtService({ secret: SECRET })
  const makeService = (prisma: any) =>
    new TrainerPortalService(
      prisma as any,
      jwt,
      config,
      new PasswordPolicyService(config),
      new StorageService(config),
    )

  it('在职导师：用会员 userId 换到导师令牌，载荷与手机号密码登录一致', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u1',
          phone: '13800000001',
          mustChangePassword: true,
          isTrainer: true,
          trainerProfile: { id: 't1', displayName: '张老师', status: 'ACTIVE' },
        }),
      },
    }

    const res = await makeService(prisma).ssoLogin('u1')

    expect(prisma.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u1' } }))
    expect(res.trainer).toEqual({ id: 't1', displayName: '张老师' })
    expect(res.mustChangePassword).toBe(true)
    expect(jwt.verify(res.token, { secret: SECRET })).toMatchObject({
      sub: 'u1',
      type: 'trainer',
      trainerId: 't1',
      phone: '13800000001',
    })
  })

  it('微信账号不是导师或查无此人：拒绝签发', async () => {
    const cases = [
      null,
      { id: 'u2', phone: '13800000002', mustChangePassword: false, isTrainer: false, trainerProfile: null },
      { id: 'u3', phone: '13800000003', mustChangePassword: false, isTrainer: true, trainerProfile: null },
    ]
    for (const user of cases) {
      const prisma = { user: { findUnique: jest.fn().mockResolvedValue(user) } }
      await expect(makeService(prisma).ssoLogin('u-x')).rejects.toMatchObject({ bizCode: 4001 })
    }
  })

  it('导师档案已停用：拒绝签发', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u4',
          phone: '13800000004',
          mustChangePassword: false,
          isTrainer: true,
          trainerProfile: { id: 't4', displayName: '李老师', status: 'RESIGNED' },
        }),
      },
    }
    await expect(makeService(prisma).ssoLogin('u4')).rejects.toMatchObject({ bizCode: 4003 })
  })
})
