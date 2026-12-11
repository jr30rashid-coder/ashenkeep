import './polyfills.js'
import './style.css'
import { t, getLang, setLang, STR } from './i18n.js'
import { studyTarget } from './study.js'
import { buildOffline, buildWithAI, testConnection } from './builder.js'
import { checkBuild } from './checker.js'
import { getSettings, saveSettings, PROVIDERS, listProjects, saveProject, getProject, deleteProject, uid, trimAnalysis } from './storage.js'
import { isNative, saveFile, shareText, copyText, onNativeBack } from './platform.js'
import JSZip from 'jszip'
import { readArchive, analyseArchive, ImportError } from './import.js'
import { buildPwaBundle, buildAndroidProject, buildSignedApk, zipBlob, projectFileName, singleFileHtml } from './exporters.js'
import { loadOrCreateKey } from './apksign.js'
import { ShellMissing } from './shell.js'

const app = document.getElementById('app')

const state = {
  page: 'make',
  makeType: 'website',
  makeMode: getSettings().deepDefault ? 'deep' : 'clean',
  current: null,
  imported: null,
  tab: 'preview',
  busy: false,
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const fmtSize = (bytes) => bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB'
const errorText = (code) => {
  const map = {
    NO_FILE: 'errNoFile', NOT_ZIP: 'errNotZip', BAD_ZIP: 'errBadZip', EMPTY: 'errEmpty',
    TOO_LARGE: 'errTooLarge', TOO_BIG_INFLATED: 'errTooBigInflated', NO_HTML: 'errNoHtml',
  }
  return t(map[code] || 'errBadZip')
}

/* ------------------------------------------------------------------ */
/* Shell helpers                                                       */
/* ------------------------------------------------------------------ */

function toast(msg, kind = '') {
  document.querySelectorAll('.toast').forEach((e) => e.remove())
  const d = document.createElement('div')
  d.className = 'toast' + (kind ? ' ' + kind : '')
  d.textContent = msg
  document.body.appendChild(d)
  setTimeout(() => d.classList.add('out'), 2300)
  setTimeout(() => d.remove(), 2800)
}

function closeModal() {
  document.querySelectorAll('.overlay').forEach((el) => el.remove())
  document.body.classList.remove('modal-open')
}

function openModal(inner, { dismissible = true, className = '' } = {}) {
  closeModal()
  const ov = document.createElement('div')
  ov.className = 'overlay ' + className
  ov.innerHTML = `<div class="sheet">${inner}</div>`
  document.body.appendChild(ov)
  document.body.classList.add('modal-open')
  ov.addEventListener('click', (e) => { if (dismissible && e.target === ov) closeModal() })
  ov.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeModal))
  return ov
}

function askConfirm(message, title) {
  return new Promise((resolve) => {
    const ov = openModal(`
      <h3 class="sheet-title">${esc(title || t('confirmDeleteTitle'))}</h3>
      <p class="muted" style="margin-top:0">${esc(message)}</p>
      <div class="btn-row">
        <button class="btn danger" id="ok">${esc(t('delete'))}</button>
        <button class="btn ghost" data-close>${esc(t('cancel'))}</button>
      </div>`)
    ov.querySelector('#ok').onclick = () => { closeModal(); resolve(true) }
    const obs = new MutationObserver(() => {
      if (!document.body.contains(ov)) { obs.disconnect(); resolve(false) }
    })
    obs.observe(document.body, { childList: true })
  })
}

function openFullscreen(html, title) {
  const ov = openModal(`
    <div class="sheet-head">
      <b>${esc(title || t('preview'))}</b>
      <button class="icon-btn" data-close aria-label="${esc(t('close'))}">✕</button>
    </div>
    <iframe class="preview-frame full" title="${esc(t('preview'))}" sandbox="allow-scripts allow-modals allow-forms"></iframe>`,
  { dismissible: false, className: 'fullscreen' })
  ov.querySelector('iframe').srcdoc = html
}

function dismissTopModal() {
  if (document.querySelector('.overlay')) { closeModal(); return true }
  return false
}

function applyDir() {
  const l = getLang()
  document.documentElement.lang = l
  document.documentElement.dir = STR[l].dir
  document.title = 'Craft Anything — ' + (l === 'ar' ? 'أندرويد' : 'Android')
}

const projectIcon = (type) => ({ website: '🌐', app: '📱', game: '🎮', file: '📄', import: '📦' }[type] || '✨')

/* ------------------------------------------------------------------ */
/* Shell render                                                        */
/* ------------------------------------------------------------------ */

function render() {
  applyDir()
  const L = getLang()
  const pages = [
    ['make', '🏠', t('make')],
    ['import', '📦', t('imp')],
    ['projects', '📁', t('projects')],
    ['tools', '🛠️', t('tools')],
    ['settings', '⚙️', t('settings')],
  ]
  app.innerHTML = `
    <header class="topbar">
      <div class="logo">C</div>
      <div class="titles"><h1>${esc(t('appTitle'))}</h1><div class="sub">${esc(t('appSub'))}</div></div>
      <div class="spacer"></div>
      <span class="pill ${state.makeMode === 'deep' ? 'on' : ''}" title="${esc(t('modeHintLabel'))}">
        ${state.makeMode === 'deep' ? '🔍 Deep' : '🧹 Clean'}
      </span>
      <button class="icon-btn" id="langBtn" title="Language" aria-label="Language">${L === 'ar' ? 'EN' : 'ع'}</button>
    </header>
    <main class="wrap" id="main"></main>
    <nav class="nav">
      ${pages.map(([k, ic, lb]) => `
        <button data-p="${k}" class="${state.page === k ? 'sel' : ''}" aria-current="${state.page === k ? 'page' : 'false'}">
          <span class="ic">${ic}</span><span class="lb">${esc(lb)}</span>
        </button>`).join('')}
    </nav>`

  app.querySelectorAll('.nav button').forEach((b) => (b.onclick = () => { state.page = b.dataset.p; render() }))
  document.getElementById('langBtn').onclick = () => { setLang(L === 'ar' ? 'en' : 'ar'); render() }

  const m = document.getElementById('main')
  const view = { make: renderMake, import: renderImport, projects: renderProjects, tools: renderTools, settings: renderSettings }[state.page]
  view(m)
}

/* ------------------------------------------------------------------ */
/* Make                                                                */
/* ------------------------------------------------------------------ */

const TYPE_META = {
  website: { ic: '🌐', key: 'website' },
  app: { ic: '📱', key: 'app' },
  game: { ic: '🎮', key: 'game' },
  file: { ic: '📄', key: 'file' },
}

function renderMake(m) {
  const typePh = { website: t('targetPhWebsite'), app: t('targetPhApp'), game: t('targetPhGame'), file: t('targetPhFile') }
  const recent = listProjects().slice(0, 4)

  m.innerHTML = `
    <section class="hero">
      <div class="hero-badge">✨ ${esc(t('appTitle'))} · Android</div>
      <h2>${esc(t('tagline'))}</h2>
      <div class="hero-actions">
        <button class="chip" data-example="لعبة ثعبان كلاسيكية">🎮 ${esc(t('game'))}</button>
        <button class="chip" data-example="تطبيق مهام بسيط">📝 ${esc(t('app'))}</button>
        <button class="chip" data-example="https://example.com">🌐 ${esc(t('website'))}</button>
      </div>
    </section>

    ${recent.length ? `
    <section class="rail-block">
      <div class="section-head"><h3>${esc(t('recent'))}</h3><button class="link" data-goto="projects">${esc(t('viewAll'))} ←</button></div>
      <div class="rail">
        ${recent.map((p) => `
          <button class="mini-card" data-open="${p.id}">
            <span class="mini-ic">${projectIcon(p.type)}</span>
            <b>${esc(p.title.slice(0, 26))}</b>
            <span class="mini-meta">${p.similarity != null ? p.similarity + '%' : '—'}</span>
          </button>`).join('')}
      </div>
    </section>` : ''}

    <section class="card">
      <h3 class="card-title">${esc(t('whatType'))}</h3>
      <p class="hint" style="margin-top:-4px">${esc(t('typeHint'))}</p>
      <div class="types">
        ${Object.entries(TYPE_META).map(([k, v]) => `
          <button class="type-btn ${state.makeType === k ? 'sel' : ''}" data-type="${k}" aria-pressed="${state.makeType === k}">
            <span class="ic">${v.ic}</span><span class="lb">${esc(t(v.key))}</span>
          </button>`).join('')}
      </div>

      <label for="target">${esc(t('target'))}</label>
      <div class="input-wrap">
        <input type="text" id="target" placeholder="${esc(typePh[state.makeType])}" dir="auto" autocomplete="off">
        <button class="input-btn" id="pasteBtn" title="${esc(t('targetHint'))}">📋</button>
      </div>
      <div class="hint">${esc(t('targetHint'))}</div>

      <label>${esc(t('mode'))}</label>
      <div class="seg">
        <button id="modeClean" class="${state.makeMode === 'clean' ? 'sel' : ''}">🧹 ${esc(t('clean'))}</button>
        <button id="modeDeep" class="${state.makeMode === 'deep' ? 'sel' : ''}">🔍 ${esc(t('deep'))}</button>
      </div>
      <div class="hint" id="modeHint">${esc(state.makeMode === 'deep' ? t('deepDesc') : t('cleanDesc'))}</div>

      <label for="prompt">${esc(t('prompt'))}</label>
      <textarea id="prompt" placeholder="${esc(t('promptPh'))}" dir="auto"></textarea>

      <button class="btn primary xl mt" id="startBtn">▶ ${esc(t('start'))}</button>
      <div class="hint center">${esc(t('startHint'))}</div>
    </section>

    <section class="card subtle">
      <div class="row">
        <span class="badge-ic">📦</span>
        <div class="grow">
          <b>${esc(t('imp'))}</b>
          <div class="small">${esc(t('importDesc'))}</div>
        </div>
        <button class="btn sm" data-goto="import">${esc(t('pickZip'))}</button>
      </div>
    </section>

    <section class="card">
      <h3 class="card-title">${esc(t('howItWorks'))}</h3>
      <ol class="how">
        <li><b>${esc(t('stepStudy'))}</b><span>${esc(t('evidence'))}</span></li>
        <li><b>${esc(t('stepBuild'))}</b><span>${esc(t('stepBuild'))} ${esc(t('builtIn'))}</span></li>
        <li><b>${esc(t('stepCheck'))}</b><span>${esc(t('similarity'))}</span></li>
        <li><b>${esc(t('stepReady'))}</b><span>${esc(t('export'))}</span></li>
      </ol>
      <p class="small">${esc(t('responsible'))}</p>
    </section>

    <div id="flow"></div>`

  m.querySelectorAll('.type-btn').forEach((b) => (b.onclick = () => { state.makeType = b.dataset.type; render() }))
  document.getElementById('modeClean').onclick = () => { state.makeMode = 'clean'; render() }
  document.getElementById('modeDeep').onclick = () => { state.makeMode = 'deep'; render() }
  document.getElementById('startBtn').onclick = runFlow
  m.querySelectorAll('[data-goto]').forEach((b) => (b.onclick = () => { state.page = b.dataset.goto; render() }))
  m.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => openProject(b.dataset.open)))
  m.querySelectorAll('[data-example]').forEach((b) => (b.onclick = async () => {
    document.getElementById('target').value = b.dataset.example
    if (!document.getElementById('prompt').value) document.getElementById('prompt').value = b.dataset.example
  }))
  document.getElementById('pasteBtn').onclick = async () => {
    try {
      const txt = await navigator.clipboard.readText()
      if (txt) document.getElementById('target').value = txt.trim()
    } catch { toast(t('shareFailed')) }
  }

  if (state.current) {
    document.getElementById('flow').innerHTML = `<section class="card"><div id="result"></div></section>`
    renderReady(document.getElementById('result'), state.current)
  }
}

/* ------------------------------------------------------------------ */
/* Flow: study → build → check → ready                                 */
/* ------------------------------------------------------------------ */

async function runFlow() {
  const target = document.getElementById('target').value.trim()
  const prompt = document.getElementById('prompt').value.trim()
  if (!target) return toast(t('needTarget'), 'warn')
  if (!prompt) return toast(t('needPrompt'), 'warn')
  if (state.busy) return

  const btn = document.getElementById('startBtn')
  state.busy = true
  btn.disabled = true
  btn.innerHTML = `<span class="spinner"></span> ${esc(t('building'))}`

  const flow = document.getElementById('flow')
  flow.innerHTML = `
    <section class="card">
      <ol class="steps" id="steps">
        ${[t('stepStudy'), t('stepBuild'), t('stepCheck'), t('stepReady')].map((s, i) => `
          <li class="step" id="st${i + 1}"><span class="dot">${i + 1}</span><span class="lb">${esc(s)}</span></li>`).join('')}
      </ol>
      <div class="progress"><div id="bar"></div></div>
      <h3 id="phaseTitle" class="phase">${esc(t('studying'))}</h3>
      <div id="result"></div>
      <details class="logbox" open>
        <summary>${esc(t('log'))}</summary>
        <div class="console" id="console"></div>
      </details>
    </section>`
  try { flow.scrollIntoView({ behavior: 'smooth', block: 'start' }) } catch { /* jsdom */ }

  const con = document.getElementById('console')
  const log = (msg, cls = '') => {
    const d = document.createElement('div')
    if (cls) d.className = cls
    d.textContent = msg
    con.appendChild(d)
    con.scrollTop = con.scrollHeight
  }
  const setStep = (n, pct, title) => {
    for (let i = 1; i <= 4; i++) {
      const el = document.getElementById('st' + i)
      el.classList.toggle('active', i === n)
      el.classList.toggle('done', i < n)
    }
    document.getElementById('bar').style.width = pct + '%'
    if (title) document.getElementById('phaseTitle').textContent = title
  }

  const project = {
    id: uid(), title: prompt.slice(0, 60), type: state.makeType, mode: state.makeMode,
    target, prompt, status: 'study', createdAt: Date.now(), history: [],
  }
  const pushHist = (s) => { project.history.push({ at: Date.now(), s }); saveProject(project) }

  try {
    setStep(1, 15, t('studying')); pushHist('study-start')
    log('▶ Study — ' + target, 'dim')
    const analysis = await studyTarget(target, state.makeType, state.makeMode, log)
    log(analysis.live ? '✓ ' + t('liveFetch') : '⚠ ' + t('demoMode'), analysis.live ? 'ok' : 'warn')
    renderEvidence(document.getElementById('result'), analysis)

    setStep(2, 45, t('building')); project.status = 'building'; pushHist('build-start')
    log('▶ Build', 'dim')
    let build = null
    try {
      build = await buildWithAI(analysis, state.makeType, prompt, log)
    } catch (e) {
      log('✗ ' + e.message, 'err')
      log('⚠ ' + t('aiFailed'), 'warn')
    }
    if (!build) { log(t('offlineBuilding'), 'dim'); build = buildOffline(analysis, state.makeType, prompt, log) }

    setStep(3, 75, t('checking')); pushHist('check-start')
    log('▶ Check', 'dim')
    const check = checkBuild(analysis, build, log, state.makeType)

    setStep(4, 100, t('stepReady') + ' ✓')
    project.status = 'ready'
    project.similarity = check.similarity
    pushHist('ready')
    project.build = build
    project.check = { similarity: check.similarity, checks: check.checks, diffs: check.diffs }
    project.analysis = trimAnalysis(analysis)
    project.engine = build.engine

    state.current = { project, analysis, build, check }
    saveProject(project)
    renderReady(document.getElementById('result'), state.current)
  } catch (e) {
    log('✗ ' + e.message, 'err')
    toast(e.message, 'err')
  } finally {
    state.busy = false
    btn.disabled = false
    btn.innerHTML = `▶ ${esc(t('start'))}`
  }
}

/* ------------------------------------------------------------------ */
/* Evidence + result                                                   */
/* ------------------------------------------------------------------ */

function renderEvidence(host, a) {
  const confLb = (c) => t(c === 'high' ? 'high' : c === 'mid' ? 'mid' : 'low')
  host.innerHTML = `
    <div class="evidence">
      <div class="section-head">
        <h3>${esc(t('evidence'))}</h3>
        <span class="chip ${a.live ? 'ok' : 'warn'}">${a.live ? '🌐 ' + esc(t('liveFetch')) : '⚠ ' + esc(t('demoMode'))}</span>
      </div>
      <dl class="kv">
        <dt>${esc(t('title'))}</dt><dd>${esc(a.title || '—')}</dd>
        <dt>${esc(t('coverage'))}</dt><dd><span class="meter"><i style="width:${Math.min(100, a.coverage || 0)}%"></i></span> ${a.coverage || 0}%</dd>
      </dl>
      <div class="chips">${(a.colors || []).slice(0, 10).map((c) => `<span class="chip"><span class="dot" style="background:${esc(c)}"></span>${esc(c)}</span>`).join('')}</div>
      ${(a.headings || []).length ? `<div class="ev-list">${a.headings.slice(0, 4).map((h) => `<div class="ev">• ${esc(h)}</div>`).join('')}</div>` : ''}
      <details class="ledger">
        <summary>${esc(t('evidence'))} · ${(a.evidence || []).length}</summary>
        ${(a.evidence || []).map((e) => `<div class="ev"><b>${esc(e.k)}</b> — ${esc(e.v)} <span class="conf ${e.conf}">${esc(confLb(e.conf))}</span></div>`).join('')}
      </details>
    </div>`
}

function scoreLabel(n) { return n >= 80 ? t('scoreGood') : n >= 50 ? t('scoreMid') : t('scoreLow') }

function renderReady(host, cur) {
  const { project, build } = cur
  const check = cur.check || { similarity: 0, checks: [], diffs: [] }
  const html = build?.files?.['index.html'] || ''
  const sim = check.similarity || 0

  host.innerHTML = `
    <div class="result">
      <div class="result-head">
        <div class="ring score-ring" style="--p:${sim}"><span>${sim}%</span></div>
        <div class="grow">
          <div class="result-title">${projectIcon(project.type)} ${esc(project.title || '')}</div>
          <div class="small">${esc(scoreLabel(sim))}</div>
          <div class="chips mt-sm">
            <span class="chip">${esc(project.type)}</span>
            <span class="chip">${esc(build?.engine || 'offline')}</span>
            <span class="chip ok">${esc(t('stepReady'))}</span>
          </div>
        </div>
      </div>

      <div class="tabs" role="tablist">
        <button class="tab ${state.tab === 'preview' ? 'sel' : ''}" data-tab="preview" id="rPreview">👁 ${esc(t('previewTab'))}</button>
        <button class="tab ${state.tab === 'code' ? 'sel' : ''}" data-tab="code" id="rCode">&lt;/&gt; ${esc(t('code'))}</button>
        <button class="tab ${state.tab === 'report' ? 'sel' : ''}" data-tab="report">📊 ${esc(t('report'))}</button>
      </div>

      <div id="pane">
        ${state.tab === 'preview' ? `<iframe class="preview-frame" id="frame" title="${esc(t('preview'))}" sandbox="allow-scripts allow-modals allow-forms"></iframe>` : ''}
        ${state.tab === 'code' ? `<pre class="code"><code>${esc(html)}</code></pre>` : ''}
        ${state.tab === 'report' ? `
          <div class="checks">
            ${(check.checks || []).filter((c) => c.name !== 'text' || project.type === 'website').map((c) => `
              <div class="check-item ${c.ok ? 'ok' : 'warn'}"><span>${c.ok ? '✅' : '⚠️'}</span><div><b>${esc(c.name)}</b><div class="small">${esc(c.detail)}</div></div></div>`).join('') || `<p class="muted">${esc(t('noChanges'))}</p>`}
          </div>` : ''}
      </div>

      <div class="btn-row mt">
        <button class="btn primary" id="rExport">⬇ ${esc(t('export'))}</button>
        <button class="btn" id="rFull">⛶ ${esc(t('fullscreen'))}</button>
      </div>
      <div class="row wrap mt-sm">
        <button class="btn sm" id="rCopy">📋 ${esc(t('copyCode'))}</button>
        <button class="btn sm" id="rShare">🔗 ${esc(t('share'))}</button>
        <button class="btn sm ghost" id="rNew">＋ ${esc(t('newProject'))}</button>
      </div>

      <div class="refine">
        <input type="text" id="refineIn" placeholder="${esc(t('refinePh'))}" dir="auto">
        <button class="btn sm primary" id="refineBtn">${esc(t('refineBtn'))}</button>
      </div>
    </div>`

  const frame = document.getElementById('frame')
  if (frame) frame.srcdoc = html

  host.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { state.tab = b.dataset.tab; renderReady(host, cur) }))
  document.getElementById('rExport').onclick = () => openExportSheet(cur)
  document.getElementById('rFull').onclick = () => openFullscreen(html, project.title)

  document.getElementById('rCopy').onclick = async () => toast(await copyText(html) ? t('copied') : t('shareFailed'))
  document.getElementById('rShare').onclick = async () => {
    try {
      const res = await shareText({ title: project.title, text: project.title + ' — Craft Anything', url: project.target || '' })
      toast(res === 'failed' ? t('shareFailed') : t(res === 'copied' ? 'copied' : 'shared'))
    } catch { toast(t('shareFailed')) }
  }
  document.getElementById('rNew').onclick = () => { state.current = null; state.page = 'make'; render() }

  document.getElementById('refineBtn').onclick = async () => {
    const note = document.getElementById('refineIn').value.trim()
    if (!note) return
    const btn = document.getElementById('refineBtn')
    btn.disabled = true; btn.textContent = '…'
    try {
      const noop = () => {}
      let nb = null
      try { nb = await buildWithAI(cur.analysis, project.type, project.prompt + '\n\nChange request: ' + note, noop) } catch { /* offline fallback */ }
      if (!nb) {
        const banner = `<div style="background:#2d81ff;color:#fff;padding:10px 16px;text-align:center;font-weight:700">✨ ${esc(note)}</div>`
        const h = /<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, (m) => m + banner) : banner + html
        nb = { files: { 'index.html': h }, entry: 'index.html', engine: 'offline-refine' }
      }
      cur.build = nb
      cur.check = checkBuild(cur.analysis, nb, noop, project.type)
      project.similarity = cur.check.similarity
      project.build = nb
      project.check = { similarity: cur.check.similarity, checks: cur.check.checks, diffs: cur.check.diffs }
      project.history.push({ at: Date.now(), s: 'refine: ' + note })
      saveProject(project)
      toast(t('refined'), 'ok')
      renderReady(host, cur)
    } finally {
      btn.disabled = false
      btn.textContent = t('refineBtn')
    }
  }
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

function openExportSheet(cur) {
  const { project } = cur
  const ov = openModal(`
    <div class="sheet-head">
      <h3 class="sheet-title" style="margin:0">${esc(t('exportTitle'))}</h3>
      <button class="icon-btn" data-close aria-label="${esc(t('close'))}">✕</button>
    </div>
    <p class="muted" style="margin-top:0">${esc(t('exportHint'))}</p>
    <div class="export-list">
      <button class="export-item" data-export="zip" id="rZip">
        <span class="ex-ic">🗜️</span>
        <span class="grow"><b>${esc(t('exportZip'))}</b><span class="small">${esc(t('exportZipD'))}</span></span>
      </button>
      <button class="export-item" data-export="html">
        <span class="ex-ic">📄</span>
        <span class="grow"><b>${esc(t('exportHtml'))}</b><span class="small">${esc(t('exportHtmlD'))}</span></span>
      </button>
      <button class="export-item" data-export="pwa">
        <span class="ex-ic">📲</span>
        <span class="grow"><b>${esc(t('exportPwa'))}</b><span class="small">${esc(t('exportPwaD'))}</span></span>
      </button>
      <button class="export-item" data-export="android">
        <span class="ex-ic">🤖</span>
        <span class="grow"><b>${esc(t('exportAndroid'))}</b><span class="small">${esc(t('exportAndroidD'))}</span></span>
      </button>
      <button class="export-item" data-export="apk">
        <span class="ex-ic">📱</span>
        <span class="grow"><b>${esc(t('exportApk'))} <span class="chip" style="vertical-align:middle">${esc(t('experimental'))}</span></b><span class="small">${esc(t('exportApkD'))}</span></span>
      </button>
    </div>
    <div id="exportStatus" class="status-line"></div>`)

  ov.querySelectorAll('[data-export]').forEach((b) => (b.onclick = async () => {
    const status = ov.querySelector('#exportStatus')
    const kind = b.dataset.export
    b.disabled = true
    status.textContent = '…'
    try {
      if (kind === 'zip') { await exportProjectZip(cur); status.textContent = '' }
      else if (kind === 'html') {
        const html = singleFileHtml(cur.build, project.title)
        const blob = new Blob([html], { type: 'text/html' })
        await saveBlob(blob, `${project.title.slice(0, 30) || 'app'}.html`, project.title, 'text/html')
        status.textContent = ''
      } else if (kind === 'pwa') {
        const zip = await buildPwaBundle({ build: cur.build, title: project.title, colors: cur.analysis?.colors || [] })
        await saveBlob(await zipBlob(zip), projectFileName(project.title, 'pwa'), cur.project.title)
        status.textContent = t('pwaHint')
      } else if (kind === 'apk') {
        status.textContent = t('analyzing')
        const key = await loadOrCreateKey((m) => { status.textContent = m })
        const blob = await buildSignedApk({
          build: cur.build,
          title: project.title,
          keyPair: key,
          log: (m) => { status.textContent = m },
        })
        const apkRes = await saveBlob(blob, projectFileName(project.title, 'apk').replace(/\.zip$/, '.apk'), project.title, 'application/vnd.android.package-archive')
        status.textContent = (apkRes.native ? t('saveWhere') + ' · ' : '') + t('apkHint') + ' ' + t('apkSamePkg')
      } else if (kind === 'android') {
        const zip = await buildAndroidProject({ build: cur.build, title: project.title, colors: cur.analysis?.colors || [] })
        await saveBlob(await zipBlob(zip), projectFileName(project.title, 'android'), cur.project.title)
        status.textContent = t('androidHint')
      }
    } catch (e) {
      if (e instanceof ShellMissing || e.code === 'SHELL_MISSING') {
        status.textContent = t('errShell')
        toast(t('errShell'), 'err')
      } else if (e.code === 'SAVE_FAILED') {
        status.textContent = t('saveFailed') + ' — ' + e.message
        toast(t('saveFailed'), 'err')
      } else if (/WebCrypto|crypto/i.test(e.message)) {
        status.textContent = t('apkFailed') + ' — ' + e.message
        toast(t('apkFailed'), 'err')
      } else {
        status.textContent = t('apkFailed') + ' — ' + e.message
        toast(t('apkFailed'), 'err')
      }
    } finally {
      b.disabled = false
    }
  }))
}

async function saveBlob(blob, filename, title, mime = 'application/zip') {
  const res = await saveFile({ blob, filename, mime, title })
  if (!res.native) toast(t('downloaded'), 'ok')
  else if (res.via === 'downloads') toast(t('savedDownloads'), 'ok')
  else toast(t('savedShare'), 'ok')
  return res
}

async function exportProjectZip(cur) {
  const { project, build } = cur
  const zip = new JSZip()
  const folder = zip.folder('craft-anything-project')
  for (const [name, content] of Object.entries(build?.files || {})) folder.file(name, content)
  folder.file('craft.json', JSON.stringify({
    request: project.prompt, target: project.target, type: project.type, mode: project.mode,
    status: project.status, similarity: project.similarity, engine: build?.engine,
    history: project.history, createdAt: new Date(project.createdAt).toISOString(),
  }, null, 2))
  folder.file('README.md', `# ${project.title}\n\nBuilt with Craft Anything — Android edition.\n\n- Target: ${project.target}\n- Request: ${project.prompt}\n- Similarity: ${project.similarity}%\n\nOpen index.html in any browser to run it.\n`)
  await saveBlob(await zipBlob(zip), projectFileName(project.title, 'project'), project.title)
}

/* ------------------------------------------------------------------ */
/* Import                                                              */
/* ------------------------------------------------------------------ */

function renderImport(m) {
  const imp = state.imported
  m.innerHTML = `
    <section class="card">
      <h2 class="card-title">📦 ${esc(t('importTitle'))}</h2>
      <p class="muted" style="margin-top:0">${esc(t('importDesc'))}</p>

      <label class="dropzone" id="dropZone" for="zipInput">
        <span class="dz-ic">🗂️</span>
        <b>${esc(t('pickZip'))}</b>
        <span class="small">${esc(t('dropHere'))} · ZIP · ${esc(t('filesCount'))} ≤ 40 MB</span>
      </label>
      <input type="file" id="zipInput" accept=".zip,application/zip,application/x-zip-compressed" hidden>
      <div id="importLog" class="console" style="display:none"></div>
      <div id="importOut"></div>
    </section>`

  const input = document.getElementById('zipInput')
  const zone = document.getElementById('dropZone')
  const logBox = document.getElementById('importLog')
  const log = (msg, cls = '') => {
    logBox.style.display = 'block'
    const d = document.createElement('div')
    if (cls) d.className = cls
    d.textContent = msg
    logBox.appendChild(d)
  }

  input.onchange = () => { if (input.files?.[0]) handleFile(input.files[0], log) }
  ;['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('over') }))
  ;['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove('over') }))
  zone.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files?.[0]
    if (f) handleFile(f, log)
  })

  if (imp) renderImported(document.getElementById('importOut'))
}

async function handleFile(file, log) {
  const out = document.getElementById('importOut')
  out.innerHTML = `<div class="loading"><span class="spinner"></span> ${esc(t('analyzing'))}</div>`
  try {
    const archive = await readArchive(file, log)
    const result = await analyseArchive(archive, log)
    state.imported = { ...result, archiveName: archive.name, bytes: file.size }
    renderImported(out)
    toast(t('analyzed'), 'ok')
  } catch (e) {
    const code = e instanceof ImportError ? e.message : 'BAD_ZIP'
    out.innerHTML = `<div class="empty warn"><b>${esc(errorText(code))}</b><div class="small">${esc(file?.name || '')}</div></div>`
    toast(errorText(code), 'err')
  }
}

function renderImported(host) {
  const imp = state.imported
  if (!imp) return
  const a = imp.analysis
  host.innerHTML = `
    <div class="imported">
      <div class="row">
        <div class="file-badge">${projectIcon(imp.type)}</div>
        <div class="grow">
          <b>${esc(a.title || imp.entry)}</b>
          <div class="small">${esc(imp.archiveName)} · ${fmtSize(imp.bytes)} · ${imp.assets.html + imp.assets.css + imp.assets.js + imp.assets.img} ${esc(t('filesCount'))}</div>
        </div>
      </div>

      <div class="chips mt-sm">
        <span class="chip">${esc(t('entryFile'))}: ${esc(imp.entry)}</span>
        <span class="chip">${esc(t('assets'))}: ${imp.assets.html} html · ${imp.assets.css} css · ${imp.assets.js} js · ${imp.assets.img} img</span>
        <span class="chip ${imp.frameworks.length ? 'ok' : ''}">${esc(t('frameworks'))}: ${esc(imp.frameworks.join(', ') || t('noFramework'))}</span>
      </div>

      ${imp.missing.length ? `<div class="hint warn">⚠ ${imp.missing.length} ${esc(t('missingFiles'))}: ${esc(imp.missing.slice(0, 4).join(', '))}</div>` : ''}

      <div class="tabs mt">
        <button class="tab sel" data-imp-tab="preview">👁 ${esc(t('original'))}</button>
        <button class="tab" data-imp-tab="tree">🗂 ${esc(t('assets'))}</button>
      </div>
      <div id="impPane">
        <iframe class="preview-frame" id="impFrame" title="${esc(t('original'))}" sandbox="allow-scripts allow-modals allow-forms"></iframe>
      </div>

      <div class="btn-row mt">
        <button class="btn primary" id="impRebuild">${esc(t('rebuild'))}</button>
        <button class="btn" id="impSingle">${esc(t('exportSingle'))}</button>
        <button class="btn ghost" id="impAgain">${esc(t('importAgain'))}</button>
      </div>
      <div id="impResult"></div>
    </div>`

  const frame = document.getElementById('impFrame')
  if (frame) frame.srcdoc = imp.inlined

  host.querySelectorAll('[data-imp-tab]').forEach((b) => (b.onclick = () => {
    host.querySelectorAll('[data-imp-tab]').forEach((x) => x.classList.toggle('sel', x === b))
    const pane = document.getElementById('impPane')
    if (b.dataset.impTab === 'preview') {
      pane.innerHTML = `<iframe class="preview-frame" id="impFrame" title="${esc(t('original'))}" sandbox="allow-scripts allow-modals allow-forms"></iframe>`
      document.getElementById('impFrame').srcdoc = imp.inlined
    } else {
      pane.innerHTML = `<div class="tree">${imp.tree.map((p) => `<div class="tree-row"><span class="ti">${/\.(png|jpe?g|gif|webp|svg)$/i.test(p) ? '🖼️' : /\.css$/i.test(p) ? '🎨' : /\.m?js$/i.test(p) ? '⚙️' : /\.html?$/i.test(p) ? '📄' : '📁'}</span><span>${esc(p)}</span></div>`).join('')}</div>`
    }
  }))

  document.getElementById('impAgain').onclick = () => { state.imported = null; renderImport(document.getElementById('main')) }

  document.getElementById('impSingle').onclick = async () => {
    const blob = new Blob([imp.inlined], { type: 'text/html' })
    await saveFile({ blob, filename: `${(a.title || 'project').slice(0, 30)}.html`, mime: 'text/html', title: a.title })
    toast(t('downloaded'), 'ok')
  }

  document.getElementById('impRebuild').onclick = () => rebuildFromImport(host)
}

async function rebuildFromImport(host) {
  const imp = state.imported
  const btn = document.getElementById('impRebuild')
  btn.disabled = true
  btn.innerHTML = `<span class="spinner"></span> ${esc(t('building'))}`
  const logs = []
  const log = (m, c) => logs.push({ m, c })
  try {
    const prompt = imp.analysis.title ? `نسخة جديدة من ${imp.analysis.title} مستوحاة من مشروع مستورد` : 'نسخة جديدة من مشروع مستورد'
    const project = {
      id: uid(), title: (imp.analysis.title || imp.entry).slice(0, 60), type: imp.type, mode: 'import',
      target: imp.archiveName, prompt, status: 'ready', createdAt: Date.now(), history: [{ at: Date.now(), s: 'import: ' + imp.entry }],
    }
    let build = null
    try { build = await buildWithAI(imp.analysis, imp.type, prompt, log) } catch { /* offline */ }
    if (!build) build = buildOffline(imp.analysis, imp.type, prompt, log)
    const check = checkBuild(imp.analysis, build, log, imp.type)
    project.similarity = check.similarity
    project.build = build
    project.check = { similarity: check.similarity, checks: check.checks, diffs: check.diffs }
    project.analysis = trimAnalysis(imp.analysis)
    project.engine = build.engine
    saveProject(project)
    state.current = { project, analysis: imp.analysis, build, check }
    document.getElementById('impResult').innerHTML = `<section class="card inner"><div id="result"></div></section>`
    renderReady(document.getElementById('impResult').querySelector('#result'), state.current)
    toast(t('stepReady') + ' ✓', 'ok')
  } catch (e) {
    toast(e.message, 'err')
  } finally {
    btn.disabled = false
    btn.textContent = t('rebuild')
  }
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

function openProject(id) {
  const p = getProject(id)
  if (!p) return
  let analysis = p.analysis
  let build = p.build && p.build.files && p.build.files['index.html'] ? p.build : null
  let check = p.check
  if (!build) {
    analysis = { title: p.title, headings: [p.title], paragraphs: [p.prompt], colors: [], fonts: [], links: [], buttons: [], evidence: [], coverage: 50, live: false }
    build = buildOffline(analysis, p.type, p.prompt, () => {})
    check = checkBuild(analysis, build, () => {}, p.type)
  }
  state.current = { project: p, analysis: analysis || {}, build, check: check || { similarity: p.similarity || 0, checks: [], diffs: [] } }
  state.page = 'make'
  state.tab = 'preview'
  render()
  setTimeout(() => {
    try { document.getElementById('result')?.scrollIntoView({ behavior: 'smooth' }) } catch { /* jsdom */ }
  }, 60)
}

function renderProjects(m) {
  const all = listProjects()
  m.innerHTML = `
    <section class="card">
      <div class="section-head">
        <h2 class="card-title">${esc(t('projectsTitle'))}</h2>
        <span class="chip">${all.length}</span>
      </div>
      ${all.length ? `<div class="project-list">
        ${all.map((p) => `
          <article class="proj">
            <div class="file-badge">${projectIcon(p.type)}</div>
            <div class="grow">
              <h4>${esc(p.title)}</h4>
              <div class="chips mt-sm">
                <span class="chip">${esc(p.type)}</span>
                <span class="chip">${esc(p.mode)}</span>
                ${p.similarity != null ? `<span class="chip ok">${p.similarity}%</span>` : ''}
              </div>
              <div class="small mt-sm">${new Date(p.createdAt).toLocaleString(getLang() === 'ar' ? 'ar' : 'en')}</div>
              <div class="small">${esc(String(p.target || '').slice(0, 70))}</div>
            </div>
            <div class="proj-actions">
              <button class="btn sm primary" data-open="${p.id}">${esc(t('open'))}</button>
              <button class="icon-btn sm danger" data-del="${p.id}" aria-label="${esc(t('delete'))}">🗑</button>
            </div>
          </article>`).join('')}
      </div>` : `
      <div class="empty">
        <div class="empty-ic">🗂️</div>
        <b>${esc(t('emptyTitle'))}</b>
        <p class="small">${esc(t('emptyDesc'))}</p>
        <div class="row center mt">
          <button class="btn sm primary" data-goto="make">${esc(t('make'))}</button>
          <button class="btn sm" data-goto="import">${esc(t('imp'))}</button>
        </div>
      </div>`}
    </section>`

  m.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => openProject(b.dataset.open)))
  m.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (await askConfirm(t('confirmDelete'))) { deleteProject(b.dataset.del); render() }
  }))
  m.querySelectorAll('[data-goto]').forEach((b) => (b.onclick = () => { state.page = b.dataset.goto; render() }))
}

/* ------------------------------------------------------------------ */
/* Tools                                                               */
/* ------------------------------------------------------------------ */

function renderTools(m) {
  const tools = [
    ['toolWeb', 'ok'], ['toolJs', 'api'], ['toolAndroid', 'desk'], ['toolBinary', 'desk'],
    ['toolFiles', 'ok'], ['toolAi', 'api'], ['toolBuild', 'ok'], ['toolCheck', 'ok'], ['toolMcp', 'desk'],
  ]
  const tag = (k) => k === 'ok'
    ? `<span class="tag ok">${esc(t('worksOnPhone'))}</span>`
    : k === 'api' ? `<span class="tag api">${esc(t('needsApi'))}</span>` : `<span class="tag desk">${esc(t('needsDesktop'))}</span>`

  m.innerHTML = `
    <section class="card">
      <h2 class="card-title">${esc(t('toolsTitle'))}</h2>
      <p class="muted" style="margin-top:0">${esc(t('toolsNote'))}</p>
      <div class="tools">
        ${tools.map(([k, s]) => `<article class="tool"><h4>${esc(t(k))}</h4><p>${esc(t(k + 'D'))}</p><div class="mt-sm">${tag(s)}</div></article>`).join('')}
      </div>
      <p class="small mt">${esc(t('origRepo'))}: github.com/storytold/craft-anything · ${esc(t('license'))}</p>
    </section>`
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

function renderSettings(m) {
  const s = getSettings()
  const L = getLang()
  m.innerHTML = `
    <section class="card">
      <h2 class="card-title">${esc(t('settingsTitle'))}</h2>

      <label for="sProvider">${esc(t('aiProvider'))}</label>
      <select id="sProvider">${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}" ${s.provider === k ? 'selected' : ''}>${esc(v.label[L] || v.label.en)}</option>`).join('')}</select>

      <div id="keyBox" style="display:${s.provider === 'offline' ? 'none' : 'block'}">
        <label for="sKey">${esc(t('apiKey'))}</label>
        <input type="password" id="sKey" placeholder="${esc(t('keyPh'))}" value="${esc(s.apiKey)}" autocomplete="off">
        <label for="sModel">${esc(t('model'))}</label>
        <input type="text" id="sModel" placeholder="${esc(t('modelPh'))}" value="${esc(s.model)}" dir="ltr">
        <label for="sBase">${esc(t('custom'))} — Base URL</label>
        <input type="text" id="sBase" placeholder="https://…" value="${esc(s.baseUrl)}" dir="ltr">
        <div class="hint">${esc(t('keyHint'))}</div>
        <div class="row mt"><button class="btn sm" id="sTest">${esc(t('testKey'))}</button></div>
        <div class="console mt" id="sLog" style="display:none"></div>
      </div>

      <label>${esc(t('language'))}</label>
      <div class="seg">
        <button id="langAr" class="${L === 'ar' ? 'sel' : ''}">العربية</button>
        <button id="langEn" class="${L === 'en' ? 'sel' : ''}">English</button>
      </div>

      <label class="switch-row">
        <input type="checkbox" id="sDeep" ${s.deepDefault ? 'checked' : ''}>
        <span>${esc(t('deepDefault'))}</span>
      </label>

      <button class="btn primary mt" id="sSave">${esc(t('save'))}</button>
    </section>

    <section class="card subtle">
      <h3 class="card-title">${esc(t('about'))}</h3>
      <p class="muted">${esc(t('aboutText'))}</p>
      <p class="small">${esc(t('version'))} · ${esc(t('origRepo'))}:
        <a href="https://github.com/storytold/craft-anything" target="_blank" rel="noopener">storytold/craft-anything</a></p>
    </section>`

  const provSel = document.getElementById('sProvider')
  provSel.onchange = () => {
    document.getElementById('keyBox').style.display = provSel.value === 'offline' ? 'none' : 'block'
    const p = PROVIDERS[provSel.value]
    if (p?.model && !document.getElementById('sModel').value) document.getElementById('sModel').value = p.model
    if (p?.base && !document.getElementById('sBase').value) document.getElementById('sBase').value = p.base
  }
  document.getElementById('langAr').onclick = () => { setLang('ar'); render() }
  document.getElementById('langEn').onclick = () => { setLang('en'); render() }
  document.getElementById('sSave').onclick = () => {
    saveSettings({
      provider: provSel.value,
      apiKey: document.getElementById('sKey')?.value || '',
      model: document.getElementById('sModel')?.value || '',
      baseUrl: document.getElementById('sBase')?.value || '',
      deepDefault: document.getElementById('sDeep').checked,
    })
    state.makeMode = document.getElementById('sDeep').checked ? 'deep' : 'clean'
    toast(t('saved'), 'ok')
  }
  const testBtn = document.getElementById('sTest')
  if (testBtn) testBtn.onclick = async () => {
    saveSettings({
      provider: provSel.value,
      apiKey: document.getElementById('sKey').value,
      model: document.getElementById('sModel').value,
      baseUrl: document.getElementById('sBase').value,
      deepDefault: document.getElementById('sDeep').checked,
    })
    const box = document.getElementById('sLog')
    box.style.display = 'block'
    box.innerHTML = ''
    const log = (msg, cls = '') => {
      const d = document.createElement('div')
      if (cls) d.className = cls
      d.textContent = msg
      box.appendChild(d)
    }
    const ok = await testConnection(log)
    log(ok ? '✓ OK' : '✗ failed', ok ? 'ok' : 'err')
  }
}

/* ------------------------------------------------------------------ */

render()

if ('serviceWorker' in navigator && !isNative()) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
} else if (isNative() && navigator.serviceWorker?.getRegistrations) {
  navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {})
}

onNativeBack(() => {
  if (dismissTopModal()) return
  if (state.page !== 'make') { state.page = 'make'; render(); return }
  if (state.current) { state.current = null; render(); return }
  window.Capacitor?.Plugins?.App?.exitApp?.()
})
