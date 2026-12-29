import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const ROOT = process.cwd();
const SRC_DIR = join(ROOT, 'src');
const OUT_DIR = join(ROOT, 'docs', 'dist');

function walkTsFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walkTsFiles(full, acc);
    } else if (entry.endsWith('.ts')) {
      acc.push(full);
    }
  }
  return acc;
}

rmSync(OUT_DIR, { recursive: true, force: true });
const files = walkTsFiles(SRC_DIR);
let totalBytes = 0;

for (const file of files) {
  const rel = relative(SRC_DIR, file).replace(/\.ts$/, '.js');
  const outPath = join(OUT_DIR, rel);
  mkdirSync(dirname(outPath), { recursive: true });

  const tsSource = readFileSync(file, 'utf8');
  const jsRaw = stripTypeScriptTypes(tsSource);
  // Rewrite relative `.ts` ESM import specifiers to `.js` for native browser ES modules
  const jsBrowser = jsRaw.replace(/(from\s+['"]\.[^'"]+?)\.ts(['"])/g, '$1.js$2');
  writeFileSync(outPath, jsBrowser, 'utf8');
  totalBytes += Buffer.byteLength(jsBrowser, 'utf8');
}

console.log(`Built ${files.length} browser ES modules -> docs/dist/ (${(totalBytes / 1024).toFixed(1)} KB, 0 external dependencies)`);
