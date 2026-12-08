import { Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors';

const MAX_FAILURES = 10;
const WINDOW_MS = 10 * 60 * 1000;
/** 防止攻击者用随机用户名把失败计数表撑爆。 */
const MAX_KEYS = 5000;

/**
 * 登录失败限速：单实例内存计数，重启后清零。
 * CRM 目前单实例部署；多实例时应换成 Redis 等共享存储，否则限速可被负载均衡绕过。
 */
@Injectable()
export class LoginThrottle {
  private readonly failures = new Map<string, number[]>();

  assertAllowed(key: string, now = Date.now()): void {
    if (this.recent(key, now).length >= MAX_FAILURES) {
      throw new ApiError(429, '登录尝试次数过多，请 10 分钟后再试', { code: 'LOGIN_RATE_LIMITED' });
    }
  }

  recordFailure(key: string, now = Date.now()): void {
    const recent = this.recent(key, now);
    recent.push(now);
    this.failures.set(key, recent);
    this.trim(now);
  }

  clear(key: string): void {
    this.failures.delete(key);
  }

  private recent(key: string, now: number): number[] {
    const list = (this.failures.get(key) || []).filter((at) => now - at < WINDOW_MS);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  private trim(now: number): void {
    if (this.failures.size <= MAX_KEYS) return;
    for (const [key, list] of this.failures) {
      if (!list.some((at) => now - at < WINDOW_MS)) this.failures.delete(key);
    }
    while (this.failures.size > MAX_KEYS) {
      const oldest = this.failures.keys().next().value;
      if (oldest === undefined) break;
      this.failures.delete(oldest);
    }
  }
}