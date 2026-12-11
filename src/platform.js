// Platform bridge: the app runs both in a browser (PWA) and inside a Capacitor
// Android WebView. Several web APIs silently do nothing there — <a download> with
// a blob URL, window.open(), navigator.share, navigator.clipboard — so every one
// of them goes through this module with a native path and a web fallback.
//
// IMPORTANT: Capacitor plugins must be imported statically. A dynamic
// `import('@capacitor/filesystem')` inside a bundled WebView cannot resolve a
// bare specifier, so it throws at runtime and every export silently failed.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { App as NativeApp } from '@capacitor/app'

// Native plugin (android/.../SaveFilePlugin.java): writes straight into the
// public Downloads folder through MediaStore — no share sheet, no permissions.
const SaveFile = registerPlugin('SaveFile')

export const isNative = () => !!(Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform())

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '')
    fr.onerror = () => reject(fr.error || new Error('read failed'))
    fr.readAsDataURL(blob)
  })
}

function webDownload(blob, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

/**
 * Save a generated file on the device.
 * Native: 1) SaveFile plugin → public Downloads/Craft Anything (visible in Files)
 *         2) Filesystem cache + Android share sheet (older devices / older APKs)
 * Web:    normal download link.
 * Returns { ok, native, location, uri, via }
 */
export async function saveFile({ blob, filename, mime, title }) {
  if (!isNative()) {
    webDownload(blob, filename)
    return { ok: true, native: false, location: 'download', via: 'browser' }
  }

  const base64 = await blobToBase64(blob)
  const errors = []

  // 1. Direct write into Downloads (Android 10+).
  try {
    const res = await SaveFile.save({
      name: filename,
      mime: mime || blob.type || 'application/octet-stream',
      data: base64,
    })
    return {
      ok: true,
      native: true,
      via: 'downloads',
      location: (res && res.path) || 'Downloads/Craft Anything',
      uri: res && res.uri,
    }
  } catch (e) {
    errors.push('downloads: ' + ((e && e.message) || e))
  }

  // 2. Cache + share sheet.
  try {
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    })
    try {
      await Share.share({ title: title || filename, files: [uri] })
    } catch (e) {
      // User dismissed the sheet — the file is still on the device cache.
      if (!/cancel/i.test(String((e && e.message) || e))) errors.push('share: ' + ((e && e.message) || e))
    }
    return { ok: true, native: true, via: 'share', uri }
  } catch (e) {
    errors.push('cache: ' + ((e && e.message) || e))
  }

  const err = new Error(errors.join(' | '))
  err.code = 'SAVE_FAILED'
  throw err
}

/** Share text/link. Native uses the share sheet; web falls back to clipboard. */
export async function shareText({ title, text, url }) {
  if (isNative()) {
    try {
      await Share.share({ title, text: [text, url].filter(Boolean).join('\n'), dialogTitle: title })
      return 'shared'
    } catch { /* fall through to clipboard */ }
  }
  if (!isNative() && navigator.share) {
    try {
      await navigator.share({ title, text, url })
      return 'shared'
    } catch { /* dismissed */ }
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
  try {
    const handle = await NativeApp.addListener('backButton', handler)
    return () => { try { handle && handle.remove && handle.remove() } catch { /* ignore */ } }
  } catch {
    return () => {}
  }
}

/** Diagnostics used by the settings screen: what the native bridge actually has. */
export function platformReport() {
  return {
    native: isNative(),
    plugins: (Capacitor && Capacitor.Plugins && Object.keys(Capacitor.Plugins)) || [],
  }
}
