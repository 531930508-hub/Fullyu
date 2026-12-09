import { fenToYuan } from './money.js'

export type PaymentStatus = 'PENDING' | 'PAID' | 'CLOSED' | 'FAILED' | 'REFUND_PENDING' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'REVIEW'
export interface PaymentState {
  status: PaymentStatus
  amountFen: number
  refundedFen: number
  pendingRefundFen?: number
  events: string[]
}
export interface PaymentEvent {
  id: string
  kind: 'UNKNOWN' | 'PAID' | 'CLOSED' | 'FAILED' | 'REFUND_REQUESTED' | 'REFUNDED' | 'REFUND_FAILED'
  amountFen?: number
}

export function applyPaymentEvent(state: PaymentState, event: PaymentEvent): PaymentState {
  if (!event.id) throw new Error('缺少渠道事件编号')
  fenToYuan(state.amountFen)
  fenToYuan(state.refundedFen)
  if (state.refundedFen > state.amountFen) throw new Error('退款金额异常')
  if (state.events.includes(event.id)) return state
  const next = { ...state, events: [...state.events, event.id] }
  if (event.kind === 'UNKNOWN' || state.status === 'REVIEW') return next
  if (event.kind === 'PAID') {
    if (event.amountFen !== state.amountFen) throw new Error('支付金额不一致')
    if (state.status === 'PENDING') next.status = 'PAID'
    else if (state.status === 'CLOSED' || state.status === 'FAILED') next.status = 'REVIEW'
  } else if (event.kind === 'CLOSED' || event.kind === 'FAILED') {
    if (state.status === 'PENDING') next.status = event.kind
    else if (state.status !== event.kind) next.status = 'REVIEW'
  } else if (event.kind === 'REFUND_REQUESTED') {
    if (state.status === 'REFUND_PENDING') throw new Error('退款处理中')
    if (!['PAID', 'PARTIALLY_REFUNDED'].includes(state.status)) throw new Error('当前状态不可退款')
    fenToYuan(event.amountFen!)
    if (!event.amountFen || event.amountFen > state.amountFen - state.refundedFen) throw new Error('超出可退金额')
    next.pendingRefundFen = event.amountFen
    next.status = 'REFUND_PENDING'
  } else if (event.kind === 'REFUNDED') {
    if (state.status !== 'REFUND_PENDING' || event.amountFen !== state.pendingRefundFen) next.status = 'REVIEW'
    else {
      next.refundedFen += event.amountFen!
      next.status = next.refundedFen === next.amountFen ? 'REFUNDED' : 'PARTIALLY_REFUNDED'
      delete next.pendingRefundFen
    }
  } else if (event.kind === 'REFUND_FAILED') {
    if (state.status !== 'REFUND_PENDING') next.status = 'REVIEW'
    else {
      next.status = state.refundedFen ? 'PARTIALLY_REFUNDED' : 'PAID'
      delete next.pendingRefundFen
    }
  }
  return next
}
