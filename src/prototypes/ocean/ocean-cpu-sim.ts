import {
  OCEAN_CAP_SIZE,
  OCEAN_CASCADES,
  OCEAN_GRAVITY,
  OCEAN_GRID_SIZE,
  OCEAN_LOOP_SECONDS,
} from "./data";

const TWO_PI = Math.PI * 2;
const N = OCEAN_GRID_SIZE;
const CELLS = N * N;

// Precomputed 8-bit bit-reversal table and positive-angle IFFT twiddles
const BIT_REV = new Uint16Array(N);
const TWIDDLE_COS = new Float32Array(N);
const TWIDDLE_SIN = new Float32Array(N);

for (let i = 0; i < N; i++) {
  let rev = 0;
  let v = i;
  for (let b = 0; b < 8; b++) {
    rev = (rev << 1) | (v & 1);
    v >>= 1;
  }
  BIT_REV[i] = rev;
  const ang = (i * TWO_PI) / N;
  TWIDDLE_COS[i] = Math.cos(ang);
  TWIDDLE_SIN[i] = Math.sin(ang);
}

const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

function packFloat32ToHalf(src: Float32Array, dst: Uint16Array): void {
  if (typeof Float16Array !== "undefined") {
    const view = new Float16Array(dst.buffer, dst.byteOffset, dst.length);
    view.set(src);
    return;
  }
  for (let i = 0; i < src.length; i++) {
    f32Scratch[0] = src[i] ?? 0;
    const bits = u32Scratch[0] ?? 0;
    const sign = (bits >>> 16) & 0x8000;
    const exp = ((bits >>> 23) & 0xff) - 112;
    const mant = bits & 0x7fffff;
    if (exp <= 0) {
      dst[i] = sign;
    } else if (exp >= 31) {
      dst[i] = sign | 0x7c00;
    } else {
      dst[i] = sign | (exp << 10) | (mant >>> 13);
    }
  }
}

function hashLattice(ix: number, iy: number): number {
  let h = (Math.imul(ix | 0, 0x165667b1) + Math.imul(iy | 0, 0x27d4eb2f)) | 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0x4bf375f1);
  h ^= h >>> 16;
  return (h & 0x7fffff) * (1 / 8388608);
}

function valueNoise(x: number, y: number, wrap16: boolean): number {
  const sx = x + 65536.0;
  const sy = y + 65536.0;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  const fx = sx - ix;
  const fy = sy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const x0 = wrap16 ? ix & 15 : ix;
  const x1 = wrap16 ? (ix + 1) & 15 : ix + 1;
  const y0 = wrap16 ? iy & 15 : iy;
  const y1 = wrap16 ? (iy + 1) & 15 : iy + 1;

  const n00 = hashLattice(x0, y0);
  const n10 = hashLattice(x1, y0);
  const n01 = hashLattice(x0, y1);
  const n11 = hashLattice(x1, y1);

  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return nx0 + (nx1 - nx0) * uy;
}

function cloudFbm(x: number, y: number): number {
  let sum = 0;
  let weight = 0.5;
  let cx = x;
  let cy = y;
  for (let o = 0; o < 4; o++) {
    sum += valueNoise(cx, cy, false) * weight;
    weight *= 0.5;
    const nx = cx * 1.6 + cy * 1.2;
    const ny = cy * 1.6 - cx * 1.2;
    cx = nx;
    cy = ny;
  }
  return sum;
}

function foamTileFbm(x: number, y: number): number {
  let sum = 0;
  let weight = 0.5;
  let cx = x;
  let cy = y;
  for (let o = 0; o < 4; o++) {
    sum += valueNoise(cx, cy, true) * weight;
    weight *= 0.5;
    cx *= 2;
    cy *= 2;
  }
  return sum;
}

function fft1dInPlace(re: Float32Array, im: Float32Array, base: number): void {
  for (let i = 0; i < N; i++) {
    const j = BIT_REV[i]!;
    if (i < j) {
      const ia = base + i;
      const ib = base + j;
      const tr = re[ia]!;
      re[ia] = re[ib]!;
      re[ib] = tr;
      const ti = im[ia]!;
      im[ia] = im[ib]!;
      im[ib] = ti;
    }
  }
  for (let half = 1, step = 128; step > 0; half <<= 1, step >>= 1) {
    const span = half << 1;
    for (let grp = 0; grp < N; grp += span) {
      for (let k = 0; k < half; k++) {
        const twIdx = k * step;
        const wr = TWIDDLE_COS[twIdx]!;
        const wi = TWIDDLE_SIN[twIdx]!;
        const a = base + grp + k;
        const b = a + half;
        const br = re[b]!;
        const bi = im[b]!;
        const pr = br * wr - bi * wi;
        const pi = br * wi + bi * wr;
        const ar = re[a]!;
        const ai = im[a]!;
        re[b] = ar - pr;
        im[b] = ai - pi;
        re[a] = ar + pr;
        im[a] = ai + pi;
      }
    }
  }
}

function ifft2dInPlace(re: Float32Array, im: Float32Array): void {
  for (let pass = 0; pass < 2; pass++) {
    for (let r = 0; r < N; r++) {
      fft1dInPlace(re, im, r * N);
    }
    for (let y = 0; y < N; y++) {
      const yOff = y * N;
      for (let x = y + 1; x < N; x++) {
        const a = yOff + x;
        const b = x * N + y;
        const tr = re[a]!;
        re[a] = re[b]!;
        re[b] = tr;
        const ti = im[a]!;
        im[a] = im[b]!;
        im[b] = ti;
      }
    }
  }
}

export class OceanCpuSimulation {
  readonly lutHalf = new Uint16Array(CELLS * 4);
  readonly capHalf = new Uint16Array(OCEAN_CAP_SIZE * OCEAN_CAP_SIZE * 4);
  readonly hd0Half = new Uint16Array(CELLS * 4);
  readonly sl0Half = new Uint16Array(CELLS * 4);
  readonly hd1Half = new Uint16Array(CELLS * 4);
  readonly sl1Half = new Uint16Array(CELLS * 4);
  readonly blockBoundsHalf = new Uint16Array(32 * 32 * 4);

  globalMaxH = 5.5;
  globalMinH = -5.5;

  private readonly specMag = [new Float32Array(CELLS), new Float32Array(CELLS)];
  private readonly specPhi = [new Float32Array(CELLS), new Float32Array(CELLS)];
  private readonly specCycles = [
    new Float32Array(CELLS),
    new Float32Array(CELLS),
  ];
  private readonly kHatX = new Float32Array(CELLS);
  private readonly kHatZ = new Float32Array(CELLS);

  private readonly hRe = new Float32Array(CELLS);
  private readonly hIm = new Float32Array(CELLS);
  private readonly dxRe = new Float32Array(CELLS);
  private readonly dxIm = new Float32Array(CELLS);
  private readonly dzRe = new Float32Array(CELLS);
  private readonly dzIm = new Float32Array(CELLS);

  private readonly hdFloat = new Float32Array(CELLS * 4);
  private readonly slFloat = new Float32Array(CELLS * 4);
  private readonly rawBlockMax = new Float32Array(1024);
  private readonly rawBlockMin = new Float32Array(1024);
  private readonly blockBoundsFloat = new Float32Array(1024 * 4);

  private bakedWind = -1;
  private bakedWaveHeight = -1;

  constructor() {
    for (let z = 0; z < N; z++) {
      const nz = z >= 128 ? z - 256 : z;
      for (let x = 0; x < N; x++) {
        const nx = x >= 128 ? x - 256 : x;
        const idx = (z << 8) | x;
        const len = Math.hypot(nx, nz);
        if (len > 0) {
          this.kHatX[idx] = nx / len;
          this.kHatZ[idx] = nz / len;
        }
      }
    }
    this.bakeStaticLuts();
  }

  private bakeStaticLuts(): void {
    const lutF = new Float32Array(CELLS * 4);
    for (let y = 0; y < N; y++) {
      const cz = (y / 255) * 14.4 - 7.2;
      const fy = ((y + 0.5) / N) * 16.0;
      for (let x = 0; x < N; x++) {
        const cx = (x / 255) * 6.4 - 3.2;
        const fx = ((x + 0.5) / N) * 16.0;
        const out = ((y << 8) | x) * 4;
        lutF[out] = cloudFbm(cx, cz);
        lutF[out + 1] = foamTileFbm(fx, fy);
        lutF[out + 2] = 0;
        lutF[out + 3] = 1;
      }
    }
    packFloat32ToHalf(lutF, this.lutHalf);

    const capF = new Float32Array(OCEAN_CAP_SIZE * OCEAN_CAP_SIZE * 4);
    for (let y = 0; y < OCEAN_CAP_SIZE; y++) {
      const v = (y / OCEAN_CAP_SIZE) * 16.0;
      for (let x = 0; x < OCEAN_CAP_SIZE; x++) {
        const u = (x / OCEAN_CAP_SIZE) * 16.0;
        const n0 = valueNoise(u, v, true);
        const out = (y * OCEAN_CAP_SIZE + x) * 4;
        capF[out] = n0 - valueNoise(u + 0.08, v, true);
        capF[out + 1] = n0 - valueNoise(u, v + 0.08, true);
        capF[out + 2] = n0 - valueNoise(u + 0.06, v, true);
        capF[out + 3] = n0 - valueNoise(u, v + 0.06, true);
      }
    }
    packFloat32ToHalf(capF, this.capHalf);
  }

  private rebuildSpectra(windScale: number, waveHeight: number): void {
    this.bakedWind = windScale;
    this.bakedWaveHeight = waveHeight;

    for (let c = 0; c < 2; c++) {
      const spec = OCEAN_CASCADES[c]!;
      const magOut = this.specMag[c]!;
      const phiOut = this.specPhi[c]!;
      const cycOut = this.specCycles[c]!;
      const U = spec.windSpeed * windScale;
      const scaleK = TWO_PI / spec.domainLength;
      const kMin = Math.max(spec.minWaveNumber, 1e-6);
      const lp = (U * U) / OCEAN_GRAVITY;
      const wp = (0.855 * OCEAN_GRAVITY) / U;

      for (let p = 0; p < CELLS; p++) {
        const x = p & 255;
        const z = p >>> 8;
        const nx = x >= 128 ? x - 256 : x;
        const nz = z >= 128 ? z - 256 : z;
        const kx = nx * scaleK;
        const kz = nz * scaleK;
        const k2 = kx * kx + kz * kz;
        const k = Math.sqrt(k2);

        if (k <= kMin) {
          magOut[p] = 0;
          phiOut[p] = 0;
          cycOut[p] = 0;
          continue;
        }

        const klp = k * lp;
        let density =
          (spec.amplitude * Math.exp(-1 / (klp * klp) - 0.00035 * k2)) /
          (k2 * k2);
        const cdir = (kx * spec.windDirX + kz * spec.windDirZ) / k;
        const c2 = cdir * cdir;
        density *= cdir > 0 ? c2 * c2 * 0.85 + 0.15 : c2 * 0.12;

        const omega = Math.sqrt(OCEAN_GRAVITY * k);
        const delta = (omega - wp) / (0.09 * wp);
        density *= 1.0 + 2.3 * Math.exp(-0.5 * delta * delta);

        const u1 = Math.max(hashLattice((p ^ spec.seed) | 0, z), 1e-6);
        magOut[p] = Math.sqrt(-Math.log(u1) * density) * waveHeight;
        phiOut[p] =
          hashLattice(((p + 1013) ^ spec.seed) | 0, z + 31337) * TWO_PI;
        cycOut[p] = Math.max(
          1,
          Math.round(omega * (OCEAN_LOOP_SECONDS / TWO_PI)),
        );
      }
    }
  }

  step(
    timeSec: number,
    windScale: number,
    waveHeight: number,
    chopScale: number,
  ): void {
    if (
      Math.abs(windScale - this.bakedWind) > 1e-4 ||
      Math.abs(waveHeight - this.bakedWaveHeight) > 1e-4
    ) {
      this.rebuildSpectra(windScale, waveHeight);
    }

    const tNorm = (((timeSec / OCEAN_LOOP_SECONDS) % 1) + 1) % 1;
    let c0Max = -80;
    let c0Min = 80;
    let c1Max = -80;
    let c1Min = 80;

    for (let c = 0; c < 2; c++) {
      const spec = OCEAN_CASCADES[c]!;
      const magArr = this.specMag[c]!;
      const phiArr = this.specPhi[c]!;
      const cycArr = this.specCycles[c]!;

      for (let p = 0; p < CELLS; p++) {
        const mag = magArr[p]!;
        if (mag === 0) {
          this.hRe[p] = 0;
          this.hIm[p] = 0;
          this.dxRe[p] = 0;
          this.dxIm[p] = 0;
          this.dzRe[p] = 0;
          this.dzIm[p] = 0;
          continue;
        }
        const frac = (cycArr[p]! * tNorm) % 1;
        const phase = phiArr[p]! - TWO_PI * frac;
        const hr = mag * Math.cos(phase);
        const hi = mag * Math.sin(phase);
        const kx = this.kHatX[p]!;
        const kz = this.kHatZ[p]!;
        this.hRe[p] = hr;
        this.hIm[p] = hi;
        this.dxRe[p] = -hi * kx;
        this.dxIm[p] = hr * kx;
        this.dzRe[p] = -hi * kz;
        this.dzIm[p] = hr * kz;
      }

      ifft2dInPlace(this.hRe, this.hIm);
      ifft2dInPlace(this.dxRe, this.dxIm);
      ifft2dInPlace(this.dzRe, this.dzIm);

      const chop = spec.choppiness * chopScale;
      const gradScale = 128.0 / spec.domainLength;
      const chopGrad = gradScale * chop;

      if (c === 0) {
        this.rawBlockMax.fill(-80);
        this.rawBlockMin.fill(80);
      }

      let localMax = -80;
      let localMin = 80;

      for (let z = 0; z < N; z++) {
        const zp = ((z + 1) & 255) << 8;
        const zm = ((z - 1) & 255) << 8;
        const zOff = z << 8;
        const bzOff = (z >>> 3) << 5;

        for (let x = 0; x < N; x++) {
          const xp = (x + 1) & 255;
          const xm = (x - 1) & 255;
          const p = zOff | x;

          const h = this.hRe[p]!;
          if (h > localMax) localMax = h;
          if (h < localMin) localMin = h;

          if (c === 0) {
            const bi = bzOff | (x >>> 3);
            if (h > this.rawBlockMax[bi]!) this.rawBlockMax[bi] = h;
            if (h < this.rawBlockMin[bi]!) this.rawBlockMin[bi] = h;
          }

          const hx = (this.hRe[zOff | xp]! - this.hRe[zOff | xm]!) * gradScale;
          const hz = (this.hRe[zp | x]! - this.hRe[zm | x]!) * gradScale;
          const dxx =
            1.0 + (this.dxRe[zOff | xp]! - this.dxRe[zOff | xm]!) * chopGrad;
          const dxz = (this.dxRe[zp | x]! - this.dxRe[zm | x]!) * chopGrad;
          const dzx =
            (this.dzRe[zOff | xp]! - this.dzRe[zOff | xm]!) * chopGrad;
          const dzz =
            1.0 + (this.dzRe[zp | x]! - this.dzRe[zm | x]!) * chopGrad;

          const jac = dxx * dzz - dxz * dzx;
          const denom = jac > 0.25 ? jac : 0.25;
          const sx = (hz * dzx - hx * dzz) / denom;
          const sz = (hx * dxz - hz * dxx) / denom;

          const o4 = p * 4;
          this.hdFloat[o4] = h;
          this.hdFloat[o4 + 1] = this.dxRe[p]! * chop;
          this.hdFloat[o4 + 2] = this.dzRe[p]! * chop;
          this.hdFloat[o4 + 3] = jac;

          this.slFloat[o4] = sx;
          this.slFloat[o4 + 1] = sz;
          this.slFloat[o4 + 2] = 0;
          this.slFloat[o4 + 3] = 0;
        }
      }

      if (c === 0) {
        c0Max = localMax + 0.03;
        c0Min = localMin - 0.03;
        packFloat32ToHalf(this.hdFloat, this.hd0Half);
        packFloat32ToHalf(this.slFloat, this.sl0Half);
      } else {
        c1Max = localMax + 0.03;
        c1Min = localMin - 0.03;
        packFloat32ToHalf(this.hdFloat, this.hd1Half);
        packFloat32ToHalf(this.slFloat, this.sl1Half);
      }
    }

    this.globalMaxH = c0Max + c1Max;
    this.globalMinH = c0Min + c1Min;

    // 3x3 periodic dilation of Cascade 0 tile bounds + Cascade 1 envelope
    for (let bz = 0; bz < 32; bz++) {
      for (let bx = 0; bx < 32; bx++) {
        let mx = -80;
        let mn = 80;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = (bz + dz) & 31;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = (bx + dx) & 31;
            const ni = (nz << 5) | nx;
            if (this.rawBlockMax[ni]! > mx) mx = this.rawBlockMax[ni]!;
            if (this.rawBlockMin[ni]! < mn) mn = this.rawBlockMin[ni]!;
          }
        }
        const bi = ((bz << 5) | bx) * 4;
        this.blockBoundsFloat[bi] = mx + c1Max + 0.03;
        this.blockBoundsFloat[bi + 1] = mn + c1Min - 0.03;
        this.blockBoundsFloat[bi + 2] = 0;
        this.blockBoundsFloat[bi + 3] = 1;
      }
    }
    packFloat32ToHalf(this.blockBoundsFloat, this.blockBoundsHalf);
  }
}
