/**
 * 联合权益（轻疗 499）推送配置（时叙）。
 *
 * 轻疗支付成功后按 X-Fy 推送契约投递「待领取」与退款撤销请求。
 * 未配置密钥时接口返回 503；密钥只从环境变量读取，不写入源码、日志或测试快照。
 * JOINT_BENEFIT_COUPON_ID 指向运营在后台建好的「免费茶饮券」模板：
 * 未配置时推送照常入库，登录领取先积压（不阻断登录），配置后自动补发。
 */

export type JointBenefitConfig = {
  keyId: string;
  secret: string;
  couponId: string;
};

const KEY_ID = /^[A-Za-z0-9._:-]{1,64}$/;

export function readJointBenefitConfig(
  env: NodeJS.ProcessEnv = process.env
): JointBenefitConfig | null {
  const keyId = (env.JOINT_BENEFIT_KEY_ID || '').trim();
  const secret = (env.JOINT_BENEFIT_SECRET || '').trim();
  const couponId = (env.JOINT_BENEFIT_COUPON_ID || '').trim();

  if (!keyId && !secret) return null;
  if (!KEY_ID.test(keyId)) {
    throw new Error('[config] JOINT_BENEFIT_KEY_ID 缺失或格式不正确');
  }
  if (secret.length < 16) {
    throw new Error('[config] JOINT_BENEFIT_SECRET 缺失或少于 16 位');
  }
  if (couponId.length > 64) {
    throw new Error('[config] JOINT_BENEFIT_COUPON_ID 过长');
  }
  return { keyId, secret, couponId };
}