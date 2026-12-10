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

/* ------------------------- on-device APK packaging ------------------------ */

import { generateKeyPair, verifyJarSignature } from '../src/apksign.js'
import { buildSignedApk } from '../src/exporters.js'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

async function fakeShell() {
  const zip = new JSZip()
  zip.file('AndroidManifest.xml', new Uint8Array([3, 0, 8, 0, 1, 2]))   // pretend binary AXML
  zip.file('classes.dex', new Uint8Array([100, 101, 120, 10, 48, 51, 53]))
  zip.file('resources.arsc', new Uint8Array([2, 0, 12, 0]))
  zip.file('assets/www/index.html', '<h1>placeholder</h1>')
  zip.file('META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\r\n')
  zip.file('META-INF/CERT.RSA', new Uint8Array([1, 2, 3]))
  zip.file('META-INF/CERT.SF', new Uint8Array([4, 5, 6]))
  return zip.generateAsync({ type: 'nodebuffer' })
}

test('signed APK keeps the shell, swaps the entry page and strips old signatures', async () => {
  const shell = await fakeShell()
  const keyPair = await generateKeyPair()
  const blob = await buildSignedApk({ build, title: 'Neon Snake', keyPair, shellBuffer: shell.toArrayBuffer ? shell.toArrayBuffer() : shell })

  const apk = await JSZip.loadAsync(await blob.arrayBuffer())
  const paths = Object.keys(apk.files)
  assert.ok(paths.includes('AndroidManifest.xml'), 'manifest preserved')
  assert.ok(paths.includes('classes.dex'), 'dex preserved')
  assert.ok(paths.includes('META-INF/MANIFEST.MF') && paths.includes('META-INF/CERT.SF') && paths.includes('META-INF/CERT.RSA'), 'signature files written')

  const entry = await apk.file('assets/www/index.html').async('text')
  assert.match(entry, /Neon Snake/)
  assert.ok(!/placeholder/.test(entry), 'shell placeholder replaced')
  assert.ok(!/CERT\.RSA/.test(await apk.file('META-INF/MANIFEST.MF').async('text')), 'META-INF is not itself listed in the manifest')

  // manifest digests must match the packaged bytes
  const files = {}
  for (const [p, entryFile] of Object.entries(apk.files)) {
    if (entryFile.dir || /^META-INF\//i.test(p)) continue
    files[p] = await entryFile.async('uint8array')
  }
  const sigFiles = {
    'META-INF/MANIFEST.MF': await apk.file('META-INF/MANIFEST.MF').async('uint8array'),
    'META-INF/CERT.SF': await apk.file('META-INF/CERT.SF').async('uint8array'),
    'META-INF/CERT.RSA': await apk.file('META-INF/CERT.RSA').async('uint8array'),
  }
  const problems = await verifyJarSignature(files, { ...sigFiles, 'META-INF/CERT.RSA': sigFiles['META-INF/CERT.RSA'] })
  assert.deepEqual(problems, [])
})

test('PKCS#7 signature verifies with openssl when available', async () => {
  const shell = await fakeShell()
  const keyPair = await generateKeyPair()
  const blob = await buildSignedApk({ build, title: 'OpenSSL Check', keyPair, shellBuffer: shell })
  const apk = await JSZip.loadAsync(await blob.arrayBuffer())
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apk-'))
  fs.writeFileSync(path.join(dir, 'CERT.RSA'), Buffer.from(await apk.file('META-INF/CERT.RSA').async('uint8array')))
  fs.writeFileSync(path.join(dir, 'CERT.SF'), Buffer.from(await apk.file('META-INF/CERT.SF').async('uint8array')))
  try {
    execFileSync('openssl', ['version'], { stdio: 'ignore' })
  } catch {
    return // openssl not installed; the digest chain above still covers us
  }
  const out = execFileSync('openssl', ['cms', '-verify', '-binary', '-inform', 'DER',
    '-in', path.join(dir, 'CERT.RSA'), '-content', path.join(dir, 'CERT.SF'), '-noverify', '-out', '/dev/null'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  void out
  const certs = execFileSync('openssl', ['pkcs7', '-inform', 'DER', '-in', path.join(dir, 'CERT.RSA'), '-print_certs'],
    { encoding: 'utf8' })
  assert.match(certs, /Craft Player/, 'self-signed certificate is embedded')
})
