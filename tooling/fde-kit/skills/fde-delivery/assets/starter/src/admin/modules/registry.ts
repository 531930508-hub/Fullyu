import type { RouteComponent } from 'vue-router'

export interface ModuleManifest {
  id: string
  order: number
  path: string
  title: string
  permission: string
  parentId: string
  component: () => Promise<RouteComponent>
}

export const brand = { name: 'FDE 工作台', mark: 'F', subtitle: 'FOUNDATION · 0.2' }

export const navigationGroups = [
  { id: 'work', title: '工作台', order: 10 },
  { id: 'system', title: '系统管理', order: 20 },
  { id: 'security', title: '安全管理', order: 40, parentId: 'system' },
]

export const modules: ModuleManifest[] = [
  { id: 'inbox', order: 10, parentId: 'work', path: '/inbox', title: '统一待办', permission: 'workflow:inbox:read', component: () => import('./Inbox.vue') },
  { id: 'requests', order: 20, parentId: 'work', path: '/requests', title: '申请记录', permission: 'demo:request:read', component: () => import('./Requests.vue') },
  { id: 'workflows', order: 30, parentId: 'system', path: '/workflows', title: '流程配置', permission: 'workflow:config:write', component: () => import('./Workflows.vue') },
  { id: 'iam', order: 40, parentId: 'security', path: '/iam', title: '组织与权限', permission: 'system:iam:read', component: () => import('./Iam.vue') },
  { id: 'audit', order: 50, parentId: 'security', path: '/audit', title: '操作审计', permission: 'system:audit:read', component: () => import('./Audit.vue') },
].sort((left, right) => left.order - right.order)
