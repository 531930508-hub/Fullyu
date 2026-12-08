import { checkNotifyAmount } from '../src/modules/payment/payment-notify.guard'

describe('支付回调金额校验', () => {
  it('课程订单：网关金额（分）与订单应付一致时放行', () => {
    expect(checkNotifyAmount('COURSE', 19900, 19900)).toEqual({ ok: true, expectedFen: 19900 })
  })

  it('课程订单：网关金额少于应付时拒绝', () => {
    expect(checkNotifyAmount('COURSE', 19900, 9900)).toEqual({
      ok: false,
      expectedFen: 19900,
      actualFen: 9900,
      reason: 'MISMATCH',
    })
  })

  it('存量畅练卡订单金额列为元：按分换算后再比较', () => {
    expect(checkNotifyAmount('MEMBER_CARD', 199, 19900)).toEqual({ ok: true, expectedFen: 19900 })
  })

  it('回调缺失金额时拒绝，不能按 0 默认放行', () => {
    expect(checkNotifyAmount('COURSE', 19900, undefined)).toEqual({
      ok: false,
      expectedFen: 19900,
      actualFen: null,
      reason: 'MISSING',
    })
  })

  it('回调金额非正整数时拒绝', () => {
    expect(checkNotifyAmount('COURSE', 19900, 19900.5)).toMatchObject({
      ok: false,
      reason: 'MISSING',
    })
    expect(checkNotifyAmount('COURSE', 19900, 0)).toMatchObject({ ok: false, reason: 'MISSING' })
  })
})