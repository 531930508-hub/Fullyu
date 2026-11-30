import { PERMISSIONS } from '@fullyu/shared'

describe('finance group permissions', () => {
  const codes = PERMISSIONS.map((p) => p.code)

  it.each([
    'finance:group:view',
    'finance:group:import',
    'finance:group:match',
    'finance:voucher:generate',
    'finance:voucher:confirm',
    'finance:voucher:export',
    'finance:exception:manage',
    'finance:group:settings',
  ])('contains %s', (code) => {
    expect(codes).toContain(code)
  })
})
