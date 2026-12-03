import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { WorkerConnection } from './connection.js'
import { acquireDispatchLock, createDshAdapter, DispatchWorker, JobStore, readLocalJobs } from './jobs.js'
import { importLegacy } from './migration.js'
import { PreviewManager } from './previews.js'
import { loadProjects, readPrivateJson, runCommand, writePrivateJson } from './projects.js'
import { createSettings, inspectProject, optionalJson, parseConnection, projectAuthorizedProjects, resolveProject } from './settings.js'
import { verifyWorkspace } from './workspaces.js'
import { StorageMonitor } from './storage.js'

export const name = 'dispatch'
export const inject = ['tools', 'sessionController', 'workspaceRegistry', 'connection']

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
const failure = code => Object.assign(new Error(), { code })
const messages = {
  offline: '设备尚未连接。请检查网络，或在设备设置中重新导入接入凭据。',
  configuration_error: '本机配置或任务记录无法读取，请检查私有文件格式与权限；现有记录已保留。',
  connection_busy: '请先暂停接单并确认任务会话已停止，再更新原设备凭据。更换设备身份或服务器需单独迁移现有项目与任务。',
  migration_required: '发现同一设备的 Baton 历史任务，请先导入旧任务，避免重复执行。',
  lock_busy: '已有接单器正在使用这台设备，或上次退出需要核对。请先停止旧接单器；不要直接删除锁文件。',
  project_busy: '该项目还有未结束任务，请先完成或明确结束任务，再移除项目。',
  preview_unconfigured: '该项目还没有配置本机预览，请在项目设置中选择启动方式。',
  preview_job_unavailable: '任务工作区尚未就绪，请先查看会话或任务状态。',
  preview_port_busy: '固定端口已被其他程序占用，请先自行停止该程序，再重试预览。',
  preview_busy: '另一项本机预览正在运行，请确认切换。',
  preview_agent_busy: 'Agent 正在使用预览进行验证，结束后才能切换。',
  preview_session_busy: '任务会话仍在运行、排队或等待批准，请先在 DSH 处理。',
  preview_session_unknown: '暂时无法确认会话状态，已保留工作区，请在 DSH 核对后再试。',
  preview_changed: '预览已变化，请刷新后重试。',
  preview_readonly: '任务保留的仓库为只读，不能启动预览。',
  preview_start_failed: '预览未能启动，请检查项目依赖、本机环境和启动命令。',
  preview_unavailable: '本机预览管理器暂不可用，请重新打开插件。',
  dispatch_unavailable: '接单器尚未就绪，请先连接设备并接入项目。',
  result_forbidden: '结果只能由该任务对应的会话、轮次和私有令牌提交。',
  confirmation_required: '请先确认该任务的 Agent、队列与待批准操作均已停止。',
  dispatch_busy: '接单器正在处理任务状态，请稍后重试。',
  dispatch_offline: '结束任务需要连接服务端，请连接后重试。',
  invalid_job: '任务状态已变化，请刷新列表后检查。',
  session_busy: '任务会话仍活动，请先在 DSH 中停止执行。',
  session_unavailable: '无法确认会话已停止，请在 DSH 核对；现有记录保留。',
  cancel_unconfirmed: '结束结果尚未确认，记录已保留，请连接后重试确认。',
  archive_pending: '结果上报尚未确认，请先保留本机记录，确认回传后再归档。',
  storage_limit: '工作区已达到容量预算，已暂停领取新任务和启动预览。请释放已归档工作区或调整预算。',
  storage_low_disk: '磁盘剩余空间低于安全线，已暂停领取新任务和启动预览。请先释放空间。',
  storage_unavailable: '暂时无法确认磁盘容量，已暂停新增磁盘操作。请检查工作区和仓库读取权限后刷新容量。',
  workspace_not_archived: '请先验收归档并确认结果已回传，再释放工作区；执行中、待补充或待检查任务会保留。',
  workspace_dirty: '工作区有未保存修改、未跟踪文件或非构建类忽略文件。请先保存或自行整理，工作区已保留。',
  workspace_changed: '工作区目录、分支或提交已变化，已保留恢复记录，请先人工核对。',
}

export async function apply(ctx, config = {}) {
  const base = config.home ?? process.env.DISPATCH_HOME ?? join(homedir(), '.dsh', 'dispatch')
  const legacyBase = config.legacyHome ?? process.env.BATON_HOME ?? join(homedir(), '.dsh', 'baton')
  if (!isAbsolute(base) || !isAbsolute(legacyBase) || base === legacyBase) throw new Error('dsh外卖员需要独立的绝对私有目录。')
  await mkdir(base, { recursive: true, mode: 0o700 })
  const settings = createSettings(base)
  const previews = new PreviewManager()
  let client
  let worker
  let releaseLock
  let releaseLegacy
  let connection = { state: 'unconfigured' }
  let workerState = { state: 'paused' }
  let disposed = false
  let mutations = Promise.resolve()
  const serialize = operation => {
    const pending = mutations.then(async () => { if (disposed) throw failure('dispatch_unavailable'); return operation() })
    mutations = pending.catch(() => {})
    return pending
  }
  const state = args => ctx.sessionController.state(args, AbortSignal.timeout(3000))
  const settlePreview = record => previews.releaseWhenIdle(record, state)
  const storage = new StorageMonitor({
    configuration: () => worker?.configuration ?? storageConfiguration,
    records: async () => Object.values(worker?.store.data.jobs ?? (await optionalJson(join(base, 'jobs.json')))?.jobs ?? {}),
  })
  let storageConfiguration = { workspaceRoot: join(base, 'workspaces'), projects: [], storageLimitGb: 50 }
  const capacity = force => storage.assertCapacity(force)

  async function requireLegacyImport(credentials) {
    const identity = await optionalJson(join(legacyBase, 'identity.json'))
    if (typeof identity?.userId !== 'string' || identity.userId.toLowerCase() !== credentials.workerId) return false
    const migrated = await optionalJson(join(base, 'migration.json'))
    const jobs = await optionalJson(join(legacyBase, 'jobs.json'))
    if (migrated?.state !== 'ready' && Object.keys(jobs?.jobs ?? {}).length) throw failure('migration_required')
    return true
  }

  async function ensureRuntime() {
    if (worker || disposed || !client?.authenticated) return
    const configuration = await loadProjects(join(base, 'projects.json')).catch(error => { if (error.code !== 'ENOENT') throw failure('configuration_error') })
    if (!configuration) { workerState = { state: 'paused' }; return }
    const credentials = await settings.credentials()
    configuration.workerToken = credentials.workerToken
    if (await requireLegacyImport(credentials)) {
      if (!releaseLegacy) releaseLegacy = await acquireDispatchLock(legacyBase).catch(() => { throw failure('lock_busy') })
    }
    try {
      if (!releaseLock) releaseLock = await acquireDispatchLock(base).catch(() => { throw failure('lock_busy') })
      const store = new JobStore(join(base, 'jobs.json'))
      await store.load()
      if (disposed) return
      const saved = await settings.snapshot()
      worker = new DispatchWorker({
        connection: client, store, configuration, adapter: createDshAdapter(ctx), onSettled: settlePreview, capacity,
        workspaceIdle: async record => { if (previews.snapshot().jobId === record.id) throw failure('preview_busy') },
        onError: () => { workerState = { state: 'attention' } },
      })
      worker.accepting = saved.enabled
      workerState = { state: saved.enabled ? 'ready' : 'paused' }
      worker.start()
    } catch (error) {
      if (!worker) { await releaseLock?.(); releaseLock = undefined }
      throw error
    }
  }

  async function connect() {
    const credentials = await settings.credentials()
    if (!credentials || disposed) return
    if (!releaseLock) releaseLock = await acquireDispatchLock(base).catch(() => { throw failure('lock_busy') })
    client?.stop()
    client = new WorkerConnection({ ...credentials,
      onStatus: next => {
        connection = next
        if (next.state === 'online' && !disposed) serialize(ensureRuntime).catch(error => { workerState = { state: Object.hasOwn(messages, error.code) ? error.code : 'configuration_error' } })
      },
      onAuthorized: async authorization => {
        await writePrivateJson(join(base, 'connection.json'), { ...credentials, projects: projectAuthorizedProjects(authorization.projects) })
      },
    })
    await client.ready()
    await ensureRuntime()
  }

  async function snapshot() {
    const saved = await settings.snapshot()
    storageConfiguration = saved.configuration
    const migration = await optionalJson(join(base, 'migration.json'))
    let available = false
    if (!migration) {
      try {
        const legacySettings = await optionalJson(join(legacyBase, 'settings.json'))
        available = Boolean(await optionalJson(legacySettings?.projectsFile ?? join(legacyBase, 'projects.json')))
      } catch {}
    }
    return { ok: true, ...saved, connection, worker: workerState, jobs: await readLocalJobs(join(base, 'jobs.json')), workspaceJobs: await readLocalJobs(join(base, 'jobs.json'), { includeDismissed: true, limit: Infinity }), preview: previews.snapshot(), storage: await storage.snapshot(), migration: { available } }
  }

  async function localJob(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw failure('preview_job_unavailable')
    const records = worker?.store.data ?? await readPrivateJson(join(base, 'jobs.json')).catch(() => undefined)
    const job = records?.jobs?.[id]
    if (!job?.manifest || job.workspaceRelease || job.id !== id || job.dismissed || job.status === 'cancelled') throw failure('preview_job_unavailable')
    return job
  }

  async function previewProject(job) {
    const configuration = worker?.configuration ?? await loadProjects(join(base, 'projects.json'))
    const project = configuration.projects.find(project => project.key === job.project)
    if (!project?.preview) throw failure('preview_unconfigured')
    return project
  }

  function toolJob(args, execution) {
    if (!worker || worker.stopped) throw failure('dispatch_unavailable')
    const job = worker.store.data.jobs[args?.jobId]
    const sessionId = execution?.agent?.session?.id
    if (typeof sessionId !== 'string' || !job || job.sessionId !== sessionId || job.round !== args.round || !job.prompt?.token || job.prompt.token !== args.token || job.status !== 'running') throw failure('result_forbidden')
    return { job, sessionId }
  }

  const result = (error, fallback = 'configuration_error') => {
    const code = Object.hasOwn(messages, error?.code) ? error.code : fallback
    return { ok: false, code, error: messages[code] }
  }
  const identityProperties = { jobId: { type: 'string' }, round: { type: 'integer' }, token: { type: 'string' } }
  const tools = [
    {
      name: 'dispatch_job_result',
      description: 'Persist the result of this dispatch-desk job using the task identity. Only the matching DSH session may report. Validate before reporting delivered. The result will be forwarded after the session stops.',
      parameters: { type: 'object', properties: { ...identityProperties, status: { type: 'string', enum: ['delivered', 'awaiting_input', 'failed'] }, summary: { type: 'string' }, sources: { type: 'array', items: { type: 'object', properties: { url: { type: 'string' }, status: { type: 'string', enum: ['read', 'unavailable'] }, reason: { type: 'string' } }, required: ['url', 'status'] } } }, required: ['jobId', 'round', 'token', 'status', 'summary', 'sources'] },
      async execute(args, execution) {
        try {
          const { sessionId } = toolJob(args, execution)
          await worker.submitResult(args, { sessionId })
          return JSON.stringify({ ok: true, recorded: true, message: '结果已保存在本机，会话结束后上报；这不表示飞书已送达。' })
        } catch (error) { return JSON.stringify(result(error, 'result_forbidden')) }
      },
    },
    {
      name: 'dispatch_job_capacity',
      description: 'Check device storage before installing dependencies, building, generating large files or starting services. If ok is false, stop new disk-heavy commands and report awaiting_input. This is a soft budget, not an OS quota.',
      parameters: { type: 'object', properties: identityProperties, required: ['jobId', 'round', 'token'] },
      async execute(args, execution) {
        try { toolJob(args, execution); return JSON.stringify({ ok: true, storage: await capacity(true) }) }
        catch (error) { return JSON.stringify(result(error, 'storage_unavailable')) }
      },
    },
    {
      name: 'dispatch_job_preview',
      description: 'Acquire or release this dispatch job’s exclusive fixed-port localhost preview. Start before browser validation, stop afterwards. Never evict another task; report blocked validation if busy.',
      parameters: { type: 'object', properties: { ...identityProperties, action: { type: 'string', enum: ['start', 'stop'] } }, required: ['jobId', 'round', 'token', 'action'] },
      async execute(args, execution) {
        try {
          const { job } = toolJob(args, execution)
          if (args.action === 'start') { await capacity(true); return JSON.stringify({ ok: true, preview: await previews.start({ job, project: await previewProject(job), mode: 'agent' }) }) }
          if (args.action !== 'stop' || previews.snapshot().mode !== 'agent') throw failure('preview_changed')
          return JSON.stringify({ ok: true, preview: await previews.stop(job.id, job.round, 'agent') })
        } catch (error) { return JSON.stringify(result(error, 'preview_job_unavailable')) }
      },
    },
  ]
  for (const tool of tools) ctx.effect(() => ctx.tools.register({ ...tool, output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] } }), `dispatch: ${tool.name}`)

  async function action(body) {
    if (body.action === 'snapshot') return json(await snapshot())
    if (body.action === 'storage.refresh') { storage.invalidate(); await storage.snapshot(true); return json(await snapshot()) }
    if (['dispatch.workspace.release', 'dispatch.workspace.restore'].includes(body.action)) {
      if (!worker) throw failure('dispatch_unavailable')
      if (worker.busy) await worker.busy
      try {
        return json({ ok: true, ...await worker.manageWorkspace(body.jobId, body.action.endsWith('.release') ? 'release' : 'restore', body.confirmed) })
      } finally { storage.invalidate() }
    }
    if (body.action === 'projects.resolve') {
      if (!client?.authenticated) throw failure('offline')
      return json({ ok: true, project: resolveProject(body.url, (await settings.snapshot()).authorizedProjects) })
    }
    if (body.action === 'projects.inspect') return json({ ok: true, ...await inspectProject(body.path) })
    if (body.action === 'connection.save') {
      const saved = await settings.credentials()
      const replacement = parseConnection(body.connection)
      const configuration = await optionalJson(join(base, 'projects.json'))
      const records = worker?.store.data.jobs ?? (await optionalJson(join(base, 'jobs.json')))?.jobs ?? {}
      if (saved && (configuration?.projects?.length || Object.keys(records).length) && (saved.workerId !== replacement.workerId || saved.serverUrl !== replacement.serverUrl)) throw failure('connection_busy')
      if ((await settings.snapshot()).enabled || worker?.inFlight.size) throw failure('connection_busy')
      for (const record of Object.values(records)) {
        if (record.status === 'cancelled') continue
        if (record.sessionId) {
          let current
          try { current = await state({ sessionId: record.sessionId }) } catch { throw failure('connection_busy') }
          if (current.running !== false || current.queue?.length || current.pendingInput?.length) throw failure('connection_busy')
        } else if (['claimed', 'running'].includes(record.status)) throw failure('connection_busy')
      }
      if (!releaseLock) releaseLock = await acquireDispatchLock(base).catch(() => { throw failure('lock_busy') })
      await settings.connect(replacement, async credentials => {
        const probe = new WorkerConnection(credentials)
        try { return await probe.ready() } finally { probe.stop() }
      })
      worker?.stop()
      await worker?.drain()
      worker = undefined
      if (configuration) await writePrivateJson(join(base, 'projects.json'), { ...configuration, workerToken: replacement.workerToken })
      await connect()
      return json(await snapshot())
    }
    if (body.action === 'projects.save') {
      if (!client?.authenticated) throw failure('offline')
      const currentWorker = worker
      const accepting = currentWorker?.accepting
      if (currentWorker) currentWorker.accepting = false
      try {
        if (currentWorker?.busy) await currentWorker.busy
        const keys = new Set(body.configuration?.projects?.map(project => project.key) ?? [])
        if (currentWorker && Object.values(currentWorker.store.data.jobs).some(job => !keys.has(job.project) && ['claimed', 'running', 'awaiting_input', 'needs_review'].includes(job.status))) throw failure('project_busy')
        if (!currentWorker) await requireLegacyImport(await settings.credentials())
        const saved = await settings.save(body.configuration)
        storageConfiguration = saved.configuration
        storage.invalidate()
        if (currentWorker) {
          const configuration = await loadProjects(join(base, 'projects.json'))
          currentWorker.configuration = configuration
          currentWorker.maxConcurrentJobs = configuration.maxConcurrentJobs ?? 1
          currentWorker.accepting = saved.enabled
          workerState = { state: saved.enabled ? 'ready' : 'paused' }
        } else await ensureRuntime()
        return json({ ok: true, ...saved })
      } catch (error) {
        if (currentWorker) currentWorker.accepting = accepting
        throw error
      }
    }
    if (body.action === 'worker.set') {
      if (body.enabled && !client?.authenticated) throw failure('offline')
      if (body.enabled) await ensureRuntime()
      if (body.enabled) await capacity(true)
      await settings.setEnabled(body.enabled)
      if (worker) { worker.accepting = body.enabled; worker.tick() }
      workerState = { state: body.enabled ? 'ready' : 'paused' }
      return json({ ok: true, enabled: body.enabled, worker: workerState })
    }
    if (body.action === 'migration.import') {
      if (!client?.authenticated || worker) throw failure('connection_busy')
      const credentials = await settings.credentials()
      const imported = await importLegacy({ base, legacyBase, connection: credentials, confirmed: body.confirmed, readState: state })
      releaseLegacy = imported.release
      await ensureRuntime()
      return json(await snapshot())
    }
    if (body.action === 'session') {
      const jobs = await readLocalJobs(join(base, 'jobs.json'))
      if (typeof body.sessionId !== 'string' || !jobs.some(job => job.sessionId === body.sessionId)) return json({ ok: true, exists: false })
      const persistence = ctx.get?.('sessionPersistence')
      return json({ ok: true, exists: Boolean(persistence && await persistence.stat(body.sessionId)) })
    }
    if (body.action === 'dispatch.dismiss') {
      if (!worker) throw failure('dispatch_unavailable')
      return json({ ok: true, ...await worker.dismiss(body.jobId, body.confirmed) })
    }
    if (body.action === 'dispatch.archive') {
      if (!worker) throw failure('dispatch_unavailable')
      return json({ ok: true, ...await worker.archive(body.jobId, body.confirmed, body.archived ?? true) })
    }
    if (body.action === 'dispatch.preview.stop') {
      const preview = previews.snapshot()
      if (preview.jobId !== body.jobId) throw failure('preview_changed')
      if (preview.mode === 'agent') throw failure('preview_agent_busy')
      return json({ ok: true, preview: await previews.stop(preview.jobId, preview.round, 'human') })
    }
    if (['dispatch.workspace.open', 'dispatch.workspace', 'dispatch.preview.start'].includes(body.action)) {
      const job = await localJob(body.jobId)
      await verifyWorkspace(job.manifest)
      if (body.action === 'dispatch.workspace') return json({ ok: true, path: job.manifest.root, repositories: job.manifest.repositories.map(({ key, path }) => ({ key, path })) })
      if (body.action === 'dispatch.workspace.open') {
        const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open'
        await runCommand(command, [job.manifest.root], { timeoutMs: 5000 })
        return json({ ok: true, opened: true })
      }
      if (['claimed', 'running'].includes(job.status) || ['preparing', 'creating', 'prompt_intent'].includes(job.phase)) throw failure('preview_session_busy')
      if (job.sessionId) {
        let current
        try { current = await state({ sessionId: job.sessionId }) } catch { throw failure('preview_session_unknown') }
        if (current.running !== false || current.queue?.length || current.pendingInput?.length) throw failure('preview_session_busy')
      }
      await capacity(true)
      return json({ ok: true, preview: await previews.start({ job, project: await previewProject(job), replaceJobId: body.replaceJobId }) })
    }
    return json({ ok: false, error: '未知操作，请更新 dsh外卖员后重试。' }, 400)
  }

  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/dispatch-desk', methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      try {
        const origin = request.headers.get('origin')
        if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: '请求来源无效。' }, 403)
        if (!request.headers.get('content-type')?.includes('application/json')) return json({ ok: false, error: '请使用 JSON 请求。' }, 400)
        const raw = await request.text()
        if (Buffer.byteLength(raw) > 131072) return json({ ok: false, error: '请求内容过大。' }, 413)
        let body
        try { body = JSON.parse(raw) } catch { return json({ ok: false, error: '请求格式无效。' }, 400) }
        if (typeof body?.action !== 'string') return json({ ok: false, error: '请指定操作。' }, 400)
        if (['snapshot', 'session', 'projects.inspect', 'projects.resolve'].includes(body.action)) return await action(body)
        return await serialize(() => action(body))
      } catch (error) {
        if (error.code && Object.hasOwn(messages, error.code)) return json(result(error), 409)
        const safeMessage = typeof error.message === 'string' && /^[\u3400-\u9fff]/.test(error.message) ? error.message : messages.configuration_error
        return json({ ok: false, error: safeMessage }, 400)
      }
    },
  }), 'dispatch: local authenticated API')

  ctx.effect(() => {
    const timer = setInterval(() => {
      storage.snapshot().catch(() => {})
      const current = previews.snapshot()
      if (current.jobId) settlePreview(worker?.store.data.jobs[current.jobId]).catch(() => {})
    }, 2000)
    timer.unref?.()
    serialize(connect).catch(error => { workerState = { state: Object.hasOwn(messages, error.code) ? error.code : 'configuration_error' } })
    return async () => {
      disposed = true
      clearInterval(timer)
      worker?.stop()
      client?.stop()
      await mutations
      worker?.stop()
      client?.stop()
      await Promise.allSettled([worker?.drain(), previews.dispose()])
      await releaseLock?.()
      await releaseLegacy?.()
    }
  }, 'dispatch: device lifecycle')
}
