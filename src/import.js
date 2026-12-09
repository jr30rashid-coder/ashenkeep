// Import a real project archive (.zip) and analyse it on the device.
// Everything here runs locally: JSZip inflates in memory, the DOM parser reads
// the markup, and nothing is uploaded anywhere.
import JSZip from 'jszip'

const TEXT_EXT = /\.(html?|css|js|mjs|cjs|json|svg|txt|md|xml|webmanifest|map)$/i
const BIN_EXT = /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp3|wav|ogg|mp4|webm|wasm)$/i

const MAX_TOTAL = 60 * 1024 * 1024 // 60 MB inflated — beyond this a phone browser stalls
const MAX_TEXT_FILE = 2 * 1024 * 1024

export class ImportError extends Error {}
export const MAX_ARCHIVE_BYTES = 40 * 1024 * 1024

export async function readArchive(file, log = () => {}) {
  if (!file) throw new ImportError('NO_FILE')
  if (file.size > MAX_ARCHIVE_BYTES) throw new ImportError('TOO_LARGE')
  if (!/\.(zip|apk|cbz)$/i.test(file.name) && file.type && !/zip/.test(file.type)) {
    throw new ImportError('NOT_ZIP')
  }
  log(`📦 ${file.name} — ${(file.size / 1024).toFixed(0)} KB`, 'dim')

  let zip
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    throw new ImportError('BAD_ZIP')
  }

  const entries = []
  let total = 0
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir && !n.startsWith('__MACOSX/') && !n.endsWith('.DS_Store'))
  for (const path of names) {
    const f = zip.files[path]
    const size = f._data ? f._data.uncompressedSize || 0 : 0
    total += size
    if (total > MAX_TOTAL) throw new ImportError('TOO_BIG_INFLATED')
    const ext = (path.match(/\.[a-z0-9]+$/i) || [''])[0]
    let kind = 'other'
    if (TEXT_EXT.test(ext)) kind = 'text'
    else if (BIN_EXT.test(ext)) kind = 'binary'
    entries.push({ path, size, kind, file: f })
  }
  if (!entries.length) throw new ImportError('EMPTY')

  log(`  ✓ ${entries.length} files · ${(total / 1024 / 1024).toFixed(1)} MB`, 'ok')
  return { name: file.name, entries, total }
}

function depth(p) { return p.split('/').length }

export function pickEntry(entries) {
  const htmls = entries.filter((e) => /\.html?$/i.test(e.path))
  if (!htmls.length) return null
  const score = (e) => {
    let s = 0
    if (/^index\.html?$/i.test(e.path)) s += 100
    if (/\/index\.html?$/i.test(e.path)) s += 60
    s -= depth(e.path) * 5
    if (/node_modules|dist|build|vendor|test|example|demo|sample/i.test(e.path)) s -= 40
    return s
  }
  return htmls.sort((a, b) => score(b) - score(a))[0]
}

export async function loadText(entry) {
  if (!entry) return ''
  const text = await entry.file.async('text')
  return text.length > MAX_TEXT_FILE ? text.slice(0, MAX_TEXT_FILE) : text
}

const FRAMEWORKS = [
  ['Phaser', /phaser(\.min)?\.js|Phaser\./i],
  ['Three.js', /three(\.min)?\.js|THREE\./],
  ['p5.js', /p5(\.min)?\.js/i],
  ['React', /react(\.production)?(\.min)?\.js|__REACT|data-reactroot/i],
  ['Vue', /vue(\.global)?(\.min)?\.js|v-app|v-model/i],
  ['Tailwind', /tailwind/i],
  ['Bootstrap', /bootstrap(\.min)?\.css/i],
  ['jQuery', /jquery(\.min)?\.js|\$\(document\)/i],
  ['Kaboom', /kaboom/i],
  ['PixiJS', /pixi(\.min)?\.js|PIXI\./i],
]

/**
 * Read the archive as a project: entry page, inlined single-file HTML, detected
 * type, frameworks and a study-style analysis the builder can reuse.
 */
export async function analyseArchive(archive, log = () => {}) {
  const { entries } = archive
  const entry = pickEntry(entries)
  if (!entry) throw new ImportError('NO_HTML')
  log(`  → entry: ${entry.path}`, 'dim')

  const html = await loadText(entry)
  const base = entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/') + 1) : ''
  const inlined = await inlineProject(archive, entry, html, log)
  const analysis = analyseHtml(inlined, entry.path)
  const frameworks = FRAMEWORKS.filter(([, re]) => re.test(inlined) || entries.some((e) => re.test(e.path))).map(([n]) => n)

  const assets = { html: 0, css: 0, js: 0, img: 0, font: 0, other: 0 }
  for (const e of entries) {
    if (/\.html?$/i.test(e.path)) assets.html++
    else if (/\.css$/i.test(e.path)) assets.css++
    else if (/\.m?js$/i.test(e.path)) assets.js++
    else if (/\.(png|jpe?g|gif|webp|avif|ico|svg)$/i.test(e.path)) assets.img++
    else if (/\.(woff2?|ttf|otf)$/i.test(e.path)) assets.font++
    else assets.other++
  }

  const missing = []
  const htmlDoc = new DOMParser().parseFromString(html, 'text/html')
  for (const el of htmlDoc.querySelectorAll('script[src],link[rel=stylesheet][href],img[src]')) {
    const ref = el.getAttribute('src') || el.getAttribute('href')
    if (!ref || /^(https?:|data:|\/\/|#)/i.test(ref)) continue
    const clean = ref.split('?')[0].replace(/^\.?\//, '')
    if (!entries.some((e) => e.path === clean || e.path === base + clean || e.path.endsWith('/' + clean))) missing.push(ref)
  }
  if (missing.length) log(`  ⚠ ${missing.length} referenced file(s) not found in the archive`, 'warn')

  log(`  ✓ ${analysis.title || entry.path} · ${frameworks.join(', ') || 'no framework detected'}`, 'ok')
  return {
    entry: entry.path,
    base,
    html,
    inlined,
    analysis,
    frameworks,
    assets,
    missing,
    type: detectType(inlined, entry.path),
    tree: entries.slice(0, 60).map((e) => e.path),
  }
}

export function detectType(html, path = '') {
  const h = String(html)
  if (/<canvas|requestAnimationFrame|Phaser|kaboom|PIXI|THREE\./i.test(h) && /(score|level|player|game|مراحل|نقاط)/i.test(h)) return 'game'
  if (/(todo|tasks|notes|ملاحظ|مهام|localStorage|calculator|حاسب)/i.test(h) && /<input|<textarea|<button/i.test(h)) return 'app'
  if (/\.html?$/i.test(path) && !/<canvas/i.test(h)) return 'website'
  return 'website'
}

/** Analyse markup the same way the live Study phase does, but offline. */
export function analyseHtml(html, sourceName = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const title = (doc.querySelector('title')?.textContent || '').trim() ||
    (doc.querySelector('h1')?.textContent || '').trim() || sourceName.replace(/.*\//, '').replace(/\.html?$/i, '')
  const description = (doc.querySelector('meta[name="description"]')?.getAttribute('content') || '').trim()
  const headings = [...doc.querySelectorAll('h1,h2,h3')].map((h) => h.textContent.trim()).filter(Boolean).slice(0, 12)
  const paragraphs = [...doc.querySelectorAll('p')].map((p) => p.textContent.trim()).filter(Boolean).slice(0, 8)
  const links = [...doc.querySelectorAll('a[href]')].map((a) => ({ text: a.textContent.trim().slice(0, 60), href: a.getAttribute('href') })).filter((l) => l.text).slice(0, 12)
  const buttons = [...doc.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean).slice(0, 10)

  const colors = new Set()
  for (const m of html.match(/#[0-9a-fA-F]{3,8}\b/g) || []) colors.add(m.toLowerCase())
  for (const m of html.match(/rgba?\([\d\s.,%]+\)/g) || []) colors.add(m)
  const fonts = new Set()
  for (const m of html.match(/font-family\s*:\s*([^;}]+)/gi) || []) {
    const fam = m.replace(/font-family\s*:\s*/i, '').replace(/["']/g, '').trim().slice(0, 60)
    if (fam) fonts.add(fam)
  }

  const textLen = (doc.body?.textContent || '').replace(/\s+/g, ' ').trim().length
  const evidence = [
    { k: 'source', v: sourceName || 'archive', conf: 'high' },
    { k: 'title', v: title || '—', conf: title ? 'high' : 'low' },
    { k: 'headings', v: `${headings.length} headings`, conf: headings.length ? 'high' : 'low' },
    { k: 'colors', v: `${colors.size} colours`, conf: colors.size ? 'high' : 'low' },
    { k: 'text', v: `~${textLen} chars of visible text`, conf: 'high' },
  ]
  return {
    url: '', title, description, headings, paragraphs, links, buttons,
    colors: [...colors].slice(0, 14), fonts: [...fonts].slice(0, 6),
    images: [...doc.querySelectorAll('img[src]')].map((i) => i.getAttribute('src')).slice(0, 10),
    scripts: [], textLen, evidence, live: false,
    coverage: Math.min(100, 55 + colors.size * 3 + Math.min(headings.length, 8) * 3),
  }
}

/**
 * Merge a multi-file project into one self-contained HTML document:
 * local CSS becomes <style>, local JS becomes inline <script>, small local
 * images become data URIs. This is what makes an imported folder runnable.
 */
export async function inlineProject(archive, entry, html, log = () => {}) {
  const byPath = new Map(archive.entries.map((e) => [e.path, e]))
  const base = entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/') + 1) : ''
  const find = (ref) => {
    if (!ref) return null
    const clean = decodeURIComponent(ref.split('?')[0].split('#')[0]).replace(/^\.?\//, '')
    return byPath.get(clean) || byPath.get(base + clean) ||
      archive.entries.find((e) => e.path.endsWith('/' + clean)) || null
  }

  const doc = new DOMParser().parseFromString(html, 'text/html')
  let inlinedCss = 0, inlinedJs = 0, inlinedImg = 0, skipped = 0

  for (const link of [...doc.querySelectorAll('link[rel=stylesheet][href]')]) {
    const href = link.getAttribute('href')
    if (/^(https?:|data:|\/\/)/i.test(href)) { skipped++; continue }
    const f = find(href)
    if (!f) { skipped++; continue }
    const css = await loadText(f)
    const style = doc.createElement('style')
    style.setAttribute('data-from', f.path)
    style.textContent = css.replace(/url\((['"]?)([^)'"]+)\1\)/g, (m, q, u) => {
      if (/^(https?:|data:|#)/i.test(u)) return m
      const asset = find(u)
      return asset ? m : m
    })
    link.replaceWith(style)
    inlinedCss++
  }

  for (const script of [...doc.querySelectorAll('script[src]')]) {
    const src = script.getAttribute('src')
    if (/^(https?:|data:|\/\/)/i.test(src) || script.type === 'module' && /^(https?:|\/\/)/.test(src)) { skipped++; continue }
    const f = find(src)
    if (!f) { skipped++; continue }
    if (script.type === 'module') { skipped++; continue } // keep module graphs intact
    const js = await loadText(f)
    const el = doc.createElement('script')
    for (const attr of script.attributes) el.setAttribute(attr.name, attr.value)
    el.removeAttribute('src')
    el.setAttribute('data-from', f.path)
    el.textContent = js
    script.replaceWith(el)
    inlinedJs++
  }

  for (const img of [...doc.querySelectorAll('img[src]')]) {
    const src = img.getAttribute('src')
    if (/^(https?:|data:|\/\/)/i.test(src)) continue
    const f = find(src)
    if (!f || f.size > 400 * 1024) { skipped++; continue }
    try {
      const b64 = await f.file.async('base64')
      const ext = (f.path.match(/\.(\w+)$/) || [, 'png'])[1].toLowerCase()
      const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`
      img.setAttribute('src', `data:${mime};base64,${b64}`)
      inlinedImg++
    } catch { skipped++ }
  }

  log(`  ✓ inlined ${inlinedCss} CSS · ${inlinedJs} JS · ${inlinedImg} images${skipped ? ` · ${skipped} kept external` : ''}`, 'ok')
  return '<!doctype html>\n' + doc.documentElement.outerHTML
}
