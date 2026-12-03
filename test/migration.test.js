import assert from 'node:assert/strict'
import filesystem from 'node:fs/promises'
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { importLegacy } from '../migration.js'
import { acquireDispatchLock } from '../jobs.js'
import { writePrivateJson } from '../projects.js'
import { createSettings } from '../settings.js'

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), 'dispatch-migrate-'))
  const base = join(root, 'new')
  const legacy = join(root, 'old')
  const workerId = '11111111-1111-4111-8111-111111111111'
  const workerToken = 'synthetic-device-token-'.repeat(3)
  const connection = { version: 1, serverUrl: 'ws://127.0.0.1:8080/ws', workerId, workerToken, displayName: '我的电脑' }
  const configuration = { version: 1, workspaceRoot: join(root, 'retained-workspaces'), workerToken, projects: [{ key: 'demo', repositories: [{ key: 'app', path: join(root, 'source'), remote: 'origin', baseRef: 'refs/heads/feature', targetRef: 'refs/heads/delivery', writable: true }], materials: { reader: 'meegle', linkedTools: [] } }] }
  const record = { id: 'old-job', project: 'demo', round: 2, status: 'needs_review', phase: 'needs_review', sessionId: 'retained-session', manifest: { root: configuration.workspaceRoot, repositories: [{ sha: 'a'.repeat(40), path: join(configuration.workspaceRoot, 'app') }] } }
  await writePrivateJson(join(legacy, 'identity.json'), { userId: workerId })
  await writePrivateJson(join(legacy, 'settings.json'), { dispatchEnabled: true, preserved: 'room-settings' })
  await writePrivateJson(join(legacy, 'projects.json'), configuration)
  await writePrivateJson(join(legacy, 'jobs.json'), { version: 1, jobs: { [record.id]: record } })
  try { await run({ base, legacy, connection, record }) } finally { await rm(root, { recursive: true, force: true }) }
}

test('明确导入保留任务基线、会话和原数据，并关闭旧接单、保留旧房间设置', () => fixture(async ({ base, legacy, connection, record }) => {
  const original = await readFile(join(legacy, 'jobs.json'), 'utf8')
  const result = await importLegacy({ base, legacyBase: legacy, connection, confirmed: true, readState: async () => ({ running: false, queue: [], pendingInput: [] }) })
  try {
    assert.deepEqual(JSON.parse(await readFile(join(base, 'jobs.json'), 'utf8')).jobs[record.id], record)
    assert.equal(await readFile(join(legacy, 'jobs.json'), 'utf8'), original)
    assert.deepEqual(JSON.parse(await readFile(join(legacy, 'settings.json'), 'utf8')), { dispatchEnabled: false, preserved: 'room-settings' })
    await assert.rejects(acquireDispatchLock(legacy))
    assert.equal((await stat(join(base, 'jobs.json'))).mode & 0o777, 0o600)
  } finally { await result.release() }
}))

test('同设备已验证的轮换令牌可迁移，只更新新私有配置中的令牌', () => fixture(async ({ base, legacy, connection, record }) => {
  const originalProjects = await readFile(join(legacy, 'projects.json'), 'utf8')
  const originalJobs = await readFile(join(legacy, 'jobs.json'), 'utf8')
  const rotated = { ...connection, workerToken: 'rotated-synthetic-device-token-'.padEnd(48, 'x') }
  const settings = createSettings(base)
  await settings.connect(rotated, async credentials => {
    assert.equal(credentials.workerId, connection.workerId)
    assert.equal(credentials.workerToken, rotated.workerToken)
    return { workerId: connection.workerId, projects: [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/'] }] }
  })
  const result = await importLegacy({ base, legacyBase: legacy, connection: await settings.credentials(), confirmed: true, readState: async ({ sessionId }) => {
    assert.equal(sessionId, record.sessionId)
    return { running: false, queue: [], pendingInput: [] }
  } })
  try {
    assert.deepEqual(JSON.parse(await readFile(join(base, 'projects.json'), 'utf8')), { ...JSON.parse(originalProjects), workerToken: rotated.workerToken })
    assert.deepEqual(JSON.parse(await readFile(join(base, 'jobs.json'), 'utf8')).jobs[record.id], record)
    assert.equal(await readFile(join(legacy, 'projects.json'), 'utf8'), originalProjects)
    assert.equal(await readFile(join(legacy, 'jobs.json'), 'utf8'), originalJobs)
    assert.equal((await settings.credentials()).workerToken, rotated.workerToken)
    assert.equal((await stat(join(base, 'projects.json'))).mode & 0o777, 0o600)
    await assert.rejects(acquireDispatchLock(legacy))
  } finally { await result.release() }
}))

test('另一台已验证设备的令牌仍不能迁移旧设备任务', () => fixture(async ({ base, legacy, connection }) => {
  const other = { ...connection, workerId: '22222222-2222-4222-8222-222222222222', workerToken: 'other-synthetic-device-token-'.padEnd(48, 'x') }
  const settings = createSettings(base)
  await settings.connect(other, async credentials => ({ workerId: credentials.workerId, projects: [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/'] }] }))
  const original = await readFile(join(legacy, 'settings.json'), 'utf8')
  await assert.rejects(importLegacy({ base, legacyBase: legacy, connection: await settings.credentials(), confirmed: true, readState: async () => ({ running: false }) }), /设备.*不一致/)
  assert.equal(await readFile(join(legacy, 'settings.json'), 'utf8'), original)
  for (const file of ['jobs.json', 'projects.json', 'migration.json']) await assert.rejects(readFile(join(base, file)), { code: 'ENOENT' })
  const release = await acquireDispatchLock(legacy)
  await release()
}))

test('旧设备 UUID 的大小写不会改变迁移归属', () => fixture(async ({ base, legacy, connection }) => {
  const workerId = 'ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF'
  await writePrivateJson(join(legacy, 'identity.json'), { userId: workerId })
  const original = await readFile(join(legacy, 'identity.json'), 'utf8')
  const result = await importLegacy({ base, legacyBase: legacy, connection: { ...connection, workerId: workerId.toLowerCase() }, confirmed: true, readState: async () => ({ running: false }) })
  try { assert.equal(await readFile(join(legacy, 'identity.json'), 'utf8'), original) }
  finally { await result.release() }
}))

test('旧 Worker 或会话活动、身份不匹配时拒绝导入且不覆盖任何状态', () => fixture(async ({ base, legacy, connection }) => {
  const original = await readFile(join(legacy, 'settings.json'), 'utf8')
  const release = await acquireDispatchLock(legacy)
  await assert.rejects(importLegacy({ base, legacyBase: legacy, connection, confirmed: true }))
  await release()
  await assert.rejects(importLegacy({ base, legacyBase: legacy, connection, confirmed: true, readState: async () => ({ running: true }) }))
  await assert.rejects(importLegacy({ base, legacyBase: legacy, connection: { ...connection, workerId: '22222222-2222-4222-8222-222222222222' }, confirmed: true }))
  assert.equal(await readFile(join(legacy, 'settings.json'), 'utf8'), original)
  await assert.rejects(readFile(join(base, 'jobs.json')), { code: 'ENOENT' })
}))

test('目标已有空值检查点也拒绝迁移，不将损坏文件当成不存在', () => fixture(async ({ base, legacy, connection }) => {
  await writePrivateJson(join(base, 'jobs.json'), null)
  const original = await readFile(join(legacy, 'settings.json'), 'utf8')
  let imported
  try {
    await assert.rejects(async () => {
      imported = await importLegacy({ base, legacyBase: legacy, connection, confirmed: true, readState: async () => ({ running: false }) })
    })
    assert.equal(await readFile(join(base, 'jobs.json'), 'utf8'), 'null\n')
    assert.equal(await readFile(join(legacy, 'settings.json'), 'utf8'), original)
  } finally { await imported?.release() }
}))

test('会话检查期间出现的目标文件不被覆盖，回滚只移除本次创建的文件', () => fixture(async ({ base, legacy, connection }) => {
  const incoming = { version: 1, jobs: { untouched: 'created-by-another-writer' } }
  const original = await readFile(join(legacy, 'settings.json'), 'utf8')
  let imported
  try {
    await assert.rejects(async () => {
      imported = await importLegacy({ base, legacyBase: legacy, connection, confirmed: true, readState: async () => {
        await writePrivateJson(join(base, 'jobs.json'), incoming)
        return { running: false }
      } })
    })
    assert.deepEqual(JSON.parse(await readFile(join(base, 'jobs.json'), 'utf8')), incoming)
    await assert.rejects(readFile(join(base, 'projects.json')), { code: 'ENOENT' })
    await assert.rejects(readFile(join(base, 'migration.json')), { code: 'ENOENT' })
    assert.equal(await readFile(join(legacy, 'settings.json'), 'utf8'), original)
    const release = await acquireDispatchLock(legacy)
    await release()
  } finally { await imported?.release() }
}))

test('迁移在最后一步写入失败时回滚已创建文件且释放旧锁', () => fixture(async ({ base, legacy, connection }) => {
  const original = await readFile(join(legacy, 'settings.json'), 'utf8')
  await assert.rejects(importLegacy({ base, legacyBase: legacy, connection, confirmed: true, readState: async () => {
    await mkdir(join(base, 'migration.json'), { recursive: true })
    return { running: false }
  } }))
  for (const file of ['projects.json', 'jobs.json']) await assert.rejects(readFile(join(base, file)), { code: 'ENOENT' })
  assert.equal((await stat(join(base, 'migration.json'))).isDirectory(), true)
  assert.equal(await readFile(join(legacy, 'settings.json'), 'utf8'), original)
  const release = await acquireDispatchLock(legacy)
  await release()
}))

test('会话创建结果不确定且缺少会话标识时拒绝导入', () => fixture(async ({ base, legacy, connection, record }) => {
  const interrupted = { ...record, status: 'running', phase: 'creating' }
  delete interrupted.sessionId
  await writePrivateJson(join(legacy, 'jobs.json'), { version: 1, jobs: { [record.id]: interrupted } })
  const original = await readFile(join(legacy, 'settings.json'), 'utf8')
  let imported
  try {
    await assert.rejects(async () => {
      imported = await importLegacy({ base, legacyBase: legacy, connection, confirmed: true })
    })
    assert.equal(await readFile(join(legacy, 'settings.json'), 'utf8'), original)
    await assert.rejects(readFile(join(base, 'jobs.json')), { code: 'ENOENT' })
  } finally { await imported?.release() }
}))

test('迁移使用旧设置中的实际 projectsFile，不误用过期的默认项目文件', () => fixture(async ({ base, legacy, connection, record }) => {
  const custom = join(legacy, 'custom-projects.json')
  const configuration = JSON.parse(await readFile(join(legacy, 'projects.json'), 'utf8'))
  configuration.maxConcurrentJobs = 3
  await writePrivateJson(custom, configuration)
  await writePrivateJson(join(legacy, 'settings.json'), { dispatchEnabled: true, projectsFile: custom, preserved: 'room-settings' })
  await writePrivateJson(join(legacy, 'projects.json'), { obsolete: true })
  const result = await importLegacy({ base, legacyBase: legacy, connection, confirmed: true, readState: async () => ({ running: false }) })
  try {
    assert.deepEqual(JSON.parse(await readFile(join(base, 'projects.json'), 'utf8')), configuration)
    assert.deepEqual(JSON.parse(await readFile(join(base, 'jobs.json'), 'utf8')).jobs[record.id], record)
    assert.deepEqual(JSON.parse(await readFile(join(legacy, 'settings.json'), 'utf8')), { dispatchEnabled: false, projectsFile: custom, preserved: 'room-settings' })
  } finally { await result.release() }
}))

test('关闭旧接单设置失败时回滚全部新检查点，旧数据和设置保持原样', () => fixture(async ({ base, legacy, connection }) => {
  const settingsPath = join(legacy, 'settings.json')
  const originalSettings = await readFile(settingsPath, 'utf8')
  const originalJobs = await readFile(join(legacy, 'jobs.json'), 'utf8')
  const rename = filesystem.rename
  filesystem.rename = async (source, destination) => {
    if (destination === settingsPath) throw Object.assign(new Error('synthetic settings write failure'), { code: 'EIO' })
    return rename(source, destination)
  }
  syncBuiltinESMExports()
  try {
    await assert.rejects(importLegacy({ base, legacyBase: legacy, connection, confirmed: true, readState: async () => ({ running: false }) }), /synthetic settings write failure/)
  } finally {
    filesystem.rename = rename
    syncBuiltinESMExports()
  }
  for (const file of ['projects.json', 'jobs.json', 'migration.json']) await assert.rejects(readFile(join(base, file)), { code: 'ENOENT' })
  assert.equal(await readFile(settingsPath, 'utf8'), originalSettings)
  assert.equal(await readFile(join(legacy, 'jobs.json'), 'utf8'), originalJobs)
  const release = await acquireDispatchLock(legacy)
  await release()
}))
