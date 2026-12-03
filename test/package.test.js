import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))

test('DSH通过导出的en入口读取插件名称与介绍', async () => {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  const english = JSON.parse(await readFile(join(root, 'locale/en.json'), 'utf8'))
  const chinese = JSON.parse(await readFile(join(root, 'locale/zh.json'), 'utf8'))
  assert.equal(english.meta.title, 'DSH Courier')
  assert.equal(chinese.meta.title, 'dsh外卖员')
  assert.equal(chinese.meta.description, '把吃灰的设备重新用起来。一举飞升。')
})

test('独立npm包包含全部本地运行依赖，只有安全白名单，无本机配置或服务端', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'dispatch-package-'))
  try {
    const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
    assert.equal(manifest.name, '@ohmynpm/dsh-dispatch')
    const output = JSON.parse(execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temporary], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
    const result = Array.isArray(output) ? output[0] : output[manifest.name]
    const files = new Set(result.files.map(file => file.path))
    for (const required of ['index.js', 'client.js', 'connection.js', 'settings.js', 'migration.js', 'jobs.js', 'projects.js', 'project-settings.js', 'previews.js', 'workspaces.js', 'storage.js', 'connect.mjs', 'README.md', 'LICENSE', 'icon.svg', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json']) assert.equal(files.has(required), true, required)
    for (const name of files) {
      assert.equal(/(?:^|\/)(?:\.env[^/]*|identity\.json|settings\.json|projects\.json|jobs\.json|connection\.json|dispatch\.lock|node_modules|test|dev|docs|baton-server)(?:\/|$)/.test(name), false, name)
      if (!/\.(?:js|mjs|json|md|yml|svg)$/.test(name)) continue
      const content = execFileSync('tar', ['-xOf', join(temporary, result.filename), 'package/' + name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      assert.equal(/\/Users\/|BEGIN (?:OPENSSH|RSA|EC) PRIVATE KEY/.test(content), false, `${name} contains private deployment data`)
      if (/\.(?:js|mjs)$/.test(name)) {
        for (const imported of content.matchAll(/from\s+['"]\.\/([^'"]+)['"]/g)) assert.equal(files.has(join(dirname(name), imported[1])), true, `${name}: missing dependency ${imported[1]}`)
      }
    }
    const patch = await readFile(join(root, 'cordis.patch.yml'), 'utf8')
    assert.match(patch, /id: dispatch/)
    assert.match(patch, /config: \{\}/)
    assert.equal(patch.includes('workerToken'), false)
    assert.equal(patch.includes('serverUrl'), false)
  } finally { await rm(temporary, { recursive: true, force: true }) }
})
