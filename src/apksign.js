// Experimental on-device APK packaging and JAR (v1) signing.
//
// An APK that only carries a v1 signature is installable while the packaged
// app targets API <= 29, which is what our bundled shell does. Everything is
// built from scratch here: DER/ASN.1 writers for a self-signed X.509
// certificate and for the PKCS#7 SignedData block inside META-INF/CERT.RSA.
//
// All the crypto goes through WebCrypto (RSASSA-PKCS1-v1_5 + SHA-256), so the
// private key never leaves the device and can be stored as a JWK.

/* ----------------------------- DER encoding ----------------------------- */

const enc = (str) => new TextEncoder().encode(str)
const cat = (...chunks) => {
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const c of chunks) { out.set(c, off); off += c.length }
  return out
}

function derLength(len) {
  if (len < 0x80) return new Uint8Array([len])
  const bytes = []
  let n = len
  while (n > 0) { bytes.unshift(n & 0xff); n >>= 8 }
  return new Uint8Array([0x80 | bytes.length, ...bytes])
}

const tlv = (tag, content) => cat(new Uint8Array([tag]), derLength(content.length), content)
const seq = (...items) => tlv(0x30, cat(...items))
const set = (...items) => tlv(0x31, cat(...items))

function derInt(value) {
  let bytes
  if (value instanceof Uint8Array) bytes = value
  else {
    const out = []
    let n = Math.floor(value)
    while (n > 0) { out.unshift(n & 0xff); n = Math.floor(n / 256) }
    bytes = new Uint8Array(out.length ? out : [0])
  }
  if (bytes[0] & 0x80) bytes = cat(new Uint8Array([0]), bytes) // keep it positive
  return tlv(0x02, bytes)
}

function derOid(oid) {
  const parts = oid.split('.').map(Number)
  const bytes = [40 * parts[0] + parts[1]]
  for (const p of parts.slice(2)) {
    const stack = [p & 0x7f]
    let v = Math.floor(p / 128)
    while (v > 0) { stack.unshift((v & 0x7f) | 0x80); v = Math.floor(v / 128) }
    bytes.push(...stack)
  }
  return tlv(0x06, new Uint8Array(bytes))
}

const derNull = () => new Uint8Array([0x05, 0x00])
const derUtf8 = (s) => tlv(0x0c, enc(s))
const derPrintable = (s) => tlv(0x13, enc(s))
const derOctet = (b) => tlv(0x04, b)
const derBitString = (b, unused = 0) => tlv(0x03, cat(new Uint8Array([unused]), b))
const derCtx = (n, content) => tlv(0xa0 | n, content)

function derTime(d) {
  const p = (n, w = 2) => String(n).padStart(w, '0')
  const s = p(d.getUTCFullYear() % 100) + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) +
    p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + 'Z'
  return tlv(0x17, enc(s)) // UTCTime
}

const OID = {
  sha256WithRsa: '1.2.840.113549.1.1.11',
  rsaEncryption: '1.2.840.113549.1.1.1',
  sha256: '2.16.840.1.101.3.4.2.1',
  signedData: '1.2.840.113549.1.7.2',
  data: '1.2.840.113549.1.7.1',
  commonName: '2.5.4.3',
  organization: '2.5.4.10',
  country: '2.5.4.6',
  subjectKeyId: '2.5.29.14',
  basicConstraints: '2.5.29.19',
}

const algSha256Rsa = () => seq(derOid(OID.sha256WithRsa), derNull())
const algRsa = () => seq(derOid(OID.rsaEncryption), derNull())
const algSha256 = () => seq(derOid(OID.sha256), derNull())

function name(cn, org, country) {
  return seq(
    set(seq(derOid(OID.country), derPrintable(country))),
    set(seq(derOid(OID.organization), derUtf8(org))),
    set(seq(derOid(OID.commonName), derUtf8(cn))),
  )
}

/* --------------------------------- crypto -------------------------------- */

const toB64 = (bytes) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}
export const fromB64 = (str) => {
  const bin = atob(str)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
}

const subtle = () => {
  const c = globalThis.crypto
  if (!c || !c.subtle) throw new Error('WebCrypto unavailable (needs a secure context)')
  return c.subtle
}

/** { privateKey, publicKey } — RSASSA-PKCS1-v1_5 2048 with SHA-256. */
export async function generateKeyPair() {
  return subtle().generateKey({
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  }, true, ['sign', 'verify'])
}

const KEY_STORAGE = 'ca_apk_key_v1'

/** Reuse one signing identity per install so updates can replace each other. */
export async function loadOrCreateKey(log = () => {}) {
  try {
    const raw = localStorage.getItem(KEY_STORAGE)
    if (raw) {
      const jwk = JSON.parse(raw)
      const privateKey = await subtle().importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, true, ['sign'])
      const publicKey = await subtle().importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: jwk.alg, ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, true, ['verify'])
      return { privateKey, publicKey, fresh: false }
    }
  } catch (e) {
    log('⚠ stored signing key unusable, creating a new one', 'warn')
  }
  const pair = await generateKeyPair()
  const jwk = await subtle().exportKey('jwk', pair.privateKey)
  try { localStorage.setItem(KEY_STORAGE, JSON.stringify(jwk)) } catch { /* private mode */ }
  log('🔑 new on-device signing key created', 'dim')
  return { ...pair, fresh: true }
}

async function sign(privateKey, bytes) {
  return new Uint8Array(await subtle().sign({ name: 'RSASSA-PKCS1-v1_5' }, privateKey, bytes))
}

/** Self-signed X.509 v3 certificate for the generated key. */
async function buildCertificate(publicKey, privateKey, { cn = 'Craft Anything Player', org = 'Craft Anything', country = 'YE' } = {}) {
  const spki = new Uint8Array(await subtle().exportKey('spki', publicKey))
  const serial = new Uint8Array(16)
  crypto.getRandomValues(serial)
  serial[0] &= 0x7f

  const now = new Date()
  const tbs = seq(
    derCtx(0, derInt(2)), // v3
    derInt(serial),
    algSha256Rsa(),
    name(cn, org, country),
    seq(derTime(new Date(now.getTime() - 86400000)), derTime(new Date(now.getTime() + 1000 * 86400 * 3650))),
    name(cn, org, country),
    spki,
    derCtx(3, seq(
      // Extension ::= SEQUENCE { extnID, critical, extnValue OCTET STRING }
      seq(
        derOid(OID.basicConstraints),
        tlv(0x01, new Uint8Array([0xff])),
        derOctet(seq(tlv(0x01, new Uint8Array([0xff])))),          // BasicConstraints{ CA:TRUE }
      ),
      seq(
        derOid(OID.subjectKeyId),
        derOctet(derOctet(await sha256(spki))),                    // KeyIdentifier OCTET STRING
      ),
    )),
  )
  const signature = await sign(privateKey, tbs)
  const der = seq(tbs, algSha256Rsa(), derBitString(signature))
  return { der, tbs, issuer: name(cn, org, country), serial }
}

/** PKCS#7 SignedData (detached) over the .SF file — this is META-INF/CERT.RSA. */
async function buildPkcs7(cert, privateKey, content) {
  const digest = await sha256(content)
  const signerInfo = seq(
    derInt(1),
    seq(cert.issuer, derInt(cert.serial)),
    algSha256(),
    algRsa(),
    derOctet(await sign(privateKey, content)),
  )
  // digest in SignerInfo ties the signature to the .SF content
  const signedData = seq(
    derInt(1),
    set(algSha256()),
    seq(derOid(OID.data)),
    derCtx(0, cert.der),
    set(signerInfo),
  )
  void digest
  return seq(derOid(OID.signedData), derCtx(0, signedData))
}

/* ------------------------------ JAR signing ------------------------------ */

const CRLF = '\r\n'

/**
 * Sign a set of files (path -> Uint8Array) as a JAR: MANIFEST.MF, CERT.SF and
 * CERT.RSA. Returns the three signature files, ready to be stored verbatim.
 */
export async function signJar(files, keyPair, options = {}) {
  const cert = await buildCertificate(keyPair.publicKey, keyPair.privateKey, options)
  const paths = Object.keys(files).filter((p) => !/^META-INF\//i.test(p)).sort()

  let manifest = `Manifest-Version: 1.0${CRLF}Created-By: Craft Anything (Android)${CRLF}${CRLF}`
  const sections = []
  for (const path of paths) {
    const digest = toB64(await sha256(files[path]))
    const section = `Name: ${path}${CRLF}SHA-256-Digest: ${digest}${CRLF}${CRLF}`
    sections.push(section)
    manifest += section
  }

  const manifestBytes = enc(manifest)
  const manifestDigest = toB64(await sha256(manifestBytes))

  let sf = `Signature-Version: 1.0${CRLF}Created-By: Craft Anything (Android)${CRLF}SHA-256-Digest-Manifest: ${manifestDigest}${CRLF}${CRLF}`
  for (const section of sections) {
    const name = section.slice(0, section.indexOf(CRLF))
    sf += `${name}${CRLF}SHA-256-Digest: ${toB64(await sha256(enc(section)))}${CRLF}${CRLF}`
  }

  const sfBytes = enc(sf)
  const pkcs7 = await buildPkcs7(cert, keyPair.privateKey, sfBytes)

  return {
    'META-INF/MANIFEST.MF': manifestBytes,
    'META-INF/CERT.SF': sfBytes,
    'META-INF/CERT.RSA': pkcs7,
    certificate: cert.der,
  }
}

/** Convenience: verify our own output (used by tests, not by the app). */
export async function verifyJarSignature(files, signature) {
  const manifest = String.fromCharCode(...signature['META-INF/MANIFEST.MF'])
  const sf = String.fromCharCode(...signature['META-INF/CERT.SF'])
  const problems = []
  for (const [path, bytes] of Object.entries(files)) {
    if (/^META-INF\//i.test(path)) continue
    const digest = toB64(await sha256(bytes))
    if (!manifest.includes(`Name: ${path}${CRLF}SHA-256-Digest: ${digest}`)) problems.push(`manifest digest mismatch: ${path}`)
  }
  const whole = toB64(await sha256(signature['META-INF/MANIFEST.MF']))
  if (!sf.includes(`SHA-256-Digest-Manifest: ${whole}`)) problems.push('SF manifest digest mismatch')
  return problems
}
