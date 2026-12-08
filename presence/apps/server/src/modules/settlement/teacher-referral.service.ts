import { Prisma } from '@prisma/client'
import { BusinessException } from '../../common/exceptions/business.exception'
import { policy } from './teacher-fees.rules'

/** 只能在“创建新用户”的同一事务中调用；老用户登录不进入这里。 */
export async function bindNewStudent(tx: Prisma.TransactionClient, studentUserId: string, rawCode?: string) {
  if (!rawCode) return
  const code = String(rawCode).trim().toUpperCase()
  if (!/^[A-Z0-9]{8,20}$/.test(code)) throw new BusinessException('老师邀请码无效', 4002)
  const invite = await tx.teacherInvite.findUnique({ where: { code } })
  const trainer = invite && await tx.trainerProfile.findUnique({ where: { id: invite.trainerId } })
  if (!invite?.enabled || !trainer || trainer.status !== 'ACTIVE') throw new BusinessException('老师邀请码已失效', 4002)
  if (trainer.userId === studentUserId) throw new BusinessException('不能推荐自己', 4002)
  // create 而非 upsert：归因一旦建立不得覆盖。
  await tx.teacherReferral.create({ data: { studentUserId, trainerId: trainer.id, inviteCode: code } })
}

/** 与支付履约/候补转正同事务落下资格，不等待定时任务，也不因退款释放。 */
export async function lockFirstPaidCourse(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUnique({ where: { id: orderId } })
  if (!order || order.orderType !== 'COURSE' || !order.paymentTime || Number(order.actualPaid) <= 0 || !['PAID', 'COMPLETED', 'REFUNDING', 'REFUNDED'].includes(order.status)) return
  const rows = await tx.$queryRaw<Array<{ trainer_id: string; first_order_id: string | null }>>`SELECT trainer_id, first_order_id FROM teacher_referrals WHERE student_user_id = ${order.userId} FOR UPDATE`
  const referral = rows[0]
  if (!referral || referral.first_order_id) return
  const rule = await tx.teacherFeeRule.findFirst({ where: { scopeKey: `trainer:${referral.trainer_id}`, effectiveAt: { lte: order.paymentTime } }, orderBy: [{ effectiveAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] })
  const defaults = await tx.systemConfig.findUnique({ where: { key: 'teacher_fee_defaults' } })
  if (!rule && !defaults) throw new BusinessException('老师渠道计费配置缺失', 4002)
  const value = defaults?.value as any
  const snapshot = rule ? { ruleId: rule.id, policy: policy(rule.policy) } : { ruleId: 'initial-defaults', policy: policy({ feeMode: 'FIXED', fixedFen: 0, shareBps: value.shareBps, channelBps: value.channelBps, settlementDay: value.settlementDay }) }
  await tx.teacherReferral.update({ where: { studentUserId: order.userId }, data: { firstOrderId: order.id, firstPaidAt: order.paymentTime, policySnapshot: JSON.parse(JSON.stringify(snapshot)) } })
}
