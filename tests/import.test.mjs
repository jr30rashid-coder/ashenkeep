// Archive import: real ZIP inflation, entry detection, asset inlining and type
// detection — the pipeline behind the new "Import" screen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import JSZip from 'jszip'
import { readArchive, analyseArchive, inlineProject, detectType, pickEntry } from '../src/import.js'

const dom = new JSDOM('<!doctype html><html><body></body></html>')
globalThis.DOMParser = dom.window.DOMParser

async function makeZip(files) {
  const zip = new JSZip()
  for (const [path, content] of Object.entries(files)) zip.file(path, content)
  const blob = await zip.generateAsync({ type: 'nodebuffer' })
  return new File([blob], 'project.zip', { type: 'application/zip' })
}

const GAME_FILES = {
  'index.html': `<!doctype html><html><head><title>Neon Snake</title>
    <link rel="stylesheet" href="style.css"></head>
    <body><h1>Neon Snake</h1><canvas id="c" width="300" height="300"></canvas>
    <button id="start">Start</button><script src="game.js"></script></body></html>`,
  'style.css': ':root{--bg:#101820;--accent:#00ffaa}body{background:var(--bg);font-family:"Press Start 2P", monospace}',
  'game.js': 'const canvas=document.getElementById("c");let score=0;function loop(){requestAnimationFrame(loop)}loop();',
  'assets/logo.png': new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
}

test('reads a real archive and lists its files', async () => {
  const archive = await readArchive(await makeZip(GAME_FILES))
  assert.equal(archive.entries.length, 4)
  assert.ok(archive.entries.some((e) => e.path === 'style.css'))
  assert.equal(archive.entries.find((e) => e.path === 'game.js').kind, 'text')
})

test('rejects a non-zip payload instead of hanging', async () => {
  const bad = new File([new Uint8Array([1, 2, 3, 4])], 'notes.zip', { type: 'application/zip' })
  await assert.rejects(() => readArchive(bad), /BAD_ZIP/)
})

test('picks the shallow index.html and ignores vendored copies', () => {
  const entries = [
    { path: 'node_modules/pkg/index.html' },
    { path: 'dist/index.html' },
    { path: 'site/index.html' },
    { path: 'about.html' },
  ]
  assert.equal(pickEntry(entries).path, 'site/index.html')
})

test('infers the project type from the markup', () => {
  assert.equal(detectType('<canvas></canvas> requestAnimationFrame score', 'index.html'), 'game')
  assert.equal(detectType('<input id="t"><textarea></textarea> todo localStorage', 'index.html'), 'app')
  assert.equal(detectType('<h1>Hello</h1><p>Text</p>', 'index.html'), 'website')
})

test('inlines linked CSS/JS so the imported page runs standalone', async () => {
  const archive = await readArchive(await makeZip(GAME_FILES))
  const entry = pickEntry(archive.entries)
  const html = await archive.entries.find((e) => e.path === 'index.html').file.async('text')
  const inlined = await inlineProject(archive, entry, html, () => {})
  assert.ok(!/href="style\.css"/.test(inlined), 'stylesheet link replaced')
  assert.match(inlined, /--accent:#00ffaa/, 'CSS content inlined')
  assert.ok(!/src="game\.js"/.test(inlined), 'script src replaced')
  assert.match(inlined, /requestAnimationFrame/, 'JS content inlined')
})

test('analyses the archive into study-style evidence', async () => {
  const archive = await readArchive(await makeZip(GAME_FILES))
  const result = await analyseArchive(archive, () => {})
  assert.equal(result.type, 'game')
  assert.equal(result.entry, 'index.html')
  assert.equal(result.analysis.title, 'Neon Snake')
  assert.ok(result.analysis.colors.includes('#00ffaa'))
  assert.ok(result.analysis.fonts.join(' ').includes('Press Start 2P'))
  assert.equal(result.assets.css, 1)
  assert.equal(result.assets.js, 1)
  assert.equal(result.assets.img, 1)
  assert.deepEqual(result.missing, [], 'all referenced files were found')
})
