import './style.css'
import { t, getLang, setLang, STR } from './i18n.js'
import { studyTarget } from './study.js'
import { buildOffline, buildWithAI, testConnection } from './builder.js'
import { checkBuild } from './checker.js'
import { getSettings, saveSettings, PROVIDERS, listProjects, saveProject, getProject, deleteProject, uid, trimAnalysis } from './storage.js'
import { isNative, saveFile, shareText, copyText, onNativeBack } from './platform.js'
import JSZip from 'jszip'

const app = document.getElementById('app')
let page = 'make'
let makeType = 'website'
const bootSettings = getSettings()
let makeMode = bootSettings.deepDefault ? 'deep' : 'clean'
let current = null // { project, analysis, build, check }
let showCode = false
let showPreview = true

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) }
function toast(msg) {
  document.querySelectorAll('.toast').forEach(e => e.remove())
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg
  document.body.appendChild(d); setTimeout(() => d.remove(), 2600)
}
function closeModal() {
  document.querySelectorAll('.overlay').forEach((el) => el.remove())
  document.body.classList.remove('modal-open')
}

function openModal(inner, { dismissible = true } = {}) {
  closeModal()
  const ov = document.createElement('div')
  ov.className = 'overlay'
  ov.innerHTML = `<div class="sheet">${inner}</div>`
  document.body.appendChild(ov)
  document.body.classList.add('modal-open')
  ov.addEventListener('click', (e) => {
    if (dismissible && e.target === ov) closeModal()
  })
  ov.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeModal))
  return ov
}

function askConfirm(message, title) {
  return new Promise((resolve) => {
    const ov = openModal(`
      <h3 class="sheet-title">${esc(title || t('confirmDeleteTitle'))}</h3>
      <p class="muted">${esc(message)}</p>
      <div class="btn-row">
        <button class="btn danger" id="ok">${esc(t('delete'))}</button>
        <button class="btn ghost" data-close>${esc(t('cancel'))}</button>
      </div>`)
    ov.querySelector('#ok').onclick = () => { closeModal(); resolve(true) }
    const observer = new MutationObserver(() => {
      if (!document.body.contains(ov)) { observer.disconnect(); resolve(false) }
    })
    observer.observe(document.body, { childList: true })
  })
}

function openFullscreen(html, title) {
  const ov = openModal(`
    <div class="sheet-head">
      <b>${esc(title || t('preview'))}</b>
      <button class="icon-btn" data-close aria-label="${esc(t('close'))}">✕</button>
    </div>
    <iframe class="preview-frame full" title="${esc(t('preview'))}" sandbox="allow-scripts allow-modals allow-forms"></iframe>`, { dismissible: false })
  ov.classList.add('fullscreen')
  ov.querySelector('iframe').srcdoc = html
}

const dismissTopModal = () => {
  const ov = document.querySelector('.overlay')
  if (ov) { closeModal(); return true }
  return false
}

function applyDir() {
  const l = getLang()
  document.documentElement.lang = l
  document.documentElement.dir = STR[l].dir
  document.title = 'Craft Anything — ' + (l === 'ar' ? 'أندرويد' : 'Android')
}

function render() {
  applyDir()
  const L = getLang()
  app.innerHTML = `
    <header class="topbar">
      <div class="logo">C</div>
      <div><h1>${esc(t('appTitle'))}</h1><div class="sub">${esc(t('appSub'))}</div></div>
      <div class="spacer"></div>
      <span class="pill ${makeMode === 'deep' ? 'on' : ''}">${makeMode === 'deep' ? '🔍 Deep' : '🧹 Clean'}</span>
      <button class="icon-btn" id="langBtn" title="Language">${L === 'ar' ? 'EN' : 'ع'}</button>
    </header>
    <main class="wrap" id="main"></main>
    <nav class="nav">
      <button data-p="make" class="${page === 'make' ? 'sel' : ''}"><span class="ic">🏠</span>${esc(t('make'))}</button>
      <button data-p="projects" class="${page === 'projects' ? 'sel' : ''}"><span class="ic">📁</span>${esc(t('projects'))}</button>
      <button data-p="tools" class="${page === 'tools' ? 'sel' : ''}"><span class="ic">🛠️</span>${esc(t('tools'))}</button>
      <button data-p="settings" class="${page === 'settings' ? 'sel' : ''}"><span class="ic">⚙️</span>${esc(t('settings'))}</button>
    </nav>`
  document.querySelectorAll('.nav button').forEach(b => b.onclick = () => { page = b.dataset.p; render() })
  document.getElementById('langBtn').onclick = () => { setLang(L === 'ar' ? 'en' : 'ar'); render() }
  const m = document.getElementById('main')
  if (page === 'make') renderMake(m)
  else if (page === 'projects') renderProjects(m)
  else if (page === 'tools') renderTools(m)
  else renderSettings(m)
}

// ---------------- MAKE ----------------
function renderMake(m) {
  const typePh = { website: t('targetPhWebsite'), app: t('targetPhApp'), game: t('targetPhGame'), file: t('targetPhFile') }
  m.innerHTML = `
    <div class="install"><div class="ic">📲</div><div class="grow"><b>${esc(t('installTitle'))}</b><div class="small">${esc(t('installDesc'))}</div></div></div>
    <div class="card">
      <p class="muted" style="margin-top:0">${esc(t('tagline'))}</p>
      <h3>${esc(t('whatType'))}</h3>
      <div class="types">
        ${[['website', '🌐', t('website')], ['app', '📱', t('app')], ['game', '🎮', t('game')], ['file', '📄', t('file')]].map(([k, ic, lb]) =>
          `<button class="type-btn ${makeType === k ? 'sel' : ''}" data-type="${k}"><span class="ic">${ic}</span><span class="lb">${lb}</span></button>`).join('')}
      </div>
      <label>${esc(t('target'))}</label>
      <input type="text" id="target" placeholder="${esc(typePh[makeType])}" dir="auto">
      <div class="hint">${esc(t('targetHint'))}</div>
      <label>${esc(t('mode'))}</label>
      <div class="seg">
        <button id="modeClean" class="${makeMode === 'clean' ? 'sel' : ''}">${esc(t('clean'))}</button>
        <button id="modeDeep" class="${makeMode === 'deep' ? 'sel' : ''}">${esc(t('deep'))}</button>
      </div>
      <div class="hint" id="modeHint">${esc(makeMode === 'deep' ? t('deepDesc') : t('cleanDesc'))}</div>
      <label>${esc(t('prompt'))}</label>
      <textarea id="prompt" placeholder="${esc(t('promptPh'))}" dir="auto"></textarea>
      <div class="mt"><button class="btn primary" id="startBtn">${esc(t('start'))}</button></div>
      <div class="hint">${esc(t('startHint'))}</div>
    </div>
    <div class="card"><h3>${esc(t('howItWorks'))}</h3><p class="muted" style="margin:0">${esc(t('howText'))}</p>
      <p class="small">${esc(t('responsible'))}</p></div>
    <div id="flow"></div>`

  m.querySelectorAll('.type-btn').forEach(b => b.onclick = () => { makeType = b.dataset.type; render() })
  const setMode = (mode) => { makeMode = mode; render() }
  document.getElementById('modeClean').onclick = () => setMode('clean')
  document.getElementById('modeDeep').onclick = () => setMode('deep')
  document.getElementById('startBtn').onclick = runFlow
}

async function runFlow() {
  const target = document.getElementById('target').value.trim()
  const prompt = document.getElementById('prompt').value.trim()
  if (!target) return toast(t('needTarget'))
  if (!prompt) return toast(t('needPrompt'))
  const flow = document.getElementById('flow')
  const btn = document.getElementById('startBtn')
  btn.disabled = true
  flow.innerHTML = `
    <div class="card">
      <div class="steps">
        <div class="step" id="st1"><div class="n">1</div>${esc(t('stepStudy'))}</div>
        <div class="step" id="st2"><div class="n">2</div>${esc(t('stepBuild'))}</div>
        <div class="step" id="st3"><div class="n">3</div>${esc(t('stepCheck'))}</div>
        <div class="step" id="st4"><div class="n">4</div>${esc(t('stepReady'))}</div>
      </div>
      <div class="progress"><div id="bar"></div></div>
      <h3 id="phaseTitle" style="margin-top:14px">${esc(t('studying'))}</h3>
      <div class="console" id="console"></div>
      <div id="result"></div>
    </div>`
  try { flow.scrollIntoView({ behavior: 'smooth', block: 'start' }) } catch {}
  const con = document.getElementById('console')
  const log = (msg, cls = '') => {
    const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = msg
    con.appendChild(d); con.scrollTop = con.scrollHeight
  }
  const setStep = (n, pct, title) => {
    for (let i = 1; i <= 4; i++) {
      const el = document.getElementById('st' + i)
      el.classList.toggle('active', i === n); el.classList.toggle('done', i < n)
    }
    document.getElementById('bar').style.width = pct + '%'
    if (title) document.getElementById('phaseTitle').textContent = title
  }

  const project = { id: uid(), title: prompt.slice(0, 60), type: makeType, mode: makeMode, target, prompt, status: 'study', createdAt: Date.now(), history: [] }
  const pushHist = (s) => { project.history.push({ at: Date.now(), s }); saveProject(project) }

  try {
    setStep(1, 15, t('studying')); pushHist('study-start')
    log('▶ Study — ' + target, 'dim')
    const analysis = await studyTarget(target, makeType, makeMode, log)
    log(analysis.live ? '✓ ' + t('liveFetch') : '⚠ ' + t('demoMode'), analysis.live ? 'ok' : 'warn')
    renderEvidence(document.getElementById('result'), analysis)

    setStep(2, 45, t('building')); project.status = 'building'; pushHist('build-start')
    log('▶ Build', 'dim')
    let build = null
    try { build = await buildWithAI(analysis, makeType, prompt, log) } catch (e) { log('✗ ' + e.message, 'err'); log('⚠ ' + t('aiFailed'), 'warn') }
    if (!build) { log(t('offlineBuilding'), 'dim'); build = buildOffline(analysis, makeType, prompt, log) }

    setStep(3, 75, t('checking')); pushHist('check-start')
    log('▶ Check', 'dim')
    const check = checkBuild(analysis, build, log, makeType)

    setStep(4, 100, t('stepReady') + ' ✓'); project.status = 'ready'; project.similarity = check.similarity; pushHist('ready')
    // Persist the actual result so reopening a project shows what was built,
    // instead of silently regenerating a different one.
    project.build = build
    project.check = { similarity: check.similarity, checks: check.checks, diffs: check.diffs }
    project.analysis = trimAnalysis(analysis)
    project.engine = build.engine
    current = { project, analysis, build, check }
    saveProject(project)
    renderReady(document.getElementById('result'), current)
  } catch (e) {
    log('✗ ' + e.message, 'err')
    toast(e.message)
  } finally {
    btn.disabled = false
  }
}

function renderEvidence(host, a) {
  const confCls = (c) => c === 'high' ? '' : c === 'mid' ? 'mid' : 'low'
  const confLb = (c) => c === 'high' ? t('high') : c === 'mid' ? t('mid') : t('low')
  host.innerHTML = `
    <h3>${esc(t('evidence'))} ${a.live ? '' : `<span class="conf mid">${esc(t('demoMode'))}</span>`}</h3>
    <dl class="kv">
      <dt>${esc(t('title'))}</dt><dd>${esc(a.title || '—')}</dd>
      <dt>${esc(t('coverage'))}</dt><dd>${a.coverage}%</dd>
      ${a.description ? `<dt>${esc(t('title'))}…</dt><dd>${esc(a.description)}</dd>` : ''}
    </dl>
    <h3>${esc(t('colors'))}</h3>
    <div class="chips">${(a.colors || []).map(c => `<span class="chip"><span class="dot" style="background:${esc(c)}"></span>${esc(c)}</span>`).join('') || '<span class="small">—</span>'}</div>
    <h3>${esc(t('fonts'))}</h3>
    <div class="chips">${(a.fonts || []).map(f => `<span class="chip">${esc(f)}</span>`).join('') || '<span class="small">—</span>'}</div>
    <h3>${esc(t('headings'))}</h3>
    <div>${(a.headings || []).map(h => `<div class="ev">• ${esc(h)}</div>`).join('') || '<div class="small">—</div>'}</div>
    <h3>${esc(t('evidence'))} ledger</h3>
    ${(a.evidence || []).map(e => `<div class="ev"><b>${esc(e.k)}</b> — ${esc(e.v)} <span class="conf ${confCls(e.conf)}">${esc(confLb(e.conf))}</span></div>`).join('')}`
}

function renderReady(host, cur) {
  const { project, build, check } = cur
  const html = build.files['index.html'] || ''
  const scoreMsg = check.similarity >= 80 ? t('scoreGood') : check.similarity >= 50 ? t('scoreMid') : t('scoreLow')
  host.innerHTML = `
    <h3>${esc(t('similarity'))}</h3>
    <div class="score">
      <div class="score-ring" style="--p:${check.similarity}"><span>${check.similarity}%</span></div>
      <div><b>${esc(scoreMsg)}</b><div class="small">${esc(t('whatDiffers'))}</div></div>
    </div>
    <div class="mt">${check.checks.filter(c => c.name !== 'text' || project.type === 'website').map(c => `<div class="check-item"><span>${c.ok ? '✅' : '⚠️'}</span><div><b>${esc(c.name)}</b> — ${esc(c.detail)}</div></div>`).join('')}</div>
    <h3>${esc(t('preview'))}</h3>
    <div class="row wrap mb">
      <button class="btn sm" id="rPreview">${showPreview ? '👁' : '👁'} ${esc(t('preview'))}</button>
      <button class="btn sm" id="rCode">${esc(t('viewCode'))}</button>
      ${project.target && /^https?:\/\//.test(project.target) ? `<a class="btn sm" href="${esc(project.target)}" target="_blank" rel="noopener">${esc(t('openOriginal'))}</a>` : ''}
    </div>
    <div id="previewBox">${showPreview ? `<iframe class="preview-frame" id="frame" title="${esc(t('preview'))}" sandbox="allow-scripts allow-modals allow-forms"></iframe>` : ''}</div>
    <div id="codeBox" style="display:none"><code class="block"><pre class="code">${esc(html)}</pre></code></div>
    <div class="btn-row mt">
      <button class="btn primary" id="rZip">${esc(t('downloadZip'))}</button>
      <button class="btn" id="rCopy">${esc(t('copyCode'))}</button>
      <button class="btn" id="rShare">${esc(t('share'))}</button>
      <button class="btn" id="rFull">${esc(t('fullscreen'))}</button>
      <button class="btn ghost full" id="rNew">${esc(t('newProject'))}</button>
    </div>
    <h3>${esc(t('refine'))}</h3>
    <div class="row"><input type="text" id="refineIn" placeholder="${esc(t('refinePh'))}" dir="auto" class="grow"><button class="btn sm primary" id="refineBtn">${esc(t('refineBtn'))}</button></div>
    <div class="hint">${esc(t('files'))}: index.html · craft.json · README.md</div>`

  const frame = document.getElementById('frame')
  if (frame) frame.srcdoc = html
  document.getElementById('rPreview').onclick = () => { showPreview = !showPreview; renderReady(host, cur) }
  document.getElementById('rCode').onclick = () => { const b = document.getElementById('codeBox'); b.style.display = b.style.display === 'none' ? 'block' : 'none' }
  document.getElementById('rZip').onclick = () => downloadZip(cur)
  document.getElementById('rCopy').onclick = async () => {
    toast(await copyText(html) ? t('copied') : t('shareFailed'))
  }
  document.getElementById('rShare').onclick = async () => {
    try {
      const res = await shareText({ title: project.title, text: project.title + ' — Craft Anything', url: project.target || '' })
      toast(res === 'failed' ? t('shareFailed') : t(res === 'copied' ? 'copied' : 'shared'))
    } catch { toast(t('shareFailed')) }
  }
  document.getElementById('rFull').onclick = () => openFullscreen(html, project.title)
  document.getElementById('rNew').onclick = () => { current = null; render() }
  document.getElementById('refineBtn').onclick = async () => {
    const note = document.getElementById('refineIn').value.trim()
    if (!note) return
    const btn = document.getElementById('refineBtn'); btn.disabled = true; btn.textContent = '…'
    try {
      const log = () => {}
      let nb = null
      try { nb = await buildWithAI(cur.analysis, project.type, project.prompt + '\n\nChange request: ' + note, log) } catch {}
      if (!nb) {
        // offline refine: inject a style tweak note as a banner + keep structure
        let h = html
        const banner = `<div style="background:#2d81ff;color:#fff;padding:10px 16px;text-align:center;font-weight:700">✨ ${esc(note)}</div>`
        h = h.replace(/<body[^>]*>/i, (m) => m + banner)
        nb = { files: { 'index.html': h }, entry: 'index.html', engine: 'offline-refine' }
      }
      cur.build = nb
      cur.check = checkBuild(cur.analysis, nb, () => {}, project.type)
      project.similarity = cur.check.similarity
      project.build = nb
      project.check = { similarity: cur.check.similarity, checks: cur.check.checks, diffs: cur.check.diffs }
      project.history.push({ at: Date.now(), s: 'refine: ' + note }); saveProject(project)
      toast(t('refined')); renderReady(host, cur)
    } finally { btn.disabled = false }
  }
}

async function downloadZip(cur) {
  const { project, build } = cur
  const zip = new JSZip()
  const folder = zip.folder('craft-anything-project')
  for (const [name, content] of Object.entries(build.files)) folder.file(name, content)
  folder.file('craft.json', JSON.stringify({ request: project.prompt, target: project.target, type: project.type, mode: project.mode, status: project.status, similarity: project.similarity, engine: build.engine, history: project.history, createdAt: new Date(project.createdAt).toISOString() }, null, 2))
  folder.file('README.md', `# ${project.title}\n\nBuilt with Craft Anything — Android edition.\n\n- Target: ${project.target}\n- Request: ${project.prompt}\n- Similarity: ${project.similarity}%\n\nOpen index.html in any browser to run it.\n`)
  const blob = await zip.generateAsync({ type: 'blob' })
  try {
    const res = await saveFile({ blob, filename: 'craft-anything-project.zip', mime: 'application/zip', title: project.title })
    toast(res.native ? t('savedNative') : t('downloaded'))
  } catch (e) {
    toast(t('saveFailed') + ' — ' + e.message)
  }
}

// ---------------- PROJECTS ----------------
function renderProjects(m) {
  const all = listProjects()
  m.innerHTML = `<div class="card"><h2>${esc(t('projectsTitle'))}</h2>
    ${all.length ? all.map(p => `
      <div class="proj">
        <h4>${esc(p.title)}</h4>
        <div class="meta">${esc(p.type)} · ${esc(p.mode)} · ${esc(p.status)}${p.similarity != null ? ' · ' + p.similarity + '%' : ''}<br>${new Date(p.createdAt).toLocaleString(getLang() === 'ar' ? 'ar' : 'en')}<br>${esc(String(p.target).slice(0, 80))}</div>
        <div class="row wrap">
          <button class="btn sm primary" data-open="${p.id}">${esc(t('open'))}</button>
          <button class="btn sm danger" data-del="${p.id}">${esc(t('delete'))}</button>
        </div>
      </div>`).join('') : `<p class="muted">${esc(t('emptyProjects'))}</p>`}
  </div>`
  m.querySelectorAll('[data-open]').forEach(b => b.onclick = () => {
    const p = getProject(b.dataset.open)
    if (!p) return
    let analysis = p.analysis
    let build = p.build && p.build.files && p.build.files['index.html'] ? p.build : null
    let check = p.check
    if (!build) {
      // Legacy project saved before results were persisted: rebuild the same way
      // the offline engine would, and say so rather than pretending it matches.
      analysis = { title: p.title, headings: [p.title], paragraphs: [p.prompt], colors: [], fonts: [], links: [], buttons: [], evidence: [], coverage: 50, live: false }
      build = buildOffline(analysis, p.type, p.prompt, () => {})
      check = checkBuild(analysis, build, () => {}, p.type)
    }
    current = { project: p, analysis: analysis || {}, build, check: check || { similarity: p.similarity || 0, checks: [], diffs: [] } }
    page = 'make'; render()
    setTimeout(() => {
      const flow = document.getElementById('flow')
      if (flow) { flow.innerHTML = `<div class="card"><h3>${esc(p.title)}</h3><div id="result"></div></div>`; renderReady(document.getElementById('result'), current) }
    }, 50)
  })
  m.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (await askConfirm(t('confirmDelete'))) { deleteProject(b.dataset.del); render() }
  })
}

// ---------------- TOOLS ----------------
function renderTools(m) {
  const tools = [
    ['toolWeb', 'ok'], ['toolJs', 'api'], ['toolAndroid', 'desk'], ['toolBinary', 'desk'],
    ['toolFiles', 'ok'], ['toolAi', 'api'], ['toolBuild', 'ok'], ['toolCheck', 'ok'], ['toolMcp', 'desk'],
  ]
  const tag = (k) => k === 'ok' ? `<span class="tag ok">${esc(t('worksOnPhone'))}</span>` : k === 'api' ? `<span class="tag api">${esc(t('needsApi'))}</span>` : `<span class="tag desk">${esc(t('needsDesktop'))}</span>`
  m.innerHTML = `<div class="card"><h2>${esc(t('toolsTitle'))}</h2><p class="muted">${esc(t('toolsNote'))}</p>
    <div class="tools">${tools.map(([k, s]) => `<div class="tool"><h4>${esc(t(k))}</h4><p>${esc(t(k + 'D'))}</p><div class="mt">${tag(s)}</div></div>`).join('')}</div>
    <p class="small mt">${esc(t('origRepo'))}: github.com/storytold/craft-anything · ${esc(t('license'))}</p></div>`
}

// ---------------- SETTINGS ----------------
function renderSettings(m) {
  const s = getSettings()
  const L = getLang()
  m.innerHTML = `<div class="card"><h2>${esc(t('settingsTitle'))}</h2>
    <label>${esc(t('aiProvider'))}</label>
    <select id="sProvider">${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}" ${s.provider === k ? 'selected' : ''}>${esc(v.label[L] || v.label.en)}</option>`).join('')}</select>
    <div id="keyBox" style="display:${s.provider === 'offline' ? 'none' : 'block'}">
      <label>${esc(t('apiKey'))}</label>
      <input type="password" id="sKey" placeholder="${esc(t('keyPh'))}" value="${esc(s.apiKey)}" autocomplete="off">
      <label>${esc(t('model'))}</label>
      <input type="text" id="sModel" placeholder="${esc(t('modelPh'))}" value="${esc(s.model)}" dir="ltr">
      <label>${esc(t('custom'))} — Base URL</label>
      <input type="text" id="sBase" placeholder="https://…" value="${esc(s.baseUrl)}" dir="ltr">
      <div class="hint">${esc(t('keyHint'))}</div>
      <div class="row mt"><button class="btn sm" id="sTest">${esc(t('testKey'))}</button></div>
      <div class="console mt" id="sLog" style="display:none"></div>
    </div>
    <label>${esc(t('language'))}</label>
    <div class="seg"><button id="langAr" class="${L === 'ar' ? 'sel' : ''}">العربية</button><button id="langEn" class="${L === 'en' ? 'sel' : ''}">English</button></div>
    <label class="row" style="margin-top:16px"><input type="checkbox" id="sDeep" ${s.deepDefault ? 'checked' : ''} style="width:auto"> <span>${esc(t('deepDefault'))}</span></label>
    <div class="mt"><button class="btn primary" id="sSave">${esc(t('save'))}</button></div>
  </div>
  <div class="card"><h3>${esc(t('about'))}</h3><p class="muted">${esc(t('aboutText'))}</p>
    <p class="small">${esc(t('version'))} · ${esc(t('origRepo'))}: <a href="https://github.com/storytold/craft-anything" target="_blank" rel="noopener">storytold/craft-anything</a></p></div>`

  const provSel = document.getElementById('sProvider')
  provSel.onchange = () => {
    document.getElementById('keyBox').style.display = provSel.value === 'offline' ? 'none' : 'block'
    const p = PROVIDERS[provSel.value]
    if (p && p.model && !document.getElementById('sModel').value) document.getElementById('sModel').value = p.model
    if (p && p.base && !document.getElementById('sBase').value) document.getElementById('sBase').value = p.base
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
    if (document.getElementById('sDeep').checked) makeMode = 'deep'
    toast(t('saved'))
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
    const logBox = document.getElementById('sLog'); logBox.style.display = 'block'; logBox.innerHTML = ''
    const log = (msg, cls = '') => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = msg; logBox.appendChild(d) }
    const ok = await testConnection(log)
    log(ok ? '✓ OK' : '✗ failed', ok ? 'ok' : 'err')
  }
}

render()

// PWA service worker (installable + offline shell)
if ('serviceWorker' in navigator && !isNative()) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
} else if (isNative() && navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
  // clean up caches left by older builds so a new APK never boots a stale shell
  navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {})
}

// Android hardware back: close a sheet, else return to the Make screen, else exit
onNativeBack(() => {
  if (dismissTopModal()) return
  if (page !== 'make') { page = 'make'; render(); return }
  if (current) { current = null; render(); return }
  window.Capacitor?.Plugins?.App?.exitApp?.()
})
