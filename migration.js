import { randomUUID } from 'node:crypto'
import { link, lstat, mkdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { acquireDispatchLock, readLocalJobs } from './jobs.js'
import { loadProjects, readPrivateJson, writePrivateJson } from './projects.js'
import { optionalJson, parseConnection } from './settings.js'

export async function importLegacy({ base, legacyBase, connection, confirmed, readState }) {
  if (confirmed !== true) throw new Error('请确认导入旧任务与配置；原会话和工作区会保留。')
  if (resolve(base) === resolve(legacyBase)) throw new Error('接单台与 Baton 私有目录不能相同。')
  const release = await acquireDispatchLock(legacyBase).catch(() => { throw new Error('旧 Baton 接单器仍活动或锁需要核对。请先关闭旧自动接单并停止其执行；不要直接删除锁文件。') })
  const created = []
  try {
    for (const file of ['jobs.json', 'projects.json', 'migration.json']) {
      const existing = await lstat(join(base, file)).catch(error => { if (error.code !== 'ENOENT') throw error })
      if (existing) throw new Error('接单台已有任务或项目，不能覆盖。请先在各自界面核对记录。')
    }
    const previous = await optionalJson(join(legacyBase, 'settings.json')) ?? {}
    const identity = await readPrivateJson(join(legacyBase, 'identity.json'))
    const configuration = await loadProjects(previous.projectsFile ?? join(legacyBase, 'projects.json'))
    const credentials = parseConnection(connection)
    const legacyWorkerId = typeof identity?.userId === 'string' ? identity.userId.toLowerCase() : undefined
    if (credentials.workerId !== legacyWorkerId) throw new Error('接入设备与旧 Baton 不一致，请导入原设备的接入凭据。')
    await readLocalJobs(join(legacyBase, 'jobs.json'))
    const jobs = await optionalJson(join(legacyBase, 'jobs.json')) ?? { version: 1, jobs: {} }
    for (const record of Object.values(jobs.jobs)) {
      if (record.status === 'cancelled') continue
      if (!record.sessionId) {
        if (record.status === 'running' || ['creating', 'prompt_intent', 'running'].includes(record.phase)) throw new Error('旧任务会话创建或执行结果无法确认，请先在 DSH 核对后导入。')
        continue
      }
      let state
      try { state = await readState?.({ sessionId: record.sessionId }) } catch {}
      if (state?.running !== false || state.queue?.length || state.pendingInput?.length) throw new Error('旧任务会话仍运行、等待批准或状态无法确认，请先在 DSH 检查后导入。')
    }
    await mkdir(base, { recursive: true, mode: 0o700 })
    const entries = [
      ['projects.json', { ...configuration, workerToken: credentials.workerToken }], ['jobs.json', jobs],
      ['migration.json', { version: 1, legacyBase, state: 'ready' }],
    ]
    for (const [file, value] of entries) {
      const path = join(base, file)
      const temporary = `${path}.${randomUUID()}.import`
      try {
        await writePrivateJson(temporary, value)
        await link(temporary, path).catch(error => {
          if (error.code === 'EEXIST') throw new Error('接单台已有任务或项目，不能覆盖。请先在各自界面核对记录。')
          throw error
        })
        created.push(path)
      } finally { await rm(temporary, { force: true }) }
    }
    await writePrivateJson(join(legacyBase, 'settings.json'), { ...previous, dispatchEnabled: false })
    return { release }
  } catch (error) {
    await Promise.all(created.map(path => rm(path, { force: true })))
    await release()
    throw error
  }
}
