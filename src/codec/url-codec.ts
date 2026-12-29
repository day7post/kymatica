import type { SceneShape, WaveScene } from '../dsl/compiler.ts';
import type { Emitter, Probe } from '../engine/wave.ts';

const MAGIC = 0x4b, VERSION = 0x01, ENC = new TextEncoder(), DEC = new TextDecoder();
type FieldType = 'i10' | 'u10' | 'u1000' | 'u8';
interface ShapeSpec { tag: number; kind: SceneShape['kind']; extra?: Record<string, boolean>; fields: Array<[string, FieldType]> }

const SHAPE_TABLE: ShapeSpec[] = [
  { tag: 0, kind: 'biconvex', fields: [['x', 'i10'], ['y', 'i10'], ['r', 'u10'], ['thick', 'u10'], ['ior', 'u1000']] },
  { tag: 1, kind: 'circle', fields: [['x', 'i10'], ['y', 'i10'], ['r', 'u10'], ['ior', 'u1000']] },
  { tag: 2, kind: 'ring', fields: [['x', 'i10'], ['y', 'i10'], ['rIn', 'u10'], ['rOut', 'u10'], ['ior', 'u1000']] },
  { tag: 3, kind: 'rect', fields: [['x', 'i10'], ['y', 'i10'], ['w', 'u10'], ['h', 'u10'], ['ior', 'u1000']] },
  { tag: 4, kind: 'rect', extra: { wall: true }, fields: [['x', 'i10'], ['y', 'i10'], ['w', 'u10'], ['h', 'u10']] },
  { tag: 5, kind: 'rect', fields: [['x', 'i10'], ['y', 'i10'], ['w', 'u10'], ['h', 'u10'], ['damp', 'u1000']] },
  { tag: 6, kind: 'line', extra: { wall: true }, fields: [['x', 'i10'], ['y', 'i10'], ['x2', 'i10'], ['y2', 'i10'], ['width', 'u10']] },
  { tag: 7, kind: 'slit', fields: [['x', 'i10'], ['y', 'i10'], ['y2', 'i10'], ['count', 'u8'], ['gap', 'u10'], ['spacing', 'u10'], ['width', 'u10']] },
];

const fnv1a8 = (b: Uint8Array, len: number): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < len; i++) h = Math.imul(h ^ b[i]!, 0x01000193);
  return (h ^ (h >>> 16)) & 0xff;
};

const toBase64Url = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return (typeof btoa === 'function' ? btoa(s) : Buffer.from(bytes).toString('base64')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const fromBase64Url = (hash: string): Uint8Array | null => {
  if (!/^[A-Za-z0-9_-]{8,4096}$/.test(hash)) return null;
  const pad = hash.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((hash.length + 3) % 4);
  try {
    if (typeof atob !== 'function') return new Uint8Array(Buffer.from(pad, 'base64'));
    const bin = atob(pad), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
};

export function encodeSceneHash(scene: WaveScene): string {
  const buf = new Uint8Array(8192), view = new DataView(buf.buffer);
  let p = 0;
  const u8 = (v: number) => view.setUint8(p++, Math.max(0, Math.min(255, Math.round(v))));
  const u16 = (v: number) => { view.setUint16(p, Math.max(0, Math.min(65535, Math.round(v))), true); p += 2; };
  const i16 = (v: number) => { view.setInt16(p, Math.max(-32768, Math.min(32767, Math.round(v))), true); p += 2; };
  const str = (s: string) => { const r = ENC.encode(s.slice(0, 24)); u8(r.length); buf.set(r, p); p += r.length; };

  u8(MAGIC); u8(VERSION); u16(scene.width); u16(scene.height); u16(scene.c0 * 10000); u8(scene.sponge);
  const ems = scene.emitters.slice(0, 64); u8(ems.length);
  for (const e of ems) {
    u8((e.kind === 'line' ? 1 : 0) | (e.enabled === false ? 0x80 : 0)); str(e.id); i16(e.x * 10); i16(e.y * 10);
    if (e.kind === 'line') { i16((e.x2 ?? e.x) * 10); i16((e.y2 ?? e.y) * 10); }
    u16(e.freq * 10000); i16(e.amp * 1000); i16(e.phase * 1000);
  }
  const shs = scene.shapes.slice(0, 128); u8(shs.length);
  for (const s of shs) {
    const spec = s.kind === 'rect' ? SHAPE_TABLE[s.wall ? 4 : s.damp !== undefined ? 5 : 3]! : SHAPE_TABLE.find((x) => x.kind === s.kind)!;
    const rec = s as unknown as Record<string, number>;
    u8(spec.tag); str(s.id);
    for (const [k, ft] of spec.fields) { const v = rec[k] ?? 1.5; ft === 'i10' ? i16(v * 10) : ft === 'u10' ? u16(v * 10) : ft === 'u1000' ? u16(v * 1000) : u8(v); }
  }
  const prs = scene.probes.slice(0, 32); u8(prs.length);
  for (const pr of prs) { str(pr.id); i16(pr.x * 10); i16(pr.y * 10); }
  u8(fnv1a8(buf, p));
  return toBase64Url(buf.subarray(0, p));
}

export function decodeSceneHash(hash: string): WaveScene | null {
  const clean = hash.startsWith('#w=') ? hash.slice(3) : hash.startsWith('w=') ? hash.slice(2) : hash;
  const bytes = fromBase64Url(clean);
  if (!bytes || bytes.length < 12 || bytes[bytes.length - 1] !== fnv1a8(bytes, bytes.length - 1)) return null;
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = bytes.length - 1;
    let p = 0;
    const need = (n: number) => { if (p + n > end) throw new RangeError(); };
    const u8 = () => { need(1); return view.getUint8(p++); };
    const u16 = () => { need(2); const v = view.getUint16(p, true); p += 2; return v; };
    const i16 = () => { need(2); const v = view.getInt16(p, true); p += 2; return v; };
    const str = () => {
      const len = u8(); if (len < 1 || len > 24) throw new RangeError();
      need(len); const s = DEC.decode(bytes.subarray(p, (p += len)));
      if (!/^[A-Za-z0-9_-]{1,24}$/.test(s)) throw new RangeError();
      return s;
    };
    if (u8() !== MAGIC || u8() !== VERSION) return null;
    const width = u16(), height = u16();
    if (width < 16 || width > 1024 || height < 16 || height > 1024) return null;
    const c0 = u16() / 10000, sponge = u8(), emCount = u8();
    if (emCount > 64) return null;
    const emitters: Emitter[] = [];
    for (let i = 0; i < emCount; i++) {
      const flag = u8(), isLine = (flag & 1) === 1, enabled = (flag & 0x80) === 0, id = str(), x = i16() / 10, y = i16() / 10;
      const x2 = isLine ? i16() / 10 : undefined, y2 = isLine ? i16() / 10 : undefined, freq = u16() / 10000, amp = i16() / 1000, phase = i16() / 1000;
      emitters.push(isLine && x2 !== undefined && y2 !== undefined ? { id, kind: 'line', x, y, x2, y2, freq, amp, phase, enabled } : { id, kind: 'point', x, y, freq, amp, phase, enabled });
    }
    const shCount = u8(); if (shCount > 128) return null;
    const shapes: SceneShape[] = [];
    for (let i = 0; i < shCount; i++) {
      const spec = SHAPE_TABLE[u8()]; if (!spec) return null;
      const obj: Record<string, unknown> = { kind: spec.kind, id: str(), ...spec.extra };
      for (const [k, ft] of spec.fields) obj[k] = ft === 'i10' ? i16() / 10 : ft === 'u10' ? u16() / 10 : ft === 'u1000' ? u16() / 1000 : u8();
      shapes.push(obj as unknown as SceneShape);
    }
    const prCount = u8(); if (prCount > 32) return null;
    const probes: Probe[] = [];
    for (let i = 0; i < prCount; i++) probes.push({ id: str(), x: i16() / 10, y: i16() / 10 });
    return p === end ? { width, height, c0, sponge, emitters, shapes, probes } : null;
  } catch { return null; }
}
