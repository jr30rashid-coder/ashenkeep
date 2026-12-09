// Check phase: compare generated build vs studied original.
function tokens(s) {
  return new Set(String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2))
}
function overlap(a, b) {
  if (!a.size || !b.size) return 0
  let hit = 0
  for (const w of a) if (b.has(w)) hit++
  return hit / Math.max(a.size, b.size)
}
function colorOverlap(a, b) {
  // #fff and #ffffff are the same colour; compare expanded forms.
  const norm = (c) => {
    let v = String(c).toLowerCase().replace(/\s/g, '')
    if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + v.slice(1).split('').map((ch) => ch + ch).join('')
    return v
  }
  const A = new Set((a || []).map(norm)), B = new Set((b || []).map(norm))
  if (!A.size || !B.size) return 0
  let hit = 0
  for (const c of A) if (B.has(c)) hit++
  return hit / Math.max(A.size, B.size)
}

export function checkBuild(analysis, build, log, type = 'website') {
  log('🔍 comparing build vs original…', 'dim')
  const html = build.files['index.html'] || ''
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const genTitle = (doc.querySelector('title')?.textContent || '').trim()
  const genHeadings = [...doc.querySelectorAll('h1,h2,h3')].map(h => h.textContent.trim()).filter(Boolean)
  const genText = (doc.body?.textContent || '').replace(/\s+/g, ' ').trim()
  const genColors = new Set()
  for (const m of html.match(/#[0-9a-fA-F]{3,8}\b/g) || []) {
    let v = m.toLowerCase()
    if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + v.slice(1).split('').map((ch) => ch + ch).join('')
    genColors.add(v)
  }

  const checks = []
  const titleScore = analysis.title && genTitle ? (genTitle.toLowerCase().includes(analysis.title.toLowerCase().slice(0, 8)) || analysis.title.toLowerCase().includes(genTitle.toLowerCase().slice(0, 8)) ? 1 : 0.4) : (genTitle ? 0.5 : 0)
  checks.push({ name: 'title', ok: titleScore >= 0.8, detail: `“${genTitle || '—'}” vs “${analysis.title || '—'}”`, score: titleScore })

  const headScore = overlap(tokens((analysis.headings || []).join(' ')), tokens(genHeadings.join(' ')))
  checks.push({ name: 'headings', ok: headScore >= 0.3, detail: `${genHeadings.length} headings generated`, score: headScore })

  const textScore = overlap(tokens((analysis.paragraphs || []).join(' ')), tokens(genText))
  checks.push({ name: 'text', ok: textScore >= 0.15, detail: `visible text overlap ${(textScore * 100).toFixed(0)}%`, score: textScore })

  const colScore = colorOverlap(analysis.colors, [...genColors])
  checks.push({ name: 'colors', ok: colScore >= 0.2, detail: `${genColors.size} colours in build`, score: colScore })

  let structScore, structDetail
  if (type === 'game') {
    const surface = doc.querySelector('canvas') ? 0.5 : /addEventListener|\.onclick/.test(html) ? 0.3 : 0.1
    structScore = surface
      + (doc.querySelector('script') ? 0.3 : 0)
      + (doc.querySelector('button') ? 0.2 : 0.1)
    structDetail = 'game surface + controls + game loop'
  } else if (type === 'app') {
    const btns = doc.querySelectorAll('button').length
    // A calculator has no text inputs but is still a complete app: a keypad of
    // buttons counts as the interactive surface.
    const keypad = /createElement\(\s*["']button/.test(html) || /keypad|keys\s*=/.test(html)
    structScore = (doc.querySelector('input, textarea, select') ? 0.35 : (btns >= 4 || keypad) ? 0.35 : 0.1)
      + (/onclick|addEventListener/.test(html) ? 0.35 : 0)
      + (/localStorage|__LS/.test(html) ? 0.3 : 0.1)
    structDetail = 'inputs/keypad + event handlers + local storage'
  } else {
    structScore = (doc.querySelector('header') ? 0.3 : 0) + (doc.querySelector('footer') ? 0.3 : 0) + (doc.querySelector('nav, .pad, canvas, input, textarea') ? 0.4 : 0.1)
    structDetail = 'header/footer/nav present'
  }
  checks.push({ name: 'structure', ok: structScore >= 0.5, detail: structDetail, score: structScore })

  // Text overlap is only meaningful for sites; games/apps intentionally rewrite UI copy.
  const weights = type === 'website'
    ? { title: 0.2, headings: 0.2, text: 0.2, colors: 0.2, structure: 0.2 }
    : { title: 0.25, headings: 0.15, text: 0.0, colors: 0.2, structure: 0.4 }
  let total = 0
  let wsum = 0
  for (const c of checks) { const w = weights[c.name] || 0; total += c.score * w; wsum += w }
  total = wsum ? total / wsum : 0
  const similarity = Math.round(total * 100)
  log(`  ✓ similarity ${similarity}%`, similarity >= 70 ? 'ok' : 'warn')

  const diffs = checks.filter(c => !c.ok).map(c => c.name)
  return { similarity, checks, diffs }
}
