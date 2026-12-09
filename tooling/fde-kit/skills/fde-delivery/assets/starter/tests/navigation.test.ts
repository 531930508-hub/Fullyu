import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

async function navigation() {
  const url = new URL('../src/admin/shell/navigation.ts', import.meta.url)
  assert.ok(existsSync(url), '分级菜单能力尚未实现')
  return import(url.href)
}

const entries = [
  { id: 'system', title: '系统管理', order: 20 },
  { id: 'security', title: '安全管理', order: 20, parentId: 'system' },
  { id: 'iam', title: '组织与权限', order: 10, parentId: 'security', path: '/iam', permission: 'iam:read' },
  { id: 'work', title: '工作台', order: 10 },
  { id: 'inbox', title: '统一待办', order: 10, parentId: 'work', path: '/inbox', permission: 'inbox:read' },
  { id: 'requests', title: '申请记录', order: 20, parentId: 'work', path: '/requests', permission: 'requests:read' },
]

test('菜单按声明排序并递归隐藏无权叶子及空祖先', async () => {
  const { buildNavigation } = await navigation()
  const full = buildNavigation(entries, () => true)
  assert.deepEqual(full.map((item: { key: string }) => item.key), ['work', 'system'])
  assert.equal(full[1].children[0].children[0].path, '/iam')
  const limited = buildNavigation(entries, (permission: string) => permission === 'inbox:read')
  assert.deepEqual(limited.map((item: { key: string }) => item.key), ['work'])
  assert.deepEqual(limited[0].children.map((item: { key: string }) => item.key), ['/inbox'])
  assert.deepEqual(buildNavigation(entries, () => false), [])
})

test('深链展开所有祖先，首页只指向首个有权限的页面', async () => {
  const { buildNavigation, ancestorKeys, firstPage } = await navigation()
  const menu = buildNavigation(entries, () => true)
  assert.deepEqual(ancestorKeys(menu, '/iam'), ['system', 'security'])
  assert.deepEqual(ancestorKeys(menu, '/missing'), [])
  assert.equal(firstPage(menu), '/inbox')
  assert.equal(firstPage(buildNavigation(entries, (permission: string) => permission === 'iam:read')), '/iam')
  assert.equal(firstPage([]), '/forbidden')
})
