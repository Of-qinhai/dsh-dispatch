import { lstat, readdir, realpath, statfs } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { runCommand, storageLimit } from './projects.js'

export { storageLimit }

const GB = 1e9
const failure = code => Object.assign(new Error('Storage protection requires attention.'), { code })
const contains = (parent, child) => { const path = relative(parent, child); return path === '' || path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path) }

export function evaluateCapacity({ usedBytes, limitBytes, volumes }) {
  if (!Number.isFinite(usedBytes) || usedBytes < 0 || !Number.isFinite(limitBytes) || limitBytes <= 0 || !volumes.length || volumes.some(volume => !Number.isFinite(volume.freeBytes) || !Number.isFinite(volume.totalBytes) || volume.totalBytes <= 0 || volume.freeBytes < 0)) throw failure('storage_unavailable')
  const measured = volumes.map(volume => ({ ...volume, reserveBytes: Math.max(10 * GB, volume.totalBytes * 0.1) }))
  const low = measured.some(volume => volume.freeBytes <= volume.reserveBytes)
  const state = low ? 'low_disk' : usedBytes >= limitBytes ? 'limit' : usedBytes >= limitBytes * 0.8 ? 'warning' : 'ok'
  return { state, blocked: !['ok', 'warning'].includes(state), usedBytes, limitBytes, warningBytes: limitBytes * 0.8, volumes: measured }
}

async function existingParent(path) {
  let current = resolve(path)
  while (true) {
    try {
      if ((await lstat(current)).isSymbolicLink()) throw failure('storage_unavailable')
      return await realpath(current)
    } catch (error) {
      if (error.code !== 'ENOENT' || dirname(current) === current) throw error
      current = dirname(current)
    }
  }
}

async function measure(paths, taskRoots) {
  const roots = [...new Set(paths)].filter(path => !paths.some(other => other !== path && contains(other, path)))
  const seen = new Set()
  const sizes = new Map(taskRoots.map(task => [task.id, 0]))
  let usedBytes = 0
  let nodes = 0
  const deadline = Date.now() + 15000
  let pending = roots
  while (pending.length) {
    const batch = pending.splice(-32)
    const children = await Promise.all(batch.map(async path => {
      if (++nodes > 500000 || Date.now() > deadline) throw failure('storage_unavailable')
      let info
      try { info = await lstat(path) } catch (error) { if (error.code === 'ENOENT') return []; throw error }
      const identity = info.ino ? `${info.dev}:${info.ino}` : path
      if (seen.has(identity)) return []
      seen.add(identity)
      const bytes = typeof info.blocks === 'number' ? info.blocks * 512 : info.size
      usedBytes += bytes
      for (const task of taskRoots) if (contains(task.root, path)) sizes.set(task.id, sizes.get(task.id) + bytes)
      if (!info.isDirectory() || info.isSymbolicLink()) return []
      return (await readdir(path)).map(name => join(path, name))
    }))
    for (const paths of children) pending.push(...paths)
  }
  return { usedBytes, workspaces: taskRoots.map(task => ({ jobId: task.id, bytes: sizes.get(task.id) })) }
}

export class StorageMonitor {
  constructor({ configuration, records }) {
    this.configuration = configuration
    this.records = records
    this.generation = 0
  }

  invalidate() { this.cached = undefined; this.generation++ }

  async snapshot(force = false) {
    if (this.scanning) { await this.scanning; if (this.cached) return this.cached; return this.snapshot(force) }
    if (!force && this.cached && Date.now() - this.cached.checkedAt < 30000) return this.cached
    const generation = this.generation
    this.scanning = this.scan().catch(() => ({ state: 'unavailable', blocked: true, checkedAt: Date.now(), limitBytes: storageLimit(this.configuration()), workspaces: [] }))
    try {
      const result = await this.scanning
      if (generation === this.generation) this.cached = result
      return result
    } finally { this.scanning = undefined }
  }

  async scan() {
    const configuration = this.configuration()
    if (!isAbsolute(configuration.workspaceRoot ?? '')) throw failure('storage_unavailable')
    const records = await this.records()
    const taskRoots = records.filter(record => record.manifest?.root).map(record => ({ id: record.id, root: record.manifest.root }))
    const paths = [configuration.workspaceRoot, ...taskRoots.map(task => task.root)]
    const sources = new Set([
      ...configuration.projects.flatMap(project => project.repositories.map(repo => repo.path)),
      ...records.flatMap(record => (record.manifest?.repositories ?? []).map(repo => repo.source)),
    ])
    for (const source of sources) {
      if (!isAbsolute(source ?? '')) throw failure('storage_unavailable')
      const common = await runCommand('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: source, timeoutMs: 3000 })
      paths.push(join(await realpath(common), 'objects'))
    }
    const volumes = new Map()
    for (const path of paths) {
      if (!isAbsolute(path)) throw failure('storage_unavailable')
      const parent = await existingParent(path)
      const info = await lstat(parent)
      const disk = await statfs(parent)
      const volume = { freeBytes: disk.bavail * disk.bsize, totalBytes: disk.blocks * disk.bsize }
      const current = volumes.get(info.dev)
      volumes.set(info.dev, current ? { ...volume, freeBytes: Math.min(current.freeBytes, volume.freeBytes) } : volume)
    }
    const measured = await measure(paths, taskRoots)
    return { ...evaluateCapacity({ ...measured, limitBytes: storageLimit(configuration), volumes: [...volumes.values()] }), workspaces: measured.workspaces, checkedAt: Date.now() }
  }

  async assertCapacity(force = false) {
    const snapshot = await this.snapshot(force)
    if (snapshot.blocked) throw failure(snapshot.state === 'limit' ? 'storage_limit' : snapshot.state === 'low_disk' ? 'storage_low_disk' : 'storage_unavailable')
    return snapshot
  }
}
