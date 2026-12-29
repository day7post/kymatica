export interface PresetCircuit {
  id: string;
  title: string;
  subtitle: string;
  defaultView: 'wave' | 'caustic' | 'schlieren';
  dsl: string;
}

export const PRESETS: PresetCircuit[] = [
  {
    id: 'biconvex-caustic',
    title: '双凸石英透镜 · 艾里焦散聚焦',
    subtitle: 'Biconvex quartz lens refracting coherent plane waves into a diffraction-limited focal caustic',
    defaultView: 'caustic',
    dsl: `# Coherent plane wave refracted by a spherical biconvex quartz lens (n=1.72)
grid 256 256 c0=0.76 sponge=14
emitter SRC line x=34 y=56 x2=34 y2=200 freq=0.115 amp=0.55 phase=0
lens L1 biconvex x=102 y=128 r=62 thick=30 ior=1.72
probe P1 x=176 y=128
probe P2 x=176 y=72`,
  },
  {
    id: 'double-slit',
    title: '杨氏双缝干涉 · 声光条纹场',
    subtitle: 'Dual-aperture diffraction barrier forming hyperbolic constructive and destructive fringes',
    defaultView: 'wave',
    dsl: `# Young's Double-Slit Interferometer — drag P1/P2 across bright & dark fringes
grid 256 256 c0=0.76 sponge=14
emitter SRC line x=34 y=48 x2=34 y2=208 freq=0.125 amp=0.65 phase=0
wall BARRIER slit x=88 y=16 y2=240 count=2 gap=12 spacing=46 width=5
probe P1 x=188 y=128
probe P2 x=188 y=148`,
  },
  {
    id: 'phased-array',
    title: '八阵元相控阵雷达 · 无机械偏转波束',
    subtitle: '8-element coherent phased array steering a directional beam via progressive Δφ=0.72 rad phase shift',
    defaultView: 'caustic',
    dsl: `# 8-Element Phased Array Beamforming (electronic steering without moving parts)
grid 256 256 c0=0.76 sponge=14
emitter A0 point x=38 y=93 freq=0.125 amp=0.85 phase=0
emitter A1 point x=38 y=103 freq=0.125 amp=0.85 phase=0.72
emitter A2 point x=38 y=113 freq=0.125 amp=0.85 phase=1.44
emitter A3 point x=38 y=123 freq=0.125 amp=0.85 phase=2.16
emitter A4 point x=38 y=133 freq=0.125 amp=0.85 phase=2.88
emitter A5 point x=38 y=143 freq=0.125 amp=0.85 phase=3.6
emitter A6 point x=38 y=153 freq=0.125 amp=0.85 phase=4.32
emitter A7 point x=38 y=163 freq=0.125 amp=0.85 phase=5.04
probe P1 x=192 y=76
probe P2 x=192 y=180`,
  },
  {
    id: 'optical-xor',
    title: '马赫-曾德尔全光异或门 · 波动逻辑计算',
    subtitle: 'Anti-phase optical waveguides computing XOR at P1 via destructive wave cancellation (1⊕1=0)',
    defaultView: 'wave',
    dsl: `# Optical XOR Logic Gate: set A or B amp=0 in WaveDSL to test (1,0)->HIGH vs (1,1)->0
grid 256 256 c0=0.76 sponge=14
dielectric WG_A rect x=36 y=84 w=96 h=16 ior=1.62
dielectric WG_B rect x=36 y=156 w=96 h=16 ior=1.62
lens MERGE biconvex x=148 y=128 r=52 thick=22 ior=1.58
emitter IN_A point x=40 y=92 freq=0.12 amp=1.1 phase=0
emitter IN_B point x=40 y=164 freq=0.12 amp=1.1 phase=3.142
probe P1 x=204 y=128
probe P2 x=204 y=104`,
  },
  {
    id: 'whispering-gallery',
    title: '回音壁光学微环腔 · 全内反射驻波',
    subtitle: 'High-index dielectric micro-ring coupling evanescent waves into circulating whispering-gallery modes',
    defaultView: 'schlieren',
    dsl: `# Evanescent bus waveguide coupled into a high-IOR whispering-gallery micro-ring
grid 256 256 c0=0.76 sponge=14
dielectric BUS rect x=24 y=64 w=208 h=12 ior=1.78
dielectric RING ring x=128 y=134 rin=36 rout=54 ior=1.88
emitter LASER point x=30 y=70 freq=0.135 amp=1.25 phase=0
probe P1 x=128 y=179
probe P2 x=214 y=70`,
  },
  {
    id: 'grin-flat-lens',
    title: '平面超构梯度透镜 · 无曲面相控聚焦',
    subtitle: 'Sub-wavelength graded-index (GRIN) flat dielectric array focusing plane waves without curved glass',
    defaultView: 'caustic',
    dsl: `# Flat Graded-Index (GRIN) Metamaterial Slab focusing waves without surface curvature
grid 256 256 c0=0.76 sponge=14
emitter SRC line x=34 y=56 x2=34 y2=200 freq=0.12 amp=0.58 phase=0
dielectric M0 rect x=96 y=116 w=26 h=24 ior=1.92
dielectric M1A rect x=96 y=96 w=26 h=20 ior=1.76
dielectric M1B rect x=96 y=140 w=26 h=20 ior=1.76
dielectric M2A rect x=96 y=76 w=26 h=20 ior=1.54
dielectric M2B rect x=96 y=160 w=26 h=20 ior=1.54
dielectric M3A rect x=96 y=56 w=26 h=20 ior=1.28
dielectric M3B rect x=96 y=180 w=26 h=20 ior=1.28
probe P1 x=174 y=128
probe P2 x=174 y=74`,
  },
];
