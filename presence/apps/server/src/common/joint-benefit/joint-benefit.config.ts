/**
 * 联合权益内部推送配置（在场）。
 *
 * 轻疗支付成功后按 X-Fy 推送契约投递「待领取」记录与退款撤销请求。
 * 未配置密钥时接口返回 503；密钥只从环境变量读取，不写入源码、日志或测试快照。
 */

export interface JointBenefitConfig {
  keyId: string
  secret: string
}

const KEY_ID = /^[A-Za-z0-9._:-]{1,64}$/

export function readJointBenefitConfig(
  env: Record<string, string | undefined>,
): JointBenefitConfig | null {
  const keyId = (env.JOINT_BENEFIT_KEY_ID || '').trim()
  const secret = (env.JOINT_BENEFIT_SECRET || '').trim()

  if (!keyId && !secret) return null
  if (!KEY_ID.test(keyId)) {
    throw new Error('[config] JOINT_BENEFIT_KEY_ID 缺失或格式不正确')
  }
  if (secret.length < 16) {
    throw new Error('[config] JOINT_BENEFIT_SECRET 缺失或少于 16 位')
  }
  return { keyId, secret }
}