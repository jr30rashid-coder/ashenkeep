// Study phase: inspect a website target with real fetch + DOM parsing.
// Falls back to a clearly-labelled demo analysis when CORS/network blocks the fetch.
const PROXIES = [
  (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`,
  (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
]

function looksLikeUrl(s) {
  return /^https?:\/\//i.test(s.trim()) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s.trim())
}
function normUrl(s) {
  s = s.trim()
  if (/^https?:\/\//i.test(s)) return s
  return 'https://' + s
}

export async function studyTarget(target, type, mode, log) {
  const started = Date.now()
  const isUrl = looksLikeUrl(target)
  const url = isUrl ? normUrl(target) : ''

  if (isUrl) {
    log(`🌐 ${url}`, 'dim')
    for (const make of PROXIES) {
      const ctrl = new AbortController()
      const to = setTimeout(() => ctrl.abort(), 12000)
      try {
        log('  → fetching via proxy…', 'dim')
        const res = await fetch(make(url), { signal: ctrl.signal })
        if (!res.ok) throw new Error('HTTP ' + res.status)
        const html = await res.text()
        if (!html || html.length < 200) throw new Error('empty response')
        log(`  ✓ fetched ${html.length} bytes`, 'ok')
        const analysis = analyseHtml(html, url, mode)
        analysis.live = true
        analysis.durationMs = Date.now() - started
        return analysis
      } catch (e) {
        log(`  ✗ ${e.name === 'AbortError' ? 'timeout after 12s' : e.message}`, 'warn')
      } finally {
        clearTimeout(to)
      }
    }
    log('⚠ direct fetch blocked — demo analysis from URL + description', 'warn')
    const demo = demoAnalysis(url, target, type, mode)
    demo.durationMs = Date.now() - started
    return demo
  }

  log('📝 description target — analysing from prompt', 'dim')
  const demo = demoAnalysis('', target, type, mode)
  demo.durationMs = Date.now() - started
  return demo
}

function analyseHtml(html, url, mode) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const title = (doc.querySelector('title')?.textContent || '').trim().slice(0, 120)
  const desc = (doc.querySelector('meta[name="description"]')?.getAttribute('content') || '').trim().slice(0, 300)
  const headings = [...doc.querySelectorAll('h1,h2,h3')].map(h => h.textContent.trim()).filter(Boolean).slice(0, 12)
  const paragraphs = [...doc.querySelectorAll('p')].map(p => p.textContent.trim()).filter(Boolean).slice(0, 8)
  const links = [...doc.querySelectorAll('a[href]')].map(a => ({ text: a.textContent.trim().slice(0, 60), href: a.getAttribute('href') })).filter(l => l.text).slice(0, 14)
  const images = [...doc.querySelectorAll('img')].map(i => i.getAttribute('src') || '').filter(Boolean).slice(0, 10)
  const buttons = [...doc.querySelectorAll('button,a.btn,input[type=submit]')].map(b => (b.textContent || b.value || '').trim()).filter(Boolean).slice(0, 10)

  // Colours from inline styles + style tags
  const colorSet = new Set()
  const hexRe = /#[0-9a-fA-F]{3,8}\b/g
  const rgbRe = /rgba?\([\d\s.,%]+\)/g
  for (const m of html.match(hexRe) || []) colorSet.add(m.toLowerCase())
  for (const m of html.match(rgbRe) || []) colorSet.add(m)
  const colors = [...colorSet].slice(0, 14)

  // Fonts
  const fontSet = new Set()
  for (const m of html.match(/font-family\s*:\s*([^;}]+)/gi) || []) {
    const f = m.replace(/font-family\s*:\s*/i, '').replace(/["']/g, '').trim().slice(0, 60)
    if (f) fontSet.add(f)
  }
  for (const l of doc.querySelectorAll('link[href*="fonts.googleapis"]')) fontSet.add(l.getAttribute('href').slice(0, 80))
  const fonts = [...fontSet].slice(0, 6)

  const scripts = [...doc.querySelectorAll('script[src]')].map(s => s.getAttribute('src')).slice(0, 10)
  const textLen = (doc.body?.textContent || '').replace(/\s+/g, ' ').trim().length

  const evidence = []
  evidence.push({ k: 'title', v: title || '(no title)', conf: title ? 'high' : 'low' })
  if (desc) evidence.push({ k: 'description', v: desc, conf: 'high' })
  evidence.push({ k: 'headings', v: `${headings.length} headings`, conf: headings.length ? 'high' : 'low' })
  evidence.push({ k: 'colors', v: `${colors.length} colours found`, conf: colors.length ? 'high' : 'mid' })
  evidence.push({ k: 'fonts', v: fonts.join(', ') || 'system fonts', conf: fonts.length ? 'high' : 'mid' })
  evidence.push({ k: 'links', v: `${links.length} links`, conf: 'high' })
  evidence.push({ k: 'images', v: `${images.length} images`, conf: 'high' })
  evidence.push({ k: 'text', v: `~${textLen} chars of visible text`, conf: 'high' })
  if (mode === 'deep') {
    evidence.push({ k: 'scripts', v: `${scripts.length} external scripts (Deep mode reads them)`, conf: 'mid' })
  } else {
    evidence.push({ k: 'clean-room', v: 'Clean room: page source inspected as a visitor sees it; no code copied', conf: 'high' })
  }

  return {
    url, title, description: desc, headings, paragraphs, links, images, buttons,
    colors, fonts, scripts, textLen, evidence, live: true,
    coverage: Math.min(100, 40 + colors.length * 3 + headings.length * 4 + (title ? 10 : 0)),
  }
}

function demoAnalysis(url, target, type, mode) {
  let host = ''
  try { host = url ? new URL(url).hostname : '' } catch {}
  const name = host ? host.replace(/^www\./, '').split('.')[0] : (target || 'My Project').slice(0, 40)
  const pretty = name.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  const palettes = [
    ['#0b1220', '#2d81ff', '#ffffff', '#e8eefc', '#ffb43c'],
    ['#111827', '#10b981', '#f9fafb', '#e5e7eb', '#f59e0b'],
    ['#1e1b4b', '#8b5cf6', '#ffffff', '#ede9fe', '#f472b6'],
    ['#0f172a', '#38bdf8', '#f8fafc', '#e2e8f0', '#fb7185'],
  ]
  const colors = palettes[Math.abs([...name].reduce((a, c) => a + c.charCodeAt(0), 0)) % palettes.length]
  return {
    url, title: pretty, description: target.slice(0, 200),
    headings: [pretty, 'Welcome', 'Features', 'Get started'],
    paragraphs: [target.slice(0, 300)],
    links: [{ text: 'Home', href: '#' }, { text: 'About', href: '#' }, { text: 'Contact', href: '#' }],
    images: [], buttons: ['Get started', 'Learn more'],
    colors, fonts: ['system-ui, sans-serif'], scripts: [],
    textLen: target.length, live: false,
    evidence: [
      { k: 'source', v: host ? `Domain: ${host}` : 'Description only', conf: 'mid' },
      { k: 'title', v: pretty, conf: 'mid' },
      { k: 'colors', v: `${colors.length} suggested colours (demo palette)`, conf: 'low' },
      { k: 'mode', v: mode === 'deep' ? 'Deep (demo)' : 'Clean room (demo)', conf: 'mid' },
    ],
    coverage: 45,
  }
}

export { looksLikeUrl }
