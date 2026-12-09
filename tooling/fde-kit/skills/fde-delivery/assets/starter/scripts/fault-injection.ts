import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'

const root = resolve('.')
const cases = [
  { name: 'amount-unit', file: 'core/money.ts', from: 'BigInt(whole) * 100n', to: 'BigInt(whole) * 1n', test: 'core.test.ts', expected: '金额按十进制精确转换' },
  { name: 'capsule-overlap', file: 'core/mini.ts', from: 'Math.max(0, metrics.windowWidth - menu.left + 8)', to: '0', test: 'core.test.ts', expected: '胶囊及无胶囊环境' },
  { name: 'duplicate-event', file: 'core/payment.ts', from: 'if (state.events.includes(event.id)) return state', to: 'if (false) return state', test: 'core.test.ts', expected: '重复确认不会重复收款' },
  { name: 'permission-bypass', file: 'server/security.ts', from: '(permission && !granted.includes(permission))', to: 'false', test: 'server.test.ts', expected: '真实本地数据库' },
]
for (const item of cases) {
  const directory = mkdtempSync(join(tmpdir(), 'fde-fault-'))
  try {
    mkdirSync(join(directory, 'src'))
    cpSync(join(root, 'src/core'), join(directory, 'src/core'), { recursive: true })
    cpSync(join(root, 'src/server'), join(directory, 'src/server'), { recursive: true })
    cpSync(join(root, 'tests'), join(directory, 'tests'), { recursive: true })
    cpSync(join(root, 'prisma'), join(directory, 'prisma'), { recursive: true })
    cpSync(join(root, 'tsconfig.json'), join(directory, 'tsconfig.json'))
    writeFileSync(join(directory, 'package.json'), '{"type":"module"}')
    symlinkSync(join(root, 'node_modules'), join(directory, 'node_modules'), 'dir')
    const path = join(directory, 'src', item.file)
    const source = readFileSync(path, 'utf8')
    assert.ok(source.includes(item.from), '故障注入点已改变: ' + item.name)
    writeFileSync(path, source.replace(item.from, item.to))
    const result = spawnSync(process.execPath, [join(root, 'node_modules/tsx/dist/cli.mjs'), '--test', join(directory, 'tests', item.test)], { cwd: directory, encoding: 'utf8', timeout: 30000 })
    assert.equal(result.error, undefined)
    assert.notEqual(result.status, 0, '测试未捕获故障: ' + item.name)
    assert.match(result.stdout, /ERR_ASSERTION/)
    assert.ok(result.stdout.includes(item.expected), '未运行预期断言: ' + item.name)
    console.log('DETECTED: ' + item.name)
  } finally { rmSync(directory, { recursive: true, force: true }) }
}
