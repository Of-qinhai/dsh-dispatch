import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { prepareWorkspace, verifyWorkspace, publicManifest, planWorkspaceRelease, releaseWorkspace, restoreWorkspace } from '../workspaces.js'
import { DispatchWorker, JobStore, readLocalJobs } from '../jobs.js'

const execute = promisify(execFile)
async function git(cwd, ...args) { return (await execute('git', args, { cwd })).stdout.trim() }
async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'baton-git-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  const repo = join(root, 'source')
  await mkdir(repo)
  await git(repo, 'init', '-b', 'main')
  await git(repo, 'config', 'user.email', 'fixture@example.test')
  await git(repo, 'config', 'user.name', 'Fixture')
  await writeFile(join(repo, 'tracked'), 'baseline')
  await git(repo, 'add', 'tracked')
  await git(repo, 'commit', '-m', 'fixture')
  await git(repo, 'clone', '--bare', repo, join(root, 'remote.git'))
  await git(repo, 'remote', 'add', 'origin', join(root, 'remote.git'))
  await writeFile(join(repo, 'tracked'), 'dirty user work')
  await writeFile(join(repo, 'untracked'), 'keep me')
  const project = { key: 'example', repositories: ['app', 'reference'].map(key => ({ key, path: repo, remote: 'origin', baseRef: 'refs/remotes/origin/main', targetRef: 'refs/heads/main', writable: key === 'app' })) }
  return { root, repo, project, workspaceRoot: join(root, 'managed') }
}

test('multi-repo worktrees use fetched immutable baselines and preserve dirty main checkout', async t => {
  const setup = await fixture(t)
  const before = await git(setup.repo, 'status', '--porcelain')
  const manifest = await prepareWorkspace({ ...setup, jobId: 'job-1' })
  assert.equal(manifest.repositories.length, 2)
  for (const entry of manifest.repositories) {
    assert.equal(await readFile(join(entry.path, 'tracked'), 'utf8'), 'baseline')
    assert.equal(await git(entry.path, 'rev-parse', 'HEAD'), entry.sha)
    assert.equal(await git(entry.path, 'branch', '--show-current'), entry.branch)
    assert.equal(entry.path.startsWith(`${manifest.root}/`), true)
  }
  assert.equal(await git(setup.repo, 'status', '--porcelain'), before)
  assert.equal(await git(setup.repo, 'branch', '--show-current'), 'main')
  await verifyWorkspace(manifest)
  const outward = JSON.stringify(publicManifest(manifest))
  assert.equal(outward.includes(setup.root), false)
  assert.equal(outward.includes('sessionId'), false)
  assert.match(outward, /refs\/remotes\/origin\/main/)
  await assert.rejects(prepareWorkspace({ ...setup, jobId: 'job-1' }), /existing|review/i)
})

test('release preserves final commits and branches, removes only generated ignored caches, and restores the same worktrees', async t => {
  const setup = await fixture(t)
  const manifest = await prepareWorkspace({ ...setup, jobId: 'job-release' })
  const repo = manifest.repositories[0]
  await writeFile(join(repo.path, '.gitignore'), 'node_modules/\n.env\n')
  await git(repo.path, 'add', '.gitignore')
  await git(repo.path, 'commit', '-m', 'task change')
  await mkdir(join(repo.path, 'node_modules'))
  await writeFile(join(repo.path, 'node_modules', 'generated'), 'cache')
  const recovery = await planWorkspaceRelease(manifest, setup.workspaceRoot)
  const head = await git(repo.path, 'rev-parse', 'HEAD')
  await releaseWorkspace(recovery, setup.workspaceRoot)
  await assert.rejects(readFile(join(repo.path, 'tracked')), { code: 'ENOENT' })
  assert.equal(await git(setup.repo, 'rev-parse', repo.branch), head)
  await restoreWorkspace(recovery, setup.workspaceRoot)
  await verifyWorkspace(manifest)
  assert.equal(await git(repo.path, 'rev-parse', 'HEAD'), head)
  assert.equal(await readFile(join(setup.repo, 'tracked'), 'utf8'), 'dirty user work')
})

test('release refuses dirty, untracked, unknown ignored files and changed heads before removing any repository', async t => {
  const setup = await fixture(t)
  const manifest = await prepareWorkspace({ ...setup, jobId: 'job-keep' })
  const repo = manifest.repositories[1]
  await writeFile(join(repo.path, 'untracked'), 'keep')
  await assert.rejects(planWorkspaceRelease(manifest, setup.workspaceRoot), error => error.code === 'workspace_dirty')
  await rm(join(repo.path, 'untracked'))
  await writeFile(join(repo.path, '.gitignore'), '.env\n')
  await git(repo.path, 'add', '.gitignore'); await git(repo.path, 'commit', '-m', 'ignore')
  await writeFile(join(repo.path, '.env'), 'private')
  await assert.rejects(planWorkspaceRelease(manifest, setup.workspaceRoot), error => error.code === 'workspace_dirty')
  await rm(join(repo.path, '.env'))
  const recovery = await planWorkspaceRelease(manifest, setup.workspaceRoot)
  await git(repo.path, 'commit', '--allow-empty', '-m', 'later change')
  await assert.rejects(releaseWorkspace(recovery, setup.workspaceRoot))
  assert.equal(await readFile(join(manifest.repositories[0].path, 'tracked'), 'utf8'), 'baseline')
})

test('release rejects root replacements and recovers a partially removed multi-repository workspace', async t => {
  const setup = await fixture(t)
  const manifest = await prepareWorkspace({ ...setup, jobId: 'job-partial' })
  const recovery = await planWorkspaceRelease(manifest, setup.workspaceRoot)
  await git(setup.repo, 'worktree', 'remove', manifest.repositories[0].path)
  await restoreWorkspace(recovery, setup.workspaceRoot)
  await verifyWorkspace(manifest)
  const moved = join(setup.root, 'moved')
  await mkdir(moved)
  const bad = { ...manifest, root: moved }
  await assert.rejects(planWorkspaceRelease(bad, setup.workspaceRoot))
  await git(setup.repo, 'worktree', 'remove', manifest.repositories[0].path)
  await symlink(setup.repo, manifest.repositories[0].path)
  await assert.rejects(releaseWorkspace(recovery, setup.workspaceRoot))
})

test('a new task round restores released commits and creates a new session while retaining session history', async t => {
  const setup = await fixture(t)
  const manifest = await prepareWorkspace({ ...setup, jobId: 'job-round' })
  const store = new JobStore(join(setup.root, 'jobs.json'))
  const record = { id: 'job-round', project: 'example', round: 1, status: 'delivered', phase: 'delivered', archived: true, manifest, sessionId: 'old-session', text: 'Original task' }
  await store.put(record)
  let claimed = false
  const sessions = []
  const worker = new DispatchWorker({ store, configuration: { workerToken: 'x'.repeat(40), workspaceRoot: setup.workspaceRoot, projects: [setup.project] },
    connection: { authenticated: true, async request(type) {
      if (type === 'job.claim') { if (claimed) return {}; claimed = true; return { job: { ...record, round: 2, text: 'Continue task' } } }
      if (type === 'job.inputs') return { inputs: [{ id: 'input-2', round: 2, text: 'Continue task' }] }
      return { ok: true }
    } },
    adapter: { async state() { return { running: false, cursor: 0 } }, async create(root) { sessions.push(root); return { sessionId: 'new-session' } }, async prompt() { return { accepted: true } } },
    materials: async () => ({ text: 'Synthetic material', linkedSources: [], linkedTools: [] }),
  })
  await worker.manageWorkspace(record.id, 'release', true)
  await worker.tick(); await worker.drain()
  const current = store.data.jobs[record.id]
  assert.equal(current.status, 'running')
  assert.equal(current.round, 2)
  assert.equal(current.sessionId, 'new-session')
  assert.deepEqual(current.previousSessionIds, ['old-session'])
  assert.equal(current.workspaceRelease, undefined)
  assert.deepEqual(sessions, [manifest.root])
  await verifyWorkspace(current.manifest)
  await store.put({ ...current, status: 'cancelled', phase: 'cancelled', dismissed: true })
  assert.equal((await readLocalJobs(store.path)).length, 0)
  assert.equal((await readLocalJobs(store.path, { includeDismissed: true, limit: Infinity })).length, 1)
})

test('capacity failure during multi-repository preparation retains a reclaimable checkpoint for completed repositories', async t => {
  const setup = await fixture(t)
  let partial
  await assert.rejects(prepareWorkspace({ ...setup, jobId: 'job-partial-capacity',
    onPrepared: async manifest => { partial = manifest },
    onProgress: async progress => { if (progress.stage === 'fetch' && progress.repositoryKey === 'reference') throw Object.assign(new Error(), { code: 'storage_limit' }) },
  }), error => error.code === 'storage_limit')
  assert.equal(partial.repositories.length, 1)
  const recovery = await planWorkspaceRelease(partial, setup.workspaceRoot)
  await releaseWorkspace(recovery, setup.workspaceRoot)
  assert.equal((await git(setup.repo, 'worktree', 'list', '--porcelain')).includes(partial.repositories[0].path), false)
})

test('invalid repository root, refs and traversal job IDs fail without mutating checkout', async t => {
  const setup = await fixture(t)
  await assert.rejects(prepareWorkspace({ ...setup, jobId: '../escape' }), /job/)
  await mkdir(join(setup.repo, 'nested'))
  for (const patch of [{ path: join(setup.repo, 'nested') }, { baseRef: 'HEAD~1' }, { baseRef: 'refs/heads/missing' }, { remote: '--upload-pack=evil' }]) {
    const project = { ...setup.project, repositories: [{ ...setup.project.repositories[0], ...patch }] }
    await assert.rejects(prepareWorkspace({ ...setup, project, jobId: `job-${Math.random().toString(36).slice(2)}` }))
  }
  assert.equal(await readFile(join(setup.repo, 'tracked'), 'utf8'), 'dirty user work')
})

test('followup verification rejects replaced or switched worktrees', async t => {
  const setup = await fixture(t)
  const manifest = await prepareWorkspace({ ...setup, jobId: 'job-2' })
  await git(manifest.repositories[0].path, 'switch', '--detach')
  await assert.rejects(verifyWorkspace(manifest), /worktree|branch/i)
})

test('workspace preparation reports the operation before a failing baseline lookup', async t => {
  const setup = await fixture(t)
  const progress = []
  const project = { ...setup.project, repositories: [{ ...setup.project.repositories[0], baseRef: 'refs/heads/missing' }] }
  await assert.rejects(prepareWorkspace({ ...setup, project, jobId: 'job-stages', onProgress: async value => { progress.push(value) } }))
  assert.deepEqual(progress.at(-1), { stage: 'resolve_baseline', repositoryKey: 'app' })
  assert.ok(progress.some(value => value.stage === 'fetch'))
})

test('concurrent jobs serialize shared Git mutations and retain independent worktrees', async t => {
  const setup = await fixture(t)
  setup.project.repositories = setup.project.repositories.slice(0, 1)
  let active = 0
  let maximum = 0
  const onProgress = async ({ stage }) => {
    if (stage === 'fetch') { active++; maximum = Math.max(maximum, active); await delay(30) }
    if (stage === 'create_worktree') active--
  }
  const manifests = await Promise.all(['job-concurrent-a', 'job-concurrent-b'].map(jobId => prepareWorkspace({ ...setup, jobId, onProgress })))
  assert.equal(maximum, 1)
  assert.equal(active, 0)
  assert.notEqual(manifests[0].repositories[0].path, manifests[1].repositories[0].path)
  assert.notEqual(manifests[0].repositories[0].branch, manifests[1].repositories[0].branch)
  assert.equal(await readFile(join(setup.repo, 'tracked'), 'utf8'), 'dirty user work')
})
