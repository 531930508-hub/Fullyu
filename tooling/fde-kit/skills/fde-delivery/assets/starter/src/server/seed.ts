import type { PrismaClient } from '@prisma/client'
import { hashPassword, permissions } from './security.js'

export async function seedDemo(db: PrismaClient, password: string) {
  if (password.length < 12 || password.length > 128) throw new Error('隔离演示密码须为12至128位')
  if (await db.organization.count()) throw new Error('数据库非空，拒绝覆盖')
  const ownerHash = await hashPassword(password)
  const reviewerHash = await hashPassword(password)
  const otherHash = await hashPassword(password)
  await db.$transaction(async tx => {
    const alpha = await tx.organization.create({ data: { name: '演示组织 A' } })
    const beta = await tx.organization.create({ data: { name: '演示组织 B' } })
    const ownerRole = await tx.role.create({ data: { orgId: alpha.id, name: '组织管理员', permissions: JSON.stringify(permissions) } })
    const reviewerRole = await tx.role.create({ data: { orgId: alpha.id, name: '审批协作者', permissions: JSON.stringify(['demo:request:read', 'workflow:inbox:read', 'workflow:task:approve']) } })
    const otherRole = await tx.role.create({ data: { orgId: beta.id, name: '组织管理员', permissions: JSON.stringify(permissions) } })
    await tx.user.create({ data: { orgId: alpha.id, roleId: ownerRole.id, login: 'owner-a', name: '演示管理员', passwordHash: ownerHash } })
    const reviewer = await tx.user.create({ data: { orgId: alpha.id, roleId: reviewerRole.id, login: 'reviewer-a', name: '演示审批人', passwordHash: reviewerHash } })
    const other = await tx.user.create({ data: { orgId: beta.id, roleId: otherRole.id, login: 'owner-b', name: '隔离组织管理员', passwordHash: otherHash } })
    await tx.workflow.create({ data: { orgId: alpha.id, name: '标准申请审批', steps: JSON.stringify([reviewer.id]) } })
    await tx.workflow.create({ data: { orgId: beta.id, name: '独立组织审批', steps: JSON.stringify([other.id]) } })
  })
}
