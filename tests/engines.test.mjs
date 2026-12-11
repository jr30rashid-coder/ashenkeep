import test from 'node:test'
import assert from 'node:assert/strict'
import { ENGINES, ENGINE_IDS, matchEngine, engineById, buildGameHtml } from '../src/engines.js'

const theme = { c0: '#0b1220', c1: '#2d81ff', c2: '#ffffff', c3: '#e8eefc', font: 'Cairo, sans-serif' }

function scripts(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
}

test('engine registry: 13 distinct engines with keys and labels', () => {
  assert.ok(ENGINES.length >= 13, `expected 13+ engines, got ${ENGINES.length}`)
  assert.equal(new Set(ENGINE_IDS).size, ENGINES.length, 'engine ids are unique')
  for (const e of ENGINES) {
    assert.ok(e.id && e.label, `${e.id} has id + label`)
    assert.ok(e.keys.length >= 2, `${e.id} has prompt keywords`)
    assert.equal(typeof e.make, 'function')
  }
})

test('every engine renders a self-contained, playable page', () => {
  for (const e of ENGINES) {
    const html = buildGameHtml(e.id, theme, 'لعبتي').html
    assert.match(html, /^<!doctype html>/i, `${e.id}: doctype`)
    assert.match(html, /<html lang="ar" dir="rtl">/, `${e.id}: Arabic RTL`)
    assert.match(html, /name="viewport"/, `${e.id}: mobile viewport`)
    assert.ok(html.includes(theme.c1), `${e.id}: uses studied accent colour`)
    assert.ok(!html.includes('${'), `${e.id}: no unresolved template placeholders`)
    // A playable surface: canvas drawing or an interactive DOM grid.
    assert.ok(/<canvas|class="grid|class="board|class="opts/.test(html), `${e.id}: has a game surface`)
    assert.ok(/localStorage|addEventListener|onclick/.test(html), `${e.id}: has interaction`)
  }
})

test('generated game scripts are syntactically valid JavaScript', () => {
  for (const e of ENGINES) {
    const html = buildGameHtml(e.id, theme, 'لعبتي').html
    const js = scripts(html)
    assert.ok(js.length >= 1, `${e.id}: has inline script`)
    for (const block of js) {
      assert.doesNotThrow(() => new Function(block), `${e.id}: script parses`)
    }
  }
})

test('prompt keywords pick the matching engine (Arabic + English)', () => {
  const cases = [
    ['لعبة ثعبان', 'snake'],
    ['لعبة 2048', '2048'],
    ['لعبة ذاكرة للأطفال', 'memory'],
    ['لعبة بريك أوت بالطوب', 'breakout'],
    ['لعبة منصات وقفز', 'platformer'],
    ['لعبة فضاء وإطلاق', 'shooter'],
    ['لعبة جري لا نهائي', 'runner'],
    ['لعبة طائر بين الأنابيب', 'flappy'],
    ['لعبة تنس', 'pong'],
    ['لعبة كويز أسئلة', 'quiz'],
    ['لعبة تتريس مكعبات', 'tetris'],
    ['لعبة متاهة', 'maze'],
    ['لعبة سباق سيارات', 'racing'],
    ['endless runner game', 'runner'],
    ['space shooter', 'shooter'],
    ['quiz trivia', 'quiz'],
    ['car racing', 'racing'],
  ]
  for (const [prompt, id] of cases) {
    const hit = matchEngine(prompt)
    assert.ok(hit, `"${prompt}" matches an engine`)
    assert.equal(hit.id, id, `"${prompt}" → ${id} (got ${hit.id})`)
  }
})

test('the longest keyword wins, so specific prompts beat generic ones', () => {
  assert.equal(matchEngine('لعبة سباق سيارات سريعة').id, 'racing')
  assert.equal(matchEngine('لعبة منصات تشبه ماريو').id, 'platformer')
  assert.equal(matchEngine('لعبة كرة ومضرب').id, 'breakout')
})

test('unknown prompts still get a playable classic instead of nothing', () => {
  const hit = matchEngine('شيء غريب تماما')
  assert.equal(hit, null, 'no false match')
  const html = buildGameHtml(ENGINES[0].id, theme, 'لعبتي').html
  assert.ok(html.includes('<canvas'), 'fallback engine renders a canvas')
  assert.ok(engineById('nope') === null)
})

test('the generated HTML is sandbox-safe (no bare localStorage calls)', async () => {
  const { hardenForSandbox } = await import('../src/builder.js')
  for (const e of ENGINES) {
    const hardened = hardenForSandbox(buildGameHtml(e.id, theme, 'لعبتي').html)
    assert.match(hardened, /window\.__LS=/, `${e.id}: storage shim injected`)
    const stripped = hardened.replace(/window\["local"\+"Storage"\]/g, '')
    assert.ok(!/[^.\w]localStorage\./.test(stripped), `${e.id}: no bare localStorage call`)
  }
})

/* ------------------------------------------------------------------ */
/* Runtime: every engine must actually run, not just parse            */
/* ------------------------------------------------------------------ */

import { JSDOM, VirtualConsole } from 'jsdom'

test('every engine runs its game loop and reacts to input without errors', () => {
  const ctxStub = new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'canvas') return null
        if (['fillStyle', 'strokeStyle', 'lineWidth', 'font', 'globalAlpha'].includes(k)) return ''
        return () => ({})
      },
      set: () => true,
    },
  )

  for (const e of ENGINES) {
    const html = buildGameHtml(e.id, theme, 'لعبتي').html
    const errors = []
    const vc = new VirtualConsole()
    vc.on('jsdomError', (d) => errors.push(String(d && d.message)))
    const queue = []
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      virtualConsole: vc,
      beforeParse(win) {
        win.HTMLCanvasElement.prototype.getContext = () => ctxStub
        win.requestAnimationFrame = (cb) => queue.push(cb)
        win.cancelAnimationFrame = () => {}
      },
    })
    const w = dom.window

    for (let frame = 0; frame < 40; frame++) {
      for (const cb of queue.splice(0, queue.length)) cb(frame * 16)
      if (frame === 2) {
        const start = w.document.querySelector('#go, #new, #start')
        if (start) start.click()
      }
      if (frame === 6) {
        // move + act, the way a finger would
        for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ']) {
          w.dispatchEvent(new w.KeyboardEvent('keydown', { key }))
        }
        const tap = w.document.querySelector('.opt, .card, .pad button')
        if (tap) tap.click()
      }
      if (frame === 30) {
        const cv = w.document.querySelector('canvas')
        if (cv) {
          const down = new w.Event('touchstart')
          down.touches = [{ clientX: 140, clientY: 140 }]
          down.changedTouches = down.touches
          cv.dispatchEvent(down)
          const up = new w.Event('touchend')
          up.touches = [{ clientX: 150, clientY: 200 }]
          up.changedTouches = up.touches
          cv.dispatchEvent(up)
        }
      }
    }

    assert.deepEqual(errors, [], `${e.id}: no runtime errors`)
    assert.ok(w.document.body.textContent.length > 20, `${e.id}: renders text`)
    w.close()
  }
})
