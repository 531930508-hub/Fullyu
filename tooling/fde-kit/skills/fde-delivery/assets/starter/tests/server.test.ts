import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const origin = 'http://127.0.0.1:5179'

test('真实本地数据库：会话、跨组织隔离、金额往返、审批快照与并发只处理一次', async () => {
  assert.ok(existsSync(new URL('../src/server/app.ts', import.meta.url)), '服务端能力尚未实现')
  const { createApp } = await import('../src/server/app.js')
  const { seedDemo } = await import('../src/server/seed.js')
  const { PrismaClient } = await import('@prisma/client')
  const directory = mkdtempSync(join(tmpdir(), 'fde-test-'))
  const url = `file:${join(directory, 'test.db')}`
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' })
  const db = new PrismaClient({ datasources: { db: { url } } })
  const password = 'Isolated-test-only-42!'
  await seedDemo(db, password)
  let app = await createApp(db, origin)
  await app.listen(0, '127.0.0.1')
  let base = await app.getUrl()
  async function call(path: string, cookie = '', body?: unknown, method = body === undefined ? 'GET' : 'POST') {
    const response = await fetch(base + '/api' + path, { method, headers: { 'content-type': 'application/json', origin, cookie }, body: body === undefined ? undefined : JSON.stringify(body) })
    return { status: response.status, data: await response.json() as any, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' }
  }
  try {
    assert.equal((await call('/me')).status, 401)
    assert.equal((await call('/mini/session', '', { code: 'fixture-code', privacyVersion: 'fixture-v1', consent: true })).status, 503)
    assert.equal((await call('/mini/session', '', { code: 'fixture-code', privacyVersion: 'fixture-v1', consent: false })).status, 400)
    assert.equal((await call('/auth/login', '', { login: 'owner-a', password: 'wrong' })).status, 401)
    const owner = await call('/auth/login', '', { login: 'owner-a', password })
    const reviewer = await call('/auth/login', '', { login: 'reviewer-a', password })
    const other = await call('/auth/login', '', { login: 'owner-b', password })
    assert.equal(owner.status, 201)
    assert.match(owner.cookie, /^fde_session=/)
    assert.equal((await call('/me', owner.cookie)).data.login, 'owner-a')
    const config = (await call('/workflows', owner.cookie)).data[0]
    const users = (await call('/iam', owner.cookie)).data.users
    const reviewerId = users.find((user: any) => user.login === 'reviewer-a').id
    const ownerId = users.find((user: any) => user.login === 'owner-a').id
    assert.equal((await call('/workflows', reviewer.cookie, { name: '非法配置', steps: [reviewerId] })).status, 403)
    const submission = { title: '隔离测试299元', amountYuan: '299', businessDate: '2026-12-09', workflowId: config.id, idempotencyKey: 'request-299-key' }
    const created = await call('/requests', owner.cookie, submission)
    assert.equal(created.status, 201)
    assert.equal(created.data.amountFen, 29900)
    assert.equal(created.data.amountYuan, '299.00')
    assert.equal((await db.businessRequest.findUniqueOrThrow({ where: { id: created.data.id } })).amountFen, 29900)
    assert.equal((await call('/requests', owner.cookie, submission)).data.id, created.data.id)
    assert.equal((await call('/requests', owner.cookie, { ...submission, amountYuan: '300' })).status, 409)
    assert.equal((await call('/requests/' + created.data.id, other.cookie)).status, 404)
    assert.equal((await call('/requests', other.cookie)).data.length, 0)
    assert.equal((await call('/requests', owner.cookie, { ...submission, amountYuan: '1.005', idempotencyKey: 'invalid-amount-key' })).status, 400)
    assert.equal((await call('/workflows/' + config.id, owner.cookie, { name: '新版顺序审批', version: 1, steps: [ownerId] }, 'PUT')).status, 200)
    assert.equal((await call('/workflows/' + config.id, owner.cookie, { name: '过期保存', version: 1, steps: [ownerId] }, 'PUT')).status, 409)
    const inbox = await call('/inbox', reviewer.cookie)
    assert.equal(inbox.data.length, 1)
    assert.equal(inbox.data[0].request.workflowVersion, 1)
    const taskId = inbox.data[0].id
    assert.equal((await call('/tasks/' + taskId + '/decision', other.cookie, { decision: 'APPROVE' })).status, 404)
    const decisions = await Promise.all([call('/tasks/' + taskId + '/decision', reviewer.cookie, { decision: 'APPROVE' }), call('/tasks/' + taskId + '/decision', reviewer.cookie, { decision: 'APPROVE' })])
    assert.ok(decisions.every(result => [200, 201, 409].includes(result.status)), JSON.stringify(decisions))
    assert.equal(await db.audit.count({ where: { action: 'task.APPROVE', resourceId: taskId } }), 1)
    assert.equal((await db.businessRequest.findUniqueOrThrow({ where: { id: created.data.id } })).status, 'APPROVED')
    assert.equal((await call('/inbox', reviewer.cookie)).data.length, 0)
    assert.equal((await call('/tasks/' + taskId + '/decision', reviewer.cookie, { decision: 'REJECT' })).status, 409)
    await app.close()
    app = await createApp(db, origin)
    await app.listen(0, '127.0.0.1')
    base = await app.getUrl()
    assert.equal((await call('/requests/' + created.data.id, owner.cookie)).data.status, 'APPROVED')
    const start = performance.now()
    for (let index = 0; index < 20; index++) assert.equal((await call('/inbox', owner.cookie)).status, 200)
    const elapsed = Math.round(performance.now() - start)
    console.log(JSON.stringify({ metric: 'isolated-sqlite-inbox-20-sequential-ms', value: elapsed, budget: 2000 }))
    assert.ok(elapsed < 2000, '本地20次串行读取须在2000ms预算内；这不是生产并发SLO')
    assert.equal((await call('/auth/password', owner.cookie, { currentPassword: password, newPassword: 'New-isolated-password-43!' })).status, 201)
    assert.equal((await call('/me', owner.cookie)).status, 401)
    assert.equal((await call('/auth/login', '', { login: 'owner-a', password })).status, 401)
    const renewed = await call('/auth/login', '', { login: 'owner-a', password: 'New-isolated-password-43!' })
    assert.equal(renewed.status, 201)
    assert.equal((await call('/auth/logout', renewed.cookie, {})).status, 201)
    assert.equal((await call('/me', renewed.cookie)).status, 401)
    const account = await db.user.findUniqueOrThrow({ where: { login: 'owner-a' } })
    const miniRole = await db.role.create({ data: { orgId: account.orgId, name: '隔离小程序角色', permissions: '[]' } })
    await app.close()
    let exchanges = 0
    app = await createApp(db, origin, { orgId: account.orgId, roleId: miniRole.id, privacyVersion: 'fixture-v1', exchange: async code => { assert.equal(code, 'fixture-code'); exchanges++; return { subject: 'isolated-fixture-subject' } } })
    await app.listen(0, '127.0.0.1')
    base = await app.getUrl()
    assert.equal((await call('/mini/session', '', { code: 'fixture-code', consent: false, privacyVersion: 'fixture-v1' })).status, 400)
    assert.equal(exchanges, 0)
    const miniLogin = await fetch(base + '/api/mini/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'fixture-code', consent: true, privacyVersion: 'fixture-v1' }) })
    assert.equal(miniLogin.status, 201)
    const miniToken = (await miniLogin.json() as { token: string }).token
    assert.equal(exchanges, 1)
    assert.equal((await fetch(base + '/api/me', { headers: { authorization: 'Bearer ' + miniToken } })).status, 200)
    assert.equal((await fetch(base + '/api/requests', { headers: { authorization: 'Bearer ' + miniToken } })).status, 403)
    assert.equal((await fetch(base + '/api/auth/logout', { method: 'POST', headers: { authorization: 'Bearer ' + miniToken } })).status, 201)
    assert.equal((await fetch(base + '/api/me', { headers: { authorization: 'Bearer ' + miniToken } })).status, 401)
    await app.close()
    app = await createApp(db, origin, { orgId: account.orgId, roleId: account.roleId, privacyVersion: 'fixture-v1', exchange: async () => ({ subject: 'misconfigured-public-registration' }) })
    await app.listen(0, '127.0.0.1')
    base = await app.getUrl()
    const usersBefore = await db.user.count()
    const sessionsBefore = await db.session.count()
    assert.equal((await call('/mini/session', '', { code: 'fixture-code', consent: true, privacyVersion: 'fixture-v1' })).status, 503)
    assert.equal(await db.user.count(), usersBefore)
    assert.equal(await db.session.count(), sessionsBefore)
  } finally {
    await app.close()
    await db.$disconnect()
    rmSync(directory, { recursive: true, force: true })
  }
})
