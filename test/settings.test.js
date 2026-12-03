import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { parseConnection, resolveProject, inspectProject, createSettings } from '../settings.js'
import { runCommand, writePrivateJson } from '../projects.js'

const bundle = { version: 1, serverUrl: 'wss://synthetic.invalid/ws', workerId: '11111111-1111-4111-8111-111111111111', workerToken: 'synthetic-device-token-'.repeat(3), displayName: '我的电脑' }

test('接入凭据只接受安全地址、合法设备和独立令牌；单行码等价', () => {
  assert.deepEqual(parseConnection(bundle), bundle)
  assert.deepEqual(parseConnection('dsh-dispatch:v1:' + Buffer.from(JSON.stringify(bundle)).toString('base64url')), bundle)
  for (const changed of [{ serverUrl: 'ws://remote.invalid/ws' }, { serverUrl: 'wss://user:secret@synthetic.invalid/ws' }, { serverUrl: 'wss://synthetic.invalid/ws?token=bad' }, { workerId: 'other' }, { workerToken: 'short' }]) assert.throws(() => parseConnection({ ...bundle, ...changed }))
})

test('合法大写 UUID 在文件、单行码、验证和私有保存中统一为小写', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dispatch-uppercase-uuid-'))
  try {
    const uppercase = { ...bundle, workerId: 'ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF' }
    const canonical = { ...uppercase, workerId: uppercase.workerId.toLowerCase() }
    assert.deepEqual(parseConnection(uppercase), canonical)
    assert.deepEqual(parseConnection('dsh-dispatch:v1:' + Buffer.from(JSON.stringify(uppercase)).toString('base64url')), canonical)
    const settings = createSettings(base)
    await settings.connect(uppercase, async credentials => {
      assert.equal(credentials.workerId, canonical.workerId)
      return { workerId: canonical.workerId, projects: [] }
    })
    assert.deepEqual(await settings.credentials(), canonical)
    assert.equal(JSON.parse(await readFile(join(base, 'connection.json'), 'utf8')).workerId, canonical.workerId)
  } finally { await rm(base, { recursive: true, force: true }) }
})

test('链接自动匹配获准项目，路径相似与多重匹配拒绝', () => {
  const projects = [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/'] }]
  assert.equal(resolveProject('https://project.feishu.cn/demo/issue/detail/42', projects).key, 'demo')
  for (const url of ['https://project.feishu.cn/demo-other/issue/detail/42', 'https://project.feishu.cn.evil.invalid/demo/issue/detail/42', 'http://project.feishu.cn/demo/issue/detail/42', 'https://other.invalid/demo/42']) assert.throws(() => resolveProject(url, projects))
  assert.throws(() => resolveProject('https://project.feishu.cn/demo/42', [...projects, { ...projects[0], key: 'duplicate' }]))
})

test('仓库检测只读取脚本而不执行，保留分支明确选择', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dispatch-inspect-'))
  try {
    await runCommand('git', ['init', '-b', 'feature/local'], { cwd: base })
    await runCommand('git', ['-c', 'user.name=Synthetic', '-c', 'user.email=synthetic@example.invalid', 'commit', '--allow-empty', '-m', 'fixture'], { cwd: base })
    await runCommand('git', ['remote', 'add', 'origin', 'https://example.invalid/repo.git'], { cwd: base })
    await writePrivateJson(join(base, 'package.json'), { name: 'sample', scripts: { dev: 'vite', dangerous: 'rm -rf somewhere' } })
    const inspected = await inspectProject(base)
    assert.deepEqual(inspected.remotes, ['origin'])
    assert.deepEqual(inspected.refs, ['refs/heads/feature/local'])
    assert.deepEqual(inspected.scripts, [{ name: 'dev', command: ['npm', 'run', 'dev', '--', '--port', '5173', '--strictPort'], port: 5173 }])
    assert.equal(inspected.baseRef, undefined)
    assert.equal(inspected.targetRef, undefined)
  } finally { await rm(base, { recursive: true, force: true }) }
})

test('首次连接失败不保存；成功私有保存，公共配置不包含令牌', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dispatch-settings-'))
  try {
    const settings = createSettings(base)
    await assert.rejects(settings.connect(bundle, async () => { throw new Error('synthetic failure') }))
    await assert.rejects(readFile(join(base, 'connection.json')), { code: 'ENOENT' })
    await settings.connect(bundle, async () => ({ workerId: bundle.workerId, projects: [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/'] }] }))
    assert.equal((await stat(join(base, 'connection.json'))).mode & 0o777, 0o600)
    const snapshot = await settings.snapshot()
    assert.equal(JSON.stringify(snapshot).includes(bundle.workerToken), false)
    assert.equal(JSON.stringify(snapshot).includes(bundle.workerId), false)
    assert.equal(snapshot.device.credentialReady, true)
    assert.equal(snapshot.authorizedProjects[0].key, 'demo')
  } finally { await rm(base, { recursive: true, force: true }) }
})

test('项目清空后保留可用连接与并发配置，重新接入无需重建身份', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dispatch-empty-'))
  try {
    const settings = createSettings(base)
    await settings.connect(bundle, async () => ({ workerId: bundle.workerId, projects: [] }))
    await settings.save({ version: 1, workspaceRoot: join(base, 'worktrees'), maxConcurrentJobs: 3, projects: [] })
    const saved = await settings.snapshot()
    assert.equal(saved.device.credentialReady, true)
    assert.equal(saved.configuration.maxConcurrentJobs, 3)
    assert.deepEqual(saved.configuration.projects, [])
    assert.equal(saved.enabled, false)
  } finally { await rm(base, { recursive: true, force: true }) }
})

test('重新连接后被撤销的项目不能恢复接单或修改暂停设置', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dispatch-revoked-'))
  try {
    const settings = createSettings(base)
    await settings.connect(bundle, async () => ({ workerId: bundle.workerId, projects: [] }))
    await writePrivateJson(join(base, 'projects.json'), { version: 1, workerToken: bundle.workerToken, workspaceRoot: join(base, 'worktrees'), projects: [{ key: 'revoked', repositories: [{ key: 'app', path: join(base, 'source'), remote: 'origin', baseRef: 'refs/heads/main', targetRef: 'refs/heads/main', writable: true }], materials: { reader: 'meegle', linkedTools: [] } }] })
    await writePrivateJson(join(base, 'settings.json'), { dispatchEnabled: false, preserved: 'keep' })
    await assert.rejects(settings.setEnabled(true), /授权|获准/)
    assert.deepEqual(JSON.parse(await readFile(join(base, 'settings.json'), 'utf8')), { dispatchEnabled: false, preserved: 'keep' })
  } finally { await rm(base, { recursive: true, force: true }) }
})

test('连接授权只持久化和返回项目白名单，快照再次投影旧文件中的额外字段', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dispatch-projection-'))
  try {
    const settings = createSettings(base)
    const projects = [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/'] }]
    const privateProjects = [{ ...projects[0], workerToken: bundle.workerToken, workerIds: [bundle.workerId], senderIds: ['private-sender'], unknown: { token: 'private-nested' } }]
    const authorization = await settings.connect(bundle, async () => ({ workerId: bundle.workerId, workerToken: bundle.workerToken, projects: privateProjects }))
    assert.deepEqual(authorization, { workerId: bundle.workerId, projects })
    const persisted = JSON.parse(await readFile(join(base, 'connection.json'), 'utf8'))
    assert.deepEqual(persisted.projects, projects)
    await writePrivateJson(join(base, 'connection.json'), { ...persisted, projects: privateProjects })
    const snapshot = await settings.snapshot()
    assert.deepEqual(snapshot.authorizedProjects, projects)
    assert.equal(JSON.stringify(snapshot).includes(bundle.workerToken), false)
    assert.equal(JSON.stringify(snapshot).includes(bundle.workerId), false)
    assert.equal(JSON.stringify(snapshot).includes('private-'), false)
  } finally { await rm(base, { recursive: true, force: true }) }
})

test('损坏的服务端项目授权拒绝保存，不能覆盖已验证的设备连接', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dispatch-invalid-grants-'))
  try {
    const settings = createSettings(base)
    const project = { key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/'] }
    await settings.connect(bundle, async () => ({ workerId: bundle.workerId, projects: [project] }))
    const original = await readFile(join(base, 'connection.json'), 'utf8')
    const invalid = [[null], [{ ...project, key: '../bad' }], [project, project], [{ key: 'demo', urlPrefixes: [] }], [{ key: 'demo', urlPrefixes: ['http://project.feishu.cn/demo/'] }], [{ key: 'demo', urlPrefixes: ['https://evil.invalid/demo/'] }], [{ key: 'demo', urlPrefixes: ['https://user:secret@project.feishu.cn/demo/'] }], [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/?token=private'] }], [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/#private'] }]]
    for (const projects of invalid) {
      await assert.rejects(settings.connect(bundle, async () => ({ workerId: bundle.workerId, projects })), /授权/)
      assert.equal(await readFile(join(base, 'connection.json'), 'utf8'), original)
    }
  } finally { await rm(base, { recursive: true, force: true }) }
})
