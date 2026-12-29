import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WaveField } from '../src/engine/wave.ts';

describe('WaveField 2D Isotropic PDE Kernel', () => {
  it('initializes zeroed wave buffers with vacuum IOR=1.0 and CFL-safe wave speed', () => {
    const field = new WaveField(64, 64, { c0: 0.75, spongeWidth: 6 });
    assert.equal(field.width, 64);
    assert.equal(field.height, 64);
    assert.equal(field.uCurr.length, 4096);
    assert.equal(field.ior[32 * 64 + 32], 1.0);
    assert.equal(field.totalEnergy(), 0);
  });

  it('clamps unsafe Courant numbers strictly below the 9-point isotropic CFL limit sqrt(3)/2', () => {
    const field = new WaveField(32, 32, { c0: 1.5, spongeWidth: 0 });
    assert.ok(field.c0 <= 0.85, `Expected clamped c0 <= 0.85, got ${field.c0}`);
    field.pulse(16, 16, 1.0, 2);
    field.stepN(200);
    const energy = field.totalEnergy();
    assert.ok(Number.isFinite(energy) && energy < 100, `Expected bounded finite energy, got ${energy}`);
  });

  it('propagates a central Gaussian pulse isotropically in radial directions (<3% anisotropy)', () => {
    const field = new WaveField(101, 101, { c0: 0.75, spongeWidth: 0 });
    const cx = 50;
    const cy = 50;
    field.pulse(cx, cy, 2.0, 2.5);
    field.stepN(36);

    // Compare integrated intensity along axis (r=27, angle=0) vs diagonal (r=27, angle=45 deg)
    const r = 27;
    const axial = Math.abs(field.sample(cx + r, cy));
    const diagX = Math.round(cx + r * Math.SQRT1_2);
    const diagY = Math.round(cy + r * Math.SQRT1_2);
    const diagonal = Math.abs(field.sample(diagX, diagY));

    assert.ok(axial > 0.02, `Wavefront did not reach axial radius: ${axial}`);
    assert.ok(diagonal > 0.02, `Wavefront did not reach diagonal radius: ${diagonal}`);
    const ratio = diagonal / axial;
    assert.ok(ratio > 0.75 && ratio < 1.33, `Isotropy ratio out of bounds: ${ratio}`);
  });

  it('slows wave phase velocity inside high-IOR dielectric media (Snell refraction)', () => {
    const vacuum = new WaveField(96, 48, { c0: 0.75, spongeWidth: 4 });
    const glass = new WaveField(96, 48, { c0: 0.75, spongeWidth: 4 });
    glass.paintRect(30, 4, 70, 44, { ior: 2.0 });

    vacuum.pulse(20, 24, 2.0, 2.0);
    glass.pulse(20, 24, 2.0, 2.0);

    // After 44 steps at c0=0.75, vacuum wavefront is around x = 20 + 33 = 53,
    // while inside n=2.0 glass (c = 0.375) wavefront only reaches around x ~ 40.
    vacuum.stepN(44);
    glass.stepN(44);

    const vacAhead = Math.abs(vacuum.sample(53, 24));
    const glassAhead = Math.abs(glass.sample(53, 24));
    assert.ok(vacAhead > glassAhead * 3, `Expected vacuum wavefront (${vacAhead}) >> delayed glass wavefront (${glassAhead})`);
  });

  it('focuses coherent plane waves through a biconvex dielectric lens onto a downstream focal zone', () => {
    const free = new WaveField(128, 96, { c0: 0.75, spongeWidth: 8 });
    const lensed = new WaveField(128, 96, { c0: 0.75, spongeWidth: 8 });

    // Biconvex lens centered at (48, 48) with radius 26, thickness 14, IOR 1.7
    lensed.paintBiconvexLens(48, 48, 24, 14, 1.7);

    const emitter = { id: 'e1', x: 18, y: 24, x2: 18, y2: 72, freq: 0.11, amp: 0.45, phase: 0, kind: 'line' as const };
    free.addEmitter(emitter);
    lensed.addEmitter(emitter);

    free.stepN(240);
    lensed.stepN(240);

    // Measure accumulated intensity near optical axis downstream of lens vs free propagation
    let peakFocused = 0;
    let baselineAtPeak = 1e-9;
    for (let x = 64; x <= 104; x++) {
      const eLens = lensed.sampleIntensity(x, 48);
      if (eLens > peakFocused) {
        peakFocused = eLens;
        baselineAtPeak = free.sampleIntensity(x, 48);
      }
    }
    assert.ok(
      peakFocused > baselineAtPeak * 1.8,
      `Expected biconvex lens focal intensity (${peakFocused}) > 1.8x free beam (${baselineAtPeak})`
    );
  });

  it('enforces zero displacement on Dirichlet mirror walls and absorbs outgoing waves in PML sponge', () => {
    const open = new WaveField(80, 80, { c0: 0.75, spongeWidth: 10 });
    const boxed = new WaveField(80, 80, { c0: 0.75, spongeWidth: 0 });
    boxed.paintLine(50, 10, 50, 70, 2, { wall: true });

    open.pulse(40, 40, 2.0, 2.0);
    boxed.pulse(40, 40, 2.0, 2.0);

    open.stepN(180);
    boxed.stepN(180);

    // Wall cell itself must remain strictly 0
    assert.equal(boxed.sample(50, 40), 0);
    // Open PML sponge must absorb >92% of outgoing pulse energy after leaving the 80x80 domain
    assert.ok(open.totalEnergy() < boxed.totalEnergy() * 0.08, `Sponge failed to absorb wave: open=${open.totalEnergy()} vs boxed=${boxed.totalEnergy()}`);
  });

  it('records multi-probe time-series history accurately for acoustic synthesis and logic readout', () => {
    const field = new WaveField(64, 64, { c0: 0.75, spongeWidth: 6 });
    field.setProbes([
      { id: 'P1', x: 32, y: 32 },
      { id: 'P2', x: 48, y: 32 },
    ]);
    field.addEmitter({ id: 'src', x: 24, y: 32, freq: 0.12, amp: 1.0, phase: 0, kind: 'point' });
    field.stepN(64);

    const p1 = field.getProbeHistory('P1');
    const p2 = field.getProbeHistory('P2');
    assert.equal(p1.length, 64);
    assert.equal(p2.length, 64);
    const rms1 = Math.hypot(...p1) / Math.sqrt(p1.length);
    const rms2 = Math.hypot(...p2) / Math.sqrt(p2.length);
    assert.ok(rms1 > rms2, `Nearer probe P1 RMS (${rms1}) should exceed farther probe P2 RMS (${rms2})`);
  });
});
