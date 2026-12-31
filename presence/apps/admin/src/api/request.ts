import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios'
import { message } from 'ant-design-vue'

/** 后端统一响应结构 { code, message, data } */
export interface ApiEnvelope<T = any> {
  code: number
  message: string
  data: T
}

const service: AxiosInstance = axios.create({
  baseURL: '/api/v1',
  timeout: 20000,
})

/** 请求拦截器：注入 Bearer token */
service.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('admin_token')
    if (token) {
      config.headers = config.headers || {}
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error),
)

/**
 * 登录态失效回调：stores/auth 模块加载时注册 useAuthStore().logout。
 * 请求层不静态 import store（stores/auth → api/auth → 本文件会成环）。
 */
let authExpiredHandler: (() => void) | null = null
export function setAuthExpiredHandler(handler: () => void) {
  authExpiredHandler = handler
}

/** 跳转登录（去重，避免并发 401 重复提示与跳转） */
let redirecting = false
function goLogin() {
  // 内存 store 与 localStorage 必须一起清：路由守卫读 store，残留 token 会把 #/login 弹回首页
  authExpiredHandler?.()
  localStorage.removeItem('admin_token')
  localStorage.removeItem('admin_name')
  localStorage.removeItem('admin_permissions')
  localStorage.removeItem('admin_profile')
  if (redirecting) return
  if (window.location.hash.startsWith('#/login')) return
  redirecting = true
  message.error('登录已过期，请重新登录')
  window.location.hash = '#/login'
  setTimeout(() => {
    redirecting = false
  }, 1000)
}

/** 响应拦截器：解包 envelope，统一错误处理，401 跳登录 */
service.interceptors.response.use(
  (response) => {
    const body = response.data as ApiEnvelope
    // 非标准结构（如文件流）直接返回原始 data
    if (body == null || typeof body !== 'object' || !('code' in body)) {
      return body
    }
    if (body.code === 0) {
      return body.data
    }
    // 业务错误
    message.error(body.message || '请求失败')
    return Promise.reject(new Error(body.message || '请求失败'))
  },
  (error) => {
    const status = error?.response?.status
    if (status === 401) {
      goLogin()
    } else if (status === 403) {
      message.error('没有权限执行该操作')
    } else {
      const msg = error?.response?.data?.message || error.message || '网络错误'
      message.error(msg)
    }
    return Promise.reject(error)
  },
)

/** 泛型请求封装：返回解包后的 data */
export function request<T = any>(config: AxiosRequestConfig): Promise<T> {
  return service.request<any, T>(config)
}

export function get<T = any>(url: string, params?: any): Promise<T> {
  return request<T>({ method: 'GET', url, params })
}

export function post<T = any>(url: string, data?: any): Promise<T> {
  return request<T>({ method: 'POST', url, data })
}

export function put<T = any>(url: string, data?: any): Promise<T> {
  return request<T>({ method: 'PUT', url, data })
}

export function del<T = any>(url: string, params?: any): Promise<T> {
  return request<T>({ method: 'DELETE', url, params })
}

export default service
