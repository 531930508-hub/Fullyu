import { get, put } from './request'

/** 历史结算列表（只读，旧版按小时结算） */
export function listSettlements(trainerId?: string) {
  return get('/settlements', { trainerId })
}

/** 人工调整历史结算（单笔） */
export function adjustSettlement(id: string, body: { adjustedAmount: number; adjustNote: string }) {
  return put(`/settlements/${id}/adjust`, body)
}