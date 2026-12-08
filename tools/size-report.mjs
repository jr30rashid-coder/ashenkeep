#!/usr/bin/env node
/**
 * Bundle size + import hygiene report (docs/03 §7, §8; docs/04 §4).
 *
 * Two jobs:
 *  1. Budget: report per-chunk sizes and fail when the babylon chunk or the total
 *     compressed first load exceeds the ceiling in docs/03 §7 (3 MB goal).
 *  2. Forbidden modules: fail when a heavy Babylon module that is not part of the
 *     approved set appears in the bundle (GUI, Physics, SceneLoader, Node editor,
 *     KTX2/Draco decoders, XR, inspectors...). These inflate the download and are
 *     never needed for procedural assets.
 *
 * Usage: node tools/size-report.mjs [--json] [--warn-only]
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const DIST = path.resolve('dist');
const ASSETS_DIR = path.join(DIST, 'assets');

/** Hard ceilings. Values derive from docs/03 §7 performance budget. */
const BUDGET = {
  totalCompressedBytes: 3 * 1024 * 1024, // 3 MB gzip over first load
  babylonCompressedBytes: 2.2 * 1024 * 1024,
  singleChunkBytes: 6 * 1024 * 1024,
};

/**
 * Heavy Babylon modules that must never be imported by accident.
 * Each entry is a substring of the emitted asset path or of the source module id.
 */
const FORBIDDEN_MODULES = [
  { id: 'GUI', patterns: ['@babylonjs/gui', 'Babylon/UI/gui'] },
  { id: 'Physics', patterns: ['@babylonjs/physics', 'Physics/v2', 'physicsEngineComponent'] },
  { id: 'SceneLoader', patterns: ['/Loading/sceneLoader', 'SceneLoader'] },
  { id: 'Serializers', patterns: ['/Serializers/'] },
  { id: 'Inspector', patterns: ['/Debug/inspector', 'inspector.'] },
  { id: 'XR', patterns: ['/XR/'] },
  { id: 'GaussianSplatting', patterns: ['GaussianSplatting'] },
  { id: 'NodeMaterialEditor', patterns: ['/NodeEditor/', 'nodeMaterialEditor'] },
  { id: 'ProceduralTexture', patterns: ['ProceduralTexture'] },
  { id: 'DracoDecoder', patterns: ['dracoDecoder', 'draco_decoder'] },
  { id: 'BasisKTX', patterns: ['basisTextureLoader', 'ktx2Decoder'] },
  { id: 'AudioV2Engine', patterns: ['AudioV2/'] },
  { id: 'Lottie', patterns: ['lottie'] },
  { id: 'PostProcess_RTX', patterns: ['ssrRenderingPipeline', 'volumetricLightScattering'] },
];

const args = new Set(process.argv.slice(2));
const asJson = args.has('--json');
const warnOnly = args.has('--warn-only');

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function listFiles(dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full)));
    else out.push(full);
  }
  return out;
}

function matchForbidden(filePath) {
  const hits = [];
  for (const { id, patterns } of FORBIDDEN_MODULES) {
    if (patterns.some((pattern) => filePath.includes(pattern))) hits.push(id);
  }
  return hits;
}

/**
 * Secondary scan: the minified bundle contains the strings of modules that were
 * actually linked in, even when chunk names are hashed.
 */
function scanBundleText(text) {
  const hits = new Set();
  const markers = [
    { id: 'GUI', needle: 'babylonjs-gui' },
    { id: 'Physics', needle: 'physicsEngine' },
    { id: 'SceneLoader', needle: 'AppendSceneAsync' },
    { id: 'Serializers', needle: 'GLTF2Export' },
    { id: 'Inspector', needle: 'DebugLayer' },
    { id: 'XR', needle: 'WebXRExperienceHelper' },
  ];
  for (const { id, needle } of markers) {
    if (text.includes(needle)) hits.add(id);
  }
  return [...hits];
}

async function main() {
  const problems = [];
  const warnings = [];

  let distExists = true;
  try {
    await stat(DIST);
  } catch {
    distExists = false;
  }

  if (!distExists) {
    console.error('[size-report] dist/ not found. Run `npm run build` first.');
    process.exit(2);
  }

  const files = await listFiles(ASSETS_DIR);
  const rows = [];
  let totalRaw = 0;
  let totalGzip = 0;

  for (const file of files) {
    const info = await stat(file);
    if (!/\.(js|css)$/.test(file)) continue;
    const buffer = await readFile(file);
    const gzip = gzipSync(buffer).length;
    totalRaw += info.size;
    totalGzip += gzip;
    rows.push({
      name: path.relative(DIST, file),
      raw: info.size,
      gzip,
      forbidden: matchForbidden(path.relative(DIST, file)),
    });
  }

  rows.sort((a, b) => b.gzip - a.gzip);

  // Forbidden-module detection inside linked code.
  for (const row of rows) {
    if (!row.name.endsWith('.js')) continue;
    const abs = path.join(DIST, row.name);
    const text = await readFile(abs, 'utf8');
    for (const id of scanBundleText(text)) if (!row.forbidden.includes(id)) row.forbidden.push(id);
  }

  for (const row of rows) {
    if (row.forbidden.length > 0) {
      problems.push(`forbidden heavy module(s) in ${row.name}: ${row.forbidden.join(', ')}`);
    }
    if (row.raw > BUDGET.singleChunkBytes) {
      problems.push(
        `chunk too large: ${row.name} = ${formatBytes(row.raw)} (limit ${formatBytes(BUDGET.singleChunkBytes)})`,
      );
    }
  }

  const babylon = rows.find((row) => row.name.includes('babylon'));
  if (babylon && babylon.gzip > BUDGET.babylonCompressedBytes) {
    problems.push(
      `babylon chunk over budget: ${formatBytes(babylon.gzip)} gzip (limit ${formatBytes(BUDGET.babylonCompressedBytes)})`,
    );
  }
  if (totalGzip > BUDGET.totalCompressedBytes) {
    problems.push(
      `first load over budget: ${formatBytes(totalGzip)} gzip (limit ${formatBytes(BUDGET.totalCompressedBytes)})`,
    );
  } else if (totalGzip > BUDGET.totalCompressedBytes * 0.85) {
    warnings.push(
      `first load is close to budget: ${formatBytes(totalGzip)} of ${formatBytes(BUDGET.totalCompressedBytes)}`,
    );
  }

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          chunks: rows.map(({ name, raw, gzip, forbidden }) => ({ name, raw, gzip, forbidden })),
          totalRaw,
          totalGzip,
          budget: BUDGET,
          problems,
          warnings,
        },
        null,
        2,
      ),
    );
  } else {
    console.info('[size-report] bundle');
    for (const row of rows) {
      const flag = row.forbidden.length > 0 ? `  ⚠ ${row.forbidden.join(',')}` : '';
      console.info(
        `  ${row.name.padEnd(34)} raw ${formatBytes(row.raw).padStart(10)}   gzip ${formatBytes(row.gzip).padStart(9)}${flag}`,
      );
    }
    console.info(
      `[size-report] total raw ${formatBytes(totalRaw)} | total gzip ${formatBytes(totalGzip)} | budget ${formatBytes(BUDGET.totalCompressedBytes)}`,
    );
    for (const warning of warnings) console.warn(`[size-report] warn: ${warning}`);
    for (const problem of problems) console.error(`[size-report] FAIL: ${problem}`);
  }

  if (problems.length > 0) {
    if (warnOnly) {
      console.warn('[size-report] problems found but --warn-only was passed.');
      return;
    }
    process.exit(1);
  }
  console.info('[size-report] OK — no forbidden modules, within budget.');
}

await main();
