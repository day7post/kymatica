import { WaveField } from '../engine/wave.ts';
import { applySceneToField, formatWaveDSL, parseWaveDSL, type WaveScene } from '../dsl/compiler.ts';
import { PRESETS } from '../dsl/presets.ts';
import { synthesizeMetamaterial } from '../inverse/synthesizer.ts';
import { decodeSceneHash, encodeSceneHash } from '../codec/url-codec.ts';
import { OpticalRenderer, type OpticalViewMode } from './renderer.ts';
import { WaveAudioMonitor } from './audio.ts';

type ToolId = 'ripple' | 'glass' | 'lens' | 'wall' | 'absorber' | 'erase';

const GRID_SIZE = 256;
const SUBSTEPS_PER_FRAME = 4;

export function bootKymaticaApp(): void {
  const waveCanvas = document.getElementById('wave-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
  const scopeCanvas = document.getElementById('scope-canvas') as HTMLCanvasElement;
  const sparkCanvas = document.getElementById('spark-canvas') as HTMLCanvasElement;

  const presetSelect = document.getElementById('preset-select') as HTMLSelectElement;
  const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
  const btnStep = document.getElementById('btn-step') as HTMLButtonElement;
  const btnClearWaves = document.getElementById('btn-clear-waves') as HTMLButtonElement;
  const btnAudio = document.getElementById('btn-audio') as HTMLButtonElement;
  const btnShare = document.getElementById('btn-share') as HTMLButtonElement;

  const iorSlider = document.getElementById('param-ior') as HTMLInputElement;
  const iorVal = document.getElementById('param-ior-val') as HTMLElement;
  const freqSlider = document.getElementById('param-freq') as HTMLInputElement;
  const freqVal = document.getElementById('param-freq-val') as HTMLElement;
  const brushSlider = document.getElementById('param-brush') as HTMLInputElement;
  const brushVal = document.getElementById('param-brush-val') as HTMLElement;

  const dslEditor = document.getElementById('dsl-editor') as HTMLTextAreaElement;
  const dslStatus = document.getElementById('dsl-status') as HTMLElement;
  const btnCompile = document.getElementById('btn-compile') as HTMLButtonElement;

  const btnInvSingle = document.getElementById('btn-inv-single') as HTMLButtonElement;
  const btnInvDual = document.getElementById('btn-inv-dual') as HTMLButtonElement;
  const invReadout = document.getElementById('inv-readout') as HTMLElement;

  const p1RmsEl = document.getElementById('p1-rms') as HTMLElement;
  const p2RmsEl = document.getElementById('p2-rms') as HTMLElement;
  const contrastEl = document.getElementById('p-contrast') as HTMLElement;
  const telemetryEl = document.getElementById('telemetry-bar') as HTMLElement;
  const toastEl = document.getElementById('toast') as HTMLElement;

  const field = new WaveField(GRID_SIZE, GRID_SIZE, { c0: 0.76, spongeWidth: 14 });
  const renderer = new OpticalRenderer(waveCanvas, GRID_SIZE, GRID_SIZE);
  const audio = new WaveAudioMonitor();

  let currentScene: WaveScene = parseWaveDSL(PRESETS[0]!.dsl).scene;
  let viewMode: OpticalViewMode = PRESETS[0]!.defaultView;
  let activeTool: ToolId = 'ripple';
  let running = true;
  let strokeCounter = 1;
  let invHistory: number[] = [];

  const showToast = (msg: string): void => {
    toastEl.textContent = msg;
    toastEl.classList.add('visible');
    window.setTimeout(() => toastEl.classList.remove('visible'), 2200);
  };

  // Populate presets
  for (const p of PRESETS) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.title;
    presetSelect.appendChild(opt);
  }

  const syncViewButtons = (): void => {
    document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
      const active = btn.dataset.view === viewMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  };

  const syncToolButtons = (): void => {
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
      const active = btn.dataset.tool === activeTool;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  };

  const loadScene = (scene: WaveScene, updateEditor = true): void => {
    currentScene = scene;
    applySceneToField(scene, field);
    if (scene.emitters[0]) {
      freqSlider.value = String(scene.emitters[0].freq);
      freqVal.textContent = scene.emitters[0].freq.toFixed(3);
    }
    if (updateEditor) {
      dslEditor.value = formatWaveDSL(scene);
    }
    dslStatus.textContent = `已编译 · ${scene.emitters.length} 发射源 · ${scene.shapes.length} 光学元件 · ${scene.probes.length} 探针`;
    dslStatus.classList.remove('error');
  };

  const loadPresetById = (id: string): void => {
    const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[0]!;
    presetSelect.value = preset.id;
    viewMode = preset.defaultView;
    syncViewButtons();
    const parsed = parseWaveDSL(preset.dsl);
    dslEditor.value = preset.dsl;
    loadScene(parsed.scene, false);
    if (window.location.hash) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  // Restore from URL hash `#w=...` if present, else load default preset
  const fromUrl = window.location.hash ? decodeSceneHash(window.location.hash) : null;
  if (fromUrl) {
    viewMode = 'caustic';
    syncViewButtons();
    loadScene(fromUrl, true);
    showToast('已从分享链接恢复光学电路');
  } else {
    loadPresetById(PRESETS[0]!.id);
  }
  syncToolButtons();

  // Resize canvases cleanly to Retina DPR
  const resizeCanvases = (): void => {
    const rect = waveCanvas.parentElement!.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const sizePx = Math.max(256, Math.floor(Math.min(rect.width, rect.height) * dpr));
    if (renderer.backend === 'webgl2') {
      waveCanvas.width = sizePx;
      waveCanvas.height = sizePx;
    } else {
      waveCanvas.width = GRID_SIZE;
      waveCanvas.height = GRID_SIZE;
    }
    overlayCanvas.width = sizePx;
    overlayCanvas.height = sizePx;

    const sRect = scopeCanvas.getBoundingClientRect();
    scopeCanvas.width = Math.max(200, Math.floor(sRect.width * dpr));
    scopeCanvas.height = Math.max(84, Math.floor(sRect.height * dpr));

    const kRect = sparkCanvas.getBoundingClientRect();
    sparkCanvas.width = Math.max(180, Math.floor(kRect.width * dpr));
    sparkCanvas.height = Math.max(44, Math.floor(kRect.height * dpr));
  };
  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();

  // Controls binding
  presetSelect.addEventListener('change', () => loadPresetById(presetSelect.value));

  btnPlay.addEventListener('click', () => {
    running = !running;
    btnPlay.textContent = running ? '暂停' : '运行';
  });

  btnStep.addEventListener('click', () => {
    running = false;
    btnPlay.textContent = '运行';
    field.stepN(SUBSTEPS_PER_FRAME);
  });

  btnClearWaves.addEventListener('click', () => {
    field.clearWaves();
    showToast('波场已清零');
  });

  btnAudio.addEventListener('click', () => {
    const on = audio.toggle();
    btnAudio.textContent = on ? '声场监听：开' : '声场监听：关';
    btnAudio.classList.toggle('active', on);
    if (on) showToast('双声道探针声场合成已开启（拖动 P1/P2 听干涉条纹）');
  });

  btnShare.addEventListener('click', () => {
    const hash = encodeSceneHash(currentScene);
    const url = `${window.location.origin}${window.location.pathname}#w=${hash}`;
    history.replaceState(null, '', `#w=${hash}`);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url);
    }
    showToast(`已复制电路分享链接（${hash.length} 字符）`);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewMode = (btn.dataset.view as OpticalViewMode) ?? 'wave';
      syncViewButtons();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTool = (btn.dataset.tool as ToolId) ?? 'ripple';
      syncToolButtons();
    });
  });

  iorSlider.addEventListener('input', () => {
    iorVal.textContent = Number(iorSlider.value).toFixed(2);
  });

  brushSlider.addEventListener('input', () => {
    brushVal.textContent = `${brushSlider.value} px`;
  });

  freqSlider.addEventListener('input', () => {
    const f = Number(freqSlider.value);
    freqVal.textContent = f.toFixed(3);
    for (const em of field.emitters) em.freq = f;
    for (const em of currentScene.emitters) em.freq = f;
  });

  const compileFromEditor = (): void => {
    const parsed = parseWaveDSL(dslEditor.value);
    if (parsed.errors.length > 0) {
      const first = parsed.errors[0]!;
      dslStatus.textContent = `第 ${first.line} 行语法错误：${first.message}`;
      dslStatus.classList.add('error');
      return;
    }
    loadScene(parsed.scene, false);
    showToast('WaveDSL 电路编译完成');
  };

  btnCompile.addEventListener('click', compileFromEditor);
  dslEditor.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
      ev.preventDefault();
      compileFromEditor();
    }
  });

  // Direct Canvas Pointer Interaction (Ripple / Drag Probes / Paint Glass, Lenses, Mirrors, Absorbers)
  let draggingProbeId: string | null = null;
  let pointerDown = false;
  let dragStart: { x: number; y: number } | null = null;
  let dragCurr: { x: number; y: number } | null = null;

  const toGridCoords = (ev: PointerEvent): { x: number; y: number } => {
    const r = overlayCanvas.getBoundingClientRect();
    const x = Math.max(2, Math.min(GRID_SIZE - 3, ((ev.clientX - r.left) / Math.max(1, r.width)) * GRID_SIZE));
    const y = Math.max(2, Math.min(GRID_SIZE - 3, ((ev.clientY - r.top) / Math.max(1, r.height)) * GRID_SIZE));
    return { x, y };
  };

  const paintBrushAt = (gx: number, gy: number): void => {
    const r = Number(brushSlider.value);
    const n = Number(iorSlider.value);
    if (activeTool === 'glass') {
      field.paintCircle(gx, gy, r, { ior: n, wall: false });
    } else if (activeTool === 'absorber') {
      field.paintCircle(gx, gy, r, { damp: 0.22, wall: false });
    } else if (activeTool === 'erase') {
      field.paintCircle(gx, gy, r, { ior: 1.0, wall: false, damp: 0 });
    }
  };

  overlayCanvas.addEventListener('pointerdown', (ev) => {
    overlayCanvas.setPointerCapture(ev.pointerId);
    const pt = toGridCoords(ev);
    pointerDown = true;
    dragStart = pt;
    dragCurr = pt;

    // Check if user grabbed an existing probe handle (works in any tool if close enough, or ripple mode)
    for (const p of field.probes) {
      if (Math.hypot(p.x - pt.x, p.y - pt.y) <= 9) {
        draggingProbeId = p.id;
        return;
      }
    }

    if (activeTool === 'ripple') {
      field.pulse(pt.x, pt.y, 2.2, 3.2);
      audio.triggerPulsePing(pt.x / GRID_SIZE, pt.y / GRID_SIZE);
    } else if (activeTool === 'glass' || activeTool === 'absorber' || activeTool === 'erase') {
      paintBrushAt(pt.x, pt.y);
    }
  });

  overlayCanvas.addEventListener('pointermove', (ev) => {
    const pt = toGridCoords(ev);
    dragCurr = pt;
    if (!pointerDown) return;

    if (draggingProbeId) {
      const pr = field.probes.find((p) => p.id === draggingProbeId);
      if (pr) {
        pr.x = Math.round(pt.x);
        pr.y = Math.round(pt.y);
      }
      const sp = currentScene.probes.find((p) => p.id === draggingProbeId);
      if (sp) {
        sp.x = Math.round(pt.x);
        sp.y = Math.round(pt.y);
        dslEditor.value = formatWaveDSL(currentScene);
      }
      return;
    }

    if (activeTool === 'ripple') {
      field.pulse(pt.x, pt.y, 1.15, 2.6);
    } else if (activeTool === 'glass' || activeTool === 'absorber' || activeTool === 'erase') {
      paintBrushAt(pt.x, pt.y);
    }
  });

  const finishPointer = (): void => {
    if (!pointerDown) return;
    if (!draggingProbeId && dragStart && dragCurr) {
      const n = Number(iorSlider.value);
      const idSuffix = strokeCounter++;
      if (activeTool === 'wall') {
        const w = Math.max(2, Math.round(Number(brushSlider.value) * 0.6));
        const x1 = Math.round(dragStart.x);
        const y1 = Math.round(dragStart.y);
        const x2 = Math.round(dragCurr.x);
        const y2 = Math.round(dragCurr.y);
        field.paintLine(x1, y1, x2, y2, w, { wall: true });
        currentScene.shapes.push({ kind: 'line', id: `W_U${idSuffix}`, x: x1, y: y1, x2, y2, width: w, wall: true });
        dslEditor.value = formatWaveDSL(currentScene);
      } else if (activeTool === 'lens') {
        const cx = Math.round(dragStart.x);
        const cy = Math.round(dragStart.y);
        const r = Math.round(Math.max(18, Math.min(84, Math.hypot(dragCurr.x - cx, dragCurr.y - cy) || 40)));
        const thick = Math.round(Math.max(10, r * 0.48));
        field.paintBiconvexLens(cx, cy, r, thick, n);
        currentScene.shapes.push({ kind: 'biconvex', id: `L_U${idSuffix}`, x: cx, y: cy, r, thick, ior: n });
        dslEditor.value = formatWaveDSL(currentScene);
      }
    }
    pointerDown = false;
    draggingProbeId = null;
    dragStart = null;
    dragCurr = null;
  };

  overlayCanvas.addEventListener('pointerup', finishPointer);
  overlayCanvas.addEventListener('pointercancel', finishPointer);

  // Keyboard shortcuts
  window.addEventListener('keydown', (ev) => {
    if (document.activeElement === dslEditor) return;
    if (ev.code === 'Space') {
      ev.preventDefault();
      btnPlay.click();
    } else if (ev.key >= '1' && ev.key <= '6') {
      const order: ToolId[] = ['ripple', 'glass', 'lens', 'wall', 'absorber', 'erase'];
      activeTool = order[Number(ev.key) - 1] ?? 'ripple';
      syncToolButtons();
    }
  });

  // Inverse Metamaterial Synthesis (Single Focus P1 or Dual Splitter P1+P2)
  const drawSparkline = (hist: number[]): void => {
    const ctx = sparkCanvas.getContext('2d');
    if (!ctx || hist.length < 2) return;
    const w = sparkCanvas.width;
    const h = sparkCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const minV = Math.min(...hist, 0.95);
    const maxV = Math.max(...hist, 1.5);
    ctx.strokeStyle = '#4CC9F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < hist.length; i++) {
      const x = (i / (hist.length - 1)) * (w - 8) + 4;
      const y = h - 6 - ((hist[i]! - minV) / Math.max(0.05, maxV - minV)) * (h - 12);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  const runLiveInverseDesign = (dual: boolean): void => {
    const p1 = field.probes[0] ?? { id: 'P1', x: 184, y: 128 };
    const p2 = field.probes[1] ?? { id: 'P2', x: 184, y: 80 };
    const scale = 96 / GRID_SIZE;
    const targets = dual
      ? [
          { x: Math.max(54, Math.min(84, Math.round(p1.x * scale))), y: Math.max(18, Math.min(78, Math.round(p1.y * scale))) },
          { x: Math.max(54, Math.min(84, Math.round(p2.x * scale))), y: Math.max(18, Math.min(78, Math.round(p2.y * scale))) },
        ]
      : [{ x: Math.max(54, Math.min(84, Math.round(p1.x * scale))), y: Math.max(18, Math.min(78, Math.round(p1.y * scale))) }];

    const freq = Number(freqSlider.value) || 0.125;
    const highIor = Math.max(1.65, Number(iorSlider.value));
    const t0 = performance.now();
    const res = synthesizeMetamaterial({
      width: 96,
      height: 96,
      targetProbes: targets,
      emitterX: 14,
      apertureX: 36,
      apertureYMin: 16,
      apertureYMax: 80,
      slotCount: 16,
      slotThickness: 8,
      highIor,
      freq,
      evalSteps: 135,
      refinementPasses: 0,
    });
    const elapsedMs = performance.now() - t0;

    // Upscale synthesized 96x96 metamaterial layout cleanly onto the 256x256 live optical bench
    const invScale = GRID_SIZE / 96;
    const slotH = ((80 - 16) / 16) * invScale;
    const apX = Math.round(36 * invScale);
    const apW = Math.round(8 * invScale);
    const shapes: WaveScene['shapes'] = [];
    for (let k = 0; k < res.mask.length; k++) {
      const val = res.mask[k]!;
      const y0 = Math.round((16 * invScale + k * slotH) * 10) / 10;
      const h = Math.round(slotH * 10) / 10;
      if (val === 0) {
        shapes.push({ kind: 'rect', id: `MM${k}`, x: apX, y: y0, w: apW, h, wall: true });
      } else if (val > 1.001) {
        shapes.push({ kind: 'rect', id: `MM${k}`, x: apX, y: y0, w: apW, h, ior: val });
      }
    }

    const synthesizedScene: WaveScene = {
      width: GRID_SIZE,
      height: GRID_SIZE,
      c0: 0.76,
      sponge: 14,
      emitters: [
        {
          id: 'SRC',
          kind: 'line',
          x: Math.round(14 * invScale),
          y: Math.round(16 * invScale),
          x2: Math.round(14 * invScale),
          y2: Math.round(80 * invScale),
          freq,
          amp: 0.6,
          phase: 0,
        },
      ],
      shapes,
      probes: [
        { id: 'P1', x: Math.round(targets[0]!.x * invScale), y: Math.round(targets[0]!.y * invScale) },
        dual && targets[1]
          ? { id: 'P2', x: Math.round(targets[1].x * invScale), y: Math.round(targets[1].y * invScale) }
          : { id: 'P2', x: Math.round(targets[0]!.x * invScale), y: Math.max(24, Math.min(232, Math.round(targets[0]!.y * invScale) + 46)) },
      ],
    };

    viewMode = 'caustic';
    syncViewButtons();
    loadScene(synthesizedScene, true);
    invHistory = res.history;
    drawSparkline(invHistory);
    invReadout.textContent = `${dual ? '双焦点分束' : '单焦点超构镜'}演化完成：焦点增益 ${res.optimizedGain.toFixed(2)}×（耗时 ${elapsedMs.toFixed(0)} ms）`;
    showToast(`逆向造镜完成：焦点能量提升 ${res.optimizedGain.toFixed(2)}×`);
  };

  btnInvSingle.addEventListener('click', () => runLiveInverseDesign(false));
  btnInvDual.addEventListener('click', () => runLiveInverseDesign(true));

  // Overlay + Oscilloscope rendering
  const drawOverlay = (): void => {
    const ctx = overlayCanvas.getContext('2d');
    if (!ctx) return;
    const w = overlayCanvas.width;
    const h = overlayCanvas.height;
    const sx = w / GRID_SIZE;
    const sy = h / GRID_SIZE;
    ctx.clearRect(0, 0, w, h);

    // Draw emitters
    for (const em of field.emitters) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.5, sx * 0.8);
      if (em.kind === 'line' && em.x2 !== undefined && em.y2 !== undefined) {
        ctx.beginPath();
        ctx.moveTo(em.x * sx, em.y * sy);
        ctx.lineTo(em.x2 * sx, em.y2 * sy);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(em.x * sx, em.y * sy, Math.max(3.5, sx * 1.3), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Preview active wall/lens drag gesture
    if (pointerDown && !draggingProbeId && dragStart && dragCurr) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#4CC9F0';
      ctx.lineWidth = 2;
      if (activeTool === 'wall') {
        ctx.beginPath();
        ctx.moveTo(dragStart.x * sx, dragStart.y * sy);
        ctx.lineTo(dragCurr.x * sx, dragCurr.y * sy);
        ctx.stroke();
      } else if (activeTool === 'lens') {
        const r = Math.max(18, Math.min(84, Math.hypot(dragCurr.x - dragStart.x, dragCurr.y - dragStart.y) || 40));
        ctx.beginPath();
        ctx.ellipse(dragStart.x * sx, dragStart.y * sy, r * 0.24 * sx, r * sy, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw probe reticles P1, P2
    const colors = ['#4CC9F0', '#E5A93C', '#A3E635'];
    const fontPx = Math.max(11, Math.round(w * 0.022));
    ctx.font = `600 ${fontPx}px "JetBrains Mono", monospace`;
    for (let i = 0; i < field.probes.length; i++) {
      const p = field.probes[i]!;
      const col = colors[i % colors.length]!;
      const px = p.x * sx;
      const py = p.y * sy;
      const rad = Math.max(7, sx * 2.6);

      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px - rad * 1.45, py);
      ctx.lineTo(px + rad * 1.45, py);
      ctx.moveTo(px, py - rad * 1.45);
      ctx.lineTo(px, py + rad * 1.45);
      ctx.stroke();

      ctx.fillStyle = 'rgba(8, 12, 18, 0.82)';
      ctx.fillRect(px + rad + 4, py - fontPx * 0.7, fontPx * 2.1, fontPx * 1.25);
      ctx.fillStyle = col;
      ctx.fillText(p.id, px + rad + 7, py + fontPx * 0.32);
    }
  };

  const drawOscilloscope = (): { rms1: number; inst1: number; rms2: number; inst2: number } => {
    const ctx = scopeCanvas.getContext('2d');
    const p1 = field.probes[0];
    const p2 = field.probes[1];
    const h1 = p1 ? field.getProbeHistory(p1.id) : [];
    const h2 = p2 ? field.getProbeHistory(p2.id) : [];

    const calcRms = (arr: number[]): number => {
      if (arr.length === 0) return 0;
      const win = arr.slice(-64);
      let s = 0;
      for (let i = 0; i < win.length; i++) s += win[i]! * win[i]!;
      return Math.sqrt(s / win.length);
    };

    const rms1 = calcRms(h1);
    const rms2 = calcRms(h2);
    const inst1 = h1.length > 0 ? h1[h1.length - 1]! : 0;
    const inst2 = h2.length > 0 ? h2[h2.length - 1]! : 0;

    p1RmsEl.textContent = rms1.toFixed(3);
    p2RmsEl.textContent = rms2.toFixed(3);
    const db = 20 * Math.log10((rms1 + 1e-5) / (rms2 + 1e-5));
    contrastEl.textContent = `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;

    if (!ctx) return { rms1, inst1, rms2, inst2 };
    const w = scopeCanvas.width;
    const h = scopeCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Zero baseline
    ctx.strokeStyle = '#1F2C3D';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();

    const plotTrace = (arr: number[], color: string): void => {
      if (arr.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < arr.length; i++) {
        const x = (i / 255) * w;
        const y = h * 0.5 - Math.max(-0.92, Math.min(0.92, arr[i]! * 1.45)) * (h * 0.44);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    plotTrace(h2, '#E5A93C');
    plotTrace(h1, '#4CC9F0');
    return { rms1, inst1, rms2, inst2 };
  };

  // Main 60-120Hz Simulation & Render Loop
  let lastFpsTime = performance.now();
  let framesSinceFps = 0;
  let measuredMCellsPerSec = 15.7;

  const tick = (): void => {
    if (running) {
      field.stepN(SUBSTEPS_PER_FRAME);
    }
    renderer.render(field, viewMode);
    drawOverlay();
    const { rms1, inst1, rms2, inst2 } = drawOscilloscope();
    audio.updateFromProbes(rms1, inst1, rms2, inst2, Number(freqSlider.value) || 0.12);

    framesSinceFps++;
    const now = performance.now();
    if (now - lastFpsTime >= 500) {
      const fps = (framesSinceFps * 1000) / (now - lastFpsTime);
      measuredMCellsPerSec = running ? (fps * SUBSTEPS_PER_FRAME * field.size) / 1e6 : 0;
      const energy = field.totalEnergy();
      telemetryEl.textContent =
        `${GRID_SIZE}×${GRID_SIZE} 9-pt PDE  |  CFL ${field.c0.toFixed(2)} < 0.866  |  ` +
        `${fps.toFixed(0)} FPS (${measuredMCellsPerSec.toFixed(1)} M cells/s)  |  ` +
        `能量 H=${energy.toFixed(2)}  |  ${renderer.backend.toUpperCase()}`;
      framesSinceFps = 0;
      lastFpsTime = now;
    }

    requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootKymaticaApp);
  } else {
    bootKymaticaApp();
  }
}
