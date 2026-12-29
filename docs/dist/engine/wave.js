                                                                                           
                                                                                                                                                                            
                                                           
                                                                              
                                                                        

// 9-point isotropic Patra-Karttunen / Oono-Puri stencil. Exact CFL limit: sqrt(3)/2 ≈ 0.8660254.
const W_ORTHO = 4 / 6, W_DIAG = 1 / 6, W_CENTER = 20 / 6, HIST_LEN = 256;
export const CFL_ISOTROPIC_LIMIT = Math.sqrt(3) / 2;
export const MAX_SAFE_C0 = 0.84;

export class WaveField {
           width        ;          height        ;          size        ;
  c0 = 0.75; spongeWidth = 10; spongeStrength = 0.42; stepCount = 0;
  uCurr              ; uPrev              ; uNext              ; energyAcc              ;
           ior              ;          wall            ;          userDamp              ;
           alpha              ;          invPlusDamp              ;          minusDamp              ;
  emitters            = []; probes          = [];
          emitterCells               = [];
          probeRings = new Map                     ();

  constructor(width        , height        , opts              = {}) {
    this.width = Math.max(8, width | 0);
    this.height = Math.max(8, height | 0);
    const n = (this.size = this.width * this.height);
    this.uCurr = new Float32Array(n); this.uPrev = new Float32Array(n);
    this.uNext = new Float32Array(n); this.energyAcc = new Float32Array(n);
    this.ior = new Float32Array(n).fill(1.0); this.wall = new Uint8Array(n); this.userDamp = new Float32Array(n);
    this.alpha = new Float32Array(n); this.invPlusDamp = new Float32Array(n); this.minusDamp = new Float32Array(n);
    this.configure(opts); this.rebuildLUTs();
  }

          configure(opts              )       {
    if (opts?.c0 !== undefined) this.c0 = Math.min(MAX_SAFE_C0, Math.max(0.05, opts.c0));
    if (opts?.spongeWidth !== undefined) this.spongeWidth = Math.max(0, Math.min((Math.min(this.width, this.height) >> 1) - 2, opts.spongeWidth));
    if (opts?.spongeStrength !== undefined) this.spongeStrength = Math.max(0, Math.min(0.65, opts.spongeStrength));
  }

  clearWaves()       {
    this.uCurr.fill(0); this.uPrev.fill(0); this.uNext.fill(0); this.energyAcc.fill(0); this.stepCount = 0;
    for (const r of this.probeRings.values()) { r.head = 0; r.count = 0; }
  }

  resetScene(opts              )       {
    this.configure(opts);
    this.ior.fill(1.0); this.wall.fill(0); this.userDamp.fill(0);
    this.emitters = []; this.emitterCells = []; this.probes = []; this.probeRings.clear();
    this.clearWaves(); this.rebuildLUTs();
  }

  rebuildLUTs()       {
    const { width: w, height: h, c0, spongeWidth: sw, spongeStrength: ss } = this;
    const c0Sq = c0 * c0;
    for (let y = 0; y < h; y++) {
      const dy = sw > 0 ? Math.max(0, sw - Math.min(y, h - 1 - y)) / sw : 0, row = y * w;
      for (let x = 0; x < w; x++) {
        const dx = sw > 0 ? Math.max(0, sw - Math.min(x, w - 1 - x)) / sw : 0;
        const edge = Math.max(dx, dy), i = row + x;
        const n = (this.ior[i] = Math.max(1.0, Math.min(4.0, this.ior[i] )));
        const gamma = Math.min(0.85, ss * edge * edge + this.userDamp[i] );
        this.alpha[i] = c0Sq / (n * n);
        this.minusDamp[i] = 1 - gamma;
        // Zeroing invPlusDamp on outer perimeter & walls enables a single flat 1D branchless sweep
        if (x === 0 || x === w - 1 || y === 0 || y === h - 1 || this.wall[i]) {
          this.invPlusDamp[i] = 0; this.uCurr[i] = 0; this.uPrev[i] = 0;
        } else {
          this.invPlusDamp[i] = 1 / (1 + gamma);
        }
      }
    }
  }

  addEmitter(emitter         )       {
    this.emitters.push({ enabled: true, ...emitter });
    const w = this.width, h = this.height, idxs           = [];
    if (emitter.kind === 'line' && emitter.x2 !== undefined && emitter.y2 !== undefined) {
      const steps = Math.max(1, Math.round(Math.hypot(emitter.x2 - emitter.x, emitter.y2 - emitter.y)));
      for (let s = 0; s <= steps; s++) {
        const px = Math.round(emitter.x + ((emitter.x2 - emitter.x) * s) / steps), py = Math.round(emitter.y + ((emitter.y2 - emitter.y) * s) / steps);
        if (px > 0 && px < w - 1 && py > 0 && py < h - 1) idxs.push(py * w + px);
      }
    } else {
      const px = Math.round(emitter.x), py = Math.round(emitter.y);
      if (px > 0 && px < w - 1 && py > 0 && py < h - 1) idxs.push(py * w + px);
    }
    this.emitterCells.push(new Int32Array(idxs));
  }

  setProbes(probes         )       {
    this.probes = probes.map((p) => ({
      id: p.id, x: Math.max(1, Math.min(this.width - 2, Math.round(p.x))), y: Math.max(1, Math.min(this.height - 2, Math.round(p.y))),
    }));
    this.probeRings.clear();
    for (const p of this.probes) this.probeRings.set(p.id, { buf: new Float32Array(HIST_LEN), head: 0, count: 0 });
  }

  getProbeHistory(id        )           {
    const r = this.probeRings.get(id);
    if (!r || r.count === 0) return [];
    const out = new Array        (r.count), start = r.count === HIST_LEN ? r.head : 0;
    for (let k = 0; k < r.count; k++) out[k] = r.buf[(start + k) & (HIST_LEN - 1)] ;
    return out;
  }

  pulse(cx        , cy        , amplitude = 1.5, radius = 3.0)       {
    const rCeil = Math.ceil(radius * 2.5), inv2Sig2 = 1 / Math.max(0.5, 2 * radius * radius);
    const x0 = Math.max(1, Math.floor(cx - rCeil)), x1 = Math.min(this.width - 2, Math.ceil(cx + rCeil));
    const y0 = Math.max(1, Math.floor(cy - rCeil)), y1 = Math.min(this.height - 2, Math.ceil(cy + rCeil));
    for (let y = y0; y <= y1; y++) {
      const row = y * this.width, dy2 = (y - cy) * (y - cy);
      for (let x = x0; x <= x1; x++) {
        const i = row + x;
        if (this.wall[i]) continue;
        const d = amplitude * Math.exp(-((x - cx) * (x - cx) + dy2) * inv2Sig2);
        this.uCurr[i] = this.uCurr[i]  + d; this.uPrev[i] = this.uPrev[i]  + d;
      }
    }
  }

          rasterize(x0        , y0        , x1        , y1        , mat               , hit                                   )       {
    const xa = Math.max(1, Math.floor(Math.min(x0, x1))), xb = Math.min(this.width - 2, Math.ceil(Math.max(x0, x1)));
    const ya = Math.max(1, Math.floor(Math.min(y0, y1))), yb = Math.min(this.height - 2, Math.ceil(Math.max(y0, y1)));
    for (let y = ya; y <= yb; y++) {
      const row = y * this.width;
      for (let x = xa; x <= xb; x++) {
        if (!hit(x, y)) continue;
        const i = row + x;
        if (mat.wall !== undefined) {
          this.wall[i] = mat.wall ? 1 : 0;
          if (mat.wall) { this.ior[i] = 1.0; this.uCurr[i] = 0; this.uPrev[i] = 0; }
        }
        if (mat.ior !== undefined && !mat.wall) { this.wall[i] = 0; this.ior[i] = Math.max(1.0, Math.min(4.0, mat.ior)); }
        if (mat.damp !== undefined) this.userDamp[i] = Math.max(0, Math.min(0.8, mat.damp));
      }
    }
    this.rebuildLUTs();
  }

  paintRect(x0        , y0        , x1        , y1        , mat               )       {
    this.rasterize(Math.round(Math.min(x0, x1)), Math.round(Math.min(y0, y1)), Math.round(Math.max(x0, x1)), Math.round(Math.max(y0, y1)), mat, () => true);
  }
  paintCircle(cx        , cy        , r        , mat               )       {
    this.rasterize(cx - r, cy - r, cx + r, cy + r, mat, (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);
  }
  paintRing(cx        , cy        , rIn        , rOut        , mat               )       {
    this.rasterize(cx - rOut, cy - rOut, cx + rOut, cy + rOut, mat, (x, y) => { const d2 = (x - cx) ** 2 + (y - cy) ** 2; return d2 >= rIn * rIn && d2 <= rOut * rOut; });
  }
  paintBiconvexLens(cx        , cy        , r        , thick        , ior        )       {
    const s = Math.max(1.5, Math.min(r, thick * 0.5)), rc = (r * r + s * s) / (2 * s), rc2 = rc * rc;
    this.rasterize(cx - s - 1, cy - r - 1, cx + s + 1, cy + r + 1, { ior }, (x, y) => (x - (cx + rc - s)) ** 2 + (y - cy) ** 2 <= rc2 && (x - (cx - rc + s)) ** 2 + (y - cy) ** 2 <= rc2);
  }
  paintLine(x0        , y0        , x1        , y1        , strokeWidth        , mat               )       {
    const half = Math.max(mat.wall ? 0.75 : 0.5, strokeWidth * 0.5), half2 = half * half;
    const vx = x1 - x0, vy = y1 - y0, len2 = vx * vx + vy * vy;
    this.rasterize(Math.min(x0, x1) - half - 1, Math.min(y0, y1) - half - 1, Math.max(x0, x1) + half + 1, Math.max(y0, y1) + half + 1, mat, (x, y) => {
      const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((x - x0) * vx + (y - y0) * vy) / len2)) : 0;
      return (x - (x0 + t * vx)) ** 2 + (y - (y0 + t * vy)) ** 2 <= half2;
    });
  }

          injectSources()       {
    const uNext = this.uNext, invPlus = this.invPlusDamp;
    for (let e = 0; e < this.emitters.length; e++) {
      const em = this.emitters[e] ;
      if (em.enabled === false || em.amp === 0) continue;
      const drive = em.amp * (em.kind === 'line' ? 0.42 : 1.65) * Math.sin(2 * Math.PI * em.freq * this.stepCount + em.phase);
      const cells = this.emitterCells[e] ;
      for (let k = 0; k < cells.length; k++) {
        const idx = cells[k] ;
        uNext[idx] = uNext[idx]  + drive * invPlus[idx] ;
      }
    }
    const u = this.uCurr; this.uCurr = uNext; this.uNext = this.uPrev; this.uPrev = u;
    this.stepCount++;
  }

  step()       {
    const w = this.width, end = this.size - w - 1, u = this.uCurr, uPrev = this.uPrev, uNext = this.uNext;
    const eAcc = this.energyAcc, alpha = this.alpha, invPlus = this.invPlusDamp, minusD = this.minusDamp;
    for (let i = w + 1; i < end; i++) {
      const ui = u[i] ;
      const lap = W_ORTHO * (u[i - 1]  + u[i + 1]  + u[i - w]  + u[i + w] ) + W_DIAG * (u[i - w - 1]  + u[i - w + 1]  + u[i + w - 1]  + u[i + w + 1] ) - W_CENTER * ui;
      const next = (uNext[i] = (2 * ui - minusD[i]  * uPrev[i]  + alpha[i]  * lap) * invPlus[i] );
      eAcc[i] = eAcc[i]  * 0.97 + next * next * 0.03;
    }
    this.injectSources();
    for (const pr of this.probes) {
      const ring = this.probeRings.get(pr.id);
      if (ring) { ring.buf[ring.head] = this.uCurr[pr.y * w + pr.x] ; ring.head = (ring.head + 1) & (HIST_LEN - 1); if (ring.count < HIST_LEN) ring.count++; }
    }
  }

  stepFast(steps        )       {
    const w = this.width, end = this.size - w - 1, alpha = this.alpha, invPlus = this.invPlusDamp, minusD = this.minusDamp;
    for (let s = 0; s < steps; s++) {
      const u = this.uCurr, uPrev = this.uPrev, uNext = this.uNext;
      for (let i = w + 1; i < end; i++) {
        const ui = u[i] ;
        const lap = W_ORTHO * (u[i - 1]  + u[i + 1]  + u[i - w]  + u[i + w] ) + W_DIAG * (u[i - w - 1]  + u[i - w + 1]  + u[i + w - 1]  + u[i + w + 1] ) - W_CENTER * ui;
        uNext[i] = (2 * ui - minusD[i]  * uPrev[i]  + alpha[i]  * lap) * invPlus[i] ;
      }
      this.injectSources();
    }
  }

  stepN(steps        )       { for (let s = 0; s < steps; s++) this.step(); }
  sample(x        , y        )         { const ix = Math.round(x), iy = Math.round(y); return ix < 0 || ix >= this.width || iy < 0 || iy >= this.height ? 0 : this.uCurr[iy * this.width + ix] ; }
  sampleIntensity(x        , y        )         { const ix = Math.round(x), iy = Math.round(y); return ix < 0 || ix >= this.width || iy < 0 || iy >= this.height ? 0 : this.energyAcc[iy * this.width + ix] ; }

  exactLeapfrogEnergy()         {
    const w = this.width, end = this.size - w - 1, a = this.uCurr, b = this.uPrev, alpha = this.alpha, invP = this.invPlusDamp;
    let sum = 0;
    for (let i = w + 1; i < end; i++) {
      if (invP[i] === 0) continue;
      const du = a[i]  - b[i] ;
      const lapB = W_ORTHO * (b[i - 1]  + b[i + 1]  + b[i - w]  + b[i + w] ) + W_DIAG * (b[i - w - 1]  + b[i - w + 1]  + b[i + w - 1]  + b[i + w + 1] ) - W_CENTER * b[i] ;
      sum += 0.5 * ((du * du) / alpha[i]  - a[i]  * lapB);
    }
    return sum;
  }
  totalEnergy()         { return Math.max(0, this.exactLeapfrogEnergy()); }
}
