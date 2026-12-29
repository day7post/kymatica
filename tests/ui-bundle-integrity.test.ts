import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ROOT = process.cwd();

function walkJs(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walkJs(p, out);
    else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}

describe('UI Bundle, HTML DOM Contract & CSS Token Integrity', () => {
  it('matches every getElementById, data-view, and data-tool hook in app.ts against docs/index.html', () => {
    const html = readFileSync(join(ROOT, 'docs', 'index.html'), 'utf8');
    const appTs = readFileSync(join(ROOT, 'src', 'ui', 'app.ts'), 'utf8');

    const idMatches = [...appTs.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]!);
    assert.ok(idMatches.length >= 15, `Expected >= 15 DOM IDs in app.ts, found ${idMatches.length}`);

    for (const id of idMatches) {
      assert.ok(
        new RegExp(`id=["']${id}["']`).test(html),
        `Missing DOM element id="${id}" in docs/index.html required by src/ui/app.ts`
      );
    }

    for (const mode of ['wave', 'caustic', 'schlieren']) {
      assert.ok(html.includes(`data-view="${mode}"`), `Missing data-view="${mode}" button in docs/index.html`);
    }
    for (const tool of ['ripple', 'glass', 'lens', 'wall', 'absorber', 'erase']) {
      assert.ok(html.includes(`data-tool="${tool}"`), `Missing data-tool="${tool}" button in docs/index.html`);
    }
  });

  it('defines every CSS custom property var(--*) used in docs/styles.css inside :root', () => {
    const css = readFileSync(join(ROOT, 'docs', 'styles.css'), 'utf8');
    const defined = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]!));
    const used = [...css.matchAll(/var\((--[a-z0-9-]+)\)/gi)].map((m) => m[1]!);
    assert.ok(used.length >= 15);
    for (const token of used) {
      assert.ok(defined.has(token), `Undefined CSS custom property ${token} in docs/styles.css`);
    }
  });

  it('resolves all relative ES module imports in docs/dist/**/*.js cleanly with zero leftover .ts specifiers', async () => {
    const distDir = join(ROOT, 'docs', 'dist');
    assert.ok(existsSync(distDir), 'docs/dist does not exist; run npm run build first');
    const jsFiles = walkJs(distDir);
    assert.equal(jsFiles.length, 8);

    for (const file of jsFiles) {
      const code = readFileSync(file, 'utf8');
      assert.ok(!/from\s+['"][^'"]+\.ts['"]/.test(code), `Leftover .ts import in built file ${file}`);
      const specs = [...code.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map((m) => m[1]!);
      for (const spec of specs) {
        const target = resolve(dirname(file), spec);
        assert.ok(existsSync(target), `Unresolved relative ESM import '${spec}' in ${file}`);
      }
    }

    // Dynamically import built browser engine/compiler/codec modules to prove runtime ESM validity
    const builtWave = await import('../docs/dist/engine/wave.js');
    const builtDsl = await import('../docs/dist/dsl/compiler.js');
    const builtPresets = await import('../docs/dist/dsl/presets.js');
    const f = new builtWave.WaveField(64, 64);
    const res = builtDsl.compileWaveDSL(builtPresets.PRESETS[0].dsl, f);
    assert.equal(res.errors.length, 0);
    f.stepN(10);
    assert.ok(f.totalEnergy() > 0);
  });
});
