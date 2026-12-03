import assert from 'node:assert/strict'
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { StorageMonitor, evaluateCapacity, storageLimit } from '../storage.js'
import { runCommand } from '../projects.js'

test('50 GB total budget warns at 80%, stops at limit, and reserves both 10 GB and 10%', () => {
  const GB = 1e9
  assert.equal(storageLimit({}), 50 * GB)
  for (const value of [0, -1, '50', 1.5, null, 10001]) assert.throws(() => storageLimit({ storageLimitGb: value }))
  const volumes = [{ totalBytes: 500 * GB, freeBytes: 80 * GB }]
  assert.equal(evaluateCapacity({ usedBytes: 39 * GB, limitBytes: 50 * GB, volumes }).state, 'ok')
  assert.equal(evaluateCapacity({ usedBytes: 40 * GB, limitBytes: 50 * GB, volumes }).state, 'warning')
  assert.equal(evaluateCapacity({ usedBytes: 50 * GB, limitBytes: 50 * GB, volumes }).blocked, true)
  assert.equal(evaluateCapacity({ usedBytes: 0, limitBytes: 50 * GB, volumes: [{ totalBytes: 500 * GB, freeBytes: 49 * GB }] }).state, 'low_disk')
  assert.equal(evaluateCapacity({ usedBytes: 0, limitBytes: 50 * GB, volumes: [{ totalBytes: 50 * GB, freeBytes: 9 * GB }] }).state, 'low_disk')
})

test('scans missing configured roots through their filesystem, counts old workspaces, skips symlink targets and caches scans', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'dispatch-capacity-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  const old = join(root, 'old', 'job-1')
  const outside = join(root, 'outside')
  await mkdir(old, { recursive: true }); await mkdir(outside)
  await writeFile(join(old, 'cache'), Buffer.alloc(128 * 1024, 1))
  await writeFile(join(outside, 'private'), Buffer.alloc(1024 * 1024, 1))
  await symlink(outside, join(old, 'link'))
  const configuration = { workspaceRoot: join(root, 'not-created'), projects: [] }
  const records = [{ id: 'job-1', manifest: { root: old, repositories: [] } }]
  const monitor = new StorageMonitor({ configuration: () => configuration, records: () => records })
  const snapshot = await monitor.snapshot()
  assert.equal(snapshot.blocked, false)
  assert.ok(snapshot.usedBytes >= 128 * 1024 && snapshot.usedBytes < 512 * 1024)
  assert.ok(snapshot.volumes[0].freeBytes > 0)
  assert.equal(snapshot.workspaces[0].jobId, 'job-1')
  assert.equal(JSON.stringify(snapshot).includes(root), false)
  assert.equal(await monitor.snapshot(), snapshot)
  await writeFile(join(old, 'more'), Buffer.alloc(128 * 1024, 1))
  assert.ok((await monitor.snapshot(true)).usedBytes > snapshot.usedBytes)
})

test('unknown storage status blocks work instead of reporting zero usage', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'dispatch-capacity-link-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'target'))
  await symlink(join(root, 'target'), join(root, 'managed'))
  const monitor = new StorageMonitor({ configuration: () => ({ workspaceRoot: join(root, 'managed'), projects: [] }), records: () => [] })
  assert.equal((await monitor.snapshot()).state, 'unavailable')
  await assert.rejects(monitor.assertCapacity(), error => error.code === 'storage_unavailable')
})

test('shared Git objects are counted once across multiple configured and historical repository references', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'dispatch-capacity-git-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = join(root, 'source')
  await mkdir(source)
  await runCommand('git', ['init', '-b', 'main'], { cwd: source })
  await runCommand('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--allow-empty', '-m', 'initial'], { cwd: source })
  const configuration = { workspaceRoot: join(root, 'managed'), projects: [{ repositories: [{ path: source }] }] }
  const monitor = new StorageMonitor({ configuration: () => configuration, records: () => [] })
  const first = await monitor.snapshot()
  assert.ok(first.usedBytes > 0)
  configuration.projects[0].repositories.push({ path: source })
  assert.equal((await monitor.snapshot(true)).usedBytes, first.usedBytes)
})
