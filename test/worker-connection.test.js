import assert from 'node:assert/strict'
import test from 'node:test'
import { WorkerConnection } from '../connection.js'

test('专用连接只发送 worker.hello，不携带房间共享密钥或请求sync', async () => {
  const previous = globalThis.WebSocket
  const requests = []
  class Socket extends EventTarget {
    constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('open'))) }
    send(raw) {
      const request = JSON.parse(raw)
      requests.push(request)
      queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ id: request.id, type: 'ok', data: { workerId: request.data.workerId, projects: [{ key: 'demo', urlPrefixes: ['https://project.feishu.cn/demo/'] }] } }) })))
    }
    close() {}
  }
  globalThis.WebSocket = Socket
  const client = new WorkerConnection({ serverUrl: 'ws://127.0.0.1:8080/ws', workerId: '11111111-1111-4111-8111-111111111111', workerToken: 'synthetic-private-device-token'.repeat(2) })
  try {
    const authenticated = await client.ready()
    assert.equal(authenticated.projects[0].key, 'demo')
    assert.deepEqual(requests.map(request => request.type), ['worker.hello'])
    assert.equal(Object.hasOwn(requests[0].data, 'secret'), false)
    assert.equal(client.authenticated, true)
    await assert.rejects(client.request('room.create', { name: 'no' }))
  } finally { client.stop(); globalThis.WebSocket = previous }
})

test('发送抛错且socket没有close事件时仍断开重连，等待者收到安全失败', async () => {
  const previous = globalThis.WebSocket
  const statuses = []
  class Socket extends EventTarget {
    constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('open'))) }
    send() { throw new Error('private-transport-detail') }
    close() {}
  }
  globalThis.WebSocket = Socket
  const client = new WorkerConnection({ serverUrl: 'ws://127.0.0.1:8080/ws', workerId: '11111111-1111-4111-8111-111111111111', workerToken: 'x'.repeat(40), onStatus: value => statuses.push(value.state) })
  const ready = client.ready().catch(error => error)
  try {
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(statuses.includes('reconnecting'), true)
  } finally {
    client.stop()
    assert.equal((await ready).message.includes('private-transport-detail'), false)
    globalThis.WebSocket = previous
  }
})

test('认证拒绝不泄露服务端消息，不继续重试错误凭据', async () => {
  const previous = globalThis.WebSocket
  class Socket extends EventTarget {
    constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('open'))) }
    send(raw) {
      const request = JSON.parse(raw)
      queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ id: request.id, type: 'error', code: 'auth_failed', message: 'private-server-detail' }) })))
    }
    close() {}
  }
  globalThis.WebSocket = Socket
  const client = new WorkerConnection({ serverUrl: 'ws://127.0.0.1:8080/ws', workerId: '11111111-1111-4111-8111-111111111111', workerToken: 'x'.repeat(40) })
  try {
    await assert.rejects(client.ready(), error => error.code === 'authentication_error' && !error.message.includes('private-server-detail'))
    assert.equal(client.stopped, true)
    assert.equal(client.authenticated, false)
  } finally { client.stop(); globalThis.WebSocket = previous }
})
