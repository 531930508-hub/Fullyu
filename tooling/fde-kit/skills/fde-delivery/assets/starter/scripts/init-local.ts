import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'
import { seedDemo } from '../src/server/seed.js'

if (process.env.NODE_ENV === 'production') throw new Error('禁止在生产执行演示初始化')
const directory = resolve('.local')
const database = resolve(directory, 'development.db')
const credentials = resolve(directory, 'demo-credentials.json')
if (existsSync(database) || existsSync(credentials)) throw new Error('演示数据库或凭据已存在，拒绝覆盖；请在新的独立项目运行。')
mkdirSync(directory, { recursive: true, mode: 0o700 })
const password = process.env.FDE_DEMO_PASSWORD ?? `Demo-${randomBytes(18).toString('base64url')}!`
if (password.length < 12 || password.length > 128) throw new Error('演示密码须为12至128位')
const url = `file:${database}`
execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'inherit' })
const db = new PrismaClient({ datasources: { db: { url } } })
try {
  await seedDemo(db, password)
  writeFileSync(credentials, JSON.stringify({ purpose: 'isolated-local-demo-only', accounts: ['owner-a', 'reviewer-a', 'owner-b'], password }, null, 2), { flag: 'wx', mode: 0o600 })
  console.log('隔离演示数据库已初始化。演示账号信息保存在 .local/demo-credentials.json，请勿提交或用于生产。')
} finally { await db.$disconnect() }
