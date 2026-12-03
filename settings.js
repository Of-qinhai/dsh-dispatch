import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { hostname } from 'node:os'
import { validateServerUrl } from './connection.js'
import { readPrivateJson, validateWorkerToken, writePrivateJson } from './projects.js'
import { inspectRepository } from './workspaces.js'
import { createProjectSettings } from './project-settings.js'

export const optionalJson = async path => {
  try { return await readPrivateJson(path) } catch (error) { if (error.code !== 'ENOENT') throw error }
}

export function parseConnection(value) {
  try {
    if (typeof value === 'string') {
      const prefix = 'dsh-dispatch:v1:'
      if (!value.startsWith(prefix) || value.length > 16384) throw new Error()
      value = JSON.parse(Buffer.from(value.slice(prefix.length), 'base64url').toString('utf8'))
    }
    if (value?.version !== 1 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.workerId ?? '')) throw new Error()
    const workerToken = validateWorkerToken(value.workerToken)
    if (Buffer.byteLength(workerToken) > 4096) throw new Error()
    const displayName = typeof value.displayName === 'string' ? value.displayName.trim() : hostname().slice(0, 40)
    if (!displayName || Array.from(displayName).length > 40) throw new Error()
    return { version: 1, serverUrl: validateServerUrl(value.serverUrl), workerId: value.workerId.toLowerCase(), workerToken, displayName }
  } catch { throw new Error('接入凭据无效，请导入管理员提供的接单台接入文件或完整连接码。') }
}

export function projectAuthorizedProjects(projects) {
  try {
    if (!Array.isArray(projects)) throw new Error()
    const keys = new Set()
    return projects.map(project => {
      if (typeof project?.key !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(project.key) || keys.has(project.key) || !Array.isArray(project.urlPrefixes) || !project.urlPrefixes.length) throw new Error()
      keys.add(project.key)
      const urlPrefixes = project.urlPrefixes.map(value => {
        if (typeof value !== 'string') throw new Error()
        const url = new URL(value)
        if (url.protocol !== 'https:' || !['project.feishu.cn', 'meegle.com'].includes(url.hostname) || url.username || url.password || url.search || url.hash) throw new Error()
        return url.href
      })
      return { key: project.key, urlPrefixes }
    })
  } catch { throw new Error('服务端项目授权格式无效，请重新连接设备或联系管理员检查授权。') }
}

export function resolveProject(value, projects) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || !['project.feishu.cn', 'meegle.com'].includes(url.hostname)) throw new Error()
    const matching = projectAuthorizedProjects(projects).filter(project => project.urlPrefixes.some(value => {
      const prefix = new URL(value)
      return url.origin === prefix.origin && (url.pathname === prefix.pathname || url.pathname.startsWith(prefix.pathname.endsWith('/') ? prefix.pathname : prefix.pathname + '/'))
    }))
    if (matching.length !== 1) throw new Error()
    return matching[0]
  } catch { throw new Error('链接未匹配到唯一的获准项目，请检查工作项链接或联系管理员授权。') }
}

export async function inspectProject(path) {
  const inspected = await inspectRepository(path)
  let manifest
  try {
    const raw = await readFile(join(inspected.path, 'package.json'), 'utf8')
    if (Buffer.byteLength(raw) <= 131072) manifest = JSON.parse(raw)
  } catch {}
  const scripts = []
  const dev = manifest?.scripts?.dev
  if (typeof dev === 'string' && /^vite(?:\s|$)/.test(dev.trim())) scripts.push({ name: 'dev', command: ['npm', 'run', 'dev', '--', '--port', '5173', '--strictPort'], port: 5173 })
  else if (typeof dev === 'string' && /^next\s+dev(?:\s|$)/.test(dev.trim())) scripts.push({ name: 'dev', command: ['npm', 'run', 'dev', '--', '--port', '3000', '--hostname', '127.0.0.1'], port: 3000 })
  return { ...inspected, scripts }
}

export function createSettings(base) {
  let operations = Promise.resolve()
  const exclusive = operation => {
    const pending = operations.then(operation)
    operations = pending.catch(() => {})
    return pending
  }
  return {
    credentials: () => optionalJson(join(base, 'connection.json')).then(value => value ? parseConnection(value) : undefined),
    async connect(value, verify) {
      return exclusive(async () => {
        const credentials = parseConnection(value)
        const authorization = await verify(credentials)
        if (authorization?.workerId !== credentials.workerId) throw new Error('服务端设备身份未匹配，请检查接入凭据。')
        const projects = projectAuthorizedProjects(authorization.projects)
        await writePrivateJson(join(base, 'connection.json'), { ...credentials, projects })
        return { workerId: credentials.workerId, projects }
      })
    },
    async snapshot() {
      await operations
      const connection = await optionalJson(join(base, 'connection.json'))
      const settings = await optionalJson(join(base, 'settings.json')) ?? {}
      const projects = createProjectSettings({ base, userId: connection?.workerId })
      const loaded = await projects.list()
      return {
        device: { displayName: connection?.displayName ?? hostname().slice(0, 40), credentialReady: Boolean(connection) },
        authorizedProjects: projectAuthorizedProjects(connection?.projects ?? []),
        configuration: loaded.configuration,
        enabled: settings.dispatchEnabled === true,
      }
    },
    async save(configuration) {
      return exclusive(async () => {
        const connection = await optionalJson(join(base, 'connection.json'))
        if (!connection) throw new Error('请先连接设备，再接入项目。')
        const projects = projectAuthorizedProjects(connection.projects)
        if (!Array.isArray(configuration?.projects) || Object.hasOwn(configuration, 'workerToken') || configuration.projects.some(project => !projects.some(allowed => allowed.key === project?.key))) throw new Error('配置包含凭据或未获准项目，请重新连接设备以读取授权。')
        const previous = await optionalJson(join(base, 'settings.json')) ?? {}
        const manager = createProjectSettings({ base, userId: connection.workerId })
        const result = await manager.save({ configuration, enabled: configuration.projects.length > 0 && previous.dispatchEnabled === true })
        return { configuration: result.configuration, enabled: result.enabled }
      })
    },
    async setEnabled(enabled) {
      return exclusive(async () => {
        if (typeof enabled !== 'boolean') throw new Error('请选择开始接单或暂停。')
        if (enabled) {
          const connection = await optionalJson(join(base, 'connection.json'))
          const configuration = await optionalJson(join(base, 'projects.json'))
          if (!connection || !Array.isArray(configuration?.projects) || !configuration.projects.length) throw new Error('请先连接设备并接入至少一个项目。')
          const projects = projectAuthorizedProjects(connection.projects)
          if (configuration.projects.some(project => !projects.some(allowed => allowed.key === project?.key))) throw new Error('项目授权已变化，请重新连接设备并移除未获准项目后再开始接单。')
        }
        const previous = await optionalJson(join(base, 'settings.json')) ?? {}
        await writePrivateJson(join(base, 'settings.json'), { ...previous, dispatchEnabled: enabled })
      })
    },
  }
}
