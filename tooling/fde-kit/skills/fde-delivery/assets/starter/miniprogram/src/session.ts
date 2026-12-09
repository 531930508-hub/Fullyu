import deployment from './deployment.json'
import { resolveMiniApi } from '../../src/core/mini-env'

export function apiBase() {
  let version = 'develop'
  // #ifdef MP-WEIXIN
  version = uni.getAccountInfoSync().miniProgram.envVersion
  // #endif
  return resolveMiniApi(import.meta.env.PROD, version, deployment, import.meta.env.VITE_API_BASE)
}

export async function request<T>(path: string, data?: unknown): Promise<T> {
  const url = apiBase() + path
  const stored = uni.getStorageSync('fde-session') as { token?: string; expiresAt?: number } | undefined
  const token = stored?.expiresAt && stored.expiresAt > Date.now() ? stored.token : undefined
  return new Promise((resolve, reject) => uni.request({
    url, method: data === undefined ? 'GET' : 'POST', data: data as Record<string, unknown> | undefined,
    header: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, timeout: 10000,
    success(response) {
      if (response.statusCode === 401) uni.removeStorageSync('fde-session')
      if (response.statusCode < 200 || response.statusCode >= 300) reject(new Error((response.data as { message?: string })?.message ?? '请求失败'))
      else resolve(response.data as T)
    },
    fail: () => reject(new Error('网络暂时不可用，请稍后重试')),
  }))
}

export function rememberSession(session: { token: string; expiresIn: number }) {
  if (!/^[a-f0-9]{64}$/.test(session.token) || !Number.isFinite(session.expiresIn) || session.expiresIn <= 0) throw new Error('服务端会话响应无效')
  uni.setStorageSync('fde-session', { token: session.token, expiresAt: Date.now() + session.expiresIn * 1000 })
}
