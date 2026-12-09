// Platform bridge: the app runs both in a browser (PWA) and inside a Capacitor
// Android WebView. Several web APIs silently do nothing there — <a download> with
// a blob URL, window.open(), navigator.share, navigator.clipboard — so every one
// of them goes through this module with a native path and a web fallback.

export const isNative = () =>
  !!(typeof window !== 'undefined' && window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())

const NATIVE_APIS = () => !!(window.Capacitor && window.Capacitor.Plugins)

async function nativePlugin(name) {
  if (!isNative()) return null
  if (NATIVE_APIS() && window.Capacitor.Plugins[name]) return window.Capacitor.Plugins[name]
  try {
    const mod = await import(/* @vite-ignore */ `@capacitor/${name.toLowerCase()}`)
    return mod[name] || mod.default || null
  } catch {
    return null
  }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '')
    fr.onerror = () => reject(fr.error || new Error('read failed'))
    fr.readAsDataURL(blob)
  })
}

/**
 * Save a generated file on the device.
 * Native: write into the app cache and open the Android share sheet so the user
 * can save it to Files/Drive or send it. Web: normal download link.
 * Returns { ok, native, uri }
 */
export async function saveFile({ blob, filename, mime, title }) {
  if (!isNative()) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    return { ok: true, native: false }
  }

  const Filesystem = await nativePlugin('filesystem')
  const Share = await nativePlugin('share')
  if (!Filesystem) throw new Error('Filesystem plugin unavailable')

  const data = await blobToBase64(blob)
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data,
    directory: 'CACHE',
    recursive: true,
  })

  if (Share) {
    try {
      await Share.share({ title: title || filename, files: [uri] })
      return { ok: true, native: true, uri }
    } catch (e) {
      // user dismissed the sheet — the file is still written to cache
      if (/cancel/i.test(String(e && e.message))) return { ok: true, native: true, uri, cancelled: true }
      throw e
    }
  }
  return { ok: true, native: true, uri }
}

/** Share text/link. Native uses the share sheet; web falls back to clipboard. */
export async function shareText({ title, text, url }) {
  if (isNative()) {
    const Share = await nativePlugin('share')
    if (Share) {
      await Share.share({ title, text: [text, url].filter(Boolean).join('\n'), dialogTitle: title })
      return 'shared'
    }
  }
  if (navigator.share) {
    await navigator.share({ title, text, url })
    return 'shared'
  }
  const ok = await copyText(url || text || '')
  return ok ? 'copied' : 'failed'
}

/** Clipboard that also works when navigator.clipboard is blocked. */
export async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall through to legacy path */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:-1000px;opacity:0'
    document.body.appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

/** Keep the hardware back button from dumping the user out of the app. */
export async function onNativeBack(handler) {
  if (!isNative()) return () => {}
  const App = await nativePlugin('app')
  if (!App || !App.addListener) return () => {}
  const handle = await App.addListener('backButton', handler)
  return () => { try { handle && handle.remove && handle.remove() } catch { /* ignore */ } }
}
