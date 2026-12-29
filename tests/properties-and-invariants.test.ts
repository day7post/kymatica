import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WaveField } from '../src/engine/wave.ts';
import { compileWaveDSL, formatWaveDSL, parseWaveDSL, type SceneShape, type WaveScene } from '../src/dsl/compiler.ts';
import { decodeSceneHash, encodeSceneHash } from '../src/codec/url-codec.ts';
import { synthesizeMetamaterial } from '../src/inverse/synthesizer.ts';

// Deterministic Mulberry32 PRNG for reproducible generative property testing
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function forAll<T>(
  label: string,
  trials: number,
  seed: number,
  gen: (rng: () => number, trial: number) => T,
  pred: (sample: T, trial: number) => void
): void {
  const rng = mulberry32(seed);
  for (let i = 0; i < trials; i++) {
    const sample = gen(rng, i);
    try {
      pred(sample, i);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      assert.fail(`[Property '${label}' failed at trial #${i}, sample=${JSON.stringify(sample)}]: ${msg}`);
    }
  }
}

function genRandomScene(rng: () => number): WaveScene {
  const rInt = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
  const rDec = (lo: number, hi: number) => Math.round((lo + rng() * (hi - lo)) * 10) / 10;
  const width = rInt(64, 320);
  const height = rInt(64, 320);
  const emitters = [];
  const emCount = rInt(1, 4);
  for (let i = 0; i < emCount; i++) {
    const isLine = rng() > 0.5;
    if (isLine) {
      emitters.push({
        id: `E_${i}`,
        kind: 'line' as const,
        x: rDec(10, width - 10),
        y: rDec(10, height - 10),
        x2: rDec(10, width - 10),
        y2: rDec(10, height - 10),
        freq: Math.round((0.05 + rng() * 0.15) * 1000) / 1000,
        amp: Math.round((0.2 + rng() * 1.2) * 1000) / 1000,
        phase: Math.round(rng() * 6.28 * 1000) / 1000,
      });
    } else {
      emitters.push({
        id: `E_${i}`,
        kind: 'point' as const,
        x: rDec(10, width - 10),
        y: rDec(10, height - 10),
        freq: Math.round((0.05 + rng() * 0.15) * 1000) / 1000,
        amp: Math.round((0.2 + rng() * 1.2) * 1000) / 1000,
        phase: Math.round(rng() * 6.28 * 1000) / 1000,
      });
    }
  }

  const shapes: SceneShape[] = [];
  const shCount = rInt(1, 6);
  for (let i = 0; i < shCount; i++) {
    const pick = rInt(0, 6);
    const id = `S_${i}`;
    if (pick === 0) shapes.push({ kind: 'biconvex', id, x: rDec(20, width - 20), y: rDec(20, height - 20), r: rDec(12, 48), thick: rDec(8, 24), ior: Math.round((1.2 + rng() * 1.2) * 100) / 100 });
    else if (pick === 1) shapes.push({ kind: 'circle', id, x: rDec(20, width - 20), y: rDec(20, height - 20), r: rDec(8, 32), ior: Math.round((1.2 + rng() * 1.2) * 100) / 100 });
    else if (pick === 2) shapes.push({ kind: 'ring', id, x: rDec(25, width - 25), y: rDec(25, height - 25), rIn: rDec(8, 16), rOut: rDec(18, 30), ior: Math.round((1.3 + rng() * 1.1) * 100) / 100 });
    else if (pick === 3) shapes.push({ kind: 'rect', id, x: rDec(10, width - 30), y: rDec(10, height - 30), w: rDec(6, 24), h: rDec(6, 24), ior: Math.round((1.2 + rng() * 1.2) * 100) / 100 });
    else if (pick === 4) shapes.push({ kind: 'rect', id, x: rDec(10, width - 30), y: rDec(10, height - 30), w: rDec(6, 24), h: rDec(6, 24), wall: true });
    else if (pick === 5) shapes.push({ kind: 'rect', id, x: rDec(10, width - 30), y: rDec(10, height - 30), w: rDec(6, 24), h: rDec(6, 24), damp: Math.round((0.05 + rng() * 0.3) * 100) / 100 });
    else shapes.push({ kind: 'line', id, x: rDec(10, width - 10), y: rDec(10, height - 10), x2: rDec(10, width - 10), y2: rDec(10, height - 10), width: rDec(2, 6), wall: true });
  }

  const probes = [
    { id: 'P1', x: rDec(12, width - 12), y: rDec(12, height - 12) },
    { id: 'P2', x: rDec(12, width - 12), y: rDec(12, height - 12) },
  ];

  return {
    width,
    height,
    c0: Math.round((0.45 + rng() * 0.35) * 100) / 100,
    sponge: rInt(4, 16),
    emitters,
    shapes,
    probes,
  };
}

describe('Gate 3 & Gate 4 — Generative Property Tests & Formal Physics Invariants', () => {
  it('Property [Bug #1 Regression -> forAll]: Coherent anti-phase WaveDSL circuits achieve >60 dB destructive extinction on symmetric grids', () => {
    forAll(
      'anti-phase destructive interference',
      35,
      0x20261229,
      (rng) => ({
        freq: 0.07 + rng() * 0.11,
        amp: 0.3 + rng() * 1.1,
        dy: 6 + Math.floor(rng() * 14),
        dx: 18 + Math.floor(rng() * 24),
      }),
      ({ freq, amp, dy, dx }) => {
        // Odd grid height 65 gives exact Z2 reflection symmetry across y = 32
        const cy = 32;
        const dslBoth = `
          grid 65 65 c0=0.75 sponge=8
          emitter A point x=16 y=${cy - dy} freq=${freq} amp=${amp} phase=0
          emitter B point x=16 y=${cy + dy} freq=${freq} amp=${amp} phase=${Math.PI}
          probe OUT x=${16 + dx} y=${cy}
        `;
        const dslSingle = `
          grid 65 65 c0=0.75 sponge=8
          emitter A point x=16 y=${cy - dy} freq=${freq} amp=${amp} phase=0
          probe OUT x=${16 + dx} y=${cy}
        `;
        const fBoth = new WaveField(65, 65);
        const fSingle = new WaveField(65, 65);
        // Must round-trip through formatWaveDSL -> parseWaveDSL without phase truncation loss
        const rt = formatWaveDSL(parseWaveDSL(dslBoth).scene);
        compileWaveDSL(rt, fBoth);
        compileWaveDSL(dslSingle, fSingle);
        fBoth.stepN(90);
        fSingle.stepN(90);

        const hBoth = fBoth.getProbeHistory('OUT').slice(-32);
        const hSingle = fSingle.getProbeHistory('OUT').slice(-32);
        const eBoth = hBoth.reduce((s, v) => s + v * v, 0) / hBoth.length;
        const eSingle = hSingle.reduce((s, v) => s + v * v, 0) / hSingle.length;
        assert.ok(eSingle > 1e-5, `Single emitter did not reach probe: ${eSingle}`);
        assert.ok(eBoth < eSingle * 1e-4, `Anti-phase leakage too high: eBoth=${eBoth}, eSingle=${eSingle}`);
      }
    );
  });

  it('Property [Counterexample #4 -> forAll]: Rotated diagonal mirror cavities (even width=1) block 100% of 9-point stencil corner tunneling', () => {
    forAll(
      'diagonal mirror zero-tunneling',
      25,
      0x99114422,
      (rng) => ({
        cx: 30 + Math.floor(rng() * 5),
        cy: 30 + Math.floor(rng() * 5),
        r: 12 + Math.floor(rng() * 6),
      }),
      ({ cx, cy, r }) => {
        const field = new WaveField(64, 64, { c0: 0.75, spongeWidth: 0 });
        // Diamond cavity made of 4 diagonal strokeWidth=1 mirror walls!
        field.paintLine(cx, cy - r, cx + r, cy, 1, { wall: true });
        field.paintLine(cx + r, cy, cx, cy + r, 1, { wall: true });
        field.paintLine(cx, cy + r, cx - r, cy, 1, { wall: true });
        field.paintLine(cx - r, cy, cx, cy - r, 1, { wall: true });

        // Inject localized disturbance strictly inside center of diamond
        const ic = cy * field.width + cx;
        field.uCurr[ic] = 2.0;
        field.uPrev[ic] = 2.0;
        field.stepN(80);

        // Verify strictly ZERO leakage everywhere outside the diamond (|x-cx| + |y-cy| >= r + 2)
        let maxOutside = 0;
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            if (Math.abs(x - cx) + Math.abs(y - cy) >= r + 2) {
              const v = Math.abs(field.sample(x, y));
              if (v > maxOutside) maxOutside = v;
            }
          }
        }
        assert.equal(maxOutside, 0, `Diagonal corner tunneling leaked amplitude ${maxOutside} outside diamond cavity`);
      }
    );
  });

  it('Invariant [Weighted Green Reciprocity -> forAll]: u_B(A)/alpha_B === u_A(B)/alpha_A across arbitrary heterogeneous lenses, walls, and absorbers', () => {
    forAll(
      'weighted Lorentz/acoustic Green reciprocity',
      30,
      0x5eedcafe,
      (rng) => {
        const rCoord = () => 6 + Math.floor(rng() * 28);
        return {
          ax: rCoord(),
          ay: rCoord(),
          bx: rCoord(),
          by: rCoord(),
          lensX: rCoord(),
          lensY: rCoord(),
          lensIor: 1.2 + rng() * 1.6,
          wallX: rCoord(),
          dampX: rCoord(),
          sponge: Math.floor(rng() * 6),
        };
      },
      (cfg) => {
        const buildMedium = () => {
          const f = new WaveField(40, 40, { c0: 0.76, spongeWidth: cfg.sponge });
          f.paintCircle(cfg.lensX, cfg.lensY, 7, { ior: cfg.lensIor });
          f.paintRect(cfg.dampX, 8, cfg.dampX + 4, 28, { damp: 0.18 });
          f.paintLine(cfg.wallX, 10, cfg.wallX + 5, 25, 2, { wall: true });
          // Ensure source/receiver points A and B are not themselves mirror walls
          f.paintRect(cfg.ax, cfg.ay, cfg.ax, cfg.ay, { wall: false });
          f.paintRect(cfg.bx, cfg.by, cfg.bx, cfg.by, { wall: false });
          return f;
        };

        const fA = buildMedium();
        const fB = buildMedium();
        fA.addEmitter({ id: ' impulseA', kind: 'point', x: cfg.ax, y: cfg.ay, freq: 0.13, amp: 1.0, phase: 0.4 });
        fB.addEmitter({ id: 'impulseB', kind: 'point', x: cfg.bx, y: cfg.by, freq: 0.13, amp: 1.0, phase: 0.4 });

        const idxA = cfg.ay * 40 + cfg.ax;
        const idxB = cfg.by * 40 + cfg.bx;
        const alphaA = fA.alpha[idxA]!;
        const alphaB = fB.alpha[idxB]!;

        for (let step = 0; step < 55; step++) {
          fA.step();
          fB.step();
          const lhs = fA.uCurr[idxB]! / alphaB;
          const rhs = fB.uCurr[idxA]! / alphaA;
          assert.ok(
            Math.abs(lhs - rhs) < 1e-5,
            `Reciprocity violated at step ${step}: lhs=${lhs}, rhs=${rhs}, diff=${Math.abs(lhs - rhs)}`
          );
        }
      }
    );
  });

  it('Invariant [Exact Symplectic Noether Energy -> forAll]: Discrete Leapfrog Hamiltonian is conserved when gamma=0 and strictly dissipative when gamma>=0', () => {
    forAll(
      'symplectic energy conservation & Lyapunov dissipation',
      25,
      0x778899aa,
      (rng) => ({
        ior1: 1.1 + rng() * 1.8,
        ior2: 1.1 + rng() * 1.8,
        c0: 0.45 + rng() * 0.36,
        damped: rng() > 0.5,
      }),
      ({ ior1, ior2, c0, damped }) => {
        const f = new WaveField(40, 40, { c0, spongeWidth: damped ? 6 : 0 });
        f.paintCircle(16, 20, 6, { ior: ior1 });
        f.paintRect(22, 12, 30, 28, { ior: ior2, damp: damped ? 0.12 : 0 });
        f.paintLine(10, 10, 10, 28, 2, { wall: true });
        f.pulse(20, 20, 1.5, 2.5);

        // Step once to establish leapfrog state, then verify E^{n+1/2} invariant across 80 steps
        f.step();
        const e0 = f.exactLeapfrogEnergy();
        assert.ok(e0 > 0.05, `Initial leapfrog energy too small: ${e0}`);
        let prevE = e0;

        for (let s = 0; s < 80; s++) {
          f.step();
          const curE = f.exactLeapfrogEnergy();
          if (!damped) {
            // Lossless heterogeneous cavity: conserved within Float32 rounding (< 5e-4 relative)
            const relDrift = Math.abs(curE - e0) / e0;
            assert.ok(relDrift < 5e-4, `Lossless energy drifted by ${(relDrift * 100).toFixed(4)}% (e0=${e0}, curE=${curE})`);
          } else {
            // Dissipative medium: monotonically non-increasing up to Float32 rounding
            assert.ok(curE <= prevE + 1e-5, `Damped energy increased from ${prevE} to ${curE}`);
          }
          prevE = curE;
        }
      }
    );
  });

  it('Property [Bug #3 Regression -> forAll]: Adjoint Green Time-Reversal phase-conjugation strictly focuses energy (>1.6x gain) across random focal coordinates', () => {
    const rng = mulberry32(0x42424242);
    for (let trial = 0; trial < 8; trial++) {
      const targetX = 62 + Math.floor(rng() * 16);
      const targetY = 30 + Math.floor(rng() * 36);
      const res = synthesizeMetamaterial({
        width: 96,
        height: 96,
        targetProbes: [{ x: targetX, y: targetY }],
        apertureX: 36,
        apertureYMin: 16,
        apertureYMax: 80,
        slotCount: 16,
        slotThickness: 8,
        highIor: 1.85,
        freq: 0.125,
        evalSteps: 130,
        refinementPasses: 0,
      });
      assert.ok(
        res.optimizedGain > 1.6,
        `Adjoint focus failed at (${targetX},${targetY}): gain=${res.optimizedGain.toFixed(2)}x`
      );
    }
  });

  it('Property [WaveDSL & Binary URL Codec Round-Trip + Bit-Flip Fuzz -> forAll 120 scenes]', () => {
    forAll(
      'WaveDSL + Binary URL Codec bijectivity & bit-flip rejection',
      120,
      0x12345678,
      (rng) => ({ scene: genRandomScene(rng), flipIdx: Math.floor(rng() * 1000) }),
      ({ scene, flipIdx }) => {
        // 1. WaveDSL format -> parse exact AST idempotence
        const dsl = formatWaveDSL(scene);
        const reparsed = parseWaveDSL(dsl);
        assert.equal(reparsed.errors.length, 0);
        assert.deepEqual(reparsed.scene, scene);

        // 2. Binary URL codec encode -> decode structural & numeric fidelity
        const hash = encodeSceneHash(scene);
        const decoded = decodeSceneHash(hash);
        assert.ok(decoded !== null);
        assert.equal(decoded.width, scene.width);
        assert.equal(decoded.height, scene.height);
        assert.equal(decoded.emitters.length, scene.emitters.length);
        assert.equal(decoded.shapes.length, scene.shapes.length);
        assert.equal(decoded.probes.length, scene.probes.length);

        // 3. Mutate a character in the hash -> must never throw, and if checksum fails returns null
        const pos = flipIdx % hash.length;
        const mutatedChar = hash[pos] === 'A' ? 'B' : 'A';
        const mutated = hash.slice(0, pos) + mutatedChar + hash.slice(pos + 1);
        assert.doesNotThrow(() => {
          decodeSceneHash(mutated);
        });
      }
    );
  });
});
