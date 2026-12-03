#!/usr/bin/env node
import { mkdir, open, rm } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { readPrivateJson } from './projects.js'
import { optionalJson, parseConnection } from './settings.js'

export async function exportConnection({ dispatchConfig, fromBaton, workerId, serverUrl, displayName = '接单设备', output }) {
  if (!isAbsolute(output ?? '') || Boolean(dispatchConfig) === Boolean(fromBaton)) throw new Error('请选择一种私有配置来源，并指定接入文件的绝对路径。')
  let workerToken
  if (fromBaton) {
    const identity = await readPrivateJson(join(fromBaton, 'identity.json'))
    const settings = await optionalJson(join(fromBaton, 'settings.json'))
    const configuration = await readPrivateJson(settings?.projectsFile ?? join(fromBaton, 'projects.json'))
    workerId = identity.userId
    workerToken = configuration.workerToken
  } else {
    const configuration = await readPrivateJson(dispatchConfig)
    workerToken = configuration.workerTokens?.[workerId]
  }
  const bundle = parseConnection({ version: 1, serverUrl, workerId, workerToken, displayName })
  await mkdir(dirname(output), { recursive: true, mode: 0o700 })
  const file = await open(output, 'wx', 0o600)
  try { await file.writeFile(JSON.stringify(bundle, null, 2) + '\n'); await file.sync() } catch (error) { await rm(output, { force: true }); throw error } finally { await file.close() }
  return { saved: true }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { values } = parseArgs({ options: {
      'dispatch-config': { type: 'string' }, 'from-baton': { type: 'string' },
      'worker-id': { type: 'string' }, 'server-url': { type: 'string' },
      'display-name': { type: 'string' }, output: { type: 'string' }, help: { type: 'boolean' },
    } })
    if (values.help) {
      console.log('dispatch-connect --dispatch-config <私有派单配置> --worker-id <设备标识> --server-url <wss地址> --output <新接入文件>\n已有 Baton：使用 --from-baton <私有目录> 代替 --dispatch-config 和 --worker-id。只导出接入凭据，不修改原配置或执行任务。')
    } else {
      await exportConnection({ dispatchConfig: values['dispatch-config'], fromBaton: values['from-baton'], workerId: values['worker-id'], serverUrl: values['server-url'], displayName: values['display-name'], output: values.output })
      console.log('接入文件已私有保存。请在接单台导入，仅交给该设备的所有者。')
    }
  } catch {
    console.error('导出失败：请检查参数、私有配置权限、设备授权与目标文件是否已存在。未输出任何凭据。')
    process.exitCode = 1
  }
}
