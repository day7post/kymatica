import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compileWaveDSL, formatWaveDSL, parseWaveDSL } from '../src/dsl/compiler.ts';
import { PRESETS } from '../src/dsl/presets.ts';
import { WaveField } from '../src/engine/wave.ts';

describe('WaveDSL Compiler & Optical/Acoustic Circuit Presets', () => {
  it('parses declarative optical primitives into a typed scene AST and formats back canonically', () => {
    const source = `
      # Optical Focusing Bench
      grid 256 256 c0=0.76 sponge=12
      emitter E1 line x=36 y=64 x2=36 y2=192 freq=0.11 amp=0.6 phase=0
      lens L1 biconvex x=104 y=128 r=52 thick=26 ior=1.68
      wall W1 line x=160 y=20 x2=160 y2=96 width=3
      absorber A1 rect x=200 y=40 w=20 h=176 damp=0.12
      probe P1 x=178 y=128
    `;

    const parsed = parseWaveDSL(source);
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.scene.width, 256);
    assert.equal(parsed.scene.height, 256);
    assert.equal(parsed.scene.emitters.length, 1);
    assert.equal(parsed.scene.shapes.length, 3);
    assert.equal(parsed.scene.probes.length, 1);

    // Round-trip format -> parse must preserve AST identically
    const formatted = formatWaveDSL(parsed.scene);
    const reparsed = parseWaveDSL(formatted);
    assert.equal(reparsed.errors.length, 0);
    assert.deepEqual(reparsed.scene, parsed.scene);
  });

  it('reports precise line Numbers and diagnostic messages on invalid WaveDSL directives or parameters', () => {
    const broken = `grid 128 128\nquantum_teleporter x=10 y=20\nemitter E1 point x=abc y=40 freq=0.1`;
    const parsed = parseWaveDSL(broken);
    assert.ok(parsed.errors.length >= 2);
    assert.equal(parsed.errors[0]?.line, 2);
    assert.match(parsed.errors[0]?.message ?? '', /Unknown directive/i);
    assert.equal(parsed.errors[1]?.line, 3);
  });

  it('compiles all flagship presets without errors and computes optical XOR truth table accurately', () => {
    assert.ok(PRESETS.length >= 6, 'Expected at least 6 flagship presets');
    for (const preset of PRESETS) {
      const field = new WaveField(128, 128);
      const res = compileWaveDSL(preset.dsl, field);
      assert.equal(res.errors.length, 0, `Preset ${preset.id} had DSL errors: ${JSON.stringify(res.errors)}`);
    }

    // Verify Mach-Zehnder / Dual-Emitter Optical Interferometric XOR Gate physically computes XOR!
    // Same phase (0, 0) at anti-symmetric destructive sensor vs pi phase shift (0, pi) constructive!
    const runInterferometer = (aBit: 0 | 1, bBit: 0 | 1): number => {
      const dsl = `
        grid 128 128 c0=0.75 sponge=10
        emitter A point x=32 y=48 freq=0.125 amp=${aBit ? 0.9 : 0} phase=0
        emitter B point x=32 y=80 freq=0.125 amp=${bBit ? 0.9 : 0} phase=3.14159265
        probe OUT x=88 y=64
      `;
      const field = new WaveField(128, 128);
      compileWaveDSL(dsl, field);
      field.stepN(200);
      const hist = field.getProbeHistory('OUT').slice(-64);
      return hist.reduce((s, v) => s + v * v, 0) / hist.length;
    };

    const e00 = runInterferometer(0, 0);
    const e10 = runInterferometer(1, 0);
    const e01 = runInterferometer(0, 1);
    const e11 = runInterferometer(1, 1);

    // At equidistant centerline y=64 with opposite phases (0 vs pi):
    // (0,0) -> 0, (1,0) -> HIGH, (0,1) -> HIGH, (1,1) -> destructive cancellation ~ 0!
    assert.ok(e00 < 1e-6);
    assert.ok(e11 < e10 * 0.02, `Expected destructive XOR(1,1)=${e11} << XOR(1,0)=${e10}`);
    assert.ok(e10 > 0.002 && e01 > 0.002, `Expected constructive XOR(1,0)=${e10}, XOR(0,1)=${e01}`);
  });
});
