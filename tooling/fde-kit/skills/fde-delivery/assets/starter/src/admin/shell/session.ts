import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api, ApiError } from './api'

export interface CurrentUser { id: string; name: string; login: string; orgId: string; permissions: string[] }
export const useSession = defineStore('session', () => {
  const user = ref<CurrentUser | null>(null)
  const can = (permission: string) => Boolean(user.value?.permissions.includes(permission))
  async function refresh() {
    try { user.value = await api<CurrentUser>('/me') }
    catch (error) { if (error instanceof ApiError && error.status === 401) user.value = null; else throw error }
  }
  return { user, can, refresh }
})
