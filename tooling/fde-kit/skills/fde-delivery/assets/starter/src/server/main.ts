import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { createApp } from './app.js'
import { wechatIdentity, type MiniIdentityConfig } from './mini.controller.js'

if (process.env.NODE_ENV === 'production') throw new Error('本底座是本地参考实现；生产部署须先配置目标数据库、HTTPS、分布式限流及对应验收。')
const path = resolve('.local/development.db')
if (!existsSync(path)) throw new Error('请先运行 npm run db:init 初始化隔离演示数据库')
const db = new PrismaClient({ datasources: { db: { url: `file:${path}` } } })
let identity: MiniIdentityConfig | null = null
if (process.env.WECHAT_APP_ID || process.env.WECHAT_APP_SECRET) {
  const { WECHAT_APP_ID, WECHAT_APP_SECRET, MINI_ORG_ID, MINI_ROLE_ID, MINI_PRIVACY_VERSION } = process.env
  if (!WECHAT_APP_ID || !WECHAT_APP_SECRET || !MINI_ORG_ID || !MINI_ROLE_ID || !MINI_PRIVACY_VERSION) throw new Error('微信身份服务配置不完整，拒绝启动')
  identity = { orgId: MINI_ORG_ID, roleId: MINI_ROLE_ID, privacyVersion: MINI_PRIVACY_VERSION, exchange: wechatIdentity(WECHAT_APP_ID, WECHAT_APP_SECRET) }
}
const app = await createApp(db, 'http://127.0.0.1:5179', identity)
await app.listen(4319, '127.0.0.1')
console.log('FDE local API: http://127.0.0.1:4319')
async function shutdown() {
  await app.close()
  await db.$disconnect()
}
process.once('SIGINT', () => void shutdown())
process.once('SIGTERM', () => void shutdown())
