import { createRouter, createWebHistory } from 'vue-router'
import { message } from 'ant-design-vue'
import { modules, navigationGroups } from '../modules/registry'
import { buildNavigation, firstPage } from './navigation'
import { useSession } from './session'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('./Login.vue') },
    { path: '/forbidden', component: () => import('./Forbidden.vue') },
    ...modules.map(module => ({ path: module.path, name: module.id, component: module.component, meta: { permission: module.permission } })),
    { path: '/:pathMatch(.*)*', component: () => import('./Forbidden.vue'), meta: { home: true } },
  ],
})
router.beforeEach(async to => {
  if (to.path === '/login') return true
  const session = useSession()
  try { await session.refresh() }
  catch {
    message.error('暂时无法验证登录状态，请检查网络后重试')
    return false
  }
  if (!session.user) return '/login'
  if (to.meta.home) return firstPage(buildNavigation([...navigationGroups, ...modules], permission => session.can(permission)))
  if (to.meta.permission && !session.can(String(to.meta.permission))) return '/forbidden'
  return true
})
