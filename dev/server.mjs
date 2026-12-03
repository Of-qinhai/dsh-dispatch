import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { parseConnection } from '../settings.js'
import { evaluateCapacity } from '../storage.js'

const { build } = createRequire(import.meta.url)('esbuild')
const initial = () => ({
  ok: true,
  connection: { state: 'disconnected' },
  device: { displayName: '我的开发设备', credentialReady: false },
  authorizedProjects: [],
  configuration: { version: 1, workspaceRoot: '/example/dispatch-workspaces', maxConcurrentJobs: 1, storageLimitGb: 50, projects: [] },
  enabled: false, worker: { state: 'stopped' }, jobs: [], preview: { state: 'idle' }, migration: { available: false },
})
export const demoJobs = [
  { id: 'job-running', project: 'example-web', round: 1, status: 'running', phase: 'observing', summary: '补齐登录流程的异常状态', sessionId: 'session-running', workspaceReady: true, reportPending: false, progress: '正在核对表单与接口错误提示' },
  { id: 'job-review', project: 'example-web', round: 2, status: 'delivered', phase: 'delivered', summary: '工作项详情页的窄屏适配', sessionId: 'session-review', workspaceReady: true, reportPending: false },
  { id: 'job-attention', project: 'example-web', round: 1, status: 'needs_review', phase: 'needs_review', summary: '确认通知重试的边界', sessionId: 'session-attention', workspaceReady: true, reportPending: true, warning: '执行已停止，结果尚未确认。请先检查会话。' },
  { id: 'job-history', project: 'example-web', round: 1, status: 'cancelled', phase: 'cancelled', summary: '归档旧的测试入口', workspaceReady: true, reportPending: false },
]
const demoProject = { key: 'example-web', repositories: [{ key: 'web', path: '/example/repos/web', remote: 'origin', baseRef: 'refs/remotes/origin/dev', targetRef: 'refs/heads/release', writable: true }], materials: { reader: 'meegle', linkedTools: [] }, preview: { url: 'http://127.0.0.1:5173/', services: [{ repository: 'web', port: 5173, command: ['npm', 'run', 'dev', '--', '--port', '5173', '--strictPort'] }] } }
let state = initial()
const storage = () => {
  const workspaces = state.jobs.filter(job => job.workspaceReady).map(job => ({ jobId: job.id, bytes: job.id === 'job-review' ? 8e9 : 6e9 }))
  return { ...evaluateCapacity({ usedBytes: 1e9 + workspaces.reduce((total, item) => total + item.bytes, 0), limitBytes: (state.configuration.storageLimitGb ?? 50) * 1e9, volumes: [{ totalBytes: 500e9, freeBytes: 150e9 }] }), workspaces, checkedAt: Date.now() }
}
let directory = '/example/repos/web'
let failNext = null
let requests = []
let compiled
let deviceIdentity = null
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>dsh外卖员 · 模拟预览</title><style>
*{box-sizing:border-box}body{margin:0;background:#eeede8;color:#262622;font-family:"Avenir Next","PingFang SC",sans-serif}.fixture-bar{min-height:44px;padding:10px 22px;display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between;align-items:center;border-bottom:1px solid #dcdad3;font-size:11px}.fixture-muted,.fixture-caption{opacity:.45}.fixture-bar button,.fixture-session button{font:inherit;background:transparent;color:inherit;border:1px solid #bdbbb2;border-radius:5px;padding:4px 8px;margin-left:12px}.fixture-workbench{height:calc(100dvh - 44px);display:flex}.fixture-nav{width:164px;flex-shrink:0;padding:28px 16px;display:flex;flex-direction:column;gap:24px;border-right:1px solid #dcdad3}.fixture-caption{font-size:9px;letter-spacing:.15em}.fixture-nav button{display:flex;align-items:center;gap:10px;font:inherit;font-size:13px;color:inherit;background:#e3e1d9;border:0;padding:10px;border-radius:6px;text-align:left}.fixture-nav svg{width:20px;height:20px}.fixture-note{font-size:12px;line-height:1.9;color:#858278;margin-top:auto}.fixture-panel{min-width:0;flex:1;display:flex;height:100%}.fixture-session{padding:40px}.dark{color-scheme:dark;--dsw-alias-bg:#20211f;--dsw-alias-fg:#eeeee7}.dark body{background:#191a18;color:#eeeee7}.dark .fixture-bar,.dark .fixture-nav{border-color:#393a35}.dark .fixture-nav button{background:#30312c}@media(max-width:700px){.fixture-nav{display:none}.fixture-bar{padding:8px 12px;font-size:10px}.fixture-workbench{height:calc(100dvh - 58px)}}
.fixture-controls{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.fixture-controls select{font:inherit;padding:4px 6px;background:transparent;color:inherit;border:1px solid #bdbbb2;border-radius:5px}.fixture-controls button{margin:0}
</style></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>`

function send(response, data, status = 200) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  response.end(JSON.stringify(data))
}
function reject(response, code, status = 400) { send(response, { ok: false, code }, status) }
function connected() { return state.device.credentialReady }
function online() {
  deviceIdentity ??= { workerId: '00000000-0000-0000-0000-00000000000a', serverUrl: 'wss://dispatch.invalid/ws' }
  state.connection = { state: 'online' }
  state.device = { displayName: '设计研发 · Mac mini', credentialReady: true }
  state.authorizedProjects = [{ key: 'example-web', urlPrefixes: ['https://project.feishu.cn/example/'] }, { key: 'example-api', urlPrefixes: ['https://project.feishu.cn/api/'] }]
}
async function bodyOf(request) {
  let text = ''
  for await (const chunk of request) {
    text += chunk
    if (Buffer.byteLength(text) > 131072) throw new Error('oversize')
  }
  return JSON.parse(text)
}
export const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (request.method === 'GET' && url.pathname === '/app.js') {
      compiled ??= (await build({ entryPoints: [fileURLToPath(new URL('./bootstrap.jsx', import.meta.url))], bundle: true, write: false, format: 'esm', target: 'es2022', jsx: 'automatic', nodePaths: (process.env.NODE_PATH ?? '').split(':').filter(Boolean) })).outputFiles[0].text
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); return response.end(compiled)
    }
    if (request.method === 'GET' && url.pathname === '/icon.svg') {
      response.writeHead(200, { 'content-type': 'image/svg+xml' }); return response.end(await readFile(new URL('../icon.svg', import.meta.url)))
    }
    if (request.method === 'GET' && url.pathname === '/__preview/state') return send(response, { ...state, requests })
    if (request.method === 'GET' && url.pathname === '/__preview/directory') return send(response, { path: directory })
    if (request.method === 'GET' && url.pathname === '/') { response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return response.end(html) }
    if (request.method !== 'POST') return reject(response, 'not_found', 404)
    const body = await bodyOf(request)
    if (url.pathname === '/__preview') {
      if (body.reset) { state = initial(); requests = []; failNext = null; directory = '/example/repos/web'; deviceIdentity = null }
      if (body.scenario === 'connected') online()
      if (body.scenario === 'home') { online(); state.configuration.projects = [structuredClone(demoProject)]; state.enabled = true; state.worker.state = 'ready'; state.jobs = structuredClone(demoJobs) }
      if (body.state) Object.assign(state, body.state)
      if (body.directory !== undefined) directory = body.directory
      if (body.failNext !== undefined) failNext = body.failNext
      return send(response, { ok: true })
    }
    if (url.pathname !== '/api/dispatch-desk') return reject(response, 'not_found', 404)
    const { action } = body
    if (action !== 'snapshot') requests.push({ action, ...(body.jobId ? { jobId: body.jobId } : {}), ...(body.replaceJobId ? { replaceJobId: body.replaceJobId } : {}), ...(body.confirmed ? { confirmed: true } : {}) })
    if (failNext?.action === action) { const failure = failNext; failNext = null; return failure.error ? send(response, { ok: false, error: failure.error }, 409) : reject(response, failure.code ?? 'unavailable', 409) }
    if (action === 'snapshot') return send(response, { ...state, storage: storage() })
    if (action === 'storage.refresh') return send(response, { ok: true })
    if (action === 'connection.save') {
      let connection
      try { connection = parseConnection(body.connection) } catch { return reject(response, 'invalid_connection') }
      const hasData = state.configuration.projects.length || state.jobs.length
      if (deviceIdentity && hasData && (state.enabled || connection.workerId !== deviceIdentity.workerId || connection.serverUrl !== deviceIdentity.serverUrl)) return send(response, { ok: false, code: 'connection_busy', error: '请先暂停接单；有项目或历史时只能更新原设备、原服务的凭据。' }, 409)
      if (deviceIdentity && hasData && state.jobs.some(job => ['claimed', 'running'].includes(job.status))) return send(response, { ok: false, code: 'session_busy', error: '任务会话仍活动，请先在 DSH 中停止执行。' }, 409)
      if (connection.workerToken.startsWith('rejected')) return reject(response, 'auth_failed')
      deviceIdentity = { workerId: connection.workerId, serverUrl: connection.serverUrl }
      online()
      if (typeof connection.displayName === 'string') state.device.displayName = connection.displayName
      return send(response, { ok: true, device: state.device, authorizedProjects: state.authorizedProjects })
    }
    if (!connected()) return reject(response, 'connection_required', 409)
    if (action === 'projects.resolve') {
      let link
      try { link = new URL(body.url) } catch { return reject(response, 'invalid_url') }
      const project = state.authorizedProjects.find(project => project.urlPrefixes.some(prefix => { const base = new URL(prefix); return link.protocol === 'https:' && link.origin === base.origin && (link.pathname === base.pathname.replace(/\/$/, '') || link.pathname.startsWith(base.pathname)) }))
      return project ? send(response, { ok: true, project }) : reject(response, 'project_not_authorized')
    }
    if (action === 'projects.inspect') {
      if (!['/example/repos/web', '/example/repos/api'].includes(body.path)) return reject(response, 'invalid_path')
      return send(response, { ok: true, path: body.path, remotes: body.path.endsWith('/api') ? ['origin'] : ['origin', 'upstream'], refs: ['refs/heads/dev', 'refs/heads/release', 'refs/remotes/origin/dev', 'refs/remotes/origin/new-work', 'refs/remotes/origin/HEAD', 'refs/remotes/upstream/unrelated', 'refs/tags/v1'], scripts: [{ name: 'dev', command: ['npm', 'run', 'dev', '--', '--port', '5173', '--strictPort'], port: 5173 }, { name: 'start', command: ['npm', 'run', 'start'], port: 3000 }] })
    }
    if (action === 'projects.save') {
      const config = body.configuration
      if (config?.version !== 1 || !config.workspaceRoot?.startsWith('/') || !Number.isInteger(config.maxConcurrentJobs) || config.maxConcurrentJobs < 1 || config.maxConcurrentJobs > 4 || !Array.isArray(config.projects)) return reject(response, 'invalid_configuration')
      if (config.projects.some(project => !state.authorizedProjects.some(allowed => allowed.key === project.key) || !project.repositories?.length || project.repositories.some(repo => !/^[A-Za-z0-9_-]{1,64}$/.test(repo.key ?? '') || !repo.path?.startsWith('/') || !repo.remote || !repo.baseRef || !repo.targetRef?.startsWith('refs/heads/')))) return reject(response, 'invalid_configuration')
      for (const project of config.projects) {
        if (!project.preview) continue
        let previewUrl
        try { previewUrl = new URL(project.preview.url) } catch { return reject(response, 'invalid_configuration') }
        if (!['http:', 'https:'].includes(previewUrl.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(previewUrl.hostname) || previewUrl.username || previewUrl.password || previewUrl.search || previewUrl.hash || !project.preview.services?.length) return reject(response, 'invalid_configuration')
        if (project.preview.services.some(service => !Number.isInteger(service.port) || service.port < 1024 || service.port > 65535 || !project.repositories.find(repo => repo.key === service.repository)?.writable || !Array.isArray(service.command) || !service.command.length || service.command.some(argument => typeof argument !== 'string' || !argument))) return reject(response, 'invalid_configuration')
      }
      if (state.jobs.some(job => !config.projects.some(project => project.key === job.project) && !['delivered', 'failed', 'cancelled', 'completed'].includes(job.status))) return send(response, { ok: false, code: 'project_busy', error: '该项目还有未结束任务，请先完成或明确结束任务，再移除项目。' }, 409)
      state.configuration = structuredClone(config)
      if (!config.projects.length) { state.enabled = false; state.worker.state = 'paused' }
      return send(response, { ok: true, configuration: state.configuration })
    }
    if (action === 'worker.set') {
      if (body.enabled && !state.configuration.projects.length) return reject(response, 'project_required')
      state.enabled = body.enabled === true; state.worker.state = state.enabled ? 'ready' : 'paused'
      return send(response, { ok: true, enabled: state.enabled, worker: state.worker })
    }
    if (action === 'migration.import') {
      if (!body.confirmed || !state.migration.available || state.configuration.projects.length) return reject(response, 'migration_unavailable')
      state.migration.available = false; state.configuration.projects = [structuredClone(demoProject)]; state.jobs = structuredClone(demoJobs); state.worker.state = 'paused'
      return send(response, { ...state })
    }
    const job = state.jobs.find(job => job.id === body.jobId)
    if (action === 'session') return send(response, { ok: true, exists: state.jobs.some(job => job.sessionId === body.sessionId) })
    if (!job) return reject(response, 'job_not_found', 404)
    if (action === 'dispatch.workspace.open') return send(response, { ok: true })
    if (['dispatch.workspace.release', 'dispatch.workspace.restore'].includes(action)) {
      if (!body.confirmed || !job.archived || !['delivered', 'failed'].includes(job.status) || job.reportPending || job.sessionActive || state.preview.jobId === job.id) return send(response, { ok: false, error: '任务尚未归档或仍在使用，工作区已保留。' }, 409)
      if (action.endsWith('.release')) { job.workspaceReady = false; job.workspaceState = 'released' }
      else { if (storage().blocked) return send(response, { ok: false, error: '容量预算不足。' }, 409); job.workspaceReady = true; delete job.workspaceState }
      return send(response, { ok: true })
    }
    if (action === 'dispatch.preview.start') {
      if (!job.workspaceReady) return reject(response, 'workspace_not_ready')
      if (['running', 'claimed', 'queued', 'cancelled'].includes(job.status)) return send(response, { ok: false, code: 'preview_session_busy', error: '任务会话仍在运行、排队或等待批准，请先在 DSH 处理。' }, 409)
      if (state.preview.mode === 'agent') return reject(response, 'preview_agent_busy', 409)
      if (state.preview.jobId && state.preview.jobId !== job.id && body.replaceJobId !== state.preview.jobId) return reject(response, 'preview_busy', 409)
      state.preview = { state: 'ready', jobId: job.id, round: job.round, mode: 'human', url: 'http://127.0.0.1:5173/' }; return send(response, { ok: true, preview: state.preview })
    }
    if (action === 'dispatch.preview.stop') {
      if (state.preview.jobId !== job.id || state.preview.mode === 'agent') return reject(response, 'preview_busy', 409)
      state.preview = { state: 'idle' }; return send(response, { ok: true, preview: state.preview })
    }
    if (action === 'dispatch.dismiss') {
      if (!body.confirmed || job.status !== 'needs_review') return reject(response, 'job_busy', 409)
      state.jobs = state.jobs.filter(item => item.id !== job.id); return send(response, { ok: true })
    }
    if (action === 'dispatch.archive') {
      if (body.archived !== undefined && typeof body.archived !== 'boolean') return reject(response, 'invalid_request')
      if (!body.confirmed || !['delivered', 'failed'].includes(job.status) || job.reportPending || job.sessionActive) return send(response, { ok: false, code: 'archive_pending', error: '结果尚未回传或会话仍活动，请核对后再归档。' }, 409)
      job.archived = body.archived ?? true
      return send(response, { ok: true })
    }
    return reject(response, 'invalid_action')
  } catch { if (!response.headersSent) reject(response, 'invalid_request') }
})
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.DISPATCH_PREVIEW_PORT ?? 4391)
  server.listen(port, '127.0.0.1', () => console.log(`Dispatch synthetic preview: http://127.0.0.1:${server.address().port}`))
}
