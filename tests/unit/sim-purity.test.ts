/**
 * Static guard for the purity rule (docs/03 §2 rule 1).
 *
 * ESLint already blocks the imports, but lint configuration is editable and CI must
 * not depend on a single mechanism. This test reads every file under src/sim and
 * asserts there is no engine, DOM or presentation dependency.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SIM_DIR = path.resolve('src/sim');

const FORBIDDEN_PATTERNS: readonly { label: string; regex: RegExp }[] = [
  { label: 'Babylon import', regex: /from\s+['"]@babylonjs/ },
  { label: 'render import', regex: /from\s+['"][^'"]*\/render\// },
  { label: 'ui import', regex: /from\s+['"][^'"]*\/ui\// },
  { label: 'audio import', regex: /from\s+['"][^'"]*\/audio\// },
  { label: 'input import', regex: /from\s+['"][^'"]*\/input\// },
  { label: 'platform import', regex: /from\s+['"][^'"]*\/platform\// },
  { label: 'debug import', regex: /from\s+['"][^'"]*\/debug\// },
  { label: 'window global', regex: /\bwindow\s*\./ },
  { label: 'document global', regex: /\bdocument\s*\./ },
  { label: 'localStorage', regex: /\blocalStorage\b/ },
  { label: 'requestAnimationFrame', regex: /\brequestAnimationFrame\b/ },
];

async function listTsFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await listTsFiles(full)));
    else if (entry.name.endsWith('.ts')) files.push(full);
  }
  return files;
}

describe('src/sim purity', () => {
  it('contains no Babylon/DOM/presentation dependency', async () => {
    const files = await listTsFiles(SIM_DIR);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const source = await readFile(file, 'utf8');
      // Strip comments so documentation that names `window` is not a false positive.
      const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
      for (const { label, regex } of FORBIDDEN_PATTERNS) {
        if (regex.test(code)) violations.push(`${path.relative(process.cwd(), file)}: ${label}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
