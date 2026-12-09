// Export targets: single file, installable PWA bundle, and the Gradle project
// that turns the result into a real APK.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import JSZip from 'jszip'
import { buildPwaBundle, buildAndroidProject, singleFileHtml } from '../src/exporters.js'

const dom = new JSDOM('<!doctype html><html><body></body></html>')
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.atob = (s) => Buffer.from(s, 'base64').toString('binary')

const build = {
  files: { 'index.html': '<!doctype html><html><head></head><body><h1>Neon Snake</h1><canvas></canvas></body></html>' },
  entry: 'index.html',
  engine: 'offline',
}

test('single file export keeps the page and injects a title', () => {
  const html = singleFileHtml(build, 'Neon Snake')
  assert.match(html, /<title>Neon Snake<\/title>/)
  assert.match(html, /<canvas>/)
})

test('PWA bundle is installable: manifest, service worker and icons', async () => {
  const zip = await buildPwaBundle({ build, title: 'Neon Snake', colors: ['#101820', '#00ffaa'] })
  const names = Object.keys(zip.files)
  const root = names[0].split('/')[0]
  assert.ok(names.some((n) => n.endsWith('index.html')))
  assert.ok(names.some((n) => n.endsWith('sw.js')))
  assert.ok(names.some((n) => n.endsWith('manifest.webmanifest')))

  const manifest = JSON.parse(await zip.file(`${root}/manifest.webmanifest`).async('text'))
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.theme_color, '#101820')
  assert.ok(manifest.icons.length >= 2)

  const index = await zip.file(`${root}/index.html`).async('text')
  assert.match(index, /serviceWorker/, 'index registers the service worker')
})

test('Android export is a complete Gradle project with a CI workflow', async () => {
  const zip = await buildAndroidProject({ build, title: 'Neon Snake', colors: ['#101820', '#00ffaa'] })
  const paths = Object.keys(zip.files)
  for (const required of [
    'settings.gradle',
    'build.gradle',
    'gradle.properties',
    'app/build.gradle',
    'app/src/main/AndroidManifest.xml',
    'app/src/main/java/ai/storyteller/player/MainActivity.java',
    'app/src/main/assets/www/index.html',
    '.github/workflows/build-apk.yml',
    'README.md',
  ]) {
    assert.ok(paths.includes(required), `missing ${required}`)
  }

  const manifest = await zip.file('app/src/main/AndroidManifest.xml').async('text')
  assert.match(manifest, /android:name="\.MainActivity"/)
  assert.match(manifest, /android.intent.category.LAUNCHER/)

  const activity = await zip.file('app/src/main/java/ai/storyteller/player/MainActivity.java').async('text')
  assert.match(activity, /setJavaScriptEnabled\(true\)/)
  assert.match(activity, /setDomStorageEnabled\(true\)/, 'generated apps keep their localStorage state')
  assert.match(activity, /file:\/\/\/android_asset\/www\/index\.html/)

  const appGradle = await zip.file('app/build.gradle').async('text')
  assert.match(appGradle, /applicationId 'ai\.storyteller\.player'/)
  assert.match(appGradle, /minSdk 22/)

  const workflow = await zip.file('.github/workflows/build-apk.yml').async('text')
  assert.match(workflow, /assembleDebug/)
  assert.match(workflow, /upload-artifact/)

  const game = await zip.file('app/src/main/assets/www/index.html').async('text')
  assert.match(game, /Neon Snake/)
})

test('exported project can be rebuilt as a zip blob', async () => {
  const zip = await buildAndroidProject({ build, title: 'X', colors: [] })
  const buffer = await zip.generateAsync({ type: 'nodebuffer' })
  const reopened = await JSZip.loadAsync(buffer)
  assert.ok(Object.keys(reopened.files).length > 8)
})
