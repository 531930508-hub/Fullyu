import { orderAmountToFen } from '@fullyu/shared'

export type NotifyAmountCheck =
  | { ok: true; expectedFen: number }
  | {
      ok: false
      expectedFen: number
      actualFen: number | null
      reason: 'MISSING' | 'MISMATCH'
    }

/**
 * 支付成功回调的金额闸门：网关回报的订单金额必须与本地应付金额（分）完全一致。
 * 缺失、非整数或 ≤0 的回报一律拒绝，避免「金额被改小/串单」的回调触发履约或退款。
 */
export function checkNotifyAmount(
  orderType: string,
  actualPaidColumn: number,
  notifyTotalFen: number | undefined,
): NotifyAmountCheck {
  const expectedFen = orderAmountToFen(orderType, actualPaidColumn)
  const actualFen =
    typeof notifyTotalFen === 'number' && Number.isInteger(notifyTotalFen) && notifyTotalFen > 0
      ? notifyTotalFen
      : null
  if (actualFen === null) return { ok: false, expectedFen, actualFen, reason: 'MISSING' }
  if (actualFen !== expectedFen) return { ok: false, expectedFen, actualFen, reason: 'MISMATCH' }
  return { ok: true, expectedFen }
}