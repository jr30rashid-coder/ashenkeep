// Regression tests for the save/export bridge. On the phone every export goes
// through src/platform.js; a broken native path meant files were never written
// even though the UI said "saved". These tests drive the exact bridge contract.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import * as esbuild from 'esbuild'

const bundle = await esbuild.build({
  entryPoints: ['src/platform.js'],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'Platform',
  loader: { '.css': 'empty' },
  logLevel: 'silent',
})
const code = bundle.outputFiles[0].text

const PLUGIN_HEADERS = [
  { name: 'SaveFile', methods: [{ name: 'save', rtype: 'promise' }] },
  { name: 'Filesystem', methods: [{ name: 'writeFile', rtype: 'promise' }] },
  { name: 'Share', methods: [{ name: 'share', rtype: 'promise' }] },
  { name: 'App', methods: [{ name: 'addListener', rtype: 'callback' }] },
]

function bootNative(handler) {
  const calls = []
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://app.test/',
    runScripts: 'outside-only',
    beforeParse(win) {
      // These two globals are what Capacitor uses to detect the Android WebView.
      win.androidBridge = {}
      win.Capacitor = {
        PluginHeaders: PLUGIN_HEADERS,
        nativePromise(plugin, method, options) {
          calls.push({ plugin, method, options })
          return handler(plugin, method, options)
        },
        nativeCallback() {
          return 'cb-1'
        },
      }
    },
  })
  dom.window.eval(code)
  return { win: dom.window, calls }
}

function bootWeb() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://app.test/',
    runScripts: 'outside-only',
  })
  const clicks = []
  dom.window.HTMLAnchorElement.prototype.click = function () {
    clicks.push({ download: this.download })
  }
  dom.window.URL.createObjectURL = () => 'blob:test'
  dom.window.URL.revokeObjectURL = () => {}
  dom.window.eval(code)
  return { win: dom.window, clicks }
}

const file = (win) => new win.Blob(['hello craft'], { type: 'application/zip' })

test('native save writes into the public Downloads folder via the SaveFile plugin', async () => {
  const { win, calls } = bootNative(async (plugin) => {
    if (plugin === 'SaveFile') return { uri: 'content://downloads/42', path: 'Downloads/Craft Anything/game.zip' }
    throw new Error('unexpected ' + plugin)
  })
  const res = await win.Platform.saveFile({ blob: file(win), filename: 'game.zip', mime: 'application/zip', title: 't' })
  assert.equal(res.via, 'downloads')
  assert.equal(res.native, true)
  assert.match(res.location, /Downloads/)
  assert.equal(calls[0].plugin, 'SaveFile')
  assert.equal(calls[0].method, 'save')
  assert.equal(calls[0].options.name, 'game.zip')
  assert.equal(calls[0].options.mime, 'application/zip')
  // Base64 must be a real payload, not a data: URL prefix.
  assert.equal(Buffer.from(calls[0].options.data, 'base64').toString(), 'hello craft')
})

test('old Android falls back to the cache + share-sheet path', async () => {
  const { win, calls } = bootNative(async (plugin, method) => {
    if (plugin === 'SaveFile') {
      const e = new Error('Direct Downloads saving needs Android 10 or newer')
      e.code = 'LEGACY'
      throw e
    }
    if (plugin === 'Filesystem') return { uri: 'file:///data/cache/game.zip' }
    if (plugin === 'Share') return {}
    throw new Error('unexpected ' + plugin)
  })
  const res = await win.Platform.saveFile({ blob: file(win), filename: 'game.zip', mime: 'application/zip' })
  assert.equal(res.via, 'share')
  assert.equal(res.uri, 'file:///data/cache/game.zip')
  assert.deepEqual(calls.map((c) => c.plugin), ['SaveFile', 'Filesystem', 'Share'])
})

test('a total native failure surfaces a SAVE_FAILED error with both reasons', async () => {
  const { win } = bootNative(async (plugin) => {
    throw new Error(plugin + ' unavailable')
  })
  await assert.rejects(
    win.Platform.saveFile({ blob: file(win), filename: 'game.zip', mime: 'application/zip' }),
    (err) => {
      assert.equal(err.code, 'SAVE_FAILED')
      assert.match(err.message, /Downloads|SaveFile/)
      assert.match(err.message, /cache|Filesystem/)
      return true
    },
  )
})

test('a dismissed share sheet still counts as saved', async () => {
  const { win } = bootNative(async (plugin) => {
    if (plugin === 'SaveFile') throw new Error('unsupported')
    if (plugin === 'Filesystem') return { uri: 'file:///data/cache/x.apk' }
    if (plugin === 'Share') throw new Error('Share canceled')
    throw new Error('unexpected')
  })
  const res = await win.Platform.saveFile({ blob: file(win), filename: 'x.apk', mime: 'application/vnd.android.package-archive' })
  assert.equal(res.via, 'share')
  assert.equal(res.uri, 'file:///data/cache/x.apk')
})

test('the browser build still downloads normally', async () => {
  const { win, clicks } = bootWeb()
  const res = await win.Platform.saveFile({ blob: file(win), filename: 'site.html', mime: 'text/html' })
  assert.equal(res.via, 'browser')
  assert.equal(res.native, false)
  assert.deepEqual(clicks, [{ download: 'site.html' }])
})

test('isNative reflects the WebView bridge', () => {
  const native = bootNative(async () => ({}))
  assert.equal(native.win.Platform.isNative(), true)
  const web = bootWeb()
  assert.equal(web.win.Platform.isNative(), false)
})
