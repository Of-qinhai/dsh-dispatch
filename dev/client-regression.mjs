import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { existsSync } from 'node:fs'

const { chromium, expect } = createRequire(import.meta.url)('playwright/test')
const output = process.env.DISPATCH_SCREENSHOT_DIR ?? await mkdtemp(join(tmpdir(), 'dispatch-desk-browser-'))
await mkdir(output, { recursive: true })
let fixtureServer
let base = process.env.DISPATCH_PREVIEW_URL
if (!base) {
  fixtureServer = (await import('./server.mjs')).server
  await new Promise(resolve => fixtureServer.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${fixtureServer.address().port}`
}
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' }) })
const failures = []
const bundle = { version: 1, serverUrl: 'wss://dispatch.invalid/ws', workerId: '00000000-0000-0000-0000-00000000000a', workerToken: 'synthetic-private-device-token-never-persisted', displayName: '我的模拟设备' }
const connectionCode = 'dsh-dispatch:v1:' + Buffer.from(JSON.stringify(bundle)).toString('base64')
const control = (page, data) => page.request.post(base + '/__preview', { data })
const state = async page => (await page.request.get(base + '/__preview/state')).json()
async function check(name, scenario, run, viewport = { width: 1360, height: 1000 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  const errors = []
  const logs = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { logs.push(message.text()); if (message.type() === 'error' && !message.text().includes('Failed to load resource')) errors.push(message.text()) })
  try {
    await control(page, { reset: true, scenario })
    await page.goto(base)
    await page.waitForLoadState('networkidle')
    await run(page)
    assert.deepEqual(errors, [], 'No browser errors or React warnings')
    assert.ok(logs.every(log => !log.includes(bundle.workerToken) && !log.includes(connectionCode)))
    assert.equal(await page.evaluate(() => localStorage.length), 0)
    assert.equal(await page.evaluate(() => sessionStorage.length), 0)
    console.log('PASS ' + name)
  } catch (error) {
    failures.push(name)
    await page.screenshot({ path: join(output, `failure-${failures.length}.png`), fullPage: true }).catch(() => {})
    console.error('FAIL ' + name + ': ' + error.message)
  } finally { await context.close() }
}
async function connect(page, file = false) {
  if (file) await page.getByLabel('选择私有接入文件').setInputFiles({ name: 'synthetic-connection.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bundle)) })
  else {
    await expect(page.getByLabel('或粘贴连接码')).toHaveAttribute('type', 'password')
    await page.getByLabel('或粘贴连接码').fill(connectionCode)
    await page.getByRole('button', { name: '验证并连接', exact: true }).click()
  }
  await expect(page.getByRole('heading', { name: '接入你的项目' })).toBeVisible()
}
async function resolveProject(page) {
  await page.getByLabel('飞书工作项链接', { exact: true }).fill('https://project.feishu.cn/example/issue/detail/123')
  await expect(page.getByRole('status').filter({ hasText: '已获设备授权' })).toBeVisible()
}
async function inspectRepo(page, index = 0, path = '/example/repos/web') {
  const repo = page.getByRole('region', { name: `仓库 ${index + 1}`, exact: true })
  await repo.getByLabel('仓库路径', { exact: true }).fill(path)
  await repo.getByRole('button', { name: '读取分支', exact: true }).click()
  await expect(repo.getByLabel('远端', { exact: true }).locator('option')).toHaveCount(path.endsWith('/api') ? 2 : 3)
  await expect(repo.getByLabel('开发基线', { exact: true })).toHaveValue('')
  await expect(repo.getByLabel('交付目标', { exact: true })).toHaveValue('')
  await repo.getByLabel('远端', { exact: true }).selectOption('origin')
  await repo.getByLabel('开发基线', { exact: true }).selectOption('refs/remotes/origin/dev')
  await repo.getByLabel('交付目标', { exact: true }).selectOption('refs/heads/release')
  return repo
}
try {
  await check('first-use file, explicit branches, script preview and hot save', null, async page => {
    await expect(page.getByRole('heading', { name: '让空闲的设备，接住下一件事。' })).toBeFocused()
    await expect(page.locator('[aria-invalid=true]')).toHaveCount(0)
    await expect(page.getByLabel('或粘贴连接码')).toHaveAttribute('aria-invalid', 'false')
    await page.screenshot({ path: join(output, '01-connect.png'), fullPage: true })
    await connect(page, true)
    assert.equal(await page.locator('input[type=file]').count(), 0)
    await resolveProject(page)
    const repo = await inspectRepo(page)
    await page.getByLabel('启用固定端口预览', { exact: true }).check()
    await repo.getByLabel('预览脚本', { exact: true }).selectOption('dev')
    await repo.getByLabel('固定端口', { exact: true }).fill('5180')
    await page.screenshot({ path: join(output, '02-project.png'), fullPage: true })
    let navigations = 0
    page.on('framenavigated', () => navigations++)
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(page.getByRole('heading', { name: '准备好了，开始接单。' })).toBeFocused()
    const saved = (await state(page)).configuration.projects[0]
    assert.equal(saved.repositories[0].baseRef, 'refs/remotes/origin/dev')
    assert.equal(saved.preview.services[0].port, 5180)
    assert.ok(saved.preview.services[0].command.includes('5180'), 'Changed port must update detected argv')
    assert.equal(navigations, 0, 'Saving must not reload')
    await page.getByRole('button', { name: '开始接单', exact: true }).click()
    await expect(page.getByRole('heading', { name: '事情在推进，你随时回来。' })).toBeVisible()
    assert.equal((await state(page)).enabled, true)
  })

  await check('connection code failure clears secret, file clears immediately and retry recovers', null, async page => {
    await control(page, { failNext: { action: 'connection.save', code: 'auth_failed' } })
    await page.getByLabel('或粘贴连接码').fill(connectionCode)
    await page.getByRole('button', { name: '验证并连接', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('设备验证失败')
    await expect(page.getByLabel('或粘贴连接码')).toHaveValue('')
    assert.equal((await state(page)).device.credentialReady, false)
    await control(page, { failNext: { action: 'connection.save', code: 'auth_failed' } })
    const file = page.getByLabel('选择私有接入文件')
    await file.setInputFiles({ name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bundle)) })
    await expect(page.getByRole('alert')).toContainText('设备验证失败')
    assert.equal(await file.evaluate(element => element.value), '')
    await connect(page)
    assert.equal(JSON.stringify(await state(page)).includes(bundle.workerToken), false)
  })

  await check('validation follows interaction, unauthorized link and inspection errors recover', 'connected', async page => {
    await expect(page.locator('[aria-invalid=true]')).toHaveCount(0)
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(page.getByLabel('飞书工作项链接', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await page.getByLabel('飞书工作项链接', { exact: true }).fill('https://evil.invalid/issue/1')
    await page.getByRole('button', { name: '识别项目', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('不属于已授权项目')
    await resolveProject(page)
    await page.getByLabel('仓库路径', { exact: true }).fill('/missing/repo')
    await page.getByRole('button', { name: '读取分支', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('无法读取仓库')
    await inspectRepo(page)
    await control(page, { failNext: { action: 'projects.save', code: 'unavailable' } })
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('本机服务暂时不可用')
    await expect(page.getByLabel('开发基线', { exact: true })).toHaveValue('refs/remotes/origin/dev')
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(page.getByRole('heading', { name: '准备好了，开始接单。' })).toBeVisible()
  })

  await check('project edit preserves preview and materials, supports multi-repo, concurrency and delete', 'home', async page => {
    await page.getByRole('button', { name: '项目与设备', exact: true }).click()
    await page.getByRole('button', { name: '编辑项目', exact: true }).click()
    await page.getByRole('button', { name: '添加仓库', exact: true }).click()
    await inspectRepo(page, 1, '/example/repos/api')
    await page.getByText('高级设置', { exact: true }).click()
    await page.getByLabel('资料工具 linkedTools', { exact: true }).fill('["meegle.read"]')
    await page.getByLabel('执行 profile', { exact: true }).fill('review-profile')
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(page.getByRole('heading', { name: '事情在推进，你随时回来。' })).toBeVisible()
    const saved = (await state(page)).configuration.projects[0]
    assert.equal(saved.repositories.length, 2)
    assert.equal(saved.preview.services.length, 1)
    assert.deepEqual(saved.materials.linkedTools, ['meegle.read'])
    await page.getByRole('button', { name: '项目与设备', exact: true }).click()
    await page.getByLabel('同时处理任务数', { exact: true }).selectOption('4')
    await page.getByRole('button', { name: '保存执行设置', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('立即生效')
    assert.equal((await state(page)).configuration.maxConcurrentJobs, 4)
    await expect(page.getByRole('button', { name: '移除项目', exact: true })).toBeDisabled()
    const current = await state(page)
    await control(page, { state: { jobs: current.jobs.map(job => ({ ...job, status: 'completed' })) } })
    await page.reload()
    await page.getByRole('button', { name: '项目与设备', exact: true }).click()
    await page.getByRole('button', { name: '移除项目', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
    assert.equal((await state(page)).configuration.projects.length, 1)
    await page.getByRole('button', { name: '移除项目', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '确认移除项目', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    assert.equal((await state(page)).configuration.projects.length, 0)
    assert.equal((await state(page)).jobs.length, 4)
  })

  await check('task groups, pause retains observations, session and workspace navigation', 'home', async page => {
    for (const group of ['正在处理', '等我验收', '需要我处理']) await expect(page.getByRole('region', { name: group, exact: true })).toBeVisible()
    await page.screenshot({ path: join(output, '03-home.png'), fullPage: true })
    await page.getByRole('button', { name: '暂停接单', exact: true }).click()
    await expect(page.getByRole('heading', { name: '暂歇接单，手上的事继续。' })).toBeVisible()
    assert.equal((await state(page)).jobs.length, 4)
    const running = page.getByRole('article', { name: '补齐登录流程的异常状态', exact: true })
    await expect(running.getByRole('button', { name: '启动预览', exact: true })).toBeDisabled()
    await expect(running).toContainText('执行完成后可启动人工预览验收')
    await running.getByRole('button', { name: '打开工作区', exact: true }).click()
    await running.getByRole('button', { name: '打开会话', exact: true }).click()
    await expect(page.getByRole('heading', { name: '已打开模拟会话' })).toBeVisible()
    await page.getByRole('button', { name: '返回接单台', exact: true }).click()
    await page.getByText('历史记录 · 1', { exact: true }).click()
    await expect(page.getByRole('article', { name: '归档旧的测试入口', exact: true })).toBeVisible()
  })

  await check('human preview switch requires confirmation, cancel and stop preserve workspaces', 'home', async page => {
    const current = await state(page)
    await control(page, { state: { jobs: current.jobs.map(job => job.id === 'job-running' ? { ...job, status: 'delivered' } : job) } })
    await page.reload()
    const running = page.getByRole('article', { name: '补齐登录流程的异常状态', exact: true })
    const review = page.getByRole('article', { name: '工作项详情页的窄屏适配', exact: true })
    await running.getByRole('button', { name: '启动预览', exact: true }).click()
    await review.getByRole('button', { name: '启动预览', exact: true }).click()
    await expect(page.getByRole('dialog', { name: '切换人工预览？' })).toBeVisible()
    const bounds = await page.getByRole('dialog').boundingBox()
    assert.ok(bounds.height < 400, 'Confirmation should fit its content instead of filling the viewport')
    assert.ok(Math.abs(bounds.y + bounds.height / 2 - page.viewportSize().height / 2) < 5, 'Confirmation should remain vertically centered')
    await page.screenshot({ path: join(output, '06-preview-confirm.png'), fullPage: true })
    await page.keyboard.press('Escape')
    assert.equal((await state(page)).preview.jobId, 'job-running')
    await review.getByRole('button', { name: '启动预览', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '确认切换预览', exact: true }).click()
    await expect(review.getByRole('button', { name: '停止预览', exact: true })).toBeVisible()
    assert.deepEqual((await state(page)).requests.filter(item => item.action === 'dispatch.preview.start').at(-1), { action: 'dispatch.preview.start', jobId: 'job-review', replaceJobId: 'job-running' })
    await review.getByRole('button', { name: '停止预览', exact: true }).click()
    await expect(review.getByRole('button', { name: '启动预览', exact: true })).toBeVisible()
    assert.equal((await state(page)).jobs[1].workspaceReady, true)
  })

  await check('Agent preview is never preempted, dismissal confirms and failed dismissal stays open', 'home', async page => {
    await control(page, { state: { preview: { state: 'ready', jobId: 'job-running', round: 1, mode: 'agent', url: 'http://127.0.0.1:5173/' } } })
    await page.reload()
    const review = page.getByRole('article', { name: '工作项详情页的窄屏适配', exact: true })
    await review.getByRole('button', { name: '启动预览', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Agent 正在使用')
    assert.equal((await state(page)).requests.some(item => item.action === 'dispatch.preview.start'), false)
    const attention = page.getByRole('article', { name: '确认通知重试的边界', exact: true })
    await attention.getByRole('button', { name: '结束并移除', exact: true }).click()
    await control(page, { failNext: { action: 'dispatch.dismiss', code: 'job_busy' } })
    await page.getByRole('dialog').getByRole('button', { name: '确认结束并移除', exact: true }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('任务仍在活动')
    await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
    await attention.getByRole('button', { name: '结束并移除', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '确认结束并移除', exact: true }).click()
    await expect(attention).toHaveCount(0)
  })

  await check('untrusted job text remains text and non-local preview URLs are rejected', 'home', async page => {
    const payload = '<img src=x onerror="window.dispatchXss=1"><svg onload=alert(1)>'
    const current = await state(page)
    current.jobs[0].summary = payload
    current.jobs[0].warning = payload
    await control(page, { state: { jobs: current.jobs, preview: { state: 'ready', jobId: 'job-running', round: 1, mode: 'human', url: 'javascript:alert(1)' } } })
    await page.reload()
    await expect(page.getByRole('article', { name: payload, exact: true })).toBeVisible()
    assert.equal(await page.locator('.dd img,.dd svg[onload]').count(), 0)
    assert.equal(await page.evaluate(() => window.dispatchXss), undefined)
    await expect(page.getByRole('link', { name: '打开本机预览 ↗' })).toHaveCount(0)
  })

  await check('migration before project creation preserves specific rejection and requires confirmation', 'connected', async page => {
    await control(page, { state: { migration: { available: true } } })
    await page.reload()
    await page.getByRole('button', { name: '导入旧版接单数据', exact: true }).click()
    await control(page, { failNext: { action: 'migration.import', error: '旧任务会话仍运行、等待批准或状态无法确认，请先在 DSH 检查后导入。' } })
    await page.getByRole('dialog').getByRole('button', { name: '确认导入旧数据', exact: true }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('旧任务会话仍运行')
    await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
    assert.equal((await state(page)).configuration.projects.length, 0)
    await page.getByRole('button', { name: '导入旧版接单数据', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '确认导入旧数据', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    assert.deepEqual((await state(page)).requests.at(-1), { action: 'migration.import', confirmed: true })
    assert.equal((await state(page)).configuration.projects.length, 1)
    await control(page, { reset: true, state: { migration: { available: true } } })
    await page.reload()
    await expect(page.getByRole('button', { name: '导入旧版接单数据', exact: true })).toHaveCount(0)
  })

  await check('narrow dark host, keyboard navigation and forms have no horizontal overflow', 'home', async page => {
    await page.getByRole('button', { name: '切换明暗', exact: true }).click()
    await page.screenshot({ path: join(output, '04-mobile-dark.png'), fullPage: true })
    const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.dd')].every(node => node.scrollWidth <= node.clientWidth + 1)))
    await noOverflow()
    await page.getByRole('button', { name: '项目与设备', exact: true }).click()
    await page.getByRole('button', { name: '编辑项目', exact: true }).click()
    await expect(page.getByRole('heading', { name: '编辑项目', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: '添加仓库', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'INPUT')
    await noOverflow()
    await page.screenshot({ path: join(output, '05-mobile-editor.png'), fullPage: true })
    await page.getByRole('button', { name: '返回', exact: true }).click()
    await page.getByRole('button', { name: '返回任务', exact: true }).click()
    const archive = page.getByRole('article', { name: '工作项详情页的窄屏适配', exact: true }).getByRole('button', { name: '验收并归档', exact: true })
    await archive.click()
    const dialog = await page.getByRole('dialog').boundingBox()
    assert.ok(dialog.width <= 358 && dialog.height < 600)
    await page.screenshot({ path: join(output, '07-mobile-confirm.png'), fullPage: true })
    await page.keyboard.press('Escape')
    await expect(archive).toBeFocused()
  }, { width: 390, height: 844 })

  await check('Worker recovery states have actionable guidance without hiding tasks', 'home', async page => {
    for (const [workerState, message, button] of [
      ['migration_required', '旧 Baton 任务', '检查旧数据'],
      ['lock_busy', '不要直接删除锁文件', '核对后重试接单'],
      ['configuration_error', '格式与权限', '检查项目配置'],
    ]) {
      await control(page, { state: { worker: { state: workerState } } })
      await page.reload()
      await expect(page.getByRole('status')).toContainText(message)
      await expect(page.getByRole('button', { name: button, exact: true })).toBeVisible()
      await expect(page.getByRole('article', { name: '补齐登录流程的异常状态', exact: true })).toBeVisible()
    }
  })

  await check('paused credential update preserves projects and history and rejects active or foreign identities', 'home', async page => {
    await page.getByRole('button', { name: '项目与设备', exact: true }).click()
    await expect(page.getByRole('button', { name: '更新设备连接', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: '暂停接单', exact: true }).click()
    await page.getByRole('button', { name: '更新设备连接', exact: true }).click()
    await page.getByLabel('或粘贴连接码').fill(connectionCode)
    await page.getByRole('button', { name: '验证并连接', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('任务会话仍活动')
    const before = await state(page)
    const idleJobs = before.jobs.map(job => ({ ...job, status: 'completed' }))
    await control(page, { state: { jobs: idleJobs } })
    for (const replacement of [
      { ...bundle, workerId: '00000000-0000-0000-0000-00000000000b' },
      { ...bundle, serverUrl: 'wss://other-dispatch.invalid/ws' },
    ]) {
      await page.getByLabel('或粘贴连接码').fill('dsh-dispatch:v1:' + Buffer.from(JSON.stringify(replacement)).toString('base64'))
      await page.getByRole('button', { name: '验证并连接', exact: true }).click()
      await expect(page.getByRole('alert')).toContainText('只能更新原设备')
    }
    const updated = { ...bundle, workerToken: 'rotated-synthetic-device-token-for-browser-tests' }
    await page.getByLabel('或粘贴连接码').fill('dsh-dispatch:v1:' + Buffer.from(JSON.stringify(updated)).toString('base64'))
    await page.getByRole('button', { name: '验证并连接', exact: true }).click()
    await expect(page.getByRole('heading', { name: '暂歇接单，手上的事继续。' })).toBeVisible()
    const after = await state(page)
    assert.deepEqual(after.configuration, before.configuration)
    assert.deepEqual(after.jobs, idleJobs)
    assert.equal(JSON.stringify(after).includes(updated.workerToken), false)
    assert.equal(after.enabled, false)
  })

  await check('branch targets map only selected remote, repository keys and port boundaries match Host', 'connected', async page => {
    await resolveProject(page)
    const repo = await inspectRepo(page)
    const targets = await repo.getByLabel('交付目标', { exact: true }).locator('option').evaluateAll(nodes => nodes.map(node => node.value))
    assert.ok(targets.includes('refs/heads/new-work'))
    assert.ok(targets.every(value => !value || value.startsWith('refs/heads/')))
    assert.ok(!targets.some(value => /unrelated|tags|HEAD/.test(value)))
    const bases = await repo.getByLabel('开发基线', { exact: true }).locator('option').evaluateAll(nodes => nodes.map(node => node.value))
    assert.ok(!bases.some(value => value.startsWith('refs/tags/') || value.includes('upstream/')))
    await repo.getByLabel('交付目标', { exact: true }).selectOption('refs/heads/new-work')
    await page.getByText('高级设置', { exact: true }).click()
    await page.getByLabel('仓库 1 标识', { exact: true }).fill('bad.key')
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(page.getByLabel('仓库 1 标识', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await page.getByLabel('仓库 1 标识', { exact: true }).fill('repo-1')
    await page.getByLabel('启用固定端口预览', { exact: true }).check()
    await repo.getByLabel('预览脚本', { exact: true }).selectOption('dev')
    await repo.getByLabel('固定端口', { exact: true }).fill('1023')
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(repo.getByLabel('固定端口', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await repo.getByLabel('固定端口', { exact: true }).fill('65536')
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(repo.getByLabel('固定端口', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await repo.getByLabel('固定端口', { exact: true }).fill('1024')
    for (const url of ['http://localhost:1024/?token=example', 'http://localhost:1024/#fragment']) {
      await page.getByLabel('本机预览地址', { exact: true }).fill(url)
      await page.getByRole('button', { name: '保存项目', exact: true }).click()
      await expect(page.getByRole('alert')).toContainText('不能包含查询参数或片段')
    }
    await page.getByLabel('本机预览地址', { exact: true }).fill('http://localhost:1024/')
    assert.equal(await page.locator('form input:not([name]), form select:not([name]), form textarea:not([name])').count(), 0)
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(page.getByRole('heading', { name: '准备好了，开始接单。' })).toBeVisible()
    assert.equal((await state(page)).configuration.projects[0].repositories[0].targetRef, 'refs/heads/new-work')
  })

  await check('readonly repositories cannot start preview and auto-generated keys stay unique after removal', 'connected', async page => {
    await resolveProject(page)
    const repo = await inspectRepo(page)
    await page.getByLabel('启用固定端口预览', { exact: true }).check()
    await repo.getByLabel('预览脚本', { exact: true }).selectOption('dev')
    await repo.getByLabel('允许任务修改此仓库', { exact: true }).uncheck()
    await expect(page.getByLabel('启用固定端口预览', { exact: true })).not.toBeChecked()
    await expect(page.getByLabel('启用固定端口预览', { exact: true })).toBeDisabled()
    await expect(repo.getByLabel('预览脚本', { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: '添加仓库', exact: true }).click()
    await page.getByRole('region', { name: '仓库 1', exact: true }).getByRole('button', { name: '移除此仓库', exact: true }).click()
    await page.getByRole('button', { name: '添加仓库', exact: true }).click()
    await inspectRepo(page, 0)
    await inspectRepo(page, 1, '/example/repos/api')
    await page.getByLabel('启用固定端口预览', { exact: true }).check()
    await page.getByRole('region', { name: '仓库 1', exact: true }).getByLabel('预览脚本', { exact: true }).selectOption('dev')
    await page.getByRole('region', { name: '仓库 2', exact: true }).getByLabel('允许任务修改此仓库', { exact: true }).uncheck()
    await page.getByRole('button', { name: '保存项目', exact: true }).click()
    await expect(page.getByRole('heading', { name: '准备好了，开始接单。' })).toBeVisible()
    const project = (await state(page)).configuration.projects[0]
    assert.equal(new Set(project.repositories.map(repository => repository.key)).size, 2)
    assert.equal(project.preview.services.length, 1)
    assert.ok(project.repositories.find(repository => repository.key === project.preview.services[0].repository).writable)
  })

  await check('delivered and failed archive locally, pending reports and sessions block, new rounds unarchive', 'home', async page => {
    const initial = await state(page)
    const failed = { ...initial.jobs[1], id: 'job-failed', status: 'failed', summary: '模拟失败结果', reportPending: false }
    const waiting = { ...initial.jobs[1], id: 'job-waiting', status: 'awaiting_input', summary: '等待用户补充' }
    await control(page, { state: { jobs: [...initial.jobs, failed, waiting] } })
    await page.reload()
    const review = page.getByRole('article', { name: '工作项详情页的窄屏适配', exact: true })
    await expect(review.getByRole('button', { name: '结束并移除', exact: true })).toHaveCount(0)
    await expect(page.getByRole('article', { name: '等待用户补充', exact: true }).getByRole('button', { name: '结束并移除', exact: true })).toHaveCount(0)
    for (const jobId of ['job-review', 'job-failed', 'job-waiting']) {
      const response = await page.request.post(base + '/api/dispatch-desk', { data: { action: 'dispatch.dismiss', jobId, confirmed: true } })
      assert.equal(response.status(), 409, 'Fixture must reject statuses the real dismiss rejects')
    }
    await review.getByRole('button', { name: '验收并归档', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('不合并、不推送')
    await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
    assert.equal((await state(page)).jobs.find(job => job.id === 'job-review').archived, undefined)
    await review.getByRole('button', { name: '验收并归档', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '确认本机归档', exact: true }).click()
    await expect(page.getByRole('region', { name: '等我验收', exact: true }).getByRole('article')).toHaveCount(0)
    const archived = (await state(page)).jobs.find(job => job.id === 'job-review')
    assert.deepEqual(archived, { ...initial.jobs[1], archived: true })
    await page.getByText('历史记录 · 2', { exact: true }).click()
    await expect(review).toContainText('已归档')
    const restore = await page.request.post(base + '/api/dispatch-desk', { data: { action: 'dispatch.archive', jobId: 'job-review', confirmed: true, archived: false } })
    assert.equal(restore.status(), 200)
    await page.reload()
    await expect(page.getByRole('region', { name: '等我验收', exact: true }).getByRole('article')).toHaveCount(1)
    await review.getByRole('button', { name: '验收并归档', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '确认本机归档', exact: true }).click()
    const failedCard = page.getByRole('article', { name: '模拟失败结果', exact: true })
    await failedCard.getByRole('button', { name: '归档结果', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '确认本机归档', exact: true }).click()
    const current = await state(page)
    await control(page, { state: { jobs: current.jobs.map(job => job.id === 'job-review' ? { ...job, round: job.round + 1, archived: false, status: 'running' } : job) } })
    await page.reload()
    await expect(page.getByRole('region', { name: '正在处理', exact: true }).getByRole('article', { name: '工作项详情页的窄屏适配', exact: true })).toContainText('第 3 轮')
    for (const patch of [{ reportPending: true }, { sessionActive: true }]) {
      const latest = await state(page)
      await control(page, { state: { jobs: latest.jobs.map(job => job.id === 'job-review' ? { ...job, status: 'delivered', reportPending: false, sessionActive: false, ...patch } : job) } })
      const response = await page.request.post(base + '/api/dispatch-desk', { data: { action: 'dispatch.archive', jobId: 'job-review', confirmed: true } })
      assert.equal(response.status(), 409)
      assert.equal((await response.json()).code, 'archive_pending')
      await page.reload()
      const button = page.getByRole('article', { name: '工作项详情页的窄屏适配', exact: true }).getByRole('button', { name: '验收并归档', exact: true })
      if (patch.reportPending) await expect(button).toBeDisabled()
      else {
        await button.click()
        await page.getByRole('dialog').getByRole('button', { name: '确认本机归档', exact: true }).click()
        await expect(page.getByRole('dialog').getByRole('alert')).toContainText('会话仍活动')
        await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
      }
    }
  })

  await check('directory picker inspects immediately, single remote selects itself and branches stay explicit', 'connected', async page => {
    await resolveProject(page)
    await expect(page.getByLabel('任务工作区', { exact: true })).not.toBeVisible()
    await expect(page.getByLabel('仓库 1 标识', { exact: true })).not.toBeVisible()
    await control(page, { directory: '/example/repos/api' })
    await page.getByRole('button', { name: '选择仓库目录', exact: true }).click()
    await expect(page.getByLabel('仓库路径', { exact: true })).toHaveValue('/example/repos/api')
    await expect(page.getByLabel('远端', { exact: true })).toHaveValue('origin')
    await expect(page.getByLabel('开发基线', { exact: true })).toHaveValue('')
    await expect(page.getByLabel('交付目标', { exact: true })).toHaveValue('')
    assert.equal((await state(page)).requests.filter(request => request.action === 'projects.inspect').length, 1)
    await page.getByLabel('开发基线', { exact: true }).selectOption('refs/remotes/origin/dev')
    await page.getByLabel('交付目标', { exact: true }).selectOption('refs/heads/new-work')
    await page.screenshot({ path: join(output, '08-simple-onboarding.png'), fullPage: true })
    await page.getByLabel('仓库路径', { exact: true }).fill('/example/repos/web')
    await page.getByRole('button', { name: '读取分支', exact: true }).click()
    await expect(page.getByLabel('远端', { exact: true }).locator('option')).toHaveCount(3)
    await expect(page.getByLabel('远端', { exact: true })).toHaveValue('')
    await expect(page.getByLabel('开发基线', { exact: true })).toHaveValue('')
    await expect(page.getByLabel('交付目标', { exact: true })).toHaveValue('')
  })
} finally {
  await browser.close()
  if (fixtureServer) await new Promise(resolve => fixtureServer.close(resolve))
}
console.log(`Screenshots: ${output}`)
if (failures.length) { console.error(`${failures.length} browser regressions failed`); process.exitCode = 1 }
else console.log('16 browser regressions passed; synthetic local API only.')
