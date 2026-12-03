window.__ModuleLoader__.load({
  id: '@ohmynpm/dsh-dispatch',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useRef, useCallback, useId } = React
    const e = (tag, props, ...children) => React.createElement(tag, props, ...children.flat())
    const API = '/api/dispatch-desk'
    let workspace = () => undefined
    const CSS = `
.dd{--dd-bg:var(--dsw-alias-bg,#f8f7f2);--dd-ink:var(--dsw-alias-fg,#282923);--dd-muted:color-mix(in srgb,var(--dd-ink) 61%,var(--dd-bg));--dd-line:color-mix(in srgb,var(--dd-ink) 15%,var(--dd-bg));--dd-soft:color-mix(in srgb,var(--dd-ink) 4%,var(--dd-bg));--dd-action:var(--dd-ink);color:var(--dd-ink);background:var(--dd-bg);font:13px/1.65 'Avenir Next','PingFang SC','Microsoft YaHei',sans-serif;width:100%;min-width:0;height:100%;min-height:0;flex:1;container-type:inline-size;overflow:auto;isolation:isolate;scrollbar-gutter:stable}
.dd *{box-sizing:border-box}.dd button,.dd input,.dd select,.dd textarea{font:inherit}.dd button,.dd a,.dd summary,.dd input,.dd select,.dd textarea{-webkit-tap-highlight-color:transparent}.dd button{cursor:pointer}.dd button:disabled{cursor:wait;opacity:.45}.dd :focus-visible{outline:2px solid var(--dd-ink);outline-offset:4px}.dd svg{width:20px;height:20px;flex-shrink:0}.dd button svg{width:16px;height:16px}.dd a{color:inherit;text-underline-offset:4px}.dd [hidden]{display:none!important}.dd-top{display:flex;gap:18px;align-items:center;justify-content:space-between;padding:19px 30px;border-bottom:1px solid var(--dd-line)}.dd-brand{display:flex;align-items:center;gap:11px;font-size:16px;font-weight:650;letter-spacing:.04em}.dd-brand small{font-size:9px;font-weight:500;letter-spacing:.16em;color:var(--dd-muted);margin-left:6px}.dd-actions{display:flex;gap:9px;flex-wrap:wrap;align-items:center}.dd-connection{display:inline-flex;align-items:center;gap:7px;font-size:11px;color:var(--dd-muted);padding-right:8px}.dd-dot{width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 0 3px var(--dd-soft)}.dd-connection[data-online=true]{color:var(--dd-ink)}.dd-button{display:inline-flex;justify-content:center;align-items:center;gap:7px;min-height:36px;padding:7px 13px;border:1px solid var(--dd-line);background:transparent;color:var(--dd-ink);border-radius:6px;font-weight:550;text-decoration:none;line-height:1.5;transition:background .15s,border-color .15s}.dd-button:hover:not(:disabled){background:var(--dd-soft);border-color:var(--dd-muted)}.dd-button.primary{background:var(--dd-action);border-color:var(--dd-action);color:var(--dd-bg)}.dd-button.primary:hover:not(:disabled){background:color-mix(in srgb,var(--dd-ink) 85%,var(--dd-bg))}.dd-button.small{font-size:11px;min-height:30px;padding:5px 10px}.dd-button.quiet{border-color:transparent;padding-left:0;padding-right:6px;font-weight:450}.dd-body{max-width:1120px;margin:auto;padding:34px 42px 54px}.dd-steps{display:flex;gap:0;list-style:none;padding:0;margin:0 0 38px;max-width:600px}.dd-step{display:flex;align-items:center;gap:9px;flex:1;color:var(--dd-muted);font-size:12px}.dd-step::after{content:'';height:1px;background:var(--dd-line);flex:1;margin:0 14px 0 6px}.dd-step:last-child::after{display:none}.dd-step b{display:grid;place-items:center;border:1px solid var(--dd-line);border-radius:50%;width:24px;height:24px;font-size:10px;font-weight:500;flex:none}.dd-step.active{color:var(--dd-ink);font-weight:600}.dd-step.active b,.dd-step.done b{background:var(--dd-ink);border-color:var(--dd-ink);color:var(--dd-bg)}.dd-eyebrow{font-size:10px;letter-spacing:.15em;color:var(--dd-muted);margin:0 0 12px;text-transform:uppercase}.dd h1{font-family:'Iowan Old Style','Songti SC','STSong',serif;font-size:34px;font-weight:500;line-height:1.45;letter-spacing:-.025em;margin:0 0 13px;outline:none;overflow-wrap:anywhere}.dd h2{font-size:17px;font-weight:600;margin:0 0 8px;line-height:1.5}.dd h3{font-size:13px;margin:0;font-weight:600}.dd p{margin:0 0 12px}.dd-lead{color:var(--dd-muted);max-width:600px;font-size:13px}.dd-hero{display:grid;grid-template-columns:minmax(0,1fr) 190px;gap:36px;margin-bottom:30px;align-items:start}.dd-stamp{padding:16px 0 16px 18px;border-left:1px solid var(--dd-line);color:var(--dd-muted);font-size:11px}.dd-stamp strong{display:block;color:var(--dd-ink);font-size:13px;font-weight:550;margin:5px 0 9px;overflow-wrap:anywhere}.dd-form{max-width:700px}.dd-paper{padding:26px;border:1px solid var(--dd-line);border-radius:9px;background:color-mix(in srgb,var(--dd-bg) 95%,var(--dd-ink) 5%);margin-top:22px}.dd-paper.clean{background:transparent}.dd-number{font-family:Georgia,serif;font-size:40px;font-weight:400;line-height:1;margin:4px 0 12px;display:block}.dd-field{display:flex;flex-direction:column;gap:6px;min-width:0;margin-bottom:17px}.dd-field>label{font-size:12px;font-weight:550}.dd-field input:not([type=checkbox]),.dd-field select,.dd-field textarea{width:100%;min-width:0;min-height:40px;border:1px solid var(--dd-line);border-radius:5px;padding:9px 11px;background:var(--dd-bg);color:var(--dd-ink);line-height:1.5}.dd-field textarea{resize:vertical;min-height:80px;font-family:ui-monospace,'SFMono-Regular',monospace;font-size:12px}.dd-field small,.dd-hint{font-size:11px;color:var(--dd-muted);overflow-wrap:anywhere}.dd-field :user-invalid,.dd-field [aria-invalid=true]{border-color:var(--dd-ink);box-shadow:inset 3px 0 var(--dd-ink)}.dd-field-error{font-size:11px;font-weight:550}.dd-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px}.dd-row.three{grid-template-columns:repeat(3,minmax(0,1fr))}.dd-inline{display:flex;gap:9px;align-items:center;flex-wrap:wrap}.dd-inline>.dd-field{flex:1;min-width:180px;margin-bottom:0}.dd-check{display:flex;align-items:center;gap:8px;font-size:12px;margin:10px 0 17px}.dd-check input{accent-color:var(--dd-ink);width:16px;height:16px;margin:0}.dd-divider{height:1px;background:var(--dd-line);margin:25px 0}.dd-file{display:block;position:relative;padding:22px 16px;border:1px dashed var(--dd-muted);border-radius:6px;text-align:center;cursor:pointer;margin-bottom:21px}.dd-file strong{display:block;font-weight:550;margin-bottom:5px}.dd-file span{color:var(--dd-muted);font-size:11px}.dd-file input{position:absolute;width:1px;height:1px;opacity:0}.dd-file:focus-within{outline:2px solid var(--dd-ink);outline-offset:4px}.dd-form-footer{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;border-top:1px solid var(--dd-line);padding-top:22px;margin-top:26px}.dd-form-footer p{margin:0;font-size:11px;color:var(--dd-muted)}.dd-banner{display:flex;align-items:center;gap:14px;justify-content:space-between;margin:14px 30px 0;padding:12px 15px;border:1px solid var(--dd-line);border-left:3px solid var(--dd-ink);border-radius:4px;font-size:12px;overflow-wrap:anywhere}.dd-banner span{min-width:0}.dd-note{padding:12px 15px;background:var(--dd-soft);border-left:2px solid var(--dd-muted);font-size:12px;margin:16px 0;overflow-wrap:anywhere}.dd-note p:last-child{margin:0}.dd-back{margin-bottom:18px}.dd-repo{border:1px solid var(--dd-line);border-radius:7px;padding:20px;margin:18px 0;background:var(--dd-bg)}.dd-section-head{display:flex;justify-content:space-between;gap:14px;align-items:center;margin-bottom:16px}.dd-section-head p{margin:0}.dd-project{display:flex;gap:20px;justify-content:space-between;align-items:center;padding:20px 0;border-bottom:1px solid var(--dd-line)}.dd-project>div:first-child{min-width:0}.dd-project strong{font-size:14px;font-weight:550;overflow-wrap:anywhere}.dd-project p{font-size:11px;color:var(--dd-muted);margin:4px 0 0;overflow-wrap:anywhere}.dd details{margin:18px 0}.dd summary{font-size:12px;cursor:pointer;color:var(--dd-muted)}.dd details[open]>summary{margin-bottom:18px}.dd-settings{max-width:780px}.dd-groups{display:grid;grid-template-columns:minmax(0,1fr);gap:28px}.dd-group-head{display:flex;gap:12px;align-items:center;border-bottom:1px solid var(--dd-line);padding-bottom:11px;margin-bottom:4px}.dd-group-head h2{font-size:14px;margin:0}.dd-group-head span{font-size:11px;color:var(--dd-muted)}.dd-job{padding:19px 0;border-bottom:1px solid var(--dd-line);overflow-wrap:anywhere}.dd-job-top{display:flex;gap:12px;align-items:start;justify-content:space-between}.dd-job-title{font-size:15px;font-weight:550;margin:6px 0 9px;line-height:1.6}.dd-job-meta{font-size:10px;letter-spacing:.025em;color:var(--dd-muted)}.dd-status{font-size:10px;border:1px solid var(--dd-line);border-radius:4px;padding:2px 7px;white-space:nowrap}.dd-status.filled{background:var(--dd-ink);color:var(--dd-bg);border-color:var(--dd-ink)}.dd-job-progress{color:var(--dd-muted);font-size:12px;margin-bottom:12px}.dd-empty{padding:26px 0 16px;color:var(--dd-muted);font-size:12px}.dd-home-grid{display:grid;grid-template-columns:minmax(0,1fr) 205px;gap:38px}.dd-aside{border-left:1px solid var(--dd-line);padding-left:22px}.dd-aside h2{font-size:12px}.dd-aside p{font-size:11px;color:var(--dd-muted);margin-bottom:14px;overflow-wrap:anywhere}.dd-aside strong{font-weight:550;color:var(--dd-ink)}.dd-device-icon{margin-bottom:24px;width:56px;height:56px;border:1px solid var(--dd-line);border-radius:12px;display:grid;place-items:center}.dd-device-icon svg{width:27px;height:27px}.dd-history{margin-top:28px!important}.dd-skeleton{padding:50px;color:var(--dd-muted)}.dd-dialog{background:var(--dd-bg);color:var(--dd-ink);border:1px solid var(--dd-line);border-radius:10px;max-width:min(460px,calc(100% - 32px));padding:27px;box-shadow:0 20px 100px #0003;overflow-wrap:anywhere}.dd-dialog::backdrop{background:#0006;backdrop-filter:blur(3px)}.dd-dialog p{font-size:13px;color:var(--dd-muted)}.dd-dialog .dd-actions{justify-content:flex-end;margin-top:26px}.dd-dialog h2{font-size:19px}.dd-dialog [role=alert]{margin-top:14px;color:var(--dd-ink)}.dd-ready{max-width:660px}.dd-ready .dd-paper{padding:28px}.dd-ready-row{display:flex;justify-content:space-between;gap:20px;border-bottom:1px solid var(--dd-line);padding:15px 0;font-size:12px}.dd-ready-row span{color:var(--dd-muted)}.dd-ready-row strong{font-weight:550;overflow-wrap:anywhere}.dd-preview-strip{border:1px solid var(--dd-line);border-radius:6px;padding:12px 15px;margin-bottom:26px;font-size:12px;display:flex;gap:15px;flex-wrap:wrap;align-items:center;justify-content:space-between}.dd-preview-strip span{overflow-wrap:anywhere;min-width:0}.dd-pulse{animation:dd-pulse 2s ease-in-out infinite}@keyframes dd-pulse{50%{opacity:.4}}@media(prefers-reduced-motion:reduce){.dd *{animation:none!important;transition:none!important}}@container(max-width:780px){.dd-body{padding:28px}.dd-home-grid{grid-template-columns:minmax(0,1fr);gap:24px}.dd-aside{display:none}.dd-top{padding:17px 22px}.dd-brand small{display:none}.dd-hero{grid-template-columns:minmax(0,1fr);gap:12px}.dd-stamp{display:none}}@container(max-width:500px){.dd-top{padding:14px 16px;gap:10px;align-items:flex-start;flex-wrap:wrap}.dd-brand{font-size:15px}.dd-top>.dd-actions{gap:6px}.dd-connection{font-size:10px}.dd-top .dd-button{font-size:11px;padding:6px 9px;min-height:31px}.dd-body{padding:24px 18px 36px}.dd h1{font-size:28px}.dd-steps{margin-bottom:28px}.dd-step{font-size:11px;gap:6px}.dd-step::after{margin:0 8px}.dd-paper{padding:20px 16px}.dd-row,.dd-row.three{grid-template-columns:minmax(0,1fr)}.dd-inline>.dd-field{min-width:100%}.dd-repo{padding:16px 12px}.dd-project{align-items:start;gap:12px;flex-wrap:wrap}.dd-banner{margin:12px 16px 0;align-items:flex-start;flex-wrap:wrap}.dd-job-top{gap:8px}.dd-dialog{padding:22px 18px}.dd-ready-row{flex-wrap:wrap;gap:6px}.dd-form-footer{align-items:flex-start}.dd-form-footer>.dd-button{width:100%}}
.dd h1:focus{outline:none}.dd.dd-dialog{position:fixed;inset:50% auto auto 50%;transform:translate(-50%,-50%);margin:0;flex:none;width:min(440px,calc(100vw - 32px));height:auto;max-height:calc(100dvh - 32px);container-type:normal;scrollbar-gutter:auto}
.dd-storage{border:1px solid var(--dd-line);border-radius:7px;padding:17px 19px;margin:0 0 25px;overflow-wrap:anywhere}.dd-storage-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.dd-storage meter{display:block;width:100%;height:13px;margin:10px 0;accent-color:var(--dd-ink)}.dd-storage p{margin:6px 0 0;font-size:11px;color:var(--dd-muted)}.dd-workspace-row{border-bottom:1px solid var(--dd-line);padding:16px 0}.dd-workspace-row h3{overflow-wrap:anywhere}.dd-workspace-row p{font-size:11px;color:var(--dd-muted);margin:4px 0 10px}.dd-storage[data-blocked=true]{border-left:3px solid var(--dd-ink)}
.dd-field:has([name=storageLimitGb]){position:relative;padding-bottom:20px}.dd-field:has([name=storageLimitGb]) .dd-field-error{position:absolute;bottom:0;inset-inline-start:0}
`

    const messages = {
      auth_failed: '设备验证失败。请向管理员确认接入凭据，再重新导入。',
      invalid_connection: '接入内容无法识别。请使用管理员提供的私有接入文件或完整连接码。',
      connection_required: '设备尚未连接，请先连接设备。',
      project_not_authorized: '这条链接不属于已授权项目。请检查工作项链接或联系管理员。',
      forbidden: '当前设备没有这项操作的权限，请检查项目授权。',
      invalid_url: '请填写完整的 HTTPS 工作项链接。',
      invalid_path: '无法读取仓库。请选择本机已有的 Git 仓库根目录。',
      invalid_configuration: '配置未通过检查，请核对工作区、仓库和分支后重试。',
      preview_busy: '预览占用已变化。请刷新状态，再确认要切换的任务。',
      preview_agent_busy: 'Agent 正在使用预览验证，请等待验证结束后再打开。',
      workspace_not_ready: '工作区尚未准备好，请稍后重试。',
      job_busy: '任务仍在活动或状态尚未确认。请先检查会话，停止后再结束。',
      migration_unavailable: '旧数据暂时不能导入。请确认旧 Worker 已停止，再重试。',
      unavailable: '本机服务暂时不可用。已填写的项目配置仍保留，请稍后重试。',
    }
    async function api(action, data = {}) {
      let response
      try { response = await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...data }) }) }
      catch { throw new Error('连接中断，操作结果尚未确认。请刷新状态后再操作。') }
      const result = await response.json().catch(() => null)
      if (!response.ok || !result || typeof result !== 'object' || Array.isArray(result) || result.ok === false) {
        const message = typeof result?.error === 'string' ? result.error : messages[result?.code]
        throw new Error(message ?? '操作未完成。请检查当前状态与输入后重试。')
      }
      return result
    }
    function Icon({ name = 'box', ...props }) {
      const paths = { box: ['M4 8.5 12 4l8 4.5V17l-8 4-8-4Z', 'm4 8.5 8 4.5 8-4.5M12 13v8M8 6.2l8 4.5'], arrow: ['M5 12h14m-5-5 5 5-5 5'], back: ['M19 12H5m5-5-5 5 5 5'], folder: ['M3 7h7l2 2h9v11H3Z', 'M3 7V4h7l2 3'], monitor: ['M3 4h18v13H3Z', 'M8 21h8m-4-4v4'], plus: ['M12 5v14M5 12h14'], check: ['m5 12 4 4L19 6'], pause: ['M8 5v14M16 5v14'] }
      return e('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...props }, (paths[name] ?? paths.box).map((path, index) => e('path', { key: index, d: path })))
    }
    function CourierIcon({ size = 20 }) {
      return e('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', style: { flex: 'none' }, 'aria-hidden': true, focusable: 'false' },
        e('path', { d: 'M7 4h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z' }),
        e('path', { d: 'm8 8 3 2.5L8 13m6 0h3M1 8h1M0 12h2' }),
        e('circle', { cx: 8, cy: 20, r: 1.5 }), e('circle', { cx: 19, cy: 20, r: 1.5 }))
    }
    function SidebarIcon({ size = 18 }) { return e(CourierIcon, { size }) }
    function Button({ children, primary, small, quiet, className = '', ...props }) {
      return e('button', { type: 'button', className: `dd-button${primary ? ' primary' : ''}${small ? ' small' : ''}${quiet ? ' quiet' : ''} ${className}`, ...props }, children)
    }
    function Field({ label, hint, attempted, as = 'input', children, onChange, ...props }) {
      const id = useId()
      const ref = useRef(null)
      const [touched, setTouched] = useState(false)
      const [invalid, setInvalid] = useState(false)
      useEffect(() => { if (attempted || touched) setInvalid(!ref.current?.validity.valid) }, [attempted, touched, props.value])
      return e('div', { className: 'dd-field' },
        e('label', { htmlFor: id }, label),
        e(as, { ...props, id, name: props.name ?? id, ref, 'aria-invalid': invalid ? 'true' : 'false', 'aria-describedby': `${id}-hint${invalid ? ` ${id}-error` : ''}`, onBlur: () => { setTouched(true); setInvalid(!ref.current.validity.valid) }, onChange: event => { if (touched || attempted) setInvalid(!event.target.validity.valid); onChange?.(event) } }, children),
        e('small', { id: `${id}-hint` }, hint ?? (props.required ? '必填' : '可选')),
        invalid && e('span', { id: `${id}-error`, className: 'dd-field-error' }, '请填写有效内容后继续。'))
    }
    function validSubmit(event, setAttempted) {
      event.preventDefault()
      setAttempted(true)
      if (event.currentTarget.checkValidity()) return true
      const invalid = event.currentTarget.querySelector(':invalid')
      const details = invalid?.closest('details')
      if (details) details.open = true
      invalid?.focus()
      return false
    }
    function Heading({ eyebrow, title, children }) {
      const ref = useRef(null)
      useEffect(() => { ref.current?.focus() }, [title])
      return e('div', null, e('p', { className: 'dd-eyebrow' }, eyebrow), e('h1', { ref, tabIndex: -1 }, title), children && e('p', { className: 'dd-lead' }, children))
    }
    function Steps({ step }) {
      return e('ol', { className: 'dd-steps', 'aria-label': '设备接入进度' }, ['连接设备', '接入项目', '上线接单'].map((label, index) => e('li', { key: label, className: `dd-step${index === step ? ' active' : index < step ? ' done' : ''}`, 'aria-current': index === step ? 'step' : undefined }, e('b', null, index < step ? '✓' : `0${index + 1}`), label)))
    }
    function Connection({ busy, execute, onSaved, onBack, connected }) {
      const [code, setCode] = useState('')
      const [attempted, setAttempted] = useState(false)
      const [fileError, setFileError] = useState('')
      const fileId = useId()
      const pending = useRef(false)
      async function importFile(event) {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file || pending.current) return
        pending.current = true
        setFileError('')
        try {
          if (file.size > 65536) throw new Error('接入文件过大，请选择管理员提供的私有 JSON 文件。')
          let connection
          try { connection = JSON.parse(await file.text()) } catch { throw new Error('接入文件不是有效 JSON，请重新选择文件。') }
          if (!connection || Array.isArray(connection) || connection.version !== 1) throw new Error('接入文件版本无法识别，请使用 version: 1 的接入文件。')
          if (await execute('connection.save', { connection })) onSaved()
        } catch (error) { setFileError(error.message) }
        finally { pending.current = false }
      }
      return e('div', null, connected && e(Button, { quiet: true, className: 'dd-back', disabled: !!busy, onClick: onBack }, e(Icon, { name: 'back' }), '返回设备设置'), !connected && e(Steps, { step: 0 }),
        e('div', { className: 'dd-hero' }, e(Heading, { eyebrow: '01 / A PLACE FOR YOUR NEXT TASK', title: connected ? '更新这台设备的接入凭据' : '让空闲的设备，接住下一件事。' }, connected ? '先暂停接单并确认会话已闲置。使用同一设备身份与服务地址更新令牌，项目与历史记录会保留。' : '把吃灰的设备重新用起来。一举飞升。'), e('div', { className: 'dd-stamp' }, '独立接入', e('strong', null, '设备凭据 · 项目授权'), '私有接入内容只用于验证连接。')),
        e('form', { className: 'dd-form dd-paper', noValidate: true, 'aria-busy': !!busy, onSubmit: async event => { if (!validSubmit(event, setAttempted)) return; const connection = code.trim(); setCode(''); if (await execute('connection.save', { connection })) onSaved() } },
          e('h2', null, '连接设备'), e('p', { className: 'dd-lead' }, '向管理员获取私有接入文件或连接码。验证成功后才保存。'),
          e('label', { className: 'dd-file', htmlFor: fileId }, e(Icon, { name: 'folder' }), e('strong', null, busy ? '正在验证接入内容…' : '选择私有接入文件'), e('span', null, 'JSON 文件 · 仅用于本次验证'), e('input', { id: fileId, name: 'connection-file', type: 'file', accept: '.json,application/json', disabled: !!busy, onChange: importFile })),
          fileError && e('p', { role: 'alert' }, fileError),
          e(Field, { label: '或粘贴连接码', type: 'password', autoComplete: 'off', spellCheck: false, required: true, attempted, value: code, onChange: event => setCode(event.target.value), placeholder: 'dsh-dispatch:v1:…', hint: '输入已隐藏。提交后立即清空，不保存在浏览器中。' }),
          e('div', { className: 'dd-form-footer' }, e('p', null, '无需 Baton 共享密钥'), e(Button, { type: 'submit', primary: true, disabled: !!busy }, busy ? '验证中…' : '验证并连接', e(Icon, { name: 'arrow' })))) )
    }
    const values = items => (items ?? []).map(item => typeof item === 'string' ? item : item.name ?? item.ref ?? item.key).filter(item => typeof item === 'string')
    const options = (items, selected) => [...new Set([...(selected ? [selected] : []), ...values(items)])].map(value => e('option', { key: value, value }, value))
    const branchRefs = (refs, remote) => values(refs).filter(ref => ref.startsWith('refs/heads/') || (remote && ref.startsWith(`refs/remotes/${remote}/`) && ref !== `refs/remotes/${remote}/HEAD`))
    const targetRefs = (refs, remote) => [...new Set(branchRefs(refs, remote).map(ref => ref.startsWith('refs/heads/') ? ref : `refs/heads/${ref.slice(`refs/remotes/${remote}/`.length)}`))]
    const blankRepo = index => ({ key: `repo-${index + 1}`, path: '', remote: '', baseRef: '', targetRef: '', writable: true, _previewEnabled: false, _inspection: null, _command: '', _port: 5173 })
    function RepositoryPreview({ repo, index, locked, attempted, update }) {
      const controlsId = useId()
      const enabled = repo.writable && repo._previewEnabled
      return e('fieldset', { style: { border: 0, padding: 0, margin: '20px 0 0', minWidth: 0 } },
        e('legend', { style: { fontSize: 12, marginBottom: 8 } }, '本仓库预览'),
        e('label', { className: 'dd-check' }, e('input', { type: 'checkbox', name: `preview-enabled-${index}`, disabled: locked || !repo.writable, checked: enabled, 'aria-controls': controlsId, onChange: event => update(index, { _previewEnabled: event.target.checked }) }), '启用固定端口预览'),
        !repo.writable && e('p', { className: 'dd-hint' }, '只读仓库不启动预览服务。'),
        enabled && e('div', { id: controlsId },
          e('div', { className: 'dd-row' },
            e(Field, { as: 'select', label: '预览脚本', value: repo._script ?? '', disabled: locked, onChange: event => { const script = repo._inspection?.scripts?.find(script => script.name === event.target.value); update(index, { _script: event.target.value, _command: script ? JSON.stringify(script.command) : '', _port: script?.port ?? repo._port }) }, hint: repo._command ? '已配置预览命令；可重新检测后选择脚本。' : '读取分支时同时检测 package.json 脚本。' }, e('option', { value: '' }, repo._command ? '已配置的命令' : '请选择预览脚本'), (repo._inspection?.scripts ?? []).map(script => e('option', { key: script.name, value: script.name }, script.name))),
            e(Field, { label: '固定端口', type: 'number', min: 1024, max: 65535, step: 1, value: repo._port, attempted, disabled: locked, onChange: event => {
              const port = event.target.value
              let command = repo._command
              try {
                const argv = JSON.parse(command)
                if (Array.isArray(argv)) command = JSON.stringify(argv.map((argument, position) => ['--port', '-p'].includes(argv[position - 1]) ? port : typeof argument === 'string' && argument.startsWith('--port=') ? `--port=${port}` : argument))
              } catch {}
              update(index, { _port: port, _command: command })
            }, hint: '每个服务使用独立端口，不抢占外部进程。' })),
          e('details', null, e('summary', null, '手动配置启动命令'), e(Field, { label: '预览命令 argv', as: 'textarea', value: repo._command, disabled: locked, onChange: event => update(index, { _command: event.target.value, _script: '' }), spellCheck: false, hint: '字符串参数数组，不经 shell；在此配置当前仓库的启动命令。' }))))
    }
    function MigrationNotice({ snapshot, busy, confirm }) {
      if (!snapshot.device.credentialReady || !snapshot.migration?.available || snapshot.configuration.projects.length) return null
      return e('div', { className: 'dd-note' }, e('h2', null, '从旧版 Baton 继续'), e('p', null, '检测到旧接单数据。请在新建项目前导入，保留任务、原基线、会话和工作区。先停止旧 Worker 并核对活动会话。'), e(Button, { small: true, disabled: !!busy, onClick: () => confirm({ title: '导入旧版接单数据？', description: '请先停止旧 Worker，并确认旧会话、队列和待批准操作已停止。导入不会覆盖接单台已有项目，失败保留原数据。', label: '确认导入旧数据', action: 'migration.import', data: { confirmed: true } }) }, '导入旧版接单数据'))
    }
    function Editor({ snapshot, project, busy, execute, confirm, onSaved, onCancel }) {
      const [resolved, setResolved] = useState(() => project ? snapshot.authorizedProjects.find(allowed => allowed.key === project.key) ?? null : null)
      const [url, setUrl] = useState('')
      const [root, setRoot] = useState(snapshot.configuration.workspaceRoot ?? '')
      const [repos, setRepos] = useState(() => project?.repositories.map(repo => {
        const service = project.preview?.services.find(service => service.repository === repo.key)
        return { ...repo, _previewEnabled: !!service, _inspection: null, _command: service ? JSON.stringify(service.command) : '', _port: service?.port ?? 5173, _script: '' }
      }) ?? [blankRepo(0)])
      const [previewUrl, setPreviewUrl] = useState(project?.preview?.url ?? '')
      const previewEnabled = repos.some(repo => repo.writable && repo._previewEnabled)
      const previewRepository = useRef(project?.preview?.services.find(service => service.port === Number(new URL(project.preview.url).port))?.repository)
      useEffect(() => {
        const services = repos.filter(repo => repo.writable && repo._previewEnabled && repo._command.trim())
        const selected = services.find(repo => repo.key === previewRepository.current) ?? services[0]
        previewRepository.current = selected?.key
        if (!selected) { if (!previewEnabled) setPreviewUrl(''); return }
        const port = Number(selected._port)
        if (!Number.isInteger(port) || port < 1024 || port > 65535) return
        setPreviewUrl(value => {
          if (value && !safePreviewUrl(value)) return value
          const address = new URL(value || `http://127.0.0.1:${port}/`)
          address.port = String(port)
          return address.href
        })
      }, [repos])
      const [tools, setTools] = useState(JSON.stringify(project?.materials?.linkedTools ?? []))
      const [profile, setProfile] = useState(project?.materials?.profile ?? '')
      const [attempted, setAttempted] = useState(false)
      const [error, setError] = useState('')
      const [working, setWorking] = useState('')
      const resolveTimer = useRef(null)
      const resolveSequence = useRef(0)
      const locked = !!busy || !!working
      async function resolveUrl() {
        clearTimeout(resolveTimer.current)
        const ticket = ++resolveSequence.current
        setError(''); setWorking('resolve')
        try {
          const result = await api('projects.resolve', { url: url.trim() })
          if (ticket === resolveSequence.current) setResolved(result.project)
        } catch (failure) { if (ticket === resolveSequence.current) setError(failure.message) }
        finally { if (ticket === resolveSequence.current) setWorking('') }
      }
      useEffect(() => {
        if (project || !url.trim()) return undefined
        try { if (new URL(url).protocol !== 'https:') return undefined } catch { return undefined }
        resolveTimer.current = setTimeout(resolveUrl, 450)
        return () => { clearTimeout(resolveTimer.current); resolveSequence.current++ }
      }, [url, project])
      function update(index, patch) {
        if (patch.key && previewRepository.current === repos[index].key) previewRepository.current = patch.key
        setRepos(current => current.map((repo, position) => position === index ? { ...repo, ...patch } : repo))
      }
      async function inspect(index, path = repos[index].path) {
        setError(''); setWorking(`inspect-${index}`)
        try {
          const result = await api('projects.inspect', { path })
          setRepos(current => current.map((repo, position) => {
            if (position !== index || repo.path !== path) return repo
            const remotes = values(result.remotes)
            const remote = remotes.length === 1 ? remotes[0] : remotes.includes(repo.remote) ? repo.remote : ''
            return { ...repo, remote, _inspection: result, baseRef: branchRefs(result.refs, remote).includes(repo.baseRef) ? repo.baseRef : '', targetRef: targetRefs(result.refs, remote).includes(repo.targetRef) ? repo.targetRef : '' }
          }))
        } catch (failure) { setError(failure.message) }
        finally { setWorking('') }
      }
      async function browse(index) {
        setError('')
        try {
          const service = workspace()
          if (!service?.pickDirectory) throw new Error('目录选择器尚未就绪，也可以手动填写绝对路径。')
          const path = await service.pickDirectory()
          if (path) {
            update(index, { path, remote: '', baseRef: '', targetRef: '', _inspection: null, _previewEnabled: false, _command: '', _script: '' })
            await inspect(index, path)
          }
        } catch (failure) { setError(failure.message) }
      }
      async function save(event) {
        if (!validSubmit(event, setAttempted)) return
        setError('')
        try {
          if (!resolved) throw new Error('请先识别一条已授权项目的工作项链接。')
          if (snapshot.configuration.projects.some(existing => existing.key === resolved.key && existing.key !== project?.key)) throw new Error('该项目已接入，请从项目列表编辑。')
          if (new Set(repos.map(repo => repo.key)).size !== repos.length) throw new Error('每个仓库需要不同的仓库标识。')
          if (repos.some(repo => !/^[A-Za-z0-9_-]{1,64}$/.test(repo.key))) throw new Error('仓库标识仅支持 1–64 个字母、数字、下划线或连字符。')
          if (repos.some(repo => !repo.targetRef.startsWith('refs/heads/'))) throw new Error('请明确选择 refs/heads/ 下的交付目标。')
          const linkedTools = JSON.parse(tools)
          if (!Array.isArray(linkedTools)) throw new Error('资料工具必须是 JSON 数组。')
          const next = { key: resolved.key, repositories: repos.map(({ key, path, remote, baseRef, targetRef, writable }) => ({ key, path, remote, baseRef, targetRef, writable })), materials: { reader: 'meegle', linkedTools, ...(profile.trim() ? { profile: profile.trim() } : {}) } }
          if (previewEnabled) {
            const services = repos.filter(repo => repo.writable && repo._previewEnabled).map(repo => {
              if (!repo._command.trim()) throw new Error(`请为仓库 ${repos.indexOf(repo) + 1} 选择预览脚本，或填写启动命令。`)
              let command
              try { command = JSON.parse(repo._command) } catch { throw new Error('预览命令必须是参数数组；也可以直接选择检测到的脚本。') }
              if (!Array.isArray(command) || !command.length || command.some(value => typeof value !== 'string' || !value || value.includes('\0'))) throw new Error('预览命令必须是非空字符串参数数组。')
              const port = Number(repo._port)
              if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('固定端口应为 1024–65535 的整数。')
              return { repository: repo.key, port, command }
            })
            if (!services.length) throw new Error('请至少选择一个预览脚本，或在高级设置填写参数数组。')
            if (new Set(services.map(service => service.port)).size !== services.length) throw new Error('每个预览服务需要不同的固定端口。')
            if (!safePreviewUrl(previewUrl)) throw new Error('预览地址只支持本机 localhost、127.0.0.1 或 [::1] 的 HTTP(S) 地址，不能包含查询参数或片段。')
            const address = new URL(previewUrl)
            if (!services.some(service => service.port === Number(address.port || (address.protocol === 'https:' ? 443 : 80)))) throw new Error('预览地址端口必须属于已启用的仓库服务。')
            next.preview = { url: previewUrl, services }
          }
          const configuration = { ...snapshot.configuration, version: 1, workspaceRoot: root, maxConcurrentJobs: snapshot.configuration.maxConcurrentJobs ?? 1, projects: project ? snapshot.configuration.projects.map(existing => existing.key === project.key ? next : existing) : [...snapshot.configuration.projects, next] }
          if (await execute('projects.save', { configuration })) onSaved()
        } catch (failure) { setError(failure instanceof SyntaxError ? '资料工具必须是有效的 JSON 数组。' : failure.message) }
      }
      return e('div', { className: 'dd-settings' }, e(Button, { quiet: true, className: 'dd-back', onClick: onCancel, disabled: locked }, e(Icon, { name: 'back' }), '返回'),
        !project && !snapshot.configuration.projects.length && e(Steps, { step: 1 }),
        e(Heading, { eyebrow: '02 / PROJECT & BASELINE', title: project ? '编辑项目' : '接入你的项目' }, '从工作项链接识别授权项目，再选择本地代码。基线与交付目标由你明确决定。'),
        e(MigrationNotice, { snapshot, busy, confirm }),
        e('form', { noValidate: true, onSubmit: save, 'aria-busy': locked },
          e('div', { className: 'dd-paper clean' }, e('h2', null, '项目来源'),
            !project && e('div', { className: 'dd-inline' }, e(Field, { label: '飞书工作项链接', type: 'url', value: url, onChange: event => { resolveSequence.current++; setWorking(''); setUrl(event.target.value); setResolved(null) }, required: !resolved, attempted, placeholder: 'https://project.feishu.cn/…', hint: '粘贴后自动识别，只匹配当前设备已获授权的项目。' }), e(Button, { disabled: locked || !url.trim(), onClick: resolveUrl }, working === 'resolve' ? '识别中…' : '识别项目')),
            resolved ? e('div', { className: 'dd-note', role: 'status' }, e('strong', null, resolved.key), ' · 已获设备授权') : project ? e('p', { role: 'alert' }, '当前设备已无此项目授权，不能保存。') : null),
          e('div', { className: 'dd-section-head', style: { marginTop: 28 } }, e('h2', null, '本地仓库'), e(Button, { small: true, disabled: locked, onClick: () => setRepos(current => { let index = 0; while (current.some(repo => repo.key === `repo-${index + 1}`)) index++; return [...current, blankRepo(index)] }) }, e(Icon, { name: 'plus' }), '添加仓库')),
          repos.map((repo, index) => e('section', { className: 'dd-repo', key: index, 'aria-label': `仓库 ${index + 1}` },
            e('div', { className: 'dd-section-head' }, e('h3', null, `仓库 ${String(index + 1).padStart(2, '0')}`), repos.length > 1 && e(Button, { small: true, disabled: locked, onClick: () => setRepos(current => current.filter((_, position) => position !== index)) }, '移除此仓库')),
            e(Field, { label: '仓库路径', required: true, pattern: '(?:/|[A-Za-z]:).*', value: repo.path, attempted, onChange: event => update(index, { path: event.target.value, remote: '', baseRef: '', targetRef: '', _inspection: null, _previewEnabled: false, _command: '', _script: '' }), placeholder: '/path/to/repository', hint: '本机已有的 Git 仓库根目录。' }),
            e('div', { className: 'dd-actions', style: { marginBottom: 18 } }, e(Button, { small: true, disabled: locked, onClick: () => browse(index) }, e(Icon, { name: 'folder' }), '选择仓库目录'), e(Button, { small: true, disabled: locked || !repo.path.trim(), onClick: () => inspect(index) }, working === `inspect-${index}` ? '读取中…' : '读取分支')),
            e('div', { className: 'dd-row three' }, e(Field, { as: 'select', label: '远端', value: repo.remote, required: true, attempted, onChange: event => update(index, { remote: event.target.value, baseRef: '', targetRef: '' }) }, e('option', { value: '' }, '请选择远端'), options(repo._inspection?.remotes, repo.remote)),
              e(Field, { as: 'select', label: '开发基线', value: repo.baseRef, required: true, attempted, onChange: event => update(index, { baseRef: event.target.value }), hint: '从明确选择的分支固定提交 SHA，不列出标签。' }, e('option', { value: '' }, '请选择基线'), options(branchRefs(repo._inspection?.refs, repo.remote), repo.baseRef)),
              e(Field, { as: 'select', label: '交付目标', value: repo.targetRef, required: true, attempted, onChange: event => update(index, { targetRef: event.target.value }), hint: '所选远端分支映射为同名本地目标；不会 checkout、推送或合并。' }, e('option', { value: '' }, '请选择交付目标'), options(targetRefs(repo._inspection?.refs, repo.remote), repo.targetRef.startsWith('refs/heads/') ? repo.targetRef : ''))),
            e('label', { className: 'dd-check' }, e('input', { type: 'checkbox', name: `writable-${index}`, checked: repo.writable, onChange: event => { const writable = event.target.checked; update(index, { writable, ...(!writable ? { _previewEnabled: false, _command: '', _script: '' } : {}) }) } }), '允许任务修改此仓库'),
            e(RepositoryPreview, { repo, index, locked, attempted, update }))),
          previewEnabled && e(Field, { label: '本机预览地址', type: 'url', required: true, value: previewUrl, attempted, onChange: event => {
            const value = event.target.value
            setPreviewUrl(value)
            const address = safePreviewUrl(value)
            if (address) {
              const port = Number(new URL(address).port)
              const selected = repos.find(repo => repo.writable && repo._previewEnabled && Number(repo._port) === port)
              if (selected) previewRepository.current = selected.key
            }
          }, placeholder: 'http://127.0.0.1:5173/', hint: '各仓库的预览服务会一起启动；此处指定默认打开的页面。' }),
          e('details', null, e('summary', null, '高级设置'), e('p', { className: 'dd-hint' }, '资料读取使用 Meegle；工作区与仓库标识已有安全默认，通常无需修改。'), e(Field, { label: '任务工作区', required: true, value: root, attempted, onChange: event => setRoot(event.target.value), hint: '任务在此目录中创建独立 worktree，不切换日常仓库。' }), e(Field, { label: '资料工具 linkedTools', as: 'textarea', value: tools, onChange: event => setTools(event.target.value), spellCheck: false, hint: 'JSON 数组，例如 []。不会自动增加外部工具。' }), e(Field, { label: '执行 profile', value: profile, onChange: event => setProfile(event.target.value), hint: '留空使用本机默认 profile。' }), repos.map((repo, index) => e('div', { key: index }, e(Field, { label: `仓库 ${index + 1} 标识`, required: true, pattern: '[A-Za-z0-9_\\-]{1,64}', maxLength: 64, value: repo.key, attempted, onChange: event => update(index, { key: event.target.value }), hint: '1–64 个字母、数字、下划线或连字符，不支持点。' })))),
          error && e('p', { role: 'alert', className: 'dd-note' }, error),
          e('div', { className: 'dd-form-footer' }, e('p', null, '保存后立即生效，无需重载插件。'), e(Button, { type: 'submit', primary: true, disabled: locked }, busy === 'projects.save' ? '保存中…' : '保存项目', e(Icon, { name: 'check' })))))
    }

    function safePreviewUrl(value) {
      try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && !url.username && !url.password && !url.search && !url.hash ? url.href : null } catch { return null }
    }
    function Confirm({ confirmation, busy, error, close, accept }) {
      const ref = useRef(null)
      const id = useId()
      useEffect(() => {
        const previous = document.activeElement
        ref.current.showModal()
        return () => { ref.current?.close(); if (previous?.isConnected) previous.focus() }
      }, [])
      return e('dialog', { ref, className: 'dd dd-dialog', 'aria-labelledby': id, 'aria-busy': !!busy, onCancel: event => { event.preventDefault(); if (!busy) close() } }, e('h2', { id }, confirmation.title), e('p', null, confirmation.description), error && e('p', { role: 'alert' }, error), e('div', { className: 'dd-actions' }, e(Button, { onClick: close, disabled: !!busy, autoFocus: true }, '取消'), e(Button, { primary: true, disabled: !!busy, onClick: accept }, busy ? '处理中…' : confirmation.label)))
    }
    const statusLabels = { queued: '等待领取', claimed: '准备中', running: '执行中', delivered: '待验收', awaiting_input: '等待补充', needs_review: '需要检查', failed: '执行失败', cancelled: '已结束', completed: '已完成' }
    const diskSize = bytes => Number.isFinite(bytes) ? `${(bytes / 1e9).toLocaleString('zh-CN', { maximumFractionDigits: 1 })} GB` : '待测量'
    const storageStatus = { ok: '容量正常', warning: '容量已达预算的 80%，建议整理', limit: '已达到容量预算，已暂停新任务与预览', low_disk: '磁盘余量低于安全线，已暂停新任务与预览', unavailable: '容量暂时无法确认，已暂停新任务与预览' }
    function StorageUsage({ snapshot, busy, execute, manage }) {
      const storage = snapshot.storage
      if (!storage) return null
      const volume = storage.volumes?.reduce((lowest, item) => !lowest || item.freeBytes - item.reserveBytes < lowest.freeBytes - lowest.reserveBytes ? item : lowest, null)
      return e('section', { className: 'dd-storage', 'aria-label': '工作区容量', 'data-blocked': storage.blocked },
        e('div', { className: 'dd-storage-head' }, e('strong', null, `工作区 ${diskSize(storage.usedBytes)} / ${diskSize(storage.limitBytes)}`), e('div', { className: 'dd-actions' }, e(Button, { small: true, quiet: true, disabled: !!busy, onClick: () => execute('storage.refresh') }, '刷新容量'), manage && e(Button, { small: true, quiet: true, disabled: !!busy, onClick: manage }, '管理空间'))),
        Number.isFinite(storage.usedBytes) && e('meter', { min: 0, max: storage.limitBytes, value: Math.min(storage.usedBytes, storage.limitBytes), low: 0, high: storage.limitBytes * 0.8, optimum: 0, 'aria-label': '工作区预算使用量', 'aria-valuetext': `${diskSize(storage.usedBytes)}，预算 ${diskSize(storage.limitBytes)}` }),
        e('p', { role: storage.blocked || storage.state === 'warning' ? 'status' : undefined }, storageStatus[storage.state] ?? '正在检查容量', volume && ` · 磁盘剩余 ${diskSize(volume.freeBytes)} · 安全余量 ${diskSize(volume.reserveBytes)}`),
        e('p', null, '统计任务目录（含依赖与构建产物）和共享 Git 对象，不含目录外的全局缓存。每 30 秒复查；软预算无法截断已经运行的命令。'))
    }
    function WorkspaceStorage({ snapshot, busy, confirm }) {
      const jobs = (snapshot.workspaceJobs ?? snapshot.jobs ?? []).filter(job => job.workspaceReady || job.workspaceState)
      return e('section', { 'aria-label': '任务工作区管理' }, e('h2', null, '任务工作区'), e('p', { className: 'dd-hint' }, '先在任务中验收归档，再逐项检查释放。不会自动删除；任务分支和提交保留，后续输入可恢复工作区。'),
        jobs.length ? jobs.map(job => {
          const released = job.workspaceState === 'released'
          const partial = job.workspaceState === 'releasing'
          const eligible = (job.status === 'cancelled' || job.archived && ['delivered', 'failed'].includes(job.status)) && !job.reportPending
          const bytes = snapshot.storage?.workspaces?.find(item => item.jobId === job.id)?.bytes
          const preview = snapshot.preview?.jobId === job.id && snapshot.preview?.state !== 'idle'
          return e('section', { className: 'dd-workspace-row', 'aria-label': `工作区 ${job.id}`, key: job.id },
            e('h3', null, job.summary || job.id), e('p', null, `${job.project} · ${job.id} · ${released ? '已释放，分支保留' : partial ? '释放未完成，可重试或恢复' : diskSize(bytes)}`),
            !eligible && e('p', null, '执行中、未归档或结果待回传，工作区受保护。'), preview && e('p', null, '请先停止预览，再释放工作区。'),
            e('div', { className: 'dd-actions' }, !released && e(Button, { small: true, disabled: !!busy || !eligible || preview, onClick: () => confirm({ title: '释放这项任务的工作区？', description: '将删除工作目录及已忽略的 node_modules、dist、build、.next、.cache、.vite、coverage 缓存，保留任务分支和提交。未保存修改、未跟踪文件、其他忽略文件或活动会话会阻止释放；不会推送或合并代码。', label: '确认释放工作区', action: 'dispatch.workspace.release', data: { jobId: job.id, confirmed: true } }) }, partial ? '重试释放' : '释放工作区'),
              (released || partial) && e(Button, { small: true, disabled: !!busy || !eligible || snapshot.storage?.blocked, onClick: () => confirm({ title: '恢复这项任务的工作区？', description: '从保留的任务分支和最终提交恢复代码。依赖和构建缓存需重新生成；继续任务时会创建新会话并保留原会话历史。', label: '确认恢复工作区', action: 'dispatch.workspace.restore', data: { jobId: job.id, confirmed: true } }) }, '恢复工作区')))
        }) : e('p', { className: 'dd-empty' }, '暂无任务工作区。'))
    }
    const phaseLabels = { preparing: '准备工作区', 'preparing-workspace': '准备工作区', workspace: '准备工作区', materials: '读取资料', observing: '观察执行', running: '会话执行中', reported: '回传结果', delivered: '结果已交付', needs_review: '结果待核对' }
    function Job({ job, snapshot, busy, execute, confirm, notify }) {
      const activePreview = snapshot.preview?.jobId === job.id && snapshot.preview.state !== 'idle'
      const executing = ['running', 'claimed', 'queued'].includes(job.status)
      async function startPreview() {
        const current = snapshot.preview
        if (current?.jobId && current.mode && current.mode !== 'human') { notify(messages.preview_agent_busy); return }
        if (current?.jobId && current.jobId !== job.id && current.state !== 'idle') {
          confirm({ title: '切换人工预览？', description: `将停止任务 ${current.jobId} 的人工预览，保留工作区，并启动当前任务的预览。`, label: '确认切换预览', action: 'dispatch.preview.start', data: { jobId: job.id, replaceJobId: current.jobId } })
        } else await execute('dispatch.preview.start', { jobId: job.id })
      }
      const progress = typeof job.progress === 'string' ? job.progress : job.progress?.label ?? job.progress?.text ?? job.progress?.summary
      const warning = typeof job.warning === 'string' ? job.warning : job.warning?.message
      const failure = typeof job.failure === 'string' ? job.failure : job.failure?.message ?? job.failure?.code
      return e('article', { className: 'dd-job', 'aria-label': job.summary || job.id }, e('div', { className: 'dd-job-top' }, e('div', null, e('div', { className: 'dd-job-meta' }, `${job.project} / 第 ${job.round} 轮 · ${job.id}`), e('div', { className: 'dd-job-title' }, job.summary || '任务详情待同步')), e('span', { className: `dd-status${job.status === 'delivered' && !job.archived ? ' filled' : ''}` }, `${statusLabels[job.status] ?? '状态待核对'}${job.archived ? ' · 已归档' : ''}`)),
        e('p', { className: 'dd-job-progress' }, job.workspaceState ? job.workspaceState === 'released' ? '工作区已释放，任务分支保留。可在项目与设备中恢复。' : '工作区释放未完成，请在项目与设备中检查或恢复。' : progress || phaseLabels[job.phase] || (job.workspaceReady ? '工作区已保留，可随时检查。' : '工作区尚未准备完成。')),
        (warning || failure || job.reportPending) && e('div', { className: 'dd-note' }, warning && e('p', null, warning), failure && e('p', null, failure), job.reportPending && e('p', null, '结果待回传，请保留本机记录。')),
        e('div', { className: 'dd-actions' }, job.sessionId && e(Button, { small: true, disabled: !!busy, onClick: async () => { const result = await execute('session', { sessionId: job.sessionId }); if (!result) return; if (!result.exists) { notify('会话暂时无法定位，请检查本机记录后重试。'); return } try { const service = workspace(); if (!service?.openSession) throw new Error(); await service.openSession(job.sessionId) } catch { notify('会话导航尚未就绪，请稍后重试。') } } }, '打开会话'),
          e(Button, { small: true, disabled: !!busy || !job.workspaceReady, onClick: () => execute('dispatch.workspace.open', { jobId: job.id }) }, e(Icon, { name: 'folder' }), '打开工作区'),
          snapshot.configuration.projects.find(project => project.key === job.project)?.preview && !['cancelled', 'completed'].includes(job.status) && e(Button, { small: true, disabled: !!busy || !job.workspaceReady || (!activePreview && executing) || (activePreview && snapshot.preview.mode !== 'human'), onClick: () => activePreview ? execute('dispatch.preview.stop', { jobId: job.id }) : startPreview() }, activePreview ? '停止预览' : '启动预览'),
          job.status === 'needs_review' && e(Button, { small: true, quiet: true, disabled: !!busy, onClick: () => confirm({ title: '结束并移除这项任务？', description: '请先确认会话、队列与待批准操作已停止。确认后结束本机任务并从列表移除，保留工作区和代码；服务端会再次检查活动状态。', label: '确认结束并移除', action: 'dispatch.dismiss', data: { jobId: job.id, confirmed: true } }) }, '结束并移除'),
          !job.archived && ['delivered', 'failed'].includes(job.status) && e(Button, { small: true, quiet: true, disabled: !!busy || job.reportPending, onClick: () => confirm({ title: job.status === 'delivered' ? '验收并归档这项结果？' : '归档这项失败结果？', description: '请先确认会话已闲置、结果已回传。归档只收起本机任务，保留原状态、基线、会话和工作区，不合并、不推送。后续飞书新一轮输入会重新显示该任务。', label: '确认本机归档', action: 'dispatch.archive', data: { jobId: job.id, confirmed: true } }) }, job.status === 'delivered' ? '验收并归档' : '归档结果')),
        executing && snapshot.configuration.projects.find(project => project.key === job.project)?.preview && e('p', { className: 'dd-hint', style: { marginTop: 9 } }, '执行完成后可启动人工预览验收。'))
    }
    function Home({ snapshot, busy, execute, confirm, notify, settings }) {
      const groups = [[], [], [], []]
      for (const job of snapshot.jobs ?? []) {
        if (job.archived || ['cancelled', 'completed'].includes(job.status)) groups[3].push(job)
        else if (job.reportPending || job.warning || job.failure || ['needs_review', 'awaiting_input', 'failed'].includes(job.status)) groups[2].push(job)
        else if (job.status === 'delivered') groups[1].push(job)
        else groups[0].push(job)
      }
      const previewLink = safePreviewUrl(snapshot.preview?.url)
      const online = snapshot.connection.state === 'online'
      return e('div', null, e('div', { className: 'dd-hero' }, e(Heading, { eyebrow: 'DSH COURIER / YOUR DEVICE AT WORK', title: snapshot.enabled ? '事情在推进，你随时回来。' : '暂歇接单，手上的事继续。' }, snapshot.enabled ? `最多同时处理 ${snapshot.configuration.maxConcurrentJobs ?? 1} 项任务。完成的工作留在这里，等你验收。` : '暂停只停止领取新任务，进行中的任务与结果仍持续观察。'), e('div', { className: 'dd-stamp' }, '本机设备', e('strong', null, snapshot.device.displayName), online ? '设备已连接 · 私有执行' : '连接暂时中断 · 保留本机记录')),
        e(StorageUsage, { snapshot, busy, execute, manage: settings }),
        snapshot.preview?.jobId && snapshot.preview.state !== 'idle' && e('div', { className: 'dd-preview-strip' }, e('span', null, snapshot.preview.mode === 'human' ? '人工预览' : 'Agent 验证', ` · ${snapshot.preview.jobId} · 第 ${snapshot.preview.round ?? 1} 轮`), previewLink && snapshot.preview.state === 'ready' ? e('a', { href: previewLink, target: '_blank', rel: 'noopener noreferrer' }, '打开本机预览 ↗') : e('span', null, '预览准备中')),
        e('div', { className: 'dd-home-grid' }, e('div', null, e('div', { className: 'dd-groups' }, ['正在处理', '等我验收', '需要我处理'].map((title, index) => e('section', { key: title, 'aria-label': title }, e('div', { className: 'dd-group-head' }, e('h2', null, title), e('span', null, String(groups[index].length).padStart(2, '0'))), groups[index].length ? groups[index].map(job => e(Job, { key: job.id, job, snapshot, busy, execute, confirm, notify })) : e('p', { className: 'dd-empty' }, ['暂时没有进行中的任务。下一单到来时会出现在这里。', '还没有待验收的交付，完成后会为你留在这里。', '当前没有需要你介入的事项。'][index])))),
          e('details', { className: 'dd-history' }, e('summary', null, `历史记录 · ${groups[3].length}`), groups[3].length ? groups[3].map(job => e(Job, { key: job.id, job, snapshot, busy, execute, confirm, notify })) : e('p', { className: 'dd-empty' }, '暂无历史记录。'))),
          e('aside', { className: 'dd-aside', 'aria-label': '设备与项目概览' }, e('div', { className: 'dd-device-icon' }, e(Icon, { name: 'monitor' })), e('h2', null, '在这台设备上'), e('p', null, '每项任务都有独立会话、分支和工作区。验收前保留现场。'), e('div', { className: 'dd-divider' }), e('h2', null, '已接入项目'), snapshot.configuration.projects.map(project => e('p', { key: project.key }, e('strong', null, project.key), e('br'), `${project.repositories.length} 个本地仓库`)), e(Button, { small: true, quiet: true, onClick: settings }, '管理项目 →'), e('div', { className: 'dd-divider' }), e('p', null, '开发并发与固定端口预览分别管理。每次仅启动一套预览。'))))
    }
    function Settings({ snapshot, busy, execute, edit, confirm, connect, back }) {
      const [root, setRoot] = useState(snapshot.configuration.workspaceRoot ?? '')
      const [maximum, setMaximum] = useState(snapshot.configuration.maxConcurrentJobs ?? 1)
      const [limit, setLimit] = useState(snapshot.configuration.storageLimitGb ?? 50)
      const [attempted, setAttempted] = useState(false)
      return e('div', { className: 'dd-settings' }, e(Button, { quiet: true, className: 'dd-back', onClick: back }, e(Icon, { name: 'back' }), '返回任务'), e(Heading, { eyebrow: 'DEVICE / PROJECTS', title: '项目与设备' }, '接入范围由管理员授权；仓库、分支和并发由这台设备决定。'),
        e(StorageUsage, { snapshot, busy, execute }),
        e('div', { className: 'dd-paper clean' }, e('div', { className: 'dd-section-head' }, e('div', null, e('h2', null, snapshot.device.displayName), e('p', { className: 'dd-hint' }, '私有凭据已保存 · 不向界面返回')), e(Button, { small: true, onClick: connect, disabled: !!busy || snapshot.enabled }, '更新设备连接')), e('p', { className: 'dd-hint' }, '先暂停接单并确认会话已闲置，再更新原设备凭据。项目与历史会保留；不能用此入口切换到另一设备或服务。'),
          e(MigrationNotice, { snapshot, busy, confirm })),
        e('div', { className: 'dd-section-head', style: { marginTop: 28 } }, e('h2', null, '已接入项目'), e(Button, { small: true, onClick: () => edit(null), disabled: !!busy }, e(Icon, { name: 'plus' }), '接入项目')),
        snapshot.configuration.projects.map(project => {
          const active = (snapshot.jobs ?? []).some(job => job.project === project.key && !['delivered', 'failed', 'cancelled', 'completed'].includes(job.status))
          return e('div', { className: 'dd-project', key: project.key }, e('div', null, e('strong', null, project.key), e('p', null, `${project.repositories.length} 个仓库 · ${project.preview ? '固定端口预览' : '未启用预览'}`), active && e('p', null, '尚有未结束任务，完成或明确结束后才能移除项目。')), e('div', { className: 'dd-actions' }, e(Button, { small: true, disabled: !!busy, onClick: () => edit(project) }, '编辑项目'), e(Button, { small: true, quiet: true, disabled: !!busy || active, onClick: () => confirm({ title: `移除项目 ${project.key}？`, description: '移除后停止接收该项目的新任务，已有记录与工作区保留。', label: '确认移除项目', action: 'projects.save', data: { configuration: { ...snapshot.configuration, projects: snapshot.configuration.projects.filter(existing => existing.key !== project.key) } } }) }, '移除项目')))
        }),
        e('form', { className: 'dd-paper clean', 'aria-label': '执行设置', noValidate: true, 'aria-busy': !!busy, onSubmit: async event => { if (validSubmit(event, setAttempted)) await execute('projects.save', { configuration: { ...snapshot.configuration, workspaceRoot: root, maxConcurrentJobs: Number(maximum), storageLimitGb: Number(limit) } }) } }, e('h2', null, '执行设置'), e(Field, { label: '任务工作区', required: true, value: root, attempted, onChange: event => setRoot(event.target.value), hint: '任务独立 worktree 的存放目录。' }), e(Field, { label: '工作区总预算（GB）', name: 'storageLimitGb', type: 'number', min: 1, max: 10000, step: 1, required: true, value: limit, attempted, onChange: event => setLimit(event.target.value), hint: '默认 50 GB，达到 80% 提醒。另保留至少 10 GB 且不少于磁盘 10% 的余量；空间恢复后自动允许接单。' }), e(Field, { as: 'select', label: '同时处理任务数', value: maximum, onChange: event => setMaximum(event.target.value), hint: '1–4 项；已执行任务不会因调低上限而中断。' }, [1, 2, 3, 4].map(value => e('option', { key: value, value }, `${value} 项任务`))), e(Button, { primary: true, type: 'submit', disabled: !!busy }, busy === 'projects.save' ? '保存中…' : '保存执行设置')),
        e('div', { className: 'dd-divider' }), e(WorkspaceStorage, { snapshot, busy, confirm }))
    }
    function App() {
      const [snapshot, setSnapshot] = useState(null)
      const [view, setView] = useState(null)
      const [project, setProject] = useState(null)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [confirmation, setConfirmation] = useState(null)
      const alive = useRef(true)
      const pending = useRef(false)
      const sequence = useRef(0)
      const refresh = useCallback(async () => {
        const ticket = ++sequence.current
        const next = await api('snapshot')
        if (!alive.current || ticket !== sequence.current) return next
        setSnapshot(next)
        setView(current => current ?? (!next.device.credentialReady ? 'connect' : next.configuration.projects.length ? 'home' : 'editor'))
        return next
      }, [])
      useEffect(() => {
        alive.current = true
        let stopped = false
        let timer
        async function poll() {
          try { await refresh() } catch (failure) { if (!stopped) setError(failure.message) }
          if (!stopped) timer = setTimeout(poll, 2500)
        }
        poll()
        return () => { alive.current = false; stopped = true; clearTimeout(timer) }
      }, [refresh])
      async function execute(action, data = {}) {
        if (pending.current) return null
        pending.current = true; setBusy(action); setError(''); setNotice('')
        try {
          const result = await api(action, data)
          await refresh()
          if (action === 'projects.save') setNotice('配置已保存，立即生效。')
          return result
        } catch (failure) { setError(failure.message); return null }
        finally { pending.current = false; if (alive.current) setBusy('') }
      }
      function changeView(next) { setError(''); setNotice(''); setView(next) }
      function edit(next) { setProject(next); changeView('editor') }
      function confirm(next) { setError(''); setConfirmation(next) }
      const connected = snapshot?.device.credentialReady
      const online = snapshot?.connection.state === 'online'
      let content = e('div', { className: 'dd-skeleton', role: 'status' }, '正在读取 dsh外卖员…')
      if (snapshot) {
        if (view === 'connect') content = e(Connection, { busy, execute, connected, onBack: () => changeView('settings'), onSaved: () => changeView(snapshot.configuration.projects.length ? 'home' : 'editor') })
        else if (view === 'editor') content = e(Editor, { key: project?.key ?? 'new', snapshot, project, busy, execute, confirm, onCancel: () => changeView(snapshot.configuration.projects.length ? 'settings' : 'connect'), onSaved: () => { setProject(null); changeView(snapshot.enabled ? 'home' : 'ready') } })
        else if (view === 'settings') content = e(Settings, { snapshot, busy, execute, edit, confirm, connect: () => changeView('connect'), back: () => changeView('home') })
        else if (view === 'ready') content = e('div', { className: 'dd-ready' }, e(Steps, { step: 2 }), e(Heading, { eyebrow: '03 / READY WHEN YOU ARE', title: '准备好了，开始接单。' }, '上线后领取获准项目的任务。随时暂停新单，已有任务会继续观察。'), e('div', { className: 'dd-paper clean' }, e('div', { className: 'dd-ready-row' }, e('span', null, '设备'), e('strong', null, snapshot.device.displayName)), e('div', { className: 'dd-ready-row' }, e('span', null, '项目'), e('strong', null, snapshot.configuration.projects.map(project => project.key).join('、'))), e('div', { className: 'dd-ready-row' }, e('span', null, '并发'), e('strong', null, `${snapshot.configuration.maxConcurrentJobs ?? 1} 项任务`)), e('div', { className: 'dd-form-footer' }, e(Button, { quiet: true, onClick: () => changeView('settings'), disabled: !!busy }, '调整项目与并发'), e(Button, { primary: true, disabled: !!busy || !snapshot.configuration.projects.length, onClick: async () => { if (await execute('worker.set', { enabled: true })) changeView('home') } }, busy ? '上线中…' : '开始接单', e(Icon, { name: 'arrow' })))) )
        else content = e(Home, { snapshot, busy, execute, confirm, notify: setError, settings: () => changeView('settings') })
      }
      const workerState = snapshot?.worker?.state
      const guidance = {
        migration_required: '发现同一设备的旧 Baton 任务。请先停止旧 Worker，并在新建项目前导入旧数据；已有新配置时先保留记录并核对迁移，避免重复执行。',
        lock_busy: '另一接单器仍占用这台设备，或退出状态需要核对。请先停止旧接单器并检查活动会话，不要直接删除锁文件；处理后重试。',
        configuration_error: '本机配置或任务记录无法读取。请核对私有 projects.json、jobs.json 的格式与权限，保留原记录后重试。',
      }[workerState]
      return e('div', { className: 'dd' }, e('header', { className: 'dd-top' }, e('div', { className: 'dd-brand' }, e(CourierIcon), 'dsh外卖员', e('small', null, 'DSH COURIER')), e('div', { className: 'dd-actions' }, e('span', { className: 'dd-connection', 'data-online': online }, e('i', { className: `dd-dot${snapshot?.connection.state === 'connecting' ? ' dd-pulse' : ''}` }), online ? '已连接' : connected ? '连接中断' : '等待连接'), connected && e(Button, { small: true, disabled: !!busy || (!snapshot.enabled && !snapshot.configuration.projects.length), onClick: () => execute('worker.set', { enabled: !snapshot.enabled }) }, snapshot.enabled ? '暂停接单' : '恢复接单'), connected && e(Button, { small: true, disabled: !!busy, onClick: () => changeView('settings') }, '项目与设备'))),
        guidance && e('div', { className: 'dd-banner', role: 'status' }, e('span', null, guidance), workerState === 'lock_busy' ? e(Button, { small: true, disabled: !!busy, onClick: () => execute('worker.set', { enabled: true }) }, '核对后重试接单') : e(Button, { small: true, disabled: !!busy, onClick: () => changeView('settings') }, workerState === 'migration_required' ? '检查旧数据' : '检查项目配置')),
        error && e('div', { className: 'dd-banner', role: 'alert' }, e('span', null, error), e(Button, { small: true, disabled: !!busy, onClick: async () => { try { await refresh(); setError('') } catch (failure) { setError(failure.message) } } }, '刷新状态')),
        notice && e('div', { className: 'dd-banner', role: 'status' }, e('span', null, notice)), e('main', { className: 'dd-body' }, content),
        confirmation && e(Confirm, { confirmation, busy, error, close: () => { setConfirmation(null); setError('') }, accept: async () => { if (await execute(confirmation.action, confirmation.data)) { setConfirmation(null); if (confirmation.action === 'migration.import') { setProject(null); changeView('home') } } } }))
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        workspace = () => ctx.get?.('uiWorkspace')
        ctx.effect(() => { const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style); return () => style.remove() }, 'dispatch: panel styles')
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'dispatch', order: 16, label: 'dsh外卖员' }, SidebarIcon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'dispatch' }, App))
      },
    }
  },
})
