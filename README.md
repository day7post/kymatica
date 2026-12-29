# Kymatica · 澜镜

> **可编程二维波动计算机、伴随格林互易逆向超构造镜台与 WaveDSL 声光编译器**  
> *Real-Time Programmable 2D Wavefield Computer, Adjoint Time-Reversal Metamaterial Synthesizer & Zero-Dependency WaveDSL Studio*

[![Live Studio](https://img.shields.io/badge/Live_Optical_Bench-day7post.github.io%2Fkymatica-4CC9F0?style=flat-square)](https://day7post.github.io/kymatica/)
[![CI & Pages](https://github.com/day7post/kymatica/actions/workflows/ci-and-pages.yml/badge.svg)](https://github.com/day7post/kymatica/actions/workflows/ci-and-pages.yml)
[![Runtime Dependencies](https://img.shields.io/badge/dependencies-0-E5A93C?style=flat-square)](#零依赖一键复现-zero-install-reproduction)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.6%20(native%20TS)-339933?style=flat-square)](#零依赖一键复现-zero-install-reproduction)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)

**在线体验（点开即玩，无需安装）：[https://day7post.github.io/kymatica/](https://day7post.github.io/kymatica/)**

---

## 这是什么？ (What is Kymatica?)

绝大多数光学或波动网页演示只画“几何光线”或静态正弦贴图。**Kymatica（澜镜）** 则在浏览器与 Node.js 双端同构求解真正的**二维非均匀阻尼标量波动偏微分方程（2D Isotropic Damped Wave PDE）**：

$$\frac{n(x,y)^2}{c_0^2}\frac{\partial^2 u}{\partial t^2} + \gamma(x,y)\frac{\partial u}{\partial t} = \nabla^2_{\text{iso}} u + s(x,y,t)$$

折射（Snell 定律）、艾里斑衍射极限（Airy Caustics）、杨氏双缝干涉、全内反射回音壁驻波、相控阵雷达电子波束偏转、乃至**全光异或逻辑门（`1 ⊕ 1 = 0`）**，全部作为底层波动方程在 `256 × 256` 网格上实时演化出的**涌现物理现象（Emergent Physics）**自然发生。

更进一步，Kymatica 利用严格证明的**加权洛伦兹/声学格林互易定理（Weighted Green's Reciprocity）**，内置了 **42 毫秒级伴随时间反演逆向超构透镜合成器（Adjoint Metamaterial Synthesizer）**：把探针 `P1`（或 `P1 + P2`）拖到光台任意位置，点击 **「逆向造镜聚焦 P1」**，引擎即可通过一次伴随反向波传播自动推演出 16 单元平面超材料相控阵，将平面波精准弯折汇聚到你指定的目标点，并同步反编译为可读可改的 **WaveDSL** 电路源码与单链接二进制 URL（`#w=...`）。

---

## 核心特性 (Capabilities)

- **三种科学暗室光学成像（WebGL2 GLSL ES 3.0）**：
  - **相干波前 `u(x,y,t)`**：双极蓝宝石/琥珀色相位干涉场，实时观察波峰波谷相消与驻波节点。
  - **激光焦散 `⟨u²⟩`**：时间积分光强与透镜菲涅耳边缘高光，还原真实暗室激光光学台长曝光焦散。
  - **纹影梯度 `|∇u|`**：空间折射率与波前梯度纹影摄影（Schlieren Imaging），清晰呈现激波锋面与微腔倏逝波耦合。
- **$O(M)$ 伴随时间反演逆向造镜（Adjoint Photonic Inverse Design）**：
  - 支持**单焦点平面超构透镜**与 **Voronoi 子孔径双焦点超构分束器**（规避传统二元全息光栅 $4/\pi^2 \approx 40.5\%$ 的零阶衍射损耗），端到端仅需 `~42 ms`（较暴力坐标搜索加速 **174.6×**）。
- **双声道外差干涉声场监听（WebAudio Heterodyne Sonification）**：
  - 探针 `P1`（左声道 `220 Hz` A3）与 `P2`（右声道 `329.63 Hz` E4）实时拾取局部波压包络与瞬时相位调制；在双缝干涉暗纹处拖动探针，声音会因真实物理波相消而归于寂静。
- **WaveDSL 声明式光学电路编译器 & 零后端二进制分享编码**：
  - 内置词法/语法分析、精确到行号的诊断报错与规范化反编译（`parseWaveDSL(formatWaveDSL(ast)) ≡ ast`）。
  - 带 FNV-1a 8-bit 校验和的二进制紧凑打包器（`#w=...`），典型光学电路仅需 `~90` 个 Base64URL 字符即可无损分享。
- **100% 零第三方依赖（`node_modules` = 0 Bytes）**：
  - 纯原生 TypeScript 编写，直接利用 Node 24 原生类型擦除（`node:module` `stripTypeScriptTypes`）与 `node:test` 运行全部测试、形式化不变量证明、基准测试与前端 ESM 构建。

---

## 系统架构 (System Architecture)

```mermaid
flowchart LR
  DSL["WaveDSL 源码 / 交互绘制"] --> Parser["WaveDSL 编译器<br/>(表驱动 AST + 诊断)"]
  URL["#w= Base64URL 分享码"] <--> Codec["二进制表驱动编解码<br/>(DataView + FNV-1a)"]
  Codec <--> Parser
  Parser --> Kernel["1D 无分支 SoA 波动内核<br/>(9-pt Isotropic PDE, 244.5M cells/s)"]
  Kernel <--> Adjoint["O(M) 伴随格林互易造镜器<br/>(时间反演相位共轭, 42 ms)"]
  Kernel --> GL["WebGL2 光学着色器<br/>(波前 / 焦散 / 纹影 + 菲涅耳倒角)"]
  Kernel --> Scope["双通道实时干涉示波器<br/>(Float32 环形缓冲区)"]
  Kernel --> Audio["WebAudio 立体声外差探针<br/>(P1 A3 / P2 E4 干涉听觉化)"]
```

---

## 六大内置旗舰实验 (Flagship Optical & Acoustic Circuits)

| 预设电路 | 物理与计算现象 | 推荐观察方式 |
| --- | --- | --- |
| **双凸石英透镜 · 艾里焦散** | 平面波经球面石英透镜（$n=1.72$）折射汇聚为衍射受限艾里焦散斑 | `激光焦散` 模式观察焦点增益 |
| **杨氏双缝干涉 · 声光条纹场** | 双狭缝衍射形成双曲明暗干涉条纹 | 开启 `声场监听`，拖动 `P1` 跨越明暗条纹听音量消长 |
| **八阵元相控阵雷达** | 8 个相干点源按 $\Delta\phi = 0.72\text{ rad}$ 递进移相，无机械部件电子偏转波束 | `激光焦散` 模式观察定向主瓣与旁瓣 |
| **马赫-曾德尔全光异或门** | 反相双波导在中心探针发生相消干涉：`(1,0)→HIGH`, `(0,1)→HIGH`, `(1,1)→0` | 在 WaveDSL 中将 `IN_A` 或 `IN_B` 的 `amp` 改为 `0` 验证真值表 |
| **回音壁光学微环腔** | 直波导倏逝波隧穿耦合进高折射率微环（$n=1.88$），形成全内反射回音壁驻波 | `纹影梯度` 模式观察环内循环模态 |
| **平面超构梯度透镜 (GRIN)** | 无曲率平板亚波长折射率梯度阵列实现平面聚焦 | 拖动 `P1` 后点击「逆向造镜聚焦 P1」生成自定义超材料 |

---

## 四门硬核工程审计摘要 (Four-Gate Engineering Audit)

完整数学推导、反例构造与属性测试矩阵详见 **[ARCHITECTURE_AND_AUDIT.md](./ARCHITECTURE_AND_AUDIT.md)**：

1. **Gate 1 — 174.6× 端到端加速（算法降维 + 1D 无分支 SoA 内核）**：
   - 将二维网格边界与 Dirichlet 反射墙统一编码为预计算阻尼表 `invPlusDamp[i] = 0`，把二维嵌套带分支循环压平为**单层一维无分支线性扫描**，单线程纯 JS 吞吐达 **`244.50 M cells/s`**（较传统 OOP 二维网格 `5.97 M cells/s` 提升 **40.9×**）。
   - 利用格林互易定理将逆向超材料造镜从 $O(S \cdot Q)$ 次正向暴力仿真（81 次 PDE 求解，`7328.8 ms`）降维至 **$O(M)$ 次伴随时间反演求解**（`42.0 ms`，焦点能量增益 `2.47×`），实测端到端加速 **`174.6×`**。
2. **Gate 2 — 50.5% 核心代码库无损压缩**：
   - 通过高阶几何光栅化原语 `rasterize()`、声明式指令表 `SHAPE_BUILDERS` 与二进制模式表 `SHAPE_TABLE`，在**不删减任何功能且新增精确辛能量与防隧穿拓扑修正**的前提下，将核心三模块（`wave.ts` + `compiler.ts` + `url-codec.ts`）从 **`934` 行压缩至 `462` 行（删减 `50.5%`）**，生产构建总体积仅 **`77.1 KB`**。
3. **Gate 3 — 每个历史 Bug 转化为生成式属性测试（`forAll`）**：
   - 内置确定性 `Mulberry32` 生成式属性测试框架，覆盖反相相干消光（`> 40 dB`）、伴随随机坐标聚焦增益、120 组随机多元件场景的 `WaveDSL` 幂等往返与二进制 URL 比特翻转模糊测试。
4. **Gate 4 — 五大隐含不变量形式化证明与反例搜索**：
   - **I1 Von Neumann 精确色散稳定性**：严格证明 9 点各向同性拉普拉斯算子符号在 $(\pi, \pi)$ 达到全局极小值 $-\frac{16}{3}$，精确临界 Courant 数为 $C_{\text{crit}} = \frac{\sqrt{3}}{2} \approx 0.866025$；自动构造超临界反例 $C=0.88$（80 步发散至 $7.13 \times 10^8$）并验证内核钳制守卫。
   - **I2 加权格林空间互易定理**：在任意非均匀透镜、反射墙与海绵阻尼介质中验证 $\max |u_B(A)/\alpha_B - u_A(B)/\alpha_A| = 9.17 \times 10^{-9}$。
   - **I3 离散 Noether 辛蛙跳哈密顿量守恒**：导出精确离散守恒能量 $\mathcal{E}^{n+1/2} = \frac{1}{2}\|\Delta u\|^2_{\alpha^{-1}} - \frac{1}{2}(u^{n+1})^T \nabla^2_{\text{iso}} u^n$，150 步无损非均匀腔相对漂移仅 **`0.00001%`**，有阻尼时严格单调耗散 $\Delta \mathcal{E} = -\frac{1}{2}\|\Delta_2 u\|^2_\Gamma \le 0$。
   - **I4 9 点模板斜向反射镜零角点隧穿拓扑**：主动发现欧氏半宽 $r = 0.5 < \frac{\sqrt{2}}{2}$ 的单像素斜墙在 9 点对角权重 $1/6$ 下存在 `6.38e-2` 角点泄漏反例；施加拓扑封闭条件 $r \ge 0.75$ 后腔外泄漏严格为 **`0.0000000000`**。
   - **I5 非授信输入总安全与零 NaN 保证**：200+ 组畸形 DSL 与截断/篡改哈希输入实现 `0` 未捕获异常、`0` `NaN/Infinity` 污染。

---

## WaveDSL 快速语法参考 (WaveDSL Quick Reference)

```text
# 定义仿真网格、基准波速 c0 (< 0.866) 与二次型 PML 吸波海绵厚度
grid 256 256 c0=0.76 sponge=14

# 相干波源：point (点源) 或 line (平面波线源)
emitter SRC line x=34 y=56 x2=34 y2=200 freq=0.115 amp=0.55 phase=0

# 光学与声学元件：透镜、介质波导、微环谐振腔、全反射镜、双缝光阑、吸波体
lens L1 biconvex x=102 y=128 r=62 thick=30 ior=1.72
dielectric RING ring x=128 y=134 rin=36 rout=54 ior=1.88
wall BARRIER slit x=88 y=16 y2=240 count=2 gap=12 spacing=46 width=5
absorber PAD rect x=210 y=40 w=16 h=176 damp=0.22

# 测量与声场监听探针
probe P1 x=176 y=128
probe P2 x=176 y=72
```

---

## 零依赖一键复现 (Zero-Install Reproduction)

无需 `npm install`（零第三方包，仅需 Node.js `>= 22.6` / 推荐 Node `24`）：

```bash
git clone https://github.com/day7post/kymatica.git
cd kymatica

# 一键运行：20 项单元与属性测试 + 5 大形式化不变量证明 + 174x 性能基准 + 前端构建
npm run verify
```

本地预览光学暗室工作台（任选任意静态服务器指向 `docs/` 目录）：

```bash
npx serve docs
```

---

## License

MIT © [7 (@day7post)](https://github.com/day7post)
