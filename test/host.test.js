import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { apply } from '../index.js'
import { prepareWorkspace } from '../workspaces.js'
import { runCommand, writePrivateJson } from '../projects.js'
import { WorkerConnection } from '../connection.js'

test('独立安装无 Baton 依赖，默认不联网、不接单，身份和私密材料不出现在快照', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dispatch-host-'))
  const disposers = []
  const tools = new Map()
  let route
  try {
    await apply({
      effect(effect) { const dispose = effect(); if (typeof dispose === 'function') disposers.push(dispose) },
      tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
      connection: { fetch: { register(value) { route = value; return () => {} } } },
      workspaceRegistry: {}, sessionController: {},
    }, { home: base, legacyHome: join(base, 'missing-legacy') })
    assert.equal(route.path, '/api/dispatch-desk')
    const call = async body => {
      const response = await route.fetch(new Request('http://localhost/api/dispatch-desk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
      return { status: response.status, ...await response.json() }
    }
    const snapshot = await call({ action: 'snapshot' })
    assert.equal(snapshot.ok, true)
    assert.equal(snapshot.connection.state, 'unconfigured')
    assert.equal(snapshot.enabled, false)
    assert.equal(snapshot.device.credentialReady, false)
    assert.deepEqual(snapshot.configuration.projects, [])
    assert.equal(snapshot.migration.available, false)
    assert.equal(tools.has('team_rooms'), false)
    assert.equal(tools.has('dispatch_job_result'), true)
    assert.equal(tools.has('baton_job_result'), false)
    assert.equal((await call({ action: 'worker.set', enabled: true })).ok, false)
    assert.equal((await call({ action: 'room.create', name: 'bad' })).status, 400)
    assert.equal((await call({ action: 'projects.resolve', url: 'https://project.feishu.cn/demo/42' })).ok, false)
  } finally {
    for (const dispose of disposers.reverse()) await dispose()
    await rm(base, { recursive: true, force: true })
  }
})

async function hostFixture(run, { connected = false, prepare = async () => {}, transport = {} } = {}) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'dispatch-host-flow-')))
  const home = join(base, 'private')
  const source = join(base, 'source')
  await mkdir(source)
  const git = (...args) => runCommand('git', args, { cwd: source })
  await git('init', '-b', 'feature/base')
  await git('-c', 'user.name=Synthetic', '-c', 'user.email=synthetic@example.invalid', 'commit', '--allow-empty', '-m', 'fixture')
  await git('remote', 'add', 'origin', source)
  const originalSocket = globalThis.WebSocket
  const requests = []
  transport.requests = requests
  transport.sockets = []
  const bundle = { version: 1, serverUrl: 'ws://127.0.0.1:8080/ws', workerId: '11111111-1111-4111-8111-111111111111', workerToken: '{{SECRET_pustpdic}}'.repeat(4), displayName: '我的电脑' }
  class Socket extends EventTarget {
    constructor() {
      super()
      transport.sockets.push(this)
      if (!transport.deferOpen) queueMicrotask(() => this.dispatchEvent(new Event('open')))
    }
    close() {}
    send(raw) {
      const request = JSON.parse(raw)
      requests.push(request)
      const respond = data => queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ id: request.id, type: 'ok', data }) })))
      if (transport.handle?.(request, respond) === true) return
      const data = request.type === 'worker.hello' ? { workerId: bundle.workerId, projects: [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/'] }] } : { job: null }
      respond(data)
    }
  }
  globalThis.WebSocket = Socket
  const disposers = []
  let route
  const tools = new Map()
  const context = {
    effect(effect) { const dispose = effect(); if (typeof dispose === 'function') disposers.push(dispose) },
    tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
    connection: { fetch: { register(value) { route = value; return () => {} } } },
    workspaceRegistry: {}, sessionController: {},
  }
  if (connected) await writePrivateJson(join(home, 'connection.json'), { ...bundle, projects: [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/'] }] })
  const configuration = { version: 1, workspaceRoot: join(base, 'worktrees'), maxConcurrentJobs: 2, projects: [{ key: 'demo', repositories: [{ key: 'app', path: source, remote: 'origin', baseRef: 'refs/heads/feature/base', targetRef: 'refs/heads/delivery', writable: true }], materials: { reader: 'meegle', linkedTools: [] } }] }
  try {
    await prepare({ home, configuration, bundle })
    await apply(context, { home, legacyHome: join(base, 'no-legacy') })
    const call = async body => {
      const response = await route.fetch(new Request('http://localhost/api/dispatch-desk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
      const result = { status: response.status, ...await response.json() }
      assert.equal(JSON.stringify(result).includes(bundle.workerToken), false)
      return result
    }
    await new Promise(resolve => setImmediate(resolve))
    await run({ base, home, source, bundle, requests, configuration, call, context, transport, tools })
  } finally {
    for (const dispose of disposers.reverse()) await dispose()
    globalThis.WebSocket = originalSocket
    await rm(base, { recursive: true, force: true })
  }
}

test('Host safely releases and restores archived workspaces and rejects unconfirmed requests', () => hostFixture(async ({ home, call }) => {
  assert.equal((await call({ action: 'snapshot' })).storage.limitBytes, 50e9)
  assert.equal((await call({ action: 'dispatch.workspace.release', jobId: 'job-storage' })).code, 'confirmation_required')
  assert.equal((await call({ action: 'dispatch.workspace.release', jobId: 'job-storage', confirmed: true })).ok, true)
  let snapshot = await call({ action: 'snapshot' })
  assert.equal(snapshot.jobs[0].workspaceReady, false)
  assert.equal(snapshot.jobs[0].workspaceState, 'released')
  assert.equal((await call({ action: 'dispatch.workspace.open', jobId: 'job-storage' })).ok, false)
  assert.equal((await call({ action: 'dispatch.workspace.restore', jobId: 'job-storage', confirmed: true })).ok, true)
  snapshot = await call({ action: 'snapshot' })
  assert.equal(snapshot.jobs[0].workspaceReady, true)
  assert.equal(snapshot.jobs[0].workspaceState, undefined)
  assert.ok(JSON.parse(await readFile(join(home, 'jobs.json'), 'utf8')).jobs['job-storage'].manifest)
  assert.equal((await call({ action: 'storage.refresh' })).storage.state, 'ok')
}, { connected: true, prepare: async ({ home, configuration, bundle }) => {
  const manifest = await prepareWorkspace({ workspaceRoot: configuration.workspaceRoot, project: configuration.projects[0], jobId: 'job-storage' })
  await writePrivateJson(join(home, 'projects.json'), { ...configuration, workerToken: bundle.workerToken })
  await writePrivateJson(join(home, 'jobs.json'), { version: 1, jobs: { 'job-storage': { id: 'job-storage', project: 'demo', round: 1, status: 'delivered', phase: 'delivered', archived: true, manifest } } })
} }))

test('Host preserves an archived workspace when its session is busy or files are untracked', () => hostFixture(async ({ home, call, context, tools }) => {
  const record = JSON.parse(await readFile(join(home, 'jobs.json'), 'utf8')).jobs['job-storage']
  context.sessionController.state = async () => ({ running: true })
  assert.equal((await call({ action: 'dispatch.workspace.release', jobId: record.id, confirmed: true })).code, 'session_busy')
  context.sessionController.state = async () => ({ running: false })
  await writeFile(join(record.manifest.repositories[0].path, 'untracked'), 'keep')
  assert.equal((await call({ action: 'dispatch.workspace.release', jobId: record.id, confirmed: true })).code, 'workspace_dirty')
  assert.equal(await readFile(join(record.manifest.repositories[0].path, 'untracked'), 'utf8'), 'keep')
  assert.equal(JSON.parse(await readFile(join(home, 'jobs.json'), 'utf8')).jobs[record.id].workspaceRelease, undefined)
  assert.equal(JSON.parse(await tools.get('dispatch_job_capacity').execute({ jobId: record.id, round: 1, token: 'foreign' }, { agent: { session: { id: 'foreign' } } })).code, 'result_forbidden')
}, { connected: true, prepare: async ({ home, configuration, bundle }) => {
  const manifest = await prepareWorkspace({ workspaceRoot: configuration.workspaceRoot, project: configuration.projects[0], jobId: 'job-storage' })
  await writePrivateJson(join(home, 'projects.json'), { ...configuration, workerToken: bundle.workerToken })
  await writePrivateJson(join(home, 'jobs.json'), { version: 1, jobs: { 'job-storage': { id: 'job-storage', project: 'demo', round: 1, status: 'delivered', phase: 'delivered', archived: true, sessionId: 'session-storage', manifest } } })
} }))

test('首用接入、项目保存和并发热更新无需重载，暂停不关闭连接，移除最后项目仍可查看', () => hostFixture(async ({ home, source, bundle, requests, configuration, call }) => {
  assert.equal((await call({ action: 'connection.save', connection: bundle })).ok, true)
  assert.equal((await call({ action: 'projects.resolve', url: 'https://project.feishu.cn/demo/issue/detail/42' })).project.key, 'demo')
  assert.equal((await call({ action: 'projects.inspect', path: source })).refs.includes('refs/heads/feature/base'), true)
  assert.equal((await call({ action: 'projects.save', configuration })).ok, true)
  assert.equal((await call({ action: 'snapshot' })).enabled, false)
  assert.equal(requests.some(request => request.type === 'job.claim'), false)
  assert.equal((await call({ action: 'worker.set', enabled: true })).ok, true)
  await new Promise(resolve => setImmediate(resolve))
  const running = await call({ action: 'snapshot' })
  assert.equal(running.enabled, true)
  assert.equal(running.connection.state, 'online')
  assert.equal(requests.some(request => request.type === 'job.claim' && request.data.maxConcurrentJobs === 2), true)
  const before = await readFile(join(home, 'projects.json'), 'utf8')
  const invalid = structuredClone(configuration)
  invalid.projects[0].repositories[0].baseRef = 'refs/heads/missing'
  assert.equal((await call({ action: 'projects.save', configuration: invalid })).ok, false)
  assert.equal(await readFile(join(home, 'projects.json'), 'utf8'), before)
  assert.equal((await call({ action: 'worker.set', enabled: false })).ok, true)
  const paused = await call({ action: 'snapshot' })
  assert.equal(paused.enabled, false)
  assert.equal(paused.connection.state, 'online')
  const rotated = { ...bundle, workerToken: '{{SECRET_u7vp1dup}}'.repeat(4) }
  assert.equal((await call({ action: 'connection.save', connection: rotated })).ok, true)
  assert.equal(JSON.parse(await readFile(join(home, 'connection.json'), 'utf8')).workerToken, rotated.workerToken)
  assert.equal((await call({ action: 'snapshot' })).enabled, false)
  assert.equal((await call({ action: 'projects.save', configuration: { ...configuration, projects: [] } })).ok, true)
  const empty = await call({ action: 'snapshot' })
  assert.deepEqual(empty.configuration.projects, [])
  assert.equal(empty.enabled, false)
  assert.equal(empty.worker.state, 'paused')
}))

test('移除项目先暂停领取并等待进行中的claim，再核对任务归属；拒绝时恢复接单', () => hostFixture(async ({ base, home, source, bundle, configuration, call, transport }) => {
  assert.equal((await call({ action: 'connection.save', connection: bundle })).ok, true)
  assert.equal((await call({ action: 'projects.save', configuration })).ok, true)
  await runCommand('git', ['remote', 'set-url', 'origin', join(base, 'missing-remote')], { cwd: source })
  let replyClaim
  let entered
  const claiming = new Promise(resolve => { entered = resolve })
  transport.handle = (request, respond) => {
    if (request.type !== 'job.claim' || replyClaim) return false
    replyClaim = respond
    entered()
    return true
  }
  assert.equal((await call({ action: 'worker.set', enabled: true })).ok, true)
  await claiming
  const removal = call({ action: 'projects.save', configuration: { ...configuration, projects: [] } })
  await new Promise(resolve => setImmediate(resolve))
  replyClaim({ job: { id: 'race-job', project: 'demo', round: 1, workItemUrl: 'https://project.feishu.cn/demo/issue/detail/42', text: 'Synthetic task' } })
  const result = await removal
  assert.equal(result.code, 'project_busy')
  assert.equal(JSON.parse(await readFile(join(home, 'projects.json'), 'utf8')).projects[0].key, 'demo')
  assert.equal((await call({ action: 'snapshot' })).enabled, true)
}))

test('首次ready超时后稍晚认证成功会自动启动已启用的Worker', async () => {
  const previous = WorkerConnection.prototype.ready
  WorkerConnection.prototype.ready = function () { this.start(); return Promise.reject(Object.assign(new Error('synthetic timeout'), { code: 'connection_timeout' })) }
  const transport = { deferOpen: true }
  try {
    await hostFixture(async ({ call }) => {
      assert.equal(transport.requests.length, 0)
      assert.equal((await call({ action: 'snapshot' })).enabled, true)
      for (let attempt = 0; attempt < 100 && !transport.sockets.length; attempt++) await new Promise(resolve => setTimeout(resolve, 5))
      assert.equal(transport.sockets.length, 1)
      transport.sockets[0].dispatchEvent(new Event('open'))
      for (let attempt = 0; attempt < 100 && !transport.requests.some(request => request.type === 'job.claim'); attempt++) await new Promise(resolve => setTimeout(resolve, 5))
      const snapshot = await call({ action: 'snapshot' })
      assert.equal(snapshot.connection.state, 'online')
      assert.equal(snapshot.worker.state, 'ready')
      assert.equal(transport.requests.some(request => request.type === 'job.claim'), true)
    }, { connected: true, transport, prepare: async ({ home, configuration, bundle }) => {
      await writePrivateJson(join(home, 'projects.json'), { ...configuration, workerToken: bundle.workerToken })
      await writePrivateJson(join(home, 'settings.json'), { dispatchEnabled: true })
    } })
  } finally { WorkerConnection.prototype.ready = previous }
})

test('同设备有旧任务时在保存项目前提示导入，不留下阻止迁移的新配置', () => hostFixture(async ({ home, bundle, configuration, call }) => {
  assert.equal((await call({ action: 'connection.save', connection: bundle })).ok, true)
  assert.equal((await call({ action: 'projects.save', configuration })).code, 'migration_required')
  await assert.rejects(readFile(join(home, 'projects.json')), { code: 'ENOENT' })
}, { prepare: async ({ home, configuration, bundle }) => {
  const legacy = join(dirname(home), 'no-legacy')
  await writePrivateJson(join(legacy, 'identity.json'), { userId: bundle.workerId })
  await writePrivateJson(join(legacy, 'projects.json'), { ...configuration, workerToken: bundle.workerToken })
  await writePrivateJson(join(legacy, 'jobs.json'), { version: 1, jobs: { 'retained-job': { id: 'retained-job', project: 'demo', round: 1, status: 'needs_review', phase: 'needs_review' } } })
} }))

test('工作目录与预览只使用保留的manifest，拒绝浏览器提交的目录与命令', () => hostFixture(async ({ home, configuration, call }) => {
  await writePrivateJson(join(home, 'projects.json'), { ...configuration, workerToken: 'x'.repeat(40) })
  const project = configuration.projects[0]
  const manifest = await prepareWorkspace({ workspaceRoot: configuration.workspaceRoot, project, jobId: 'job-preview' })
  const record = { id: 'job-preview', project: project.key, round: 1, status: 'delivered', phase: 'delivered', manifest }
  await writePrivateJson(join(home, 'jobs.json'), { version: 1, jobs: { [record.id]: record } })
  const located = await call({ action: 'dispatch.workspace', jobId: record.id, path: '/untrusted-browser-path', command: ['untrusted-browser-command'] })
  assert.equal(located.path, manifest.root)
  assert.equal(JSON.stringify(located).includes('untrusted-browser'), false)
  assert.equal((await call({ action: 'dispatch.preview.start', jobId: record.id })).code, 'preview_unconfigured')
  await writePrivateJson(join(home, 'jobs.json'), { version: 1, jobs: { [record.id]: { ...record, status: 'running', phase: 'running' } } })
  assert.equal((await call({ action: 'dispatch.preview.start', jobId: record.id })).code, 'preview_session_busy')
  assert.equal((await call({ action: 'dispatch.preview.stop' })).code, 'preview_changed')
}))

test('初始化仍在连接时关闭插件会立即停止连接，不等待握手超时', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dispatch-dispose-'))
  const previous = globalThis.WebSocket
  const disposers = []
  let closed = false
  let entered
  const connecting = new Promise(resolve => { entered = resolve })
  class Socket extends EventTarget {
    constructor() { super(); entered() }
    close() { closed = true }
  }
  globalThis.WebSocket = Socket
  await writePrivateJson(join(base, 'connection.json'), { version: 1, serverUrl: 'ws://127.0.0.1:8080/ws', workerId: '11111111-1111-4111-8111-111111111111', workerToken: 'x'.repeat(40), projects: [] })
  try {
    await apply({
      effect(effect) { const dispose = effect(); if (typeof dispose === 'function') disposers.push(dispose) },
      tools: { register() { return () => {} } },
      connection: { fetch: { register() { return () => {} } } },
      workspaceRegistry: {}, sessionController: {},
    }, { home: base, legacyHome: join(base, 'no-legacy') })
    await connecting
    const dispose = disposers.pop()
    const pending = dispose()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(closed, true)
    await pending
  } finally {
    for (const dispose of disposers.reverse()) await dispose()
    globalThis.WebSocket = previous
    await rm(base, { recursive: true, force: true })
  }
})
