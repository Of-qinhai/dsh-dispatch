import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'

const slots = new Map()
const slotOptions = new Map()
const cleanups = []
const services = new Map([['uiWorkspace', {
  async openSession(sessionId) {
    window.dispatchEvent(new CustomEvent('dispatch-preview:session', { detail: sessionId }))
  },
  async pickDirectory() {
    const response = await fetch('/__preview/directory')
    return (await response.json()).path
  },
}]])
window.__ModuleLoader__ = {
  load({ id, factory }) {
    if (id !== '@ohmynpm/dsh-dispatch') throw new Error('Unexpected module identity')
    factory(name => {
      if (name === 'react') return React
      throw new Error('Unknown preview dependency')
    }).apply({
      get(name) { return services.get(name) },
      effect(effect) { const cleanup = effect(); if (cleanup) cleanups.push(cleanup) },
      slots: {
        inject(_name, register) { register() },
        register(options, component) {
          if (options.name === 'main' && options.key !== 'dispatch') throw new Error('Unexpected main slot')
          if (options.name === 'sidebar.panellist' && options.id !== 'dispatch') throw new Error('Unexpected sidebar slot')
          slots.set(options.name, component)
          slotOptions.set(options.name, options)
          return () => slots.delete(options.name)
        },
      },
    })
  },
}

await import('../client.js')
const Main = slots.get('main')
const Icon = slots.get('sidebar.panellist')
const sidebarLabel = slotOptions.get('sidebar.panellist').label
function Preview() {
  const [session, setSession] = useState(null)
  useEffect(() => {
    const navigate = event => setSession(event.detail)
    window.addEventListener('dispatch-preview:session', navigate)
    return () => window.removeEventListener('dispatch-preview:session', navigate)
  }, [])
  return <>
    <header className="fixture-bar"><span>DSH <span className="fixture-muted">/ 本地工作台</span></span><span className="fixture-controls">模拟数据 · 不连接真实服务 <select aria-label="预览场景" defaultValue="" onChange={async event => { const scenario = event.target.value; await fetch('/__preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reset: true, scenario: scenario === 'migration' ? 'connected' : scenario, ...(scenario === 'migration' ? { state: { migration: { available: true } } } : {}) }) }); window.location.reload() }}><option value="" disabled>切换示例场景</option><option value="first-use">首次接入</option><option value="home">任务首页</option><option value="migration">旧版迁移</option></select><button onClick={() => document.documentElement.classList.toggle('dark')}>切换明暗</button></span></header>
    <div className="fixture-workbench">
      <aside className="fixture-nav"><span className="fixture-caption">WORKSPACE</span><button onClick={() => setSession(null)} aria-label={sidebarLabel}><Icon size={18} active={!session} /> <span>{sidebarLabel}</span></button><span className="fixture-note">把吃灰的设备<br />重新用起来。</span></aside>
      <div className="fixture-panel">{session ? <div className="fixture-session"><h1>已打开模拟会话</h1><p>{session}</p><button onClick={() => setSession(null)}>返回 dsh外卖员</button></div> : <Main />}</div>
    </div>
  </>
}
createRoot(document.getElementById('root')).render(<Preview />)
window.addEventListener('beforeunload', () => cleanups.forEach(cleanup => cleanup()))
