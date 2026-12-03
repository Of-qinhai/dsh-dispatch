import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { exportConnection } from '../connect.mjs'
import { writePrivateJson } from '../projects.js'

test('管理员导出单设备凭据不包含其他设备、群、人或共享密钥，输出为私有文件', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dispatch-export-'))
  const workerId = '11111111-1111-4111-8111-111111111111'
  try {
    const input = join(root, 'dispatch.json')
    const output = join(root, 'device.json')
    await writePrivateJson(input, { workerTokens: { [workerId]: 'x'.repeat(40), other: 'private-other-token' }, projects: [{ key: 'demo', chatIds: ['private-chat'], senderIds: ['private-sender'] }] })
    await exportConnection({ dispatchConfig: input, workerId, serverUrl: 'wss://synthetic.invalid/ws', output })
    const bundle = JSON.parse(await readFile(output, 'utf8'))
    assert.deepEqual(bundle, { version: 1, serverUrl: 'wss://synthetic.invalid/ws', workerId, workerToken: 'x'.repeat(40), displayName: '接单设备' })
    assert.equal((await stat(output)).mode & 0o777, 0o600)
    assert.equal(JSON.stringify(bundle).includes('private-'), false)
    await assert.rejects(exportConnection({ dispatchConfig: input, workerId: 'missing', serverUrl: 'wss://synthetic.invalid/ws', output }))
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('旧设备导出尊重私有设置中的自定义项目配置路径', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dispatch-export-legacy-'))
  try {
    const legacy = join(root, 'legacy')
    const workerId = '11111111-1111-4111-8111-111111111111'
    const projectsFile = join(root, 'custom-projects.json')
    await writePrivateJson(join(legacy, 'identity.json'), { userId: workerId })
    await writePrivateJson(join(legacy, 'settings.json'), { projectsFile })
    await writePrivateJson(projectsFile, { workerToken: 'x'.repeat(40) })
    const output = join(root, 'device.json')
    await exportConnection({ fromBaton: legacy, serverUrl: 'wss://synthetic.invalid/ws', output })
    const bundle = JSON.parse(await readFile(output, 'utf8'))
    assert.equal(bundle.workerId, workerId)
    assert.equal(bundle.workerToken, 'x'.repeat(40))
    assert.deepEqual(JSON.parse(await readFile(projectsFile, 'utf8')), { workerToken: 'x'.repeat(40) })
  } finally { await rm(root, { recursive: true, force: true }) }
})
