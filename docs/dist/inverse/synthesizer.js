import { WaveField } from '../engine/wave.js';

                                
                
                 
                                                
                    
                    
                       
                       
                    
                        
                  
               
              
                     
                            
 

                                
                 
                         
                          
                        
                    
                     
 

/**
 * O(M) Adjoint Green's-Reciprocity Time-Reversal Metamaterial Synthesizer.
 * 1. Forward vacuum baseline run captures incident aperture phasors Z_fwd[k].
 * 2. M Adjoint backward runs from target probe(s) capture exact Green's phasors Z_adj[m,k] (Invariant I2).
 * 3. Evaluates 4 quadrature phase-aligned Adjoint masks via localized LUT aperture patching (6 PDE solves vs 81+).
 */
export function synthesizeMetamaterial(cfg               )                {
  const c0 = cfg.c0 ?? 0.76, c0Sq = c0 * c0;
  const sponge = Math.max(6, Math.round(Math.min(cfg.width, cfg.height) * 0.08));
  const emitterX = cfg.emitterX ?? Math.max(sponge + 4, Math.round(cfg.apertureX * 0.45));
  const steps = cfg.evalSteps ?? 135;
  const measureWindow = Math.min(40, Math.max(24, Math.round(3 / Math.max(0.02, cfg.freq))));
  const warmupSteps = Math.max(20, steps - measureWindow);
  const slotH = (cfg.apertureYMax - cfg.apertureYMin) / cfg.slotCount;
  const xc = Math.round(cfg.apertureX + 0.5 * cfg.slotThickness);
  const slotCentersY = Array.from({ length: cfg.slotCount }, (_, k) => Math.round(cfg.apertureYMin + (k + 0.5) * slotH));

  const levels = [
    0,
    1.0,
    +(1.0 + (cfg.highIor - 1.0) * 0.25).toFixed(3),
    +(1.0 + (cfg.highIor - 1.0) * 0.5).toFixed(3),
    +(1.0 + (cfg.highIor - 1.0) * 0.75).toFixed(3),
    +cfg.highIor.toFixed(3),
  ];

  const field = new WaveField(cfg.width, cfg.height, { c0, spongeWidth: sponge });
  const baseInvPlus = new Float32Array(field.invPlusDamp);
  const omega = 2 * Math.PI * cfg.freq, k0 = omega / c0;
  const M = cfg.targetProbes.length, S = cfg.slotCount;
  const fwdRe = new Float64Array(S), fwdIm = new Float64Array(S);

  const apX0 = Math.max(1, Math.round(cfg.apertureX));
  const apX1 = Math.min(cfg.width - 2, Math.round(cfg.apertureX + cfg.slotThickness - 1));
  const applyApertureFast = (slotLevels          )       => {
    const w = field.width;
    for (let k = 0; k < S; k++) {
      const val = levels[slotLevels[k] ] ;
      const y0 = Math.max(1, Math.round(cfg.apertureYMin + k * slotH));
      const y1 = Math.min(field.height - 2, Math.max(y0, Math.round(cfg.apertureYMin + (k + 1) * slotH) - 1));
      const isWall = val === 0 ? 1 : 0, n = isWall ? 1.0 : val, alphaVal = c0Sq / (n * n);
      for (let y = y0; y <= y1; y++) {
        const row = y * w;
        for (let x = apX0; x <= apX1; x++) {
          const i = row + x;
          field.wall[i] = isWall;
          field.ior[i] = n;
          field.alpha[i] = alphaVal;
          field.invPlusDamp[i] = isWall ? 0 : baseInvPlus[i] ;
        }
      }
    }
  };

  field.addEmitter({
    id: 'INV_SRC', kind: 'line', x: emitterX, y: cfg.apertureYMin, x2: emitterX, y2: cfg.apertureYMax,
    freq: cfg.freq, amp: 0.65, phase: 0,
  });

  const evaluate = (slotLevels          , recordIncident = false)         => {
    field.clearWaves();
    applyApertureFast(slotLevels);
    field.stepFast(warmupSteps);
    const perTarget = new Float64Array(M);
    for (let s = 0; s < measureWindow; s++) {
      const t = field.stepCount;
      field.stepFast(1);
      if (recordIncident) {
        const cs = Math.cos(omega * t), sn = Math.sin(omega * t);
        for (let k = 0; k < S; k++) {
          const uSlot = field.sample(xc, slotCentersY[k] );
          fwdRe[k] = fwdRe[k]  + uSlot * cs;
          fwdIm[k] = fwdIm[k]  - uSlot * sn;
        }
      }
      for (let tIdx = 0; tIdx < M; tIdx++) {
        const tp = cfg.targetProbes[tIdx] ;
        let local = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) { const u = field.sample(tp.x + dx, tp.y + dy); local += u * u; }
        }
        perTarget[tIdx] = perTarget[tIdx]  + local / 9;
      }
    }
    let sum = 0, minT = Infinity;
    for (let tIdx = 0; tIdx < M; tIdx++) {
      const avg = perTarget[tIdx]  / measureWindow;
      sum += avg;
      if (avg < minT) minT = avg;
    }
    return M > 1 ? 0.5 * (sum / M) + 0.5 * minT : sum;
  };

  const vacuumSlots = new Array        (S).fill(1);
  const baselineEnergy = Math.max(1e-9, evaluate(vacuumSlots, true));
  const history           = [1.0];

  // O(M) Adjoint Green's Reciprocity backward wave solves
  const adjField = new WaveField(cfg.width, cfg.height, { c0, spongeWidth: sponge });
  const hRe = new Float64Array(M * S), hIm = new Float64Array(M * S);
  for (let m = 0; m < M; m++) {
    const tp = cfg.targetProbes[m] ;
    adjField.resetScene({ c0, spongeWidth: sponge });
    adjField.addEmitter({ id: 'ADJ', kind: 'point', x: tp.x, y: tp.y, freq: cfg.freq, amp: 1.0, phase: 0 });
    adjField.stepFast(warmupSteps);
    const re = new Float64Array(S), im = new Float64Array(S);
    for (let s = 0; s < measureWindow; s++) {
      const t = adjField.stepCount;
      adjField.stepFast(1);
      const cs = Math.cos(omega * t), sn = Math.sin(omega * t);
      for (let k = 0; k < S; k++) {
        const uSlot = adjField.sample(xc, slotCentersY[k] );
        re[k] = re[k]  + uSlot * cs;
        im[k] = im[k]  - uSlot * sn;
      }
    }
    for (let k = 0; k < S; k++) {
      hRe[m * S + k] = fwdRe[k]  * re[k]  - fwdIm[k]  * im[k] ;
      hIm[m * S + k] = fwdRe[k]  * im[k]  + fwdIm[k]  * re[k] ;
    }
  }

  // Test 4 quadrature global phase references (0, pi/2, pi, 3pi/2) to align scattered wave with diffracted background
  let bestSlots = vacuumSlots.slice();
  let bestEnergy = baselineEnergy;
  const modes = M > 1 ? (['voronoi', 'holo']         ) : (['holo']         );

  for (const mode of modes) {
    for (let refIdx = 0; refIdx < 6; refIdx++) {
      const phiRef = (refIdx * Math.PI) / 3;
      const cand = new Array        (S).fill(1);
      for (let k = 0; k < S; k++) {
        let hr = 0, hi = 0;
        if (mode === 'voronoi') {
          let nearM = 0, nearR = Infinity;
          for (let m = 0; m < M; m++) {
            const r = Math.hypot(cfg.targetProbes[m] .x - xc, cfg.targetProbes[m] .y - slotCentersY[k] );
            if (r < nearR) { nearR = r; nearM = m; }
          }
          hr = hRe[nearM * S + k] ; hi = hIm[nearM * S + k] ;
        } else {
          for (let m = 0; m < M; m++) { hr += hRe[m * S + k] ; hi += hIm[m * S + k] ; }
        }
        const desiredPhase = phiRef + Math.atan2(hi, hr);
        let bestLv = 1, bestCos = -2;
        for (let lv = 1; lv < levels.length; lv++) {
          const align = Math.cos(k0 * (levels[lv]  - 1.0) * cfg.slotThickness - desiredPhase);
          if (align > bestCos) { bestCos = align; bestLv = lv; }
        }
        cand[k] = bestCos < -0.25 ? 0 : bestLv;
      }
      const e = evaluate(cand);
      if (e > bestEnergy) { bestEnergy = e; bestSlots = cand; }
      history.push(bestEnergy / baselineEnergy);
    }
  }

  // Optional PDE near-field coupling polish (0 passes for M=1 ultra-fast synthesis; 1 pass for M>1 splitters)
  const passes = cfg.refinementPasses ?? (M > 1 ? 1 : 0);
  const midY = 0.5 * (cfg.apertureYMin + cfg.apertureYMax);
  const sym = M === 1
    ? Math.abs(cfg.targetProbes[0] .y - midY) < 1.5
    : M === 2 && Math.abs(cfg.targetProbes[0] .x - cfg.targetProbes[1] .x) < 1e-3 && Math.abs(0.5 * (cfg.targetProbes[0] .y + cfg.targetProbes[1] .y) - midY) < 1e-3;

  for (let pass = 0; pass < passes; pass++) {
    const limit = sym ? Math.ceil(S / 2) : S;
    for (let k = 0; k < limit; k++) {
      const orig = bestSlots[k] , mirror = S - 1 - k;
      for (let lv = 0; lv < levels.length; lv++) {
        if (lv === orig) continue;
        bestSlots[k] = lv; if (sym) bestSlots[mirror] = lv;
        const e = evaluate(bestSlots);
        if (e > bestEnergy) bestEnergy = e;
        else { bestSlots[k] = orig; if (sym) bestSlots[mirror] = orig; }
      }
      history.push(bestEnergy / baselineEnergy);
    }
  }

  const mask = bestSlots.map((idx) => levels[idx] );
  const lines           = [];
  for (let k = 0; k < S; k++) {
    const val = mask[k] , y0 = Math.round((cfg.apertureYMin + k * slotH) * 10) / 10, h = Math.max(1, Math.round(slotH * 10) / 10);
    if (val === 0) lines.push(`wall MM${k} rect x=${cfg.apertureX} y=${y0} w=${cfg.slotThickness} h=${h}`);
    else if (val > 1.001) lines.push(`dielectric MM${k} rect x=${cfg.apertureX} y=${y0} w=${cfg.slotThickness} h=${h} ior=${val}`);
  }

  return { mask, baselineEnergy, optimizedEnergy: bestEnergy, optimizedGain: bestEnergy / baselineEnergy, history, dslSnippet: lines.join('\n') };
}
