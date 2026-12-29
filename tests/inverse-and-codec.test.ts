import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { synthesizeMetamaterial } from '../src/inverse/synthesizer.ts';
import { decodeSceneHash, encodeSceneHash } from '../src/codec/url-codec.ts';
import { parseWaveDSL } from '../src/dsl/compiler.ts';

describe('Inverse Metamaterial Synthesizer & Binary URL Codec', () => {
  it('synthesizes a flat diffractive phase-plate that boosts focal probe intensity by >2.2x over empty space', () => {
    const result = synthesizeMetamaterial({
      width: 96,
      height: 96,
      targetProbes: [{ x: 70, y: 48 }],
      apertureX: 38,
      apertureYMin: 16,
      apertureYMax: 80,
      slotCount: 16,
      slotThickness: 8,
      highIor: 1.85,
      freq: 0.125,
      evalSteps: 150,
    });

    assert.equal(result.mask.length, 16);
    assert.ok(
      result.optimizedGain > 2.2,
      `Expected inverse metamaterial focal gain > 2.2x, got ${result.optimizedGain.toFixed(2)}x (base=${result.baselineEnergy}, opt=${result.optimizedEnergy})`
    );
    assert.ok(result.dslSnippet.includes('rect'), 'Expected synthesized WaveDSL snippet containing metamaterial slots');
  });

  it('synthesizes an asymmetric off-axis beam steering / dual-focus splitter mask', () => {
    const result = synthesizeMetamaterial({
      width: 96,
      height: 96,
      targetProbes: [
        { x: 68, y: 30 },
        { x: 68, y: 66 },
      ],
      apertureX: 38,
      apertureYMin: 14,
      apertureYMax: 82,
      slotCount: 16,
      slotThickness: 8,
      highIor: 1.85,
      freq: 0.125,
      evalSteps: 150,
    });

    assert.ok(
      result.optimizedGain > 1.65,
      `Expected dual-focus splitter gain > 1.65x, got ${result.optimizedGain.toFixed(2)}x`
    );
  });

  it('encodes and decodes full optical scenes into compact URL-safe Base64 payloads losslessly (within float quantization)', () => {
    const dsl = `
      grid 256 256 c0=0.76 sponge=12
      emitter E1 line x=32 y=60 x2=32 y2=196 freq=0.115 amp=0.75 phase=0
      lens L1 biconvex x=110 y=128 r=48 thick=24 ior=1.72
      wall W1 line x=160 y=20 x2=160 y2=80 width=3
      probe P1 x=184 y=128
    `;
    const { scene } = parseWaveDSL(dsl);
    const hash = encodeSceneHash(scene);

    assert.ok(hash.length > 10 && hash.length < 240, `Expected compact URL hash < 240 chars, got ${hash.length}`);
    assert.match(hash, /^[A-Za-z0-9_-]+$/, 'Hash must be strictly Base64URL safe');

    const decoded = decodeSceneHash(hash);
    assert.ok(decoded !== null);
    assert.equal(decoded.width, 256);
    assert.equal(decoded.emitters.length, 1);
    assert.equal(decoded.shapes.length, 2);
    assert.equal(decoded.probes.length, 1);
    assert.ok(Math.abs((decoded.emitters[0]?.freq ?? 0) - 0.115) < 1e-3);
  });

  it('rejects corrupted, truncated, or adversarial fuzz URL hashes cleanly without throwing or allocating huge buffers', () => {
    const adversarial = [
      '',
      '!!!not_base64!!!',
      'AAAA',
      '____________________',
      'w'.repeat(10000),
    ];
    for (const bad of adversarial) {
      assert.doesNotThrow(() => {
        const out = decodeSceneHash(bad);
        assert.equal(out, null);
      });
    }
  });
});
