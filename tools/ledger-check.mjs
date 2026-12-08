#!/usr/bin/env node
/**
 * ASSET_LEDGER verification (docs/04 §1 rule 6, docs/04 P7 acceptance).
 *
 * Fails when:
 *  - an asset file exists in the repo without a row in ASSET_LEDGER.md, or
 *  - a ledger row references a path that no longer exists, or
 *  - a row in the "external assets" table is missing a licence.
 *
 * Asset extensions checked: images, audio, fonts, 3D models, video.
 * Procedural sources (ts/js/css/svg generated in-repo) are allowed only when they
 * are also listed, which keeps provenance explicit.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const LEDGER_PATH = path.resolve('ASSET_LEDGER.md');
const SCAN_ROOTS = ['public', 'src'];
const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'coverage',
  'test-results',
  'playwright-report',
  '.git',
]);

/** File types that are considered assets and therefore need a ledger decision. */
const ASSET_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.avif',
  '.svg',
  '.mp3',
  '.ogg',
  '.wav',
  '.m4a',
  '.aac',
  '.flac',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.glb',
  '.gltf',
  '.bin',
  '.mp4',
  '.webm',
]);

/** Generated/derived files that nobody should have to ledger. */
const ALLOWLIST_SUFFIXES = ['package-lock.json'];

async function listFiles(dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full)));
    else out.push(full);
  }
  return out;
}

function normalise(p) {
  return p.split(path.sep).join('/');
}

function parseLedgerPaths(markdown) {
  const paths = new Set();
  for (const line of markdown.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    for (const match of trimmed.matchAll(/`([^`]+)`/g)) {
      const candidate = match[1];
      if (candidate.includes('/') || /\.[a-z0-9]+$/i.test(candidate)) paths.add(candidate);
    }
  }
  return paths;
}

function externalRowsMissingLicence(markdown) {
  const problems = [];
  const lines = markdown.split('\n');
  let inExternal = false;
  for (const line of lines) {
    if (/^##\s+External assets/i.test(line)) {
      inExternal = true;
      continue;
    }
    if (/^##\s+/.test(line) && inExternal) inExternal = false;
    if (!inExternal || !line.trim().startsWith('|')) continue;
    if (/^\|\s*-+/.test(line) || /\|\s*Path\s*\|/i.test(line)) continue;
    const cells = line.split('|').map((cell) => cell.trim());
    // ['', path, type, origin, licence, approved, date, '']
    const fileCell = cells[1] ?? '';
    if (fileCell === '' || fileCell === '—' || fileCell === '-') continue; // placeholder row
    const licence = cells[4] ?? '';
    if (licence === '' || licence === '—' || /^(tbd|unknown|n\/a)$/i.test(licence)) {
      problems.push(`external asset "${fileCell}" has no licence`);
    }
  }
  return problems;
}

async function main() {
  let ledger;
  try {
    ledger = await readFile(LEDGER_PATH, 'utf8');
  } catch {
    console.error('[ledger-check] FAIL: ASSET_LEDGER.md is missing.');
    process.exit(1);
  }

  const problems = [];
  const ledgerPaths = parseLedgerPaths(ledger);
  const repoAssets = [];

  for (const root of SCAN_ROOTS) {
    const files = await listFiles(path.resolve(root));
    for (const file of files) {
      const rel = normalise(path.relative(process.cwd(), file));
      if (ALLOWLIST_SUFFIXES.some((suffix) => rel.endsWith(suffix))) continue;
      if (ASSET_EXTENSIONS.has(path.extname(file).toLowerCase())) repoAssets.push(rel);
    }
  }

  for (const asset of repoAssets) {
    if (!ledgerPaths.has(asset)) problems.push(`asset not in ledger: ${asset}`);
  }

  for (const ledgerPath of ledgerPaths) {
    if (/^(http|\/\/)/.test(ledgerPath)) continue; // URLs are not repo paths
    try {
      await stat(path.resolve(ledgerPath));
    } catch {
      // Table headers/legend cells are not paths; only flag plausible file paths.
      if (/\.[a-z0-9]+$/i.test(ledgerPath))
        problems.push(`ledger row points at a missing file: ${ledgerPath}`);
    }
  }

  problems.push(...externalRowsMissingLicence(ledger));

  if (problems.length > 0) {
    for (const problem of problems) console.error(`[ledger-check] FAIL: ${problem}`);
    process.exit(1);
  }

  console.info(
    `[ledger-check] OK — ${repoAssets.length} asset file(s) traced: ${repoAssets.join(', ') || 'none'}`,
  );
}

await main();
