import { AuthController } from './auth.controller'

function makeController(calls: unknown[][]) {
  const authService = {
    changePassword: async (...args: unknown[]) => {
      calls.push(args)
      return { ok: true }
    },
  }
  return new AuthController(authService as never)
}

describe('自助修改密码', () => {
  it('拒绝少于 8 位的新密码，且不落到业务服务', async () => {
    const calls: unknown[][] = []
    const controller = makeController(calls)
    await expect(
      controller.changePassword(
        { oldPassword: 'old-pass', newPassword: '1234567' },
        { id: 'staff-1' } as never,
      ),
    ).rejects.toMatchObject({ statusCode: 400, message: '新密码至少 8 位' })
    expect(calls).toHaveLength(0)
  })

  it('8 位新密码正常提交', async () => {
    const calls: unknown[][] = []
    const controller = makeController(calls)
    await expect(
      controller.changePassword(
        { oldPassword: 'old-pass', newPassword: '12345678' },
        { id: 'staff-1' } as never,
      ),
    ).resolves.toEqual({ ok: true })
    expect(calls).toEqual([['staff-1', 'old-pass', '12345678']])
  })
})