// The bundled player shell: a tiny prebuilt APK served with the web app. The
// on-device APK builder swaps its assets/www/index.html and re-signs it.
let cached = null

export class ShellMissing extends Error {
  constructor() { super('SHELL_MISSING'); this.code = 'SHELL_MISSING' }
}

export async function loadShellApk() {
  if (cached) return cached
  const url = new URL('shell.apk', document.baseURI).href
  let res
  try {
    res = await fetch(url, { cache: 'no-store' })
  } catch {
    throw new ShellMissing()
  }
  if (!res.ok) throw new ShellMissing()
  const buf = await res.arrayBuffer()
  if (buf.byteLength < 4096) throw new ShellMissing()
  cached = buf
  return buf
}

export function hasCachedShell() { return !!cached }
