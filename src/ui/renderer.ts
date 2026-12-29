import type { WaveField } from '../engine/wave.ts';

export type OpticalViewMode = 'wave' | 'caustic' | 'schlieren';

const VERT_SRC = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = 0.5 * (pos + 1.0);
  // Flip Y so grid (0,0) is top-left matching pointer & Canvas2D coordinates
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uFieldTex; // R: uCurr, G: energyAcc, B: ior, A: wall+damp
uniform vec2 uTexel;
uniform int uMode; // 0 = wave, 1 = caustic, 2 = schlieren

vec3 wavePalette(float u) {
  float a = clamp(abs(u) * 2.35, 0.0, 1.0);
  float glow = pow(a, 1.65);
  vec3 base = vec3(0.031, 0.047, 0.071);
  vec3 posCol = mix(vec3(0.11, 0.56, 0.88), vec3(0.88, 0.97, 1.0), glow);
  vec3 negCol = mix(vec3(0.84, 0.52, 0.12), vec3(1.0, 0.93, 0.76), glow);
  return mix(base, u >= 0.0 ? posCol : negCol, a);
}

vec3 causticPalette(float e) {
  float x = clamp(sqrt(max(0.0, e)) * 3.6, 0.0, 1.4);
  vec3 c0 = vec3(0.031, 0.045, 0.068);
  vec3 c1 = vec3(0.09, 0.34, 0.58);
  vec3 c2 = vec3(0.91, 0.67, 0.24);
  vec3 c3 = vec3(0.99, 0.97, 0.90);
  if (x < 0.45) return mix(c0, c1, x / 0.45);
  if (x < 0.95) return mix(c1, c2, (x - 0.45) / 0.50);
  return mix(c2, c3, clamp((x - 0.95) / 0.45, 0.0, 1.0));
}

vec3 schlierenPalette(float g) {
  float s = clamp(g * 4.2, 0.0, 1.0);
  vec3 dark = vec3(0.032, 0.046, 0.070);
  vec3 mid = vec3(0.28, 0.58, 0.78);
  vec3 bright = vec3(0.95, 0.98, 1.0);
  return mix(mix(dark, mid, smoothstep(0.0, 0.55, s)), bright, smoothstep(0.45, 1.0, s));
}

void main() {
  vec4 center = texture(uFieldTex, vUv);
  vec4 left   = texture(uFieldTex, vUv - vec2(uTexel.x, 0.0));
  vec4 right  = texture(uFieldTex, vUv + vec2(uTexel.x, 0.0));
  vec4 up     = texture(uFieldTex, vUv - vec2(0.0, uTexel.y));
  vec4 down   = texture(uFieldTex, vUv + vec2(0.0, uTexel.y));

  float u = center.r;
  float energy = center.g;
  float ior = center.b;
  float meta = center.a;

  vec3 col;
  if (uMode == 0) {
    col = wavePalette(u);
  } else if (uMode == 1) {
    col = causticPalette(energy) + 0.10 * wavePalette(u);
  } else {
    float gx = right.r - left.r;
    float gy = down.r - up.r;
    col = schlierenPalette(length(vec2(gx, gy)));
  }

  // Subtle precision optical-bench grid lines every 16 simulation cells
  vec2 cell = vUv / uTexel;
  vec2 gridDist = abs(fract(cell / 16.0 - 0.5) - 0.5) * 16.0;
  float gridLine = 1.0 - smoothstep(0.0, 1.1, min(gridDist.x, gridDist.y));
  col = mix(col, col + vec3(0.035, 0.05, 0.07), gridLine * 0.45);

  // Refractive quartz dielectric shading + Fresnel edge highlight from |grad(IOR)|
  if (ior > 1.01 && meta < 0.5) {
    float glassDensity = clamp((ior - 1.0) / 1.4, 0.0, 1.0);
    vec2 nGrad = vec2(right.b - left.b, down.b - up.b);
    float rim = clamp(length(nGrad) * 2.8, 0.0, 1.0);
    // Directional bevel highlight simulating overhead optical lab illumination
    float bevel = clamp((-nGrad.x - nGrad.y) * 2.2, -0.4, 0.8);
    col = mix(col, vec3(0.46, 0.76, 0.96), 0.16 * glassDensity);
    col += vec3(0.38, 0.68, 0.88) * rim * 0.42 + vec3(0.22, 0.35, 0.45) * bevel * 0.25;
  }

  // Absorber material tint (encoded in meta in (0.02..0.48))
  if (meta > 0.02 && meta < 0.5) {
    float absAmt = clamp(meta * 2.5, 0.0, 1.0);
    float hatch = step(0.5, fract((cell.x + cell.y) * 0.25));
    col = mix(col, vec3(0.11, 0.14, 0.18) + 0.03 * hatch, 0.55 * absAmt);
  }

  // Brushed titanium Dirichlet mirror wall (encoded as meta >= 0.75)
  if (meta >= 0.75) {
    float wEdge = clamp(
      abs(right.a - left.a) + abs(down.a - up.a),
      0.0,
      1.0
    );
    col = mix(vec3(0.58, 0.65, 0.74), vec3(0.84, 0.89, 0.95), wEdge * 0.65);
  }

  fragColor = vec4(col, 1.0);
}`;

export class OpticalRenderer {
  readonly backend: 'webgl2' | 'canvas2d';
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private program: WebGLProgram | null = null;
  private tex: WebGLTexture | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private packBuf: Float32Array;
  private imgData: ImageData | null = null;
  private texW = 0;
  private texH = 0;

  constructor(canvas: HTMLCanvasElement, gridW: number, gridH: number) {
    this.canvas = canvas;
    this.packBuf = new Float32Array(gridW * gridH * 4);

    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false });
    if (gl && this.initWebGL2(gl, gridW, gridH)) {
      this.gl = gl;
      this.backend = 'webgl2';
    } else {
      this.ctx2d = canvas.getContext('2d');
      this.backend = 'canvas2d';
    }
  }

  private initWebGL2(gl: WebGL2RenderingContext, w: number, h: number): boolean {
    // Verify float texture linear filtering or fallback cleanly to NEAREST R32F/RGBA32F
    const extLinear = gl.getExtension('OES_texture_float_linear');
    const compile = (type: number, src: string): WebGLShader | null => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return false;

    const prog = gl.createProgram();
    if (!prog) return false;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;

    const tex = gl.createTexture();
    const vao = gl.createVertexArray();
    if (!tex || !vao) return false;

    gl.bindTexture(gl.TEXTURE_2D, tex);
    const filter = extLinear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);

    this.program = prog;
    this.tex = tex;
    this.vao = vao;
    this.texW = w;
    this.texH = h;
    return true;
  }

  render(field: WaveField, mode: OpticalViewMode): void {
    const w = field.width;
    const h = field.height;
    const n = field.size;

    if (this.backend === 'webgl2' && this.gl && this.program && this.tex && this.vao) {
      const gl = this.gl;
      if (w !== this.texW || h !== this.texH) {
        this.packBuf = new Float32Array(n * 4);
        gl.bindTexture(gl.TEXTURE_2D, this.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
        this.texW = w;
        this.texH = h;
      }

      const buf = this.packBuf;
      const u = field.uCurr;
      const e = field.energyAcc;
      const ior = field.ior;
      const wall = field.wall;
      const damp = field.userDamp;

      for (let i = 0; i < n; i++) {
        const j = i * 4;
        buf[j] = u[i]!;
        buf[j + 1] = e[i]!;
        buf[j + 2] = ior[i]!;
        buf[j + 3] = wall[i]! ? 1.0 : Math.min(0.48, damp[i]!);
      }

      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, buf);

      gl.uniform1i(gl.getUniformLocation(this.program, 'uFieldTex'), 0);
      gl.uniform2f(gl.getUniformLocation(this.program, 'uTexel'), 1 / w, 1 / h);
      gl.uniform1i(
        gl.getUniformLocation(this.program, 'uMode'),
        mode === 'wave' ? 0 : mode === 'caustic' ? 1 : 2
      );

      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }

    // Software Canvas2D fallback
    if (!this.ctx2d) return;
    if (!this.imgData || this.imgData.width !== w || this.imgData.height !== h) {
      this.imgData = this.ctx2d.createImageData(w, h);
    }
    const px = this.imgData.data;
    const u = field.uCurr;
    const e = field.energyAcc;
    const ior = field.ior;
    const wall = field.wall;
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      if (wall[i]) {
        px[p] = 175;
        px[p + 1] = 190;
        px[p + 2] = 208;
        px[p + 3] = 255;
        continue;
      }
      const val = mode === 'caustic' ? Math.sqrt(e[i]!) * 2.5 : u[i]!;
      const a = Math.min(1, Math.abs(val) * 2.2);
      const glass = ior[i]! > 1.01 ? 28 : 0;
      if (val >= 0) {
        px[p] = Math.min(255, Math.round(8 + 60 * a + glass));
        px[p + 1] = Math.min(255, Math.round(12 + 190 * a + glass));
        px[p + 2] = Math.min(255, Math.round(18 + 235 * a + glass * 1.4));
      } else {
        px[p] = Math.min(255, Math.round(8 + 235 * a + glass));
        px[p + 1] = Math.min(255, Math.round(12 + 155 * a + glass));
        px[p + 2] = Math.min(255, Math.round(18 + 45 * a + glass * 1.4));
      }
      px[p + 3] = 255;
    }
    this.ctx2d.putImageData(this.imgData, 0, 0);
  }
}
