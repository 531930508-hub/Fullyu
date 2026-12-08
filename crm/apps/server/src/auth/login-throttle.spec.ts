import { ApiError } from '../common/errors';
import { LoginThrottle } from './login-throttle';

describe('登录限速：同一账号连续失败后短暂拒绝', () => {
  const now = new Date('2026-12-09T10:00:00+08:00').getTime();

  it('连续 10 次失败后拒绝，窗口过后自动恢复', () => {
    const throttle = new LoginThrottle();
    for (let i = 0; i < 10; i += 1) {
      expect(() => throttle.assertAllowed('13800001001', now + i)).not.toThrow();
      throttle.recordFailure('13800001001', now + i);
    }

    expect(() => throttle.assertAllowed('13800001001', now + 10)).toThrow(ApiError);
    try {
      throttle.assertAllowed('13800001001', now + 10);
    } catch (error) {
      expect((error as ApiError).statusCode).toBe(429);
      expect((error as ApiError).code).toBe('LOGIN_RATE_LIMITED');
    }
    // 其他账号不受影响
    expect(() => throttle.assertAllowed('13800001002', now + 10)).not.toThrow();
    // 超过 10 分钟窗口后恢复
    expect(() => throttle.assertAllowed('13800001001', now + 10 * 60 * 1000 + 1)).not.toThrow();
  });

  it('登录成功后清零，之前的失败不再累计', () => {
    const throttle = new LoginThrottle();
    for (let i = 0; i < 9; i += 1) throttle.recordFailure('user', now + i);
    throttle.clear('user');
    for (let i = 0; i < 9; i += 1) {
      expect(() => throttle.assertAllowed('user', now + 20 + i)).not.toThrow();
      throttle.recordFailure('user', now + 20 + i);
    }
  });
});