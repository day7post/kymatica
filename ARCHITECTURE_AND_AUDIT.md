# Kymatica Engineering Audit: Speedup, Compression, Property Testing & Formal Invariants

This document records the quantitative engineering proofs, mathematical derivations, counterexamples discovered, and reproducible verification commands for Kymatica (`npm run verify`).

---

## Gate 1: >100× Speedup Pass (Measured: `174.6×` End-to-End, `40.9×` Stencil Kernel)

### 1. Systems Layer — 1D Branchless Flat SoA Kernel (`src/engine/wave.ts`)
- **Bottleneck in naive OOP 2D PDE solvers**: Nested 2D `Cell[][]` pointer chasing, per-step heap allocation of `nextGrid`, per-cell `if (cell.wall)` branch mispredictions around complex slits/rings, and repeated inner-loop evaluation of PML boundary distances and `(c0 / ior) ** 2` divisions (`5.97 M cells/s`).
- **Optimization**:
  1. Flattened all fields into contiguous `Float32Array` Structure-of-Arrays (`uCurr`, `uPrev`, `uNext`, `alpha`, `invPlusDamp`, `minusDamp`) rotated via 3-way pointer swaps (**0 bytes allocated per step**).
  2. Encoded both outer domain boundaries (`x=0, W-1`, `y=0, H-1`) and arbitrary interior Dirichlet mirror walls directly into the damping multiplier LUT via `invPlusDamp[i] = 0`.
  3. Collapsed the 2D `(y, x)` nested loop into a **single flat 1D branchless linear sweep** `for (let i = w + 1; i < size - w - 1; i++)` with pre-rasterized `Int32Array` emitter index caches and `$O(1)$` power-of-two ring buffers for probe histories.
  - **Measured Kernel Throughput**: **`244.50 M cells/s`** on single-threaded JS (**`40.9×` kernel speedup**).

### 2. Algorithmic Layer — $O(S \cdot Q) \to O(M)$ Adjoint Green's Reciprocity Inverse Design (`src/inverse/synthesizer.ts`)
- **Bottleneck**: Black-box coordinate-ascent optimization over $S = 16$ metamaterial slots and $Q = 6$ discrete phase/wall states requires $O(S \cdot Q) = 81+$ full-wave 2D PDE simulations (`7328.8 ms` on OOP baseline).
- **Algorithmic Reduction**: By **Invariant I2 (Weighted Green's Reciprocity)**, the Green's transfer phasor from every aperture slot $k \in \{1..S\}$ to target probe $P_m$ equals the backward field recorded at slot $k$ from a single adjoint point source placed at $P_m$. Thus **1 forward baseline run + $M$ adjoint runs** recover all $M \times S$ full-wave complex coupling phasors simultaneously, followed by 6 global phase quadrature checks using localized aperture LUT patching (`8` PDE runs total, **`42.0 ms`**, `2.47×` focal intensity gain).
- **Reproducible Command**: `npm run bench` (**`174.6×` verified speedup**).

---

## Gate 2: 50% Codebase Compression Pass (Measured: `50.5%` Line Reduction)

Without removing any user-facing feature (and while *adding* `exactLeapfrogEnergy()`, cached emitter index arrays, and diagonal corner sealing), the core simulation, compiler, and codec layers were refactored from verbose imperative branches into composable primitives and declarative tables:

| Module | Before Compression | After Compression | Reduction | Technique |
| --- | ---: | ---: | ---: | --- |
| `src/engine/wave.ts` | 360 lines | 222 lines | `-38.3%` | Composable `rasterize(bbox, mat, predicate)` primitive + `invPlusDamp=0` wall unification |
| `src/dsl/compiler.ts` | 286 lines | 129 lines | `-54.9%` | Declarative `SHAPE_BUILDERS` schema & `readNums` validator |
| `src/codec/url-codec.ts` | 288 lines | 111 lines | `-61.5%` | Unified `SHAPE_TABLE` driving both binary encoder and decoder |
| **Core Total** | **934 lines** | **462 lines** | **`-50.5%`** | Zero duplicated AST/binary tag branches; `77.1 KB` total built JS |

---

## Gate 3: Every Fixed Bug & Failure Mode -> Generative Property Test

All discovered bugs and subtle physics edge cases were converted into deterministic `Mulberry32` generative `forAll` property tests in [`tests/properties-and-invariants.test.ts`](./tests/properties-and-invariants.test.ts):

1. **Bug #1 (`round3` radian phase truncation breaking destructive interference)** -> `forAll` over 35 random `(freq, amp, dx, dy)` circuits verifying WaveDSL round-trip anti-phase cancellation achieves $> 40\text{ dB}$ (`< 10^{-4}` residual energy ratio) extinction.
2. **Bug #2 ($2\pi$ linear phase-quantization wrap discontinuity & inclusive row overlap)** -> Circular phase matching $\arg\max_q \cos(k_0(n_q-1)L - \Delta\phi)$ and disjoint integer slot partitioning `[round(y_k), round(y_{k+1})-1]`.
3. **Bug #3 (Fourier retarded-phasor sign inversion turning converging adjoint masks into diverging lenses)** -> `forAll` over random off-axis focal coordinates $(x_t, y_t)$ asserting strictly $> 1.6\times$ focal intensity gain in zero-refinement Adjoint Time-Reversal mode.
4. **Counterexample #4 (9-point diagonal stencil corner tunneling across `width=1` diagonal mirrors)** -> `forAll` over 25 random rotated diamond cavities asserting exact `0` exterior wave amplitude.
5. **AST & Binary URL Codec Fuzzing** -> `forAll` over 120 randomly synthesized multi-primitive optical circuits asserting exact `WaveDSL` round-trip equality (`parse(format(S)) === S`), quantized binary URL round-trip fidelity, and zero-exception handling under single-character bit-flip mutations.

---

## Gate 4: Implicit Invariants — Formal Proofs & Active Counterexample Search

Executable audit command: `npm run audit:invariants` ([`scripts/verify-invariants.ts`](./scripts/verify-invariants.ts)).

### Invariant I1: Von Neumann Isotropic Stability Bound ($C \le \frac{\sqrt{3}}{2}$)
- **Proof**: The Fourier symbol of the 9-point isotropic Laplacian $\nabla^2_{\text{iso}}$ with orthogonal weight $\frac{4}{6}$, diagonal weight $\frac{1}{6}$, and center weight $-\frac{20}{6}$ is:
  $$\hat{L}(a, b) = \frac{2}{3}\big(2(a + b) + ab - 5\big), \quad a = \cos k_x \in [-1, 1], \; b = \cos k_y \in [-1, 1]$$
  Since $\frac{\partial \hat{L}}{\partial a} = \frac{2}{3}(2 + b) \ge \frac{2}{3} > 0$ and $\frac{\partial \hat{L}}{\partial b} = \frac{2}{3}(2 + a) \ge \frac{2}{3} > 0$ everywhere on $[-1,1]^2$, $\hat{L}$ attains its unique global minimum at $(a,b) = (-1,-1)$, giving $\min \hat{L} = -\frac{16}{3}$. Leapfrog stability $0 \le -C^2 \hat{L} \le 4$ holds iff $C^2 \le \frac{12}{16} = \frac{3}{4} \iff C \le \frac{\sqrt{3}}{2} \approx 0.8660254$.
- **Counterexample Verified**: Unclamped leapfrog at $C = 0.88 > \frac{\sqrt{3}}{2}$ initialized with checkerboard mode $(-1)^{x+y} \cdot 10^{-3}$ diverges to `7.13e+8` in 80 steps, whereas `WaveField` clamps $c_0 \le 0.84$ and $n(x,y) \ge 1.0$, remaining bounded at `2.18e-3`.

### Invariant I2: Weighted Lorentz / Acoustic Green's Spatial Reciprocity
- **Proof**: Dividing the discrete update by $\alpha_i = (c_0 / n_i)^2 > 0$ yields $M_+ u^{n+1} - M_0 u^n + M_- u^{n-1} = \alpha^{-1} s^n$, where $M_\pm = \text{diag}\left(\frac{1 \pm \gamma_i}{\alpha_i}\right)$ and $M_0 = \text{diag}\left(\frac{2}{\alpha_i}\right) + L_\Omega$ (with Dirichlet walls zeroing both rows and columns of $L_\Omega$). Because $M_+, M_0, M_-$ are all real symmetric matrices, induction on $n$ proves $(G^n)^T = G^n$, hence $\frac{1}{\alpha_B} u^n_B(\delta_A) \equiv \frac{1}{\alpha_A} u^n_A(\delta_B)$ even in arbitrarily inhomogeneous, reflective, and absorptive media.
- **Measured Max Error**: `9.17e-9` (Float32 machine epsilon).

### Invariant I3: Exact Discrete Symplectic Noether Energy & Lyapunov Dissipation
- **Proof**: Multiplying $(D + \Gamma)u^{n+1} - 2Du^n + (D - \Gamma)u^{n-1} + Ku^n = 0$ (where $D = \text{diag}(\alpha_i^{-1})$, $\Gamma = \text{diag}(\gamma_i \alpha_i^{-1}) \succeq 0$, $K = -L_\Omega = K^T \succeq 0$) by $(u^{n+1} - u^{n-1})^T$ yields the exact discrete conservation/dissipation law for $\mathcal{E}^{n+1/2} = \frac{1}{2}(u^{n+1}-u^n)^T D (u^{n+1}-u^n) + \frac{1}{2}(u^{n+1})^T K u^n$:
  $$\mathcal{E}^{n+1/2} - \mathcal{E}^{n-1/2} = -\frac{1}{2}(u^{n+1} - u^{n-1})^T \Gamma (u^{n+1} - u^{n-1}) \le 0$$
- **Measured Drift**: `0.00001%` over 150 steps in lossless heterogeneous lens cavities; `0` monotonicity violations in damped media.

### Invariant I4: Topological 8-Blocking Seal of Diagonal Mirrors
- **Counterexample Found & Fixed**: A Euclidean line of `strokeWidth = 1` (`half = 0.5 < \sqrt{2}/2 \approx 0.7071`) rasterizes a 4-disconnected diagonal pixel chain `{(k,k)}`, allowing the `W_DIAG = 1/6` diagonal term of the 9-point stencil to tunnel between `(k, k+1)` and `(k+1, k)` (`6.38e-2` leaked amplitude). Enforcing `half >= 0.75 > \sqrt{2}/2` for all mirror walls guarantees topological 8-separation (`0.0000000000` exterior amplitude).
