// Regression tests for the parts that only a real DOM can show — these cover the
// bugs found in the technical review (dead export/share/fullscreen paths inside
// the WebView, projects losing their result, quota crashes, storage in sandboxed
// previews). Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import * as esbuild from 'esbuild'

const bundle = await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  write: false,
  format: 'iife',
  loader: { '.css': 'empty' },
  logLevel: 'silent',
})
const code = bundle.outputFiles[0].text

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function boot({ quotaFail = 0 } = {}) {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"></div></body></html>', {
    url: 'https://app.test/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  })
  const { window } = dom
  window.fetch = async () => { throw new Error('network disabled in tests') }
  // The app must never rely on native browser dialogs: they are English-only in
  // the Android WebView and would break the RTL experience.
  window.alert = () => { throw new Error('native alert() used') }
  window.confirm = () => { throw new Error('native confirm() used') }

  if (quotaFail) {
    const realSet = window.localStorage.setItem.bind(window.localStorage)
    let failures = quotaFail
    window.localStorage.setItem = (k, v) => {
      if (k === 'ca_projects_v1' && failures-- > 0) throw new Error('QuotaExceededError')
      return realSet(k, v)
    }
  }

  window.URL.createObjectURL = () => 'blob:test'
  window.URL.revokeObjectURL = () => {}
  window.eval(code)
  return window
}

const $ = (w, sel) => w.document.querySelector(sel)
const text = (w, sel) => ($(w, sel)?.textContent || '').trim()

async function runFlow(w, { type = 'website', target = 'متجر', prompt = 'متجر بسيط' } = {}) {
  $(w, '.nav button[data-p="make"]').click()
  w.document.querySelector(`.type-btn[data-type="${type}"]`).click()
  $(w, '#target').value = target
  $(w, '#prompt').value = prompt
  $(w, '#startBtn').click()
  await wait(2500)
}

test('boots in Arabic RTL with all five screens', () => {
  const w = boot()
  assert.equal(w.document.documentElement.dir, 'rtl')
  assert.equal(w.document.documentElement.lang, 'ar')
  assert.match(text(w, '.topbar h1'), /Craft Anything/)
  const tabs = [...w.document.querySelectorAll('.nav button')].map((b) => b.dataset.p)
  assert.deepEqual(tabs, ['make', 'import', 'projects', 'tools', 'settings'])
  assert.equal(w.document.querySelectorAll('.type-btn').length, 4)
})

test('export sheet offers every output format', async () => {
  const w = boot()
  await runFlow(w)
  $(w, '#rExport').click()
  const items = [...w.document.querySelectorAll('.export-item')].map((b) => b.dataset.export)
  assert.deepEqual(items, ['zip', 'html', 'pwa', 'android', 'apk'])
  w.document.querySelector('.overlay [data-close]').click()
  assert.equal($(w, '.overlay'), null)
})

test('APK export degrades gracefully where WebCrypto is unavailable', async () => {
  const w = boot()
  await runFlow(w)
  $(w, '#rExport').click()
  w.document.querySelector('[data-export="apk"]').click()
  await wait(150)
  const status = text(w, '#exportStatus')
  assert.ok(status.length > 0, 'the sheet explains what happened instead of failing silently')
  assert.ok(w.document.querySelector('.toast'), 'a toast surfaces the error')
})

test('result tabs switch between preview, code and report', async () => {
  const w = boot()
  await runFlow(w)
  assert.ok($(w, '#frame'), 'preview iframe is the default tab')
  w.document.querySelector('[data-tab="code"]').click()
  assert.ok($(w, 'pre.code code').textContent.length > 200, 'code tab shows the generated html')
  w.document.querySelector('[data-tab="report"]').click()
  assert.ok(w.document.querySelectorAll('.check-item').length > 0, 'report tab lists checks')
  w.document.querySelector('[data-tab="preview"]').click()
  assert.ok($(w, '#frame'))
})

test('language toggle switches direction and strings', () => {
  const w = boot()
  $(w, '#langBtn').click()
  assert.equal(w.document.documentElement.dir, 'ltr')
  assert.match(text(w, '.nav button[data-p="settings"]'), /Settings/)
})

test('study → build → check produces a runnable project without a key', async () => {
  const w = boot()
  await runFlow(w, { type: 'game', target: 'لعبة ثعبان', prompt: 'لعبة ثعبان' })
  const score = parseInt(text(w, '.score-ring span'), 10)
  assert.ok(score > 50, `similarity should be reasonable, got ${score}`)
  const frame = $(w, '#frame')
  assert.ok(frame, 'preview iframe is rendered')
  assert.ok(frame.srcdoc.length > 500, 'preview has generated HTML')
  assert.match(frame.srcdoc, /<canvas|<div class="grid|class="cell/)
})

test('generated apps never touch raw localStorage inside the sandboxed preview', async () => {
  const w = boot()
  await runFlow(w, { type: 'app', target: 'تطبيق مهام', prompt: 'تطبيق مهام' })
  const html = $(w, '#frame').srcdoc
  assert.match(html, /window\.__LS=/, 'storage shim is injected')
  assert.ok(!/[^.\w]localStorage\./.test(html.replace(/window\["local"\+"Storage"\]/g, '')),
    'no bare localStorage call survives')
})

test('results are persisted and reopening a project shows the same build', async () => {
  const w = boot()
  await runFlow(w)
  const firstScore = text(w, '.score-ring span')
  const firstHtml = $(w, '#frame').srcdoc
  const stored = JSON.parse(w.localStorage.getItem('ca_projects_v1'))
  assert.equal(stored.length, 1)
  assert.ok(stored[0].build?.files?.['index.html'], 'build is stored with the project')
  assert.ok(stored[0].analysis, 'study evidence is stored')
  assert.equal(stored[0].check.similarity, parseInt(firstScore, 10))

  $(w, '.nav button[data-p="projects"]').click()
  $(w, '[data-open]').click()
  await wait(200)
  assert.equal(text(w, '.score-ring span'), firstScore, 'same similarity after reopen')
  assert.equal($(w, '#frame').srcdoc, firstHtml, 'same generated page after reopen')
})

test('fullscreen preview opens as an in-app sheet (window.open is a no-op on Android)', async () => {
  const w = boot()
  await runFlow(w)
  $(w, '#rFull').click()
  const sheet = $(w, '.overlay.fullscreen')
  assert.ok(sheet, 'fullscreen sheet exists')
  assert.ok(sheet.querySelector('iframe').srcdoc.length > 500)
  sheet.querySelector('.icon-btn').click()
  assert.equal($(w, '.overlay'), null, 'sheet closes')
})

test('deleting a project uses the in-app sheet and can be cancelled', async () => {
  const w = boot()
  await runFlow(w)
  $(w, '.nav button[data-p="projects"]').click()
  $(w, '[data-del]').click()
  await wait(30)
  const sheet = $(w, '.overlay')
  assert.ok(sheet, 'confirm sheet is shown')
  sheet.querySelector('[data-close]').click()
  await wait(30)
  assert.equal($(w, '.overlay'), null)
  assert.equal(JSON.parse(w.localStorage.getItem('ca_projects_v1')).length, 1, 'cancel keeps the project')

  $(w, '[data-del]').click()
  await wait(30)
  $(w, '.overlay #ok').click()
  await wait(30)
  assert.equal(JSON.parse(w.localStorage.getItem('ca_projects_v1')).length, 0, 'confirm deletes it')
})

test('a full localStorage quota does not lose the newest project', async () => {
  const w = boot({ quotaFail: 1 })
  await runFlow(w)
  const stored = JSON.parse(w.localStorage.getItem('ca_projects_v1'))
  assert.ok(stored.length >= 1, 'project survived the quota error')
  assert.ok((stored[0].build?.files?.['index.html'] || '').length > 100)
})
