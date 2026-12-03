import { randomUUID } from 'node:crypto'

const failure = code => Object.assign(new Error('设备连接未完成，请检查服务地址、设备凭据与服务端版本。'), { code })
const allowed = type => type === 'worker.hello' || type === 'ping' || /^job\.(claim|update|inputs|inputAck|list|cancel)$/.test(type)

export function validateServerUrl(value) {
  const url = new URL(value)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (!['ws:', 'wss:'].includes(url.protocol) || (url.protocol === 'ws:' && !local) || url.username || url.password || url.search || url.hash) throw failure('invalid_connection')
  return url.href
}

export class WorkerConnection {
  #workerToken

  constructor({ serverUrl, workerId, workerToken, onStatus = () => {}, onAuthorized = () => {} }) {
    this.serverUrl = validateServerUrl(serverUrl)
    this.workerId = workerId
    this.#workerToken = workerToken
    this.onStatus = onStatus
    this.onAuthorized = onAuthorized
    this.authenticated = false
    this.stopped = true
    this.generation = 0
    this.queue = []
    this.inflight = undefined
    this.listeners = new Set()
    this.attempts = 0
  }

  ready(timeoutMs = 10000) {
    if (this.authenticated) return Promise.resolve(this.authorization)
    return new Promise((resolve, reject) => {
      const listener = { resolve, reject }
      listener.timer = setTimeout(() => { this.listeners.delete(listener); reject(failure('connection_timeout')) }, timeoutMs)
      this.listeners.add(listener)
      this.start()
    })
  }

  settle(error) {
    for (const listener of this.listeners) {
      clearTimeout(listener.timer)
      if (error) listener.reject(error)
      else listener.resolve(this.authorization)
    }
    this.listeners.clear()
  }

  start() {
    if (!this.stopped) return
    this.stopped = false
    this.connect()
  }

  stop() {
    this.stopped = true
    clearTimeout(this.reconnect)
    this.close()
    this.settle(failure('connection_closed'))
    this.onStatus({ state: 'stopped' })
  }

  close() {
    this.generation++
    this.authenticated = false
    this.open = false
    clearTimeout(this.connectTimer)
    clearInterval(this.heartbeat)
    const pending = [this.inflight, ...this.queue].filter(Boolean)
    this.inflight = undefined
    this.queue = []
    for (const item of pending) { clearTimeout(item.timer); item.reject(failure('connection_closed')) }
    try { this.socket?.close(1000, 'connection closed') } catch {}
    this.socket = undefined
  }

  connect() {
    if (this.stopped) return
    const generation = ++this.generation
    const alive = () => !this.stopped && this.generation === generation
    this.onStatus({ state: this.attempts ? 'reconnecting' : 'connecting' })
    const down = () => {
      if (!alive()) return
      this.close()
      this.onStatus({ state: 'reconnecting' })
      this.reconnect = setTimeout(() => this.connect(), Math.min(30000, 1000 * 2 ** Math.min(this.attempts++, 5)))
      this.reconnect.unref?.()
    }
    this.disconnect = down
    let socket
    try { socket = new WebSocket(this.serverUrl) } catch { down(); return }
    this.socket = socket
    this.connectTimer = setTimeout(down, 10000)
    socket.addEventListener('error', down)
    socket.addEventListener('close', down)
    socket.addEventListener('open', async () => {
      if (!alive() || this.open) return
      this.open = true
      clearTimeout(this.connectTimer)
      try {
        const authorization = await this.request('worker.hello', { protocolVersion: 1, workerId: this.workerId, workerToken: this.#workerToken })
        if (!alive()) return
        if (authorization.workerId !== this.workerId || !Array.isArray(authorization.projects)) throw failure('invalid_authorization')
        this.authorization = authorization
        this.authenticated = true
        this.attempts = 0
        this.lastMessage = Date.now()
        await this.onAuthorized(authorization)
        if (!alive()) return
        this.heartbeat = setInterval(() => {
          if (Date.now() - this.lastMessage > 60000) down()
          else this.request('ping').catch(down)
        }, 20000)
        this.heartbeat.unref?.()
        this.onStatus({ state: 'online' })
        this.settle()
        this.pump()
      } catch (error) {
        if (!alive()) return
        if (['auth_failed', 'forbidden', 'invalid_request', 'protocol_mismatch', 'invalid_authorization'].includes(error.code)) {
          this.stopped = true
          this.close()
          this.onStatus({ state: 'authentication_error' })
          this.settle(failure('authentication_error'))
        } else down()
      }
    })
    socket.addEventListener('message', event => {
      if (!alive()) return
      let message
      try { message = JSON.parse(String(event.data)) } catch { return }
      this.lastMessage = Date.now()
      const pending = this.inflight
      if (!pending || message.id !== pending.id) return
      this.inflight = undefined
      clearTimeout(pending.timer)
      if (message.type === 'ok') pending.resolve(message.data ?? {})
      else pending.reject(failure(typeof message.code === 'string' ? message.code : 'internal'))
      this.pump()
    })
  }

  request(type, data = {}) {
    if (!allowed(type)) return Promise.reject(failure('forbidden'))
    if (this.stopped || !this.open || (!this.authenticated && type !== 'worker.hello')) return Promise.reject(failure('connection_closed'))
    return new Promise((resolve, reject) => {
      const request = { id: randomUUID(), type, data }
      let encoded
      try {
        encoded = JSON.stringify(request)
        if (Buffer.byteLength(encoded) > 32768) throw failure('invalid_request')
      } catch { reject(failure('invalid_request')); return }
      const pending = { ...request, encoded, resolve, reject }
      pending.timer = setTimeout(() => {
        if (this.inflight === pending) this.inflight = undefined
        else this.queue = this.queue.filter(item => item !== pending)
        reject(failure('timeout'))
        this.pump()
      }, 10000)
      this.queue.push(pending)
      this.pump()
    })
  }

  pump() {
    if (this.stopped || !this.open || this.inflight || !this.queue.length) return
    if (!this.authenticated && this.queue[0].type !== 'worker.hello') return
    this.inflight = this.queue.shift()
    try { this.socket.send(this.inflight.encoded) } catch { this.disconnect?.() }
  }
}
