                                                                   

                        
                                                                                                 
                                                                                
                                                                                              
                                                                                                                         
                                                                                                            
                                                                                                                               

                                                                                                                                                    
                                                           
                                                                     

const r6 = (n        )         => Math.round(n * 1e6) / 1e6;
                                             

function readNums(kv                        , spec         )                                {
  const out                         = {};
  for (const [k, def] of Object.entries(spec)) {
    const v = kv[k] !== undefined ? Number(kv[k]) : def;
    if (v === null || !Number.isFinite(v)) return null;
    out[k] = r6(v);
  }
  return out;
}

// Data-driven directive table collapses 9 verbose parser branches (Gate 2 Compression)
const SHAPE_BUILDERS                                                                                   = {
  'biconvex': [{ x: null, y: null, r: 36, thick: 18, ior: 1.65 }, (id, p) => ({ kind: 'biconvex', id, x: p.x , y: p.y , r: p.r , thick: p.thick , ior: p.ior  })],
  'circle': [{ x: null, y: null, r: 24, ior: 1.65 }, (id, p) => ({ kind: 'circle', id, x: p.x , y: p.y , r: p.r , ior: p.ior  })],
  'ring': [{ x: null, y: null, rin: null, rout: null, ior: 1.65 }, (id, p) => ({ kind: 'ring', id, x: p.x , y: p.y , rIn: p.rin , rOut: p.rout , ior: p.ior  })],
  'd:rect': [{ x: null, y: null, w: null, h: null, ior: 1.65 }, (id, p) => ({ kind: 'rect', id, x: p.x , y: p.y , w: p.w , h: p.h , ior: p.ior  })],
  'w:line': [{ x: null, y: null, x2: null, y2: null, width: 3 }, (id, p) => ({ kind: 'line', id, x: p.x , y: p.y , x2: p.x2 , y2: p.y2 , width: p.width , wall: true })],
  'w:rect': [{ x: null, y: null, w: null, h: null }, (id, p) => ({ kind: 'rect', id, x: p.x , y: p.y , w: p.w , h: p.h , wall: true })],
  'w:slit': [{ x: null, y: null, y2: null, count: 2, gap: 12, spacing: 32, width: 4 }, (id, p) => ({ kind: 'slit', id, x: p.x , y: p.y , y2: p.y2 , count: Math.round(p.count ), gap: p.gap , spacing: p.spacing , width: p.width  })],
  'a:rect': [{ x: null, y: null, w: null, h: null, damp: 0.15 }, (id, p) => ({ kind: 'rect', id, x: p.x , y: p.y , w: p.w , h: p.h , damp: p.damp  })],
};

export function parseWaveDSL(source        )              {
  const scene            = { width: 256, height: 256, c0: 0.75, sponge: 10, emitters: [], shapes: [], probes: [] };
  const errors             = [];
  const lines = source.split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx++) {
    const line = idx + 1, stripped = lines[idx] .replace(/#.*$/, '').trim();
    if (!stripped) continue;
    const pos           = [], kv                         = {}, tokens = stripped.split(/\s+/), cmd = tokens[0] .toLowerCase();
    for (let t = 1; t < tokens.length; t++) {
      const tok = tokens[t] , eq = tok.indexOf('=');
      eq > 0 ? (kv[tok.slice(0, eq).toLowerCase()] = tok.slice(eq + 1)) : pos.push(tok);
    }
    const fail = (message        ) => errors.push({ line, message });

    if (cmd === 'grid') {
      const w = Number(pos[0] ?? kv.w ?? 256), h = Number(pos[1] ?? kv.h ?? 256), p = readNums(kv, { c0: 0.75, sponge: 10 });
      !p || !Number.isFinite(w) || !Number.isFinite(h) || w < 16 || h < 16
        ? fail('Invalid grid parameters')
        : Object.assign(scene, { width: Math.round(w), height: Math.round(h), c0: p.c0 , sponge: Math.round(p.sponge ) });
    } else if (cmd === 'emitter') {
      const id = pos[0] ?? `E${scene.emitters.length + 1}`, kind = pos[1]?.toLowerCase() ?? 'point';
      const p = readNums(kv, kind === 'line' ? { x: null, y: null, x2: null, y2: null, freq: 0.12, amp: 0.8, phase: 0 } : { x: null, y: null, freq: 0.12, amp: 0.8, phase: 0 });
      if (!p || (kind !== 'point' && kind !== 'line')) fail(`Invalid emitter '${id}'`);
      else scene.emitters.push(kind === 'line' ? { id, kind, x: p.x , y: p.y , x2: p.x2 , y2: p.y2 , freq: p.freq , amp: p.amp , phase: p.phase  } : { id, kind, x: p.x , y: p.y , freq: p.freq , amp: p.amp , phase: p.phase  });
    } else if (cmd === 'lens' || cmd === 'dielectric' || cmd === 'wall' || cmd === 'absorber') {
      const id = pos[0] ?? `S${scene.shapes.length + 1}`, sub = pos[1]?.toLowerCase() ?? (cmd === 'wall' ? 'line' : cmd === 'absorber' ? 'rect' : 'biconvex');
      const key = cmd === 'wall' ? `w:${sub}` : cmd === 'absorber' ? `a:${sub}` : sub === 'rect' ? 'd:rect' : sub;
      const entry = SHAPE_BUILDERS[key];
      const p = entry ? readNums(kv, entry[0]) : null;
      entry && p ? scene.shapes.push(entry[1](id, p)) : fail(`Invalid ${cmd} '${id}' (${sub})`);
    } else if (cmd === 'probe') {
      const id = pos[0] ?? `P${scene.probes.length + 1}`, p = readNums(kv, { x: null, y: null });
      p ? scene.probes.push({ id, x: p.x , y: p.y  }) : fail(`Invalid probe '${id}'`);
    } else fail(`Unknown directive '${cmd}'`);
  }
  return { scene, errors };
}

export function formatWaveDSL(scene           )         {
  const out = [`grid ${scene.width} ${scene.height} c0=${scene.c0} sponge=${scene.sponge}`];
  for (const e of scene.emitters) out.push(`emitter ${e.id} ${e.kind} x=${e.x} y=${e.y}${e.kind === 'line' ? ` x2=${e.x2} y2=${e.y2}` : ''} freq=${e.freq} amp=${e.amp} phase=${e.phase}`);
  for (const s of scene.shapes) {
    if (s.kind === 'biconvex') out.push(`lens ${s.id} biconvex x=${s.x} y=${s.y} r=${s.r} thick=${s.thick} ior=${s.ior}`);
    else if (s.kind === 'circle') out.push(`lens ${s.id} circle x=${s.x} y=${s.y} r=${s.r} ior=${s.ior}`);
    else if (s.kind === 'ring') out.push(`dielectric ${s.id} ring x=${s.x} y=${s.y} rin=${s.rIn} rout=${s.rOut} ior=${s.ior}`);
    else if (s.kind === 'line') out.push(`wall ${s.id} line x=${s.x} y=${s.y} x2=${s.x2} y2=${s.y2} width=${s.width}`);
    else if (s.kind === 'slit') out.push(`wall ${s.id} slit x=${s.x} y=${s.y} y2=${s.y2} count=${s.count} gap=${s.gap} spacing=${s.spacing} width=${s.width}`);
    else if (s.wall) out.push(`wall ${s.id} rect x=${s.x} y=${s.y} w=${s.w} h=${s.h}`);
    else if (s.damp !== undefined) out.push(`absorber ${s.id} rect x=${s.x} y=${s.y} w=${s.w} h=${s.h} damp=${s.damp}`);
    else out.push(`dielectric ${s.id} rect x=${s.x} y=${s.y} w=${s.w} h=${s.h} ior=${s.ior ?? 1.5}`);
  }
  for (const p of scene.probes) out.push(`probe ${p.id} x=${p.x} y=${p.y}`);
  return out.join('\n');
}

export function applySceneToField(scene           , field           )       {
  const sx = field.width / scene.width, sy = field.height / scene.height, sr = 0.5 * (sx + sy);
  field.resetScene({ c0: scene.c0, spongeWidth: Math.round(scene.sponge * sr) });
  for (const s of scene.shapes) {
    if (s.kind === 'biconvex') field.paintBiconvexLens(s.x * sx, s.y * sy, s.r * sy, s.thick * sx, s.ior);
    else if (s.kind === 'circle') field.paintCircle(s.x * sx, s.y * sy, s.r * sr, { ior: s.ior });
    else if (s.kind === 'ring') field.paintRing(s.x * sx, s.y * sy, s.rIn * sr, s.rOut * sr, { ior: s.ior });
    else if (s.kind === 'line') field.paintLine(s.x * sx, s.y * sy, s.x2 * sx, s.y2 * sy, Math.max(1.5, s.width * sr), { wall: s.wall });
    else if (s.kind === 'rect') {
      const mat                                                  = {};
      if (s.ior !== undefined) mat.ior = s.ior;
      if (s.wall !== undefined) mat.wall = s.wall;
      if (s.damp !== undefined) mat.damp = s.damp;
      field.paintRect(s.x * sx, s.y * sy, (s.x + s.w) * sx, (s.y + s.h) * sy, mat);
    } else {
      const yMin = Math.min(s.y, s.y2), yMax = Math.max(s.y, s.y2), mid = 0.5 * (yMin + yMax), stroke = Math.max(2, s.width * sx);
      const centers = Array.from({ length: s.count }, (_, k) => mid + (k - 0.5 * (s.count - 1)) * s.spacing).sort((a, b) => a - b);
      let cur = yMin;
      for (const c of centers) {
        if (c - 0.5 * s.gap > cur) field.paintLine(s.x * sx, cur * sy, s.x * sx, (c - 0.5 * s.gap) * sy, stroke, { wall: true });
        cur = Math.max(cur, c + 0.5 * s.gap);
      }
      if (yMax > cur) field.paintLine(s.x * sx, cur * sy, s.x * sx, yMax * sy, stroke, { wall: true });
    }
  }
  for (const e of scene.emitters) field.addEmitter(e.kind === 'line' && e.x2 !== undefined && e.y2 !== undefined ? { ...e, x: e.x * sx, y: e.y * sy, x2: e.x2 * sx, y2: e.y2 * sy } : { ...e, x: e.x * sx, y: e.y * sy });
  field.setProbes(scene.probes.map((p) => ({ id: p.id, x: p.x * sx, y: p.y * sy })));
}

export function compileWaveDSL(source        , field           )              {
  const parsed = parseWaveDSL(source);
  if (parsed.errors.length === 0) applySceneToField(parsed.scene, field);
  return parsed;
}
