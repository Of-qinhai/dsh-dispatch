import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import filesystem from 'node:fs/promises'
import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat, symlink } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { writePrivateJson } from '../projects.js'
import { createProjectSettings } from '../project-settings.js'

async function fixture(run, { registered = true } = {}) {
  const temporary = await mkdtemp(join(tmpdir(), 'baton-settings-'))
  const directory = await realpath(temporary)
  const base = join(directory, 'private')
  const source = join(directory, 'source')
  const workerId = randomUUID()
  const workerToken = randomUUID() + randomUUID()
  await mkdir(source)
  const git = (...args) => execFileSync('git', args, { cwd: source, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  git('init', '-b', 'fixture-base')
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '--allow-empty', '-m', 'fixture')
  git('remote', 'add', 'origin', 'https://example.test/repository.git')
  git('update-ref', 'refs/remotes/origin/fixture-base', 'HEAD')
  git('update-ref', 'refs/remotes/origin/fixture-delivery', 'HEAD')
  await writePrivateJson(join(base, 'identity.json'), { userId: workerId })
  await writePrivateJson(join(base, 'settings.json'), { displayName: 'Fixture', preservedSetting: 'keep-me' })
  if (registered) await writePrivateJson(join(base, 'connection.json'), { workerId, workerToken })
  try {
    const manager = createProjectSettings({ base, userId: workerId })
    const panel = async body => {
      let result
      try {
        const value = await ({ 'projects.list': () => manager.list(), 'projects.inspect': () => manager.inspect(body.path), 'projects.save': () => manager.save(body), 'projects.disable': () => manager.disable() })[body.action]()
        result = { status: 200, ok: true, ...value }
      } catch (error) { result = { status: 400, ok: false, error: error.message } }
      assert.ok(!JSON.stringify(result).includes(workerToken), 'worker token must never enter panel responses')
      return result
    }
    const configuration = { version: 1, workspaceRoot: join(directory, 'managed'), projects: [{ key: 'fixture', repositories: [{ key: 'app', path: source, remote: 'origin', baseRef: 'refs/remotes/origin/fixture-base', targetRef: 'refs/heads/fixture-delivery', writable: true }], materials: { reader: 'meegle', linkedTools: [] } }] }
    await run({ panel, configuration, base, source, directory, workerId, workerToken, git })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

test('project settings initially expose safe defaults and existing registration without its token', () => fixture(async ({ panel }) => {
  const result = await panel({ action: 'projects.list' })
  assert.equal(result.ok, true)
  assert.equal(result.enabled, false)
  assert.equal(result.credentialReady, true)
  assert.deepEqual(result.configuration.projects, [])
  assert.equal(Object.hasOwn(result.configuration, 'workerToken'), false)
  assert.equal(result.configuration.storageLimitGb, 50)
}))

test('storage budget is validated and persisted without changing old configuration semantics', () => fixture(async ({ panel, configuration }) => {
  assert.equal((await panel({ action: 'projects.save', configuration: { ...configuration, storageLimitGb: 25 }, enabled: false })).ok, true)
  assert.equal((await panel({ action: 'projects.list' })).configuration.storageLimitGb, 25)
  for (const value of [0, 1.5, '25', null, 10001]) assert.equal((await panel({ action: 'projects.save', configuration: { ...configuration, storageLimitGb: value }, enabled: false })).ok, false)
  assert.equal((await panel({ action: 'projects.list' })).configuration.storageLimitGb, 25)
}))

test('repository inspection reads branches without modifying the source checkout', () => fixture(async ({ panel, source, git }) => {
  const before = git('status', '--porcelain=v1', '--branch')
  const result = await panel({ action: 'projects.inspect', path: source })
  assert.equal(result.ok, true)
  assert.deepEqual(result.remotes, ['origin'])
  assert.ok(!JSON.stringify(result).includes('https://example.test/'), 'remote URLs must not enter panel responses')
  assert.ok(result.refs.includes('refs/remotes/origin/fixture-base'))
  assert.equal(git('status', '--porcelain=v1', '--branch'), before)
  assert.equal((await panel({ action: 'projects.inspect', path: join(source, '.git') })).ok, false)
}))

test('visual saves privately reuse registration, preserve settings and require explicit enabling', () => fixture(async ({ panel, configuration, base, workerToken }) => {
  const result = await panel({ action: 'projects.save', configuration, enabled: false })
  assert.equal(result.ok, true)
  const saved = JSON.parse(await readFile(join(base, 'projects.json'), 'utf8'))
  assert.equal(saved.workerToken, workerToken)
  assert.deepEqual(saved.projects, configuration.projects)
  const settings = JSON.parse(await readFile(join(base, 'settings.json'), 'utf8'))
  assert.equal(settings.preservedSetting, 'keep-me')
  assert.equal(settings.dispatchEnabled, false)
  assert.equal((await stat(join(base, 'projects.json'))).mode & 0o777, 0o600)
  assert.equal((await stat(join(base, 'settings.json'))).mode & 0o777, 0o600)
  assert.equal((await panel({ action: 'projects.list' })).enabled, false)
  assert.equal((await panel({ action: 'projects.save', configuration, enabled: true })).ok, true)
  assert.equal((await panel({ action: 'projects.list' })).enabled, true)
}))

test('invalid branches, nested managed roots and posted credentials leave saved configuration intact', () => fixture(async ({ panel, configuration, base, source }) => {
  assert.equal((await panel({ action: 'projects.save', configuration, enabled: false })).ok, true)
  const before = await readFile(join(base, 'projects.json'), 'utf8')
  for (const mutate of [
    value => { value.projects[0].repositories[0].baseRef = 'refs/remotes/origin/nonexistent' },
    value => { value.workspaceRoot = join(source, 'managed') },
    value => { value.workerToken = 'supplied-by-browser-must-not-be-accepted' },
  ]) {
    const draft = structuredClone(configuration)
    mutate(draft)
    assert.equal((await panel({ action: 'projects.save', configuration: draft, enabled: false })).ok, false)
    assert.equal(await readFile(join(base, 'projects.json'), 'utf8'), before)
  }
}))

test('unregistered installations show a useful error without creating a random worker token', () => fixture(async ({ panel, configuration }) => {
  assert.equal((await panel({ action: 'projects.list' })).credentialReady, false)
  const result = await panel({ action: 'projects.save', configuration, enabled: true })
  assert.equal(result.ok, false)
  assert.match(result.error, /注册|凭据/)
}, { registered: false }))

test('existing project tokens survive registration changes without entering responses', () => fixture(async ({ panel, configuration, base, workerId, workerToken }) => {
  assert.equal((await panel({ action: 'projects.save', configuration, enabled: false })).ok, true)
  await writePrivateJson(join(base, 'connection.json'), { workerId, workerToken: 'different-registration-token-of-sufficient-length' })
  assert.equal((await panel({ action: 'projects.save', configuration, enabled: false })).ok, true)
  const saved = JSON.parse(await readFile(join(base, 'projects.json'), 'utf8'))
  assert.equal(saved.workerToken, workerToken)
  assert.equal((await panel({ action: 'projects.list' })).credentialReady, true)
}))

test('registration for another installation cannot authorize project settings', () => fixture(async ({ panel, configuration, base, workerToken }) => {
  await writePrivateJson(join(base, 'connection.json'), { workerId: randomUUID(), workerToken })
  assert.equal((await panel({ action: 'projects.list' })).credentialReady, false)
  assert.equal((await panel({ action: 'projects.save', configuration, enabled: true })).ok, false)
  await assert.rejects(readFile(join(base, 'projects.json')), { code: 'ENOENT' })
}))

test('managed directories through symlink ancestors cannot enter a source repository', () => fixture(async ({ panel, configuration, source, directory }) => {
  const alias = join(directory, 'source-alias')
  await symlink(source, alias)
  configuration.workspaceRoot = join(alias, 'new-workspaces')
  const result = await panel({ action: 'projects.save', configuration, enabled: false })
  assert.equal(result.ok, false)
  assert.match(result.error, /原仓库之外/)
}))

test('dispatch can be disabled without validating unavailable repositories or changing project defaults', () => fixture(async ({ panel, configuration, base, source, directory }) => {
  assert.equal((await panel({ action: 'projects.save', configuration, enabled: true })).ok, true)
  const before = await readFile(join(base, 'projects.json'), 'utf8')
  await rename(source, join(directory, 'moved-source'))
  const result = await panel({ action: 'projects.disable' })
  assert.equal(result.ok, true)
  assert.equal(result.enabled, false)
  assert.equal(await readFile(join(base, 'projects.json'), 'utf8'), before)
  assert.equal(JSON.parse(await readFile(join(base, 'settings.json'), 'utf8')).dispatchEnabled, false)
}))

test('concurrency and fixed-port preview survive private visual configuration saves', () => fixture(async ({ panel, configuration, base }) => {
  configuration.maxConcurrentJobs = 2
  configuration.projects[0].preview = { url: 'http://localhost:5173/', services: [{ repository: 'app', port: 5173, command: ['npm', 'run', 'dev', '--', '--port', '5173', '--strictPort'] }] }
  const result = await panel({ action: 'projects.save', configuration, enabled: false })
  assert.equal(result.ok, true)
  assert.equal(result.configuration.maxConcurrentJobs, 2)
  assert.deepEqual(result.configuration.projects[0].preview, configuration.projects[0].preview)
  const loaded = await panel({ action: 'projects.list' })
  assert.deepEqual(loaded.configuration, result.configuration)
  const before = await readFile(join(base, 'projects.json'), 'utf8')
  for (const mutate of [
    value => { value.maxConcurrentJobs = 0 },
    value => { value.maxConcurrentJobs = 5 },
    value => { value.projects[0].preview.url = 'https://external.example.test/' },
    value => { value.projects[0].preview.services[0].repository = 'missing' },
    value => { value.projects[0].preview.services[0].command = 'npm run dev' },
    value => { value.projects[0].preview.services[0].port = 3000 },
    value => { value.projects[0].repositories[0].writable = false },
  ]) {
    const draft = structuredClone(configuration)
    mutate(draft)
    assert.equal((await panel({ action: 'projects.save', configuration: draft, enabled: false })).ok, false)
    assert.equal(await readFile(join(base, 'projects.json'), 'utf8'), before)
  }
}))

test('settings write failure rolls back project hot updates without changing pause or credentials', () => fixture(async ({ panel, configuration, base, workerToken }) => {
  assert.equal((await panel({ action: 'projects.save', configuration, enabled: false })).ok, true)
  const original = JSON.parse(await readFile(join(base, 'projects.json'), 'utf8'))
  const settings = await readFile(join(base, 'settings.json'), 'utf8')
  const renameFile = filesystem.rename
  filesystem.rename = async (source, destination) => {
    if (destination === join(base, 'settings.json')) throw Object.assign(new Error('synthetic settings write failure'), { code: 'EIO' })
    return renameFile(source, destination)
  }
  syncBuiltinESMExports()
  try {
    const result = await panel({ action: 'projects.save', configuration: { ...configuration, maxConcurrentJobs: 4 }, enabled: true })
    assert.equal(result.ok, false)
  } finally {
    filesystem.rename = renameFile
    syncBuiltinESMExports()
  }
  assert.deepEqual(JSON.parse(await readFile(join(base, 'projects.json'), 'utf8')), original)
  assert.equal(await readFile(join(base, 'settings.json'), 'utf8'), settings)
  assert.equal(original.workerToken, workerToken)
  for (const file of ['projects.json', 'settings.json']) assert.equal((await stat(join(base, file))).mode & 0o777, 0o600)
}))

test('removing the last project preserves credentials and concurrency and disables intake', () => fixture(async ({ panel, configuration, base, workerToken }) => {
  assert.equal((await panel({ action: 'projects.save', configuration, enabled: true })).ok, true)
  const result = await panel({ action: 'projects.save', configuration: { ...configuration, maxConcurrentJobs: 3, projects: [] }, enabled: false })
  assert.equal(result.ok, true)
  assert.deepEqual(result.configuration.projects, [])
  assert.equal(result.configuration.maxConcurrentJobs, 3)
  assert.equal(result.enabled, false)
  assert.equal(result.credentialReady, true)
  assert.equal(JSON.parse(await readFile(join(base, 'projects.json'), 'utf8')).workerToken, workerToken)
  assert.equal((await panel({ action: 'projects.list' })).enabled, false)
}))
