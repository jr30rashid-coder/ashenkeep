// Export targets: single HTML file, installable PWA bundle, and a complete
// Android (Gradle) project that produces a real APK in one CI run.
import JSZip from 'jszip'
import { signJar } from './apksign.js'
import { loadShellApk } from './shell.js'

const safe = (s, fallback = 'project') =>
  (String(s || '').trim().replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || fallback)

const slug = (s) => safe(String(s || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-'), 'project')

const escXml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]))

export function singleFileHtml(build, title = '') {
  const html = build?.files?.['index.html'] || ''
  if (!/<title/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}<title>${String(title).replace(/[<>&]/g, '')}</title>`)
  }
  return html
}

/** Draw an app icon on a canvas; returns a PNG data URL or null when unavailable. */
export async function makeIcon(size, colorA = '#0b1220', colorB = '#2d81ff', letter = 'C') {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const g = ctx.createLinearGradient(0, 0, size, size)
    g.addColorStop(0, colorA)
    g.addColorStop(1, colorB)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = 'rgba(255,255,255,.14)'
    ctx.beginPath()
    ctx.arc(size * 0.78, size * 0.18, size * 0.34, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.font = `900 ${Math.round(size * 0.52)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(letter || 'C').slice(0, 1), size / 2, size * 0.54)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

const dataUrlToBytes = (dataUrl) => {
  const base64 = String(dataUrl).split(',')[1] || ''
  const bin = atob(base64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const SERVICE_WORKER = `const CACHE = 'craft-player-v1'
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest'])).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone()
    caches.open(CACHE).then((c) => c.put(e.request, copy))
    return r
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))))
})
`

/** Everything needed to "install" the generated app on a phone home screen. */
export async function buildPwaBundle({ build, title, colors = [] }) {
  const zip = new JSZip()
  const root = zip.folder(slug(title))
  const html = singleFileHtml(build, title)
  const withSw = /<\/body>/i.test(html)
    ? html.replace(/<\/body>/i, `<script>if('serviceWorker' in navigator){addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}))}</script></body>`)
    : html + `<script>if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js').catch(()=>{})}</script>`

  const c0 = colors[0] || '#0b1220'
  const c1 = colors[1] || '#2d81ff'
  root.file('index.html', withSw)
  root.file('sw.js', SERVICE_WORKER)
  root.file('manifest.webmanifest', JSON.stringify({
    name: title || 'Craft Player',
    short_name: (title || 'Player').slice(0, 12),
    start_url: './',
    scope: './',
    display: 'standalone',
    orientation: 'any',
    background_color: c0,
    theme_color: c0,
    lang: 'ar',
    dir: 'rtl',
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
  }, null, 2))

  for (const size of [192, 512]) {
    const icon = await makeIcon(size, c0, c1, (title || 'C').trim()[0])
    if (icon) root.file(`icon-${size}.png`, dataUrlToBytes(icon), { binary: true })
  }

  root.file('README.md', `# ${title}\n\nتطبيق ويب قابل للتثبيت (PWA) — يعمل دون اتصال بعد أول فتح.\n\n## التثبيت على الهاتف\n1. افتح \`index.html\` من خلال سيرفر محلي أو ارفع المجلد على أي استضافة (GitHub Pages مثلًا).\n2. من متصفح أندرويد: القائمة ⋮ ← «تثبيت التطبيق» / «إضافة إلى الشاشة الرئيسية».\n3. سيظهر التطبيق كأيقونة مستقلة تعمل بملء الشاشة.\n\n> التثبيت عبر المتصفح يُنتج تطبيقًا حقيقيًا (WebAPK) دون الحاجة لتوقيع أو بناء Gradle.\n`)
  return zip
}

export function renderPwaIndex({ build, title }) {
  return {
    'index.html': singleFileHtml(build, title),
    'manifest.webmanifest': JSON.stringify({ name: title, start_url: './', display: 'standalone' }, null, 2),
  }
}

const GRADLE_APP = (name) => `plugins { id 'com.android.application' }

android {
    namespace 'ai.storyteller.player'
    compileSdk 34

    defaultConfig {
        applicationId 'ai.storyteller.player'
        minSdk 22
        targetSdk 34
        versionCode 1
        versionName '1.0'
    }

    buildTypes {
        release { minifyEnabled false }
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

// اسم التطبيق الظاهر تحت الأيقونة
android.defaultConfig.resValue 'string', 'app_name', '${name.replace(/['\\]/g, '')}'
`

const MAIN_ACTIVITY = `package ai.storyteller.player;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    private WebView web;

    @Override
    @SuppressWarnings("deprecation")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        // Generated apps keep their state in localStorage under file://
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient());
        web.loadUrl("file:///android_asset/www/index.html");
        setContentView(web);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
`

const MANIFEST_XML = (name) => `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />

    <application
        android:label="@string/app_name"
        android:allowBackup="true"
        android:supportsRtl="true"
        android:hardwareAccelerated="true"
        android:theme="@android:style/Theme.Material.NoActionBar">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden|screenLayout|uiMode">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`

const PROJECT_WORKFLOW = `name: Build APK
on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: 21
      - uses: gradle/actions/setup-gradle@v3
      - name: Build debug APK
        run: gradle :app:assembleDebug
      - uses: actions/upload-artifact@v4
        with:
          name: app-debug-apk
          path: app/build/outputs/apk/debug/app-debug.apk
`

/**
 * A complete Gradle project around the generated page. Upload it to GitHub and
 * the bundled workflow produces an installable APK (no local toolchain needed).
 */
export async function buildAndroidProject({ build, title, colors = [] }) {
  const zip = new JSZip()
  const name = safe(title, 'Craft App')
  const html = singleFileHtml(build, title)

  zip.file('settings.gradle', `pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositories { google(); mavenCentral() }
}
rootProject.name = "${slug(title)}"
include ':app'
`)
  zip.file('build.gradle', `plugins {
    id 'com.android.application' version '8.2.1' apply false
}
`)
  zip.file('gradle.properties', `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true
`)
  zip.file('app/build.gradle', GRADLE_APP(name))
  zip.file('app/src/main/AndroidManifest.xml', MANIFEST_XML(name))
  zip.file('app/src/main/java/ai/storyteller/player/MainActivity.java', MAIN_ACTIVITY)
  zip.file('app/src/main/assets/www/index.html', html)

  const icon = await makeIcon(192, colors[0] || '#0b1220', colors[1] || '#2d81ff', (title || 'C')[0])
  if (icon) zip.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', dataUrlToBytes(icon), { binary: true })

  zip.file('.github/workflows/build-apk.yml', PROJECT_WORKFLOW)
  zip.file('README.md', `# ${title} — مشروع أندرويد

هذا مشروع Gradle كامل يحتوي لعبتك/تطبيقك داخل \`app/src/main/assets/www/index.html\`
مع واجهة WebView بسيطة. الناتج **ملف APK حقيقي** يمكن تثبيته.

## أسهل طريقة (بدون أي أدوات على جهازك)
1. أنشئ مستودعًا جديدًا على GitHub وارفع محتويات هذا المجلد.
2. افتح تبويب **Actions** ← **Build APK** ← **Run workflow**.
3. بعد دقيقة: **Artifacts** ← \`app-debug-apk\` ← ثبّت الملف على هاتفك.

## أو على جهاز كمبيوتر
\`\`\`bash
gradle :app:assembleDebug
# الناتج: app/build/outputs/apk/debug/app-debug.apk
\`\`\`

## التخصيص
- **الاسم**: \`app/src/main/AndroidManifest.xml\` + \`app/build.gradle\`
- **معرّف الحزمة**: \`app/build.gradle\` (\`applicationId\`) — غيّره لكل لعبة لتثبيت أكثر من واحدة.
- **الأيقونة**: \`app/src/main/res/mipmap-xxxhdpi/ic_launcher.png\`
`)
  return zip
}

/**
 * Experimental on-device APK: repackage the bundled shell with the generated
 * page as its entry asset, then JAR-sign it with a key that lives on this
 * device. Android accepts v1-only signatures while targetSdk <= 29, which is
 * what the shell declares.
 *
 * Pass `shellBuffer` in tests; the app loads the shell from the bundle.
 */
export async function buildSignedApk({ build, title, keyPair, shellBuffer, log = () => {} }) {
  const shell = shellBuffer || await loadShellApk()
  const source = await JSZip.loadAsync(shell)

  const files = {}
  for (const [path, entry] of Object.entries(source.files)) {
    if (entry.dir) continue
    if (/^META-INF\//i.test(path)) continue          // old signature is dropped
    if (path === 'assets/www/index.html') continue   // replaced below
    files[path] = await entry.async('uint8array')
  }
  if (!files['AndroidManifest.xml']) throw new Error('SHELL_INVALID')

  files['assets/www/index.html'] = new TextEncoder().encode(singleFileHtml(build, title))
  log(`📦 repackaged ${Object.keys(files).length} shell entries`, 'dim')

  const signature = await signJar(files, keyPair, { cn: 'Craft Player' })
  log('✍️ signed (JAR v1)', 'dim')

  const out = new JSZip()
  for (const [path, bytes] of Object.entries(files)) {
    // Keep the parts the package manager reads directly uncompressed.
    const store = /^(AndroidManifest\.xml|resources\.arsc|classes\d*\.dex)$/.test(path)
    out.file(path, bytes, { binary: true, compression: store ? 'STORE' : 'DEFLATE' })
  }
  for (const [path, bytes] of Object.entries(signature)) {
    if (path === 'certificate') continue
    out.file(path, bytes, { binary: true, compression: 'DEFLATE' })
  }
  return out.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
}

export async function zipBlob(zip) {
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
}

export function projectFileName(title, kind) {
  return `${slug(title)}-${kind}.zip`
}
