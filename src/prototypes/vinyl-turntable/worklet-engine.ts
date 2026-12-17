// Generates a self-contained ES module Blob URL for the AudioWorkletProcessor so
// Next.js Turbopack dev/prod builds never stumble on cross-module audioWorklet paths.

const WORKLET_PROCESSOR_SOURCE = `
const TAU = Math.PI * 2;
const GRAVITY = 9.80665;
const E_PVC = 3.4e9;
const RPM_33 = 100 / 3;
const W_33 = (TAU * RPM_33) / 60;
const DISC_R = 0.1508;
const LOCK_R = 0.0532;
const GROOVE_W = 30e-6;
const KNOTS = 64;

const LE = 0.2286;
const ARM_D = Math.sqrt(LE * LE - 0.066 * 0.1209);
const BETA = Math.asin((0.066 + 0.1209) / (2 * LE));
const CB = Math.cos(BETA);
const SB = Math.sin(BETA);
const PIV_A = (27 * Math.PI) / 180;
const PX = ARM_D * Math.cos(PIV_A);
const PY = ARM_D * Math.sin(PIV_A);

function armAngleForRadius(r) {
  const c = (ARM_D * ARM_D + LE * LE - r * r) / (2 * ARM_D * LE);
  return PIV_A + Math.PI + Math.acos(Math.max(-1, Math.min(1, c)));
}
function stylusXY(al) {
  return [PX + LE * Math.cos(al), PY + LE * Math.sin(al)];
}
const ALPHA_REST = armAngleForRadius(0.172);
const ALPHA_MIN = armAngleForRadius(0.049);

const T1 = 3180e-6, T2 = 318e-6, T3 = 75e-6;
const G1K = (Math.hypot(1, TAU * 1000 * T1) * Math.hypot(1, TAU * 1000 * T3)) / Math.hypot(1, TAU * 1000 * T2);
const onePole = (f, fs) => 1 - Math.exp((-TAU * f) / fs);
function softClip(x) {
  if (!Number.isFinite(x)) return 0;
  const ax = Math.abs(x);
  if (ax <= 0.9) return x;
  return Math.sign(x) * (0.9 + 0.09 * Math.tanh((ax - 0.9) / 0.09));
}

function besselI0(x) {
  let s = 1, t = 1;
  for (let k = 1; k < 40; k++) { t *= (x / (2 * k)) ** 2; s += t; if (t < 1e-12 * s) break; }
  return s;
}
function kaiserSinc(t, half, cutoff, beta) {
  const a = t / half;
  if (Math.abs(a) >= 1) return 0;
  const x = Math.PI * cutoff * t;
  const s = Math.abs(x) < 1e-9 ? 1 : Math.sin(x) / x;
  return (cutoff * s * besselI0(beta * Math.sqrt(1 - a * a))) / besselI0(beta);
}
function buildPolyphase(taps, phases, cutoff, beta) {
  const out = new Float32Array((phases + 1) * taps);
  const half = taps / 2;
  for (let p = 0; p <= phases; p++) {
    const f = p / phases;
    let sum = 0;
    const row = new Float64Array(taps);
    for (let t = 0; t < taps; t++) { row[t] = kaiserSinc(t - half + 1 - f, half, cutoff, beta); sum += row[t]; }
    for (let t = 0; t < taps; t++) out[p * taps + t] = row[t] / sum;
  }
  return out;
}
function buildLowpass(taps, cutoff, beta) {
  const h = new Float32Array(taps);
  const mid = (taps - 1) / 2;
  let sum = 0;
  for (let t = 0; t < taps; t++) { h[t] = kaiserSinc(t - mid, mid + 1, cutoff, beta); sum += h[t]; }
  for (let t = 0; t < taps; t++) h[t] /= sum;
  return h;
}
function bilinearBiquad(b, a, fs) {
  const K = 2 * fs, K2 = K * K;
  const A0 = a[0] + a[1] * K + a[2] * K2;
  return [
    (b[0] + b[1] * K + b[2] * K2) / A0,
    (2 * b[0] - 2 * b[2] * K2) / A0,
    (b[0] - b[1] * K + b[2] * K2) / A0,
    (2 * a[0] - 2 * a[2] * K2) / A0,
    (a[0] - a[1] * K + a[2] * K2) / A0,
  ];
}
function riaaDeEmphasis(fs) {
  return bilinearBiquad([G1K, G1K * T2, 0], [1, T1 + T3, T1 * T3], fs);
}
function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function grooveRadius(rTab, theta) {
  const x = theta * (KNOTS / TAU);
  const n = rTab.length;
  if (x <= 0) return rTab[0];
  if (x >= n - 1) return rTab[n - 1];
  const i = Math.floor(x), f = x - i;
  const p1 = rTab[i], p2 = rTab[i + 1];
  const p0 = i > 0 ? rTab[i - 1] : 2 * p1 - p2;
  const p3 = i + 2 < n ? rTab[i + 2] : 2 * p2 - p1;
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}
function thetaForRadius(rTab, r) {
  let lo = 0, hi = rTab.length - 1;
  if (r >= rTab[0]) return 0;
  if (r <= rTab[hi]) return (hi * TAU) / KNOTS;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rTab[m] > r) lo = m; else hi = m; }
  const d = rTab[lo] - rTab[hi];
  return ((lo + (d > 0 ? (rTab[lo] - r) / d : 0)) * TAU) / KNOTS;
}
function warpHeight(warp, r, phi) {
  let z = 0;
  const t = Math.max(0, (r - LOCK_R) / (DISC_R - LOCK_R));
  for (let i = 0; i < warp.length; i++) z += warp[i].amp * t * t * Math.cos(warp[i].k * phi + warp[i].ph);
  return z;
}

const UP = 8, UT = 32, BS = 1024, SLOTS = 32, DB = 2 * BS;
function upsampleWall(src, t0, n, up, fine, fo) {
  if (t0 >= 0 && t0 + UT <= n) {
    for (let p = 0; p < UP; p++) {
      let a = 0; const co = p * UT;
      for (let t = 0; t < UT; t++) a += up[co + t] * src[t0 + t];
      fine[fo + p] = a;
    }
  } else {
    for (let p = 0; p < UP; p++) {
      let a = 0; const co = p * UT;
      for (let t = 0; t < UT; t++) { const k = t0 + t; if (k >= 0 && k < n) a += up[co + t] * src[k]; }
      fine[fo + p] = a;
    }
  }
}
function dilateTip(fine, c, cap, M) {
  let best = -1, bk = 0;
  for (let k = -M; k <= M; k++) { const v = fine[c + k] + cap[k + M]; if (v > best) { best = v; bk = k; } }
  if (bk > -M && bk < M) {
    const y0 = fine[c + bk - 1] + cap[bk - 1 + M], y2 = fine[c + bk + 1] + cap[bk + 1 + M];
    const den = y0 - 2 * best + y2;
    if (den < 0) best -= (0.125 * (y2 - y0) * (y2 - y0)) / den;
  }
  return best;
}

class GrooveScanner {
  constructor() {
    this.up = buildPolyphase(UT, UP, 1, 9);
    this.rec = null;
    this.rScan = 18e-6;
    this.tags = new Int32Array(SLOTS).fill(-1);
    this.blocks = Array.from({ length: SLOTS }, () => new Float32Array(2 * DB));
    this.fine = new Float32Array((BS + 80) * UP);
    this.cap = new Float32Array(601);
    this.computed = 0;
  }
  setRecord(rec) { this.rec = rec; this.tags.fill(-1); }
  setScanRadius(r) { if (r !== this.rScan) { this.rScan = r; this.tags.fill(-1); } }
  fill(j0, len, outIn, outOut) {
    const nD = this.rec ? 2 * this.rec.n : 0;
    let j = j0, o = 0;
    while (o < len) {
      if (j < 0 || j >= nD) { outIn[o] = 0; outOut[o] = 0; j++; o++; continue; }
      const b = Math.floor(j / DB), s = b & (SLOTS - 1), blk = this.blocks[s];
      if (this.tags[s] !== b) { this.computeBlock(b, blk); this.tags[s] = b; }
      const base = j - b * DB, cnt = Math.min(len - o, DB - base);
      for (let k = 0; k < cnt; k++) { outIn[o + k] = blk[base + k]; outOut[o + k] = blk[DB + base + k]; }
      j += cnt; o += cnt;
    }
  }
  computeBlock(b, out) {
    const rec = this.rec, n = rec.n, up = this.up, i0 = b * BS;
    const r = grooveRadius(rec.rTab, ((i0 + BS / 2) * TAU) / rec.spr);
    const h = (TAU * r) / rec.spr / UP;
    const rs = this.rScan, M = Math.min(300, Math.ceil(rs / h));
    const cap = this.cap;
    for (let k = -M; k <= M; k++) cap[k + M] = Math.sqrt(Math.max(0, rs * rs - k * h * k * h)) - rs;
    const m = Math.ceil(M / UP) + 2, ia = i0 - m, cnt = BS + 2 * m;
    if (this.fine.length < cnt * UP) this.fine = new Float32Array(cnt * UP);
    const fine = this.fine;
    for (let wall = 0; wall < 2; wall++) {
      const src = wall ? rec.wallOut : rec.wallIn;
      for (let q = 0; q < cnt; q++) upsampleWall(src, ia + q - UT / 2 + 1, n, up, fine, q * UP);
      const oo = wall * DB;
      for (let jj = 0; jj < DB; jj++) out[oo + jj] = dilateTip(fine, (m + (jj >> 1)) * UP + (jj & 1) * (UP / 2), cap, M);
    }
    this.computed++;
  }
}

const STYLI = {
  conical:    { scan: 18e-6,  bear: 18e-6, seat: 18e-6, mt: 0.6e-6 },
  elliptical: { scan: 7.6e-6, bear: 18e-6, seat: 18e-6, mt: 0.35e-6 },
  microline:  { scan: 2.5e-6, bear: 75e-6, seat: 18e-6, mt: 0.25e-6 },
};

const DT = 12, PH = 64, WLEN = 128;
const IS2 = Math.SQRT1_2, SQ2 = Math.SQRT2;
const IP = 0.017, KD = 0.4, KB = 10.7, TQMAX = 0.045, COFF = 0.004, BEAR_V = 2e-4, BEAR_C = 3e-4;
const KHAND = IP * 120 * 120, CHAND = 2 * IP * 120;
const Z_UP = 5e-3, Z_DOWN = -2e-3, V_UP = 0.03, V_DOWN = 0.006, WH = 40, VE2 = 1e-6;
const Z_TOP = 0.012, CV = 0.03, TINY = 1e-22;

let gNx = 0, gNz = 1, curW = 30e-6, curR = 18e-6;
function wallGap(x, hc, d) {
  const dist = (x + hc + curW) * IS2 - d;
  if (hc - dist * IS2 <= 0) { gNx = IS2; gNz = IS2; return dist - curR; }
  const xe = SQ2 * d - curW;
  if (x <= xe) { gNx = 0; gNz = 1; return hc - curR; }
  const dx = x - xe, l = Math.sqrt(dx * dx + hc * hc);
  gNx = dx / l; gNz = hc / l; return l - curR;
}

class TurntableSim {
  constructor(fs) {
    this.s = new Float64Array(32);
    this.fs = fs;
    this.OS = Math.max(2, Math.min(8, Math.ceil(340000 / fs)));
    this.fsF = fs * this.OS;
    this.scanner = new GrooveScanner();
    this.rec = null;
    this.C = buildPolyphase(DT, PH, 1, 7.5);
    this.NT = 32 * this.OS;
    this.H = buildLowpass(this.NT, 0.96 / this.OS, 7);
    this.ringL = new Float32Array(2 * this.NT);
    this.ringR = new Float32Array(2 * this.NT);
    this.wIn = new Float32Array(WLEN);
    this.wOut = new Float32Array(WLEN);
    this.rand = createRng(12345);
    this.p = {
      vtf: 1.8e-3 * GRAVITY, antiskate: 0, mEff: 0.0185,
      kc: 50, k1: 420, c1: 0.2, c0: 0.004,
      mu: 0.3, hc: 2.0, azimuth: (1.2 * Math.PI) / 180,
      Lc: 0.45, Rc: 600, Cl: 200e-12, Rl: 47000,
      volume: 0.68, hum: 0, rumble: 1, flutter: 1, preNoise: 1e-5,
      mt: 0.35e-6, R: 18e-6, kH: 1,
    };
    this.setAntiskate(1.8);
    this.s[25] = this.p.vtf;
    this.setStylus("elliptical");
    this.riaaF = riaaDeEmphasis(this.fsF);
    this.riaaS = riaaDeEmphasis(fs);
    this.fz = new Float64Array(12);
    this.motor = false; this.wSet = W_33; this.hpOn = false; this.hpT = 0;
    this.cueUp = true; this.hOn = false; this.hAl = ALPHA_REST; this.auto = 0; this.autoAl = 0;
    this.s[2] = ALPHA_REST; this.s[4] = Z_UP; this.s[14] = 1; this.s[15] = -1; this.s[16] = -1; this.s[18] = Z_UP; this.s[20] = -1e9;
    this.ru = new Float64Array(12); this.kick = 0;
    this.tel = { nIn: 0, nOut: 0, loss: 0, cnt: 0, peak: 0, theta: 0, r: 0, err: 0, vg: 0, hc: 1, xg: 0 };
  }
  setStylus(key) {
    const st = STYLI[key] || STYLI.elliptical;
    this.p.mt = st.mt; this.p.R = st.seat;
    this.p.kH = (4 / 3) * E_PVC * Math.sqrt(Math.sqrt(st.scan * st.bear));
    this.scanner.setScanRadius(st.scan);
    this.s[20] = -1e9;
    const { Lc, Rc, Cl, Rl } = this.p;
    const k = 1 + Rc / Rl;
    this.lcr = bilinearBiquad([1, 0, 0], [1, (Lc / Rl + Rc * Cl) / k, (Lc * Cl) / k], this.fsF);
  }
  setVtf(g) { this.p.vtf = g * 1e-3 * GRAVITY; }
  setAntiskate(g) { this.p.antiskate = 0.115 * g * 1e-3 * GRAVITY; }
  setRecord(rec) { this.rec = rec; this.scanner.setRecord(rec); this.s[20] = -1e9; this.s[12] = 0; }
  setParams(m) {
    if (m.stylus) this.setStylus(m.stylus);
    if (m.vtf != null) this.setVtf(m.vtf);
    if (m.antiskate != null) this.setAntiskate(m.antiskate);
    if (m.volume != null) this.p.volume = m.volume;
    if (m.hum != null) this.p.hum = m.hum;
  }
  setMotor(on) { this.motor = !!on; }
  setSpeed(rpm) { this.wSet = (TAU * rpm) / 60; }
  setCue(up) { this.cueUp = !!up; this.auto = 0; this.hOn = false; }
  hand(on, al) {
    this.auto = 0;
    if (on) { this.hOn = true; this.cueUp = true; this.hAl = Math.max(ALPHA_MIN, Math.min(ALPHA_REST, al)); }
    else { this.hOn = false; this.cueUp = false; }
  }
  cueTo(al) {
    this.auto = 1;
    this.autoAl = Math.max(ALPHA_MIN, Math.min(ALPHA_REST, al));
    this.cueUp = true; this.hOn = true; this.hAl = this.s[2];
  }
  platterHand(on) { this.hpOn = !!on; this.hpT = this.s[0]; }
  platterMove(d) { this.hpT += d; }
  bump(s = 1) { this.kick += s; }

  process(outL, outR, N) {
    const p = this.p, rec = this.rec, OS = this.OS, fsF = this.fsF, dt = 1 / fsF, dtS = 1 / this.fs;
    const C = this.C, H = this.H, NT = this.NT, ringL = this.ringL, ringR = this.ringR, wIn = this.wIn, wOut = this.wOut;
    const rTab = rec ? rec.rTab : null, thetaEnd = rec ? rec.thetaEnd : 0, kD = rec ? (2 * rec.spr) / TAU : 0;
    const ex = rec ? rec.ecc[0] : 0, ey = rec ? rec.ecc[1] : 0, warp = rec ? rec.warp : [];
    curW = rec ? rec.W : GROOVE_W; curR = p.R;
    const { kc, k1, c0, mu, kH, mt, mEff, vtf } = p, cH = 1.5 * p.hc;
    const dC = (mt / (dt * dt) / (1.5 * kH)) ** 2, nC = kH * dC * Math.sqrt(dC), kC = 1.5 * kH * Math.sqrt(dC);
    const kmw = 1 - Math.exp((-dt * k1) / p.c1), Ih = mEff * LE * LE, kq = mEff * 9e4, cq = 2 * mEff * 300;
    const tqAS = p.antiskate * LE, CAZ = Math.cos(p.azimuth), SAZ = Math.sin(p.azimuth);
    const [lb0, lb1, lb2, la1, la2] = this.lcr, [rb0, rb1, rb2, ra1, ra2] = this.riaaF, [sb0, sb1, sb2, sa1, sa2] = this.riaaS;
    const kv = onePole(1.5, this.fs), kr1 = onePole(30, this.fs), kr2 = onePole(6, this.fs), kdr = onePole(1.5, this.fs);
    const rumS = (p.rumble * 0.1e-6) / (0.289 * Math.sqrt((kr1 * 3) / 16));
    const gain = p.volume / (rec ? rec.Vfs : 1);
    const fz = this.fz, ru = this.ru, rand = this.rand, tel = this.tel, scanner = this.scanner;
    let l1 = fz[0], l2 = fz[1], l3 = fz[2], l4 = fz[3], r1 = fz[4], r2 = fz[5], r3 = fz[6], r4 = fz[7];
    let s1 = fz[8], s2 = fz[9], s3 = fz[10], s4 = fz[11];
    const S = this.s;
    let thp = S[0], wp = S[1], al = S[2], ald = S[3], zb = S[4], zbd = S[5], xi = S[6], xid = S[7], ze = S[8], zed = S[9];
    let mwx = S[10], mwz = S[11], gn = S[12], xgP = S[13], hcP = S[14], dpIn = S[15], dpOut = S[16], zs = S[17], zcue = S[18];
    let rp = S[19] | 0, wj0 = S[20] | 0, t = S[21], drift = S[22], dragTq = S[23], bs = S[24], vtfS = S[25];

    const motor = this.motor, hpOn = this.hpOn, wSet = this.wSet, flut = p.flutter;
    for (let i = 0; i < N; i++) {
      t += dtS;
      const hOn = this.hOn, hAl = this.hAl;
      drift += kdr * ((rand() - 0.5) * 0.07 - drift);
      const wref = wSet * (1 + flut * (2.5e-4 * Math.sin(TAU * 4.6 * t) + drift));
      let tq = -COFF * wp;
      if (motor) {
        bs += (wref - wp) * dtS;
        tq = KB * bs + KD * (wref - wp);
        if (tq > TQMAX) { tq = TQMAX; bs = Math.min(bs, TQMAX / KB); }
        else if (tq < -TQMAX) { tq = -TQMAX; bs = Math.max(bs, -TQMAX / KB); }
      } else bs = 0;
      tq -= BEAR_V * wp + (BEAR_C * wp) / (Math.abs(wp) + 0.02) + dragTq;
      if (hpOn) tq += KHAND * (this.hpT - thp) - CHAND * wp;
      wp += (tq / IP) * dtS; thp += wp * dtS;

      zcue += Math.max(-V_DOWN * dtS, Math.min(V_UP * dtS, (this.cueUp ? Z_UP : Z_DOWN) - zcue));
      if (this.auto === 1) { if (zb > Z_UP - 5e-4) this.auto = 2; }
      else if (this.auto === 2) {
        this.hAl += Math.max(-0.8 * dtS, Math.min(0.8 * dtS, this.autoAl - this.hAl));
        if (Math.abs(this.autoAl - al) < 2e-4 && Math.abs(ald) < 2e-3) {
          this.auto = 0; this.hOn = false; this.cueUp = this.autoAl >= ALPHA_REST - 0.02;
        }
      }

      ru[0] += kr1 * (rand() - 0.5 - ru[0]); ru[1] += kr1 * (ru[0] - ru[1]); ru[2] += kr1 * (ru[1] - ru[2]); ru[3] += kr2 * (ru[2] - ru[3]);
      ru[4] += kr1 * (rand() - 0.5 - ru[4]); ru[5] += kr1 * (ru[4] - ru[5]); ru[6] += kr1 * (ru[5] - ru[6]); ru[7] += kr2 * (ru[6] - ru[7]);
      if (this.kick) { ru[9] += 0.012 * this.kick; this.kick = 0; }
      if (ru[9] !== 0) {
        ru[9] += (-5685 * ru[8] - 45 * ru[9]) * dtS; ru[8] += ru[9] * dtS;
        if (Math.abs(ru[8]) < 1e-12 && Math.abs(ru[9]) < 1e-10) { ru[8] = 0; ru[9] = 0; }
      }

      const ca = Math.cos(al), sa = Math.sin(al), cp = Math.cos(thp), sp = Math.sin(thp);
      const fx = ca * CB + sa * SB, fy = sa * CB - ca * SB, lx = -fy, ly = fx;
      const Cx = ex * cp + ey * sp, Cy = -ex * sp + ey * cp;
      const qx = PX + LE * ca - Cx + 0.5 * rumS * (ru[6] - ru[7]) + 0.5 * ru[8], qy = PY + LE * sa - Cy;
      const r = Math.hypot(qx, qy), erx = qx / r, ery = qy / r;
      const th0 = Math.atan2(qy, qx) + thp;
      const Cdx = wp * Cy, Cdy = -wp * Cx;
      const cSr = LE * (-sa * erx + ca * ery), cSph = (LE * (sa * ery + ca * erx)) / r;
      const eccR = -(Cdx * erx + Cdy * ery), eccPh = (Cdx * ery - Cdy * erx) / r;
      const cLr = lx * erx + ly * ery, cLph = (-lx * ery + ly * erx) / r, cLt = -cLph * r;
      const cFr = fx * erx + fy * ery, cFt = fx * ery - fy * erx;
      const ramp = Z_DOWN + (Z_UP - Z_DOWN) * Math.min(1, Math.max(0, (r - (DISC_R - 5e-4)) / 0.003));
      const sup = zcue > ramp ? zcue : ramp;
      vtfS += kv * (vtf - vtfS);
      const zsNew = warpHeight(warp, r, th0) + rumS * (ru[2] - ru[3]) + ru[8];
      const dzs = (zsNew - zs) / OS;

      const rT = r + xi * cLr;
      let flat = 1, rg = 0, rg1 = 0, Th = 0;
      if (rTab) {
        if (hcP > curR + 30e-6) gn = Math.round((thetaForRadius(rTab, rT) - th0) / TAU);
        Th = th0 + TAU * gn;
        if (Th >= thetaEnd) { const k = Math.floor((Th - thetaEnd) / TAU) + 1; gn -= k; Th -= k * TAU; }
        if (Th >= 0) {
          rg = grooveRadius(rTab, Th);
          const xg0 = rT - rg;
          if (xg0 > 20e-6) {
            if (Th - TAU >= 0 && xg0 > 0.5 * (grooveRadius(rTab, Th - TAU) - rg)) { gn--; Th -= TAU; rg = grooveRadius(rTab, Th); }
          } else if (xg0 < -20e-6 && Th + TAU < thetaEnd && -xg0 > 0.5 * (rg - grooveRadius(rTab, Th + TAU))) {
            gn++; Th += TAU; rg = grooveRadius(rTab, Th);
          }
          rg1 = (grooveRadius(rTab, Th + 0.02) - rg) * 50;
          flat = 0;
        }
      }
      const vg = r * (wp + cSph * ald + eccPh);
      let thB = Th, rB = r, nIn = 0, nOut = 0, dgSum = 0, hc = 0, xg = 0;

      for (let k = 0; k < OS; k++) {
        thB += (wp + cSph * ald + eccPh) * dt; rB += (cSr * ald + eccR) * dt; zs += dzs;
        const thT = thB + xi * cLph;
        xg = rB + xi * cLr - (rg + rg1 * (thT - Th));
        hc = zb + ze - zs;
        let Fr = 0, Fz = 0, Dg = 0; nIn = 0; nOut = 0;
        if (hc < curR + 2e-6) {
          let din = 0, dout = 0;
          if (!flat && xg < 80e-6 && xg > -80e-6) {
            const pos = thT * kD, j = Math.floor(pos) | 0;
            if (j - 5 < wj0 || j + 6 >= wj0 + WLEN) { wj0 = (j - 32) | 0; scanner.fill(wj0, WLEN, wIn, wOut); }
            const f = (pos - j) * PH, ph = f | 0, g = f - ph, o = ph * DT, ib = (j - 5 - wj0) | 0;
            for (let q = 0; q < DT; q++) {
              let c = C[o + q]; c += g * (C[o + DT + q] - c);
              din += c * wIn[ib + q]; dout += c * wOut[ib + q];
            }
          }
          const vx = (xg - xgP) * fsF, vz = (hc - hcP) * fsF;
          let d1 = flat ? curR - hc : -wallGap(xg, hc, din);
          if (flat) { gNx = 0; gNz = 1; }
          if (d1 > 0) {
            let Nn = d1 < dC ? kH * d1 * Math.sqrt(d1) : nC + kC * (d1 - dC);
            if (dpIn > 0) Nn *= Math.max(0, Math.min(3, 1 + cH * (d1 - dpIn) * fsF));
            const vt = vx * gNz - vz * gNx, vm = Math.sqrt(vg * vg + vt * vt + VE2), Ft = (-mu * Nn * vt) / vm;
            Fr += Nn * gNx + Ft * gNz; Fz += Nn * gNz - Ft * gNx; Dg += (mu * Nn * vg) / vm; nIn = Nn;
          }
          dpIn = d1;
          if (!flat) {
            d1 = -wallGap(-xg, hc, dout);
            if (d1 > 0) {
              let Nn = d1 < dC ? kH * d1 * Math.sqrt(d1) : nC + kC * (d1 - dC);
              if (dpOut > 0) Nn *= Math.max(0, Math.min(3, 1 + cH * (d1 - dpOut) * fsF));
              const nx = -gNx, vt = vx * gNz - vz * nx, vm = Math.sqrt(vg * vg + vt * vt + VE2), Ft = (-mu * Nn * vt) / vm;
              Fr += Nn * nx + Ft * gNz; Fz += Nn * gNz - Ft * nx; Dg += (mu * Nn * vg) / vm; nOut = Nn;
            }
            dpOut = d1;
          }
        } else { dpIn = -1; dpOut = -1; }
        xgP = xg; hcP = hc; dgSum += Dg;

        const Fsx = kc * xi + k1 * (xi - mwx) + c0 * xid, Fsz = kc * ze + k1 * (ze - mwz) + c0 * zed;
        let Fq = 0;
        if (zb < sup) { Fq = kq * (sup - zb) - cq * zbd; if (Fq < 0) Fq = 0; }
        let ta = LE * (-(Fr * cFr + Dg * cFt) * SB + Fsx * CB) - 1e-5 * ald;
        if (Fq > 0) ta -= Ih * 150 * ald; else ta += tqAS;
        if (hOn) ta += Ih * (WH * WH * (hAl - al) - 2 * WH * ald);
        const aldd = ta / Ih, zbdd = (Fsz - vtfS + Fq - CV * zbd) / mEff;
        xid += ((Fr * cLr + Dg * cLt - Fsx) / mt - LE * aldd * CB) * dt + TINY; xi += xid * dt;
        zed += ((Fz - Fsz) / mt - zbdd) * dt + TINY; ze += zed * dt;
        ald += aldd * dt + TINY; al += ald * dt; zbd += zbdd * dt + TINY; zb += zbd * dt;
        mwx += (xi - mwx) * kmw; mwz += (ze - mwz) * kmw;

        const vxr = xid * CAZ - zed * SAZ, vzr = xid * SAZ + zed * CAZ;
        const eL = (vxr + vzr) * IS2 + 1e-30, eR = (vxr - vzr) * IS2 + 1e-30;
        let y = lb0 * eL + l1; l1 = lb1 * eL - la1 * y + l2; l2 = lb2 * eL - la2 * y;
        let u = rb0 * y + r1; r1 = rb1 * y - ra1 * u + r2; r2 = rb2 * y - ra2 * u;
        ringL[rp] = u; ringL[rp + NT] = u;
        y = lb0 * eR + l3; l3 = lb1 * eR - la1 * y + l4; l4 = lb2 * eR - la2 * y;
        u = rb0 * y + r3; r3 = rb1 * y - ra1 * u + r4; r4 = rb2 * y - ra2 * u;
        ringR[rp] = u; ringR[rp + NT] = u;
        rp++; if (rp === NT) rp = 0;
      }

      if (al > ALPHA_REST) { al = ALPHA_REST; if (ald > 0) ald = 0; }
      if (al < ALPHA_MIN) { al = ALPHA_MIN; if (ald < 0) ald = 0; }
      if (zb > Z_TOP) { zb = Z_TOP; if (zbd > 0) zbd = 0; } else if (zb < -4e-3) { zb = -4e-3; if (zbd < 0) zbd = 0; }
      dragTq = (dgSum / OS) * r;

      let aL = 0, aR = 0;
      for (let q = 0; q < NT; q++) { aL += H[q] * ringL[rp + q]; aR += H[q] * ringR[rp + q]; }
      const hm = p.hum ? p.hum * (3e-5 * Math.sin(TAU * 60 * t) + 1.2e-5 * Math.sin(TAU * 180 * t + 1)) : 0;
      const nl = hm + p.preNoise * 3.46 * (rand() - 0.5), nr = 0.8 * hm + p.preNoise * 3.46 * (rand() - 0.5);
      const yl = sb0 * nl + s1; s1 = sb1 * nl - sa1 * yl + s2; s2 = sb2 * nl - sa2 * yl;
      const yr = sb0 * nr + s3; s3 = sb1 * nr - sa1 * yr + s4; s4 = sb2 * nr - sa2 * yr;
      const oL = softClip((aL + yl) * gain), oR = softClip((aR + yr) * gain);
      outL[i] = oL; outR[i] = oR;

      tel.nIn += nIn; tel.nOut += nOut; tel.cnt++;
      if (!flat && hc < curR && (nIn === 0 || nOut === 0)) tel.loss++;
      const pk = Math.abs(oL) > Math.abs(oR) ? Math.abs(oL) : Math.abs(oR);
      if (pk > tel.peak) tel.peak = pk;
      if (i === N - 1) { tel.theta = Th; tel.r = rT; tel.err = cLt; tel.vg = vg; tel.hc = hc; tel.xg = flat ? NaN : xg; }
    }

    if (!(Math.abs(xi) < 5e-3) || !(Math.abs(ze) < 5e-3) || !(Math.abs(zb) < 0.05) || !(al === al) || !(Math.abs(wp) < 60)) {
      xi = xid = ze = zed = mwx = mwz = ald = zbd = 0; zb = Z_UP; zcue = Z_UP; this.cueUp = true;
      if (!(al === al)) al = ALPHA_REST;
      if (!(Math.abs(wp) < 60)) { wp = 0; thp = 0; bs = 0; dragTq = 0; }
      l1 = l2 = l3 = l4 = r1 = r2 = r3 = r4 = 0; ringL.fill(0); ringR.fill(0); hcP = 1;
    }
    fz[0] = l1; fz[1] = l2; fz[2] = l3; fz[3] = l4; fz[4] = r1; fz[5] = r2; fz[6] = r3; fz[7] = r4;
    fz[8] = s1; fz[9] = s2; fz[10] = s3; fz[11] = s4;
    S[0] = thp; S[1] = wp; S[2] = al; S[3] = ald; S[4] = zb; S[5] = zbd; S[6] = xi; S[7] = xid; S[8] = ze; S[9] = zed;
    S[10] = mwx; S[11] = mwz; S[12] = gn; S[13] = xgP; S[14] = hcP; S[15] = dpIn; S[16] = dpOut; S[17] = zs; S[18] = zcue;
    S[19] = rp; S[20] = wj0; S[21] = t; S[22] = drift; S[23] = dragTq; S[24] = bs; S[25] = vtfS;
  }

  telemetry() {
    const t = this.tel, c = Math.max(1, t.cnt), S = this.s;
    const out = {
      thp: S[0], wp: S[1], al: S[2], zb: S[4], ze: S[8], xi: S[6],
      cueUp: this.cueUp, motor: this.motor, hand: this.hOn, auto: this.auto,
      theta: t.theta, r: t.r, err: t.err, vg: t.vg, hc: t.hc, xg: t.xg,
      nIn: t.nIn / c, nOut: t.nOut / c, loss: t.loss / c, peak: t.peak,
    };
    t.nIn = t.nOut = t.loss = t.cnt = t.peak = 0;
    return out;
  }

  grooveSnapshot(rows = 5, cols = 160, span = 400) {
    const rec = this.rec, out = new Float32Array(rows * cols * 2 + 2);
    if (!rec) return out;
    const th = this.tel.theta, s0 = (th * rec.spr) / TAU, rg0 = grooveRadius(rec.rTab, th);
    const half = (rows - 1) / 2;
    for (let g = 0; g < rows; g++) {
      for (let c = 0; c < cols; c++) {
        const ds = ((c / (cols - 1)) * 2 - 1) * span;
        const thg = th + (g - half) * TAU + (ds * TAU) / rec.spr;
        const i = Math.round(s0 + (g - half) * rec.spr + ds), o = (g * cols + c) * 2;
        if (thg < 0 || thg > rec.thetaEnd || i < 0 || i >= rec.n) { out[o] = NaN; out[o + 1] = NaN; continue; }
        const rc = grooveRadius(rec.rTab, thg) - rg0;
        out[o] = rc - rec.W + SQ2 * rec.wallIn[i];
        out[o + 1] = rc + rec.W - SQ2 * rec.wallOut[i];
      }
    }
    out[rows * cols * 2] = this.tel.xg;
    out[rows * cols * 2 + 1] = this.tel.hc;
    return out;
  }
}

function warmupEngine(fs) {
  const recFs = 8000, spr = recFs * 1.8, K = 16 * KNOTS + 1, rTab = new Float64Array(K);
  for (let k = 0; k < K; k++) rTab[k] = 0.146 - Math.min(k / KNOTS, 14.5) * 0.0003;
  const thetaEnd = ((K - 1) * TAU) / KNOTS, n = Math.ceil((thetaEnd * spr) / TAU);
  const wallIn = new Float32Array(n), wallOut = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = 4e-6 * Math.sin(i * 0.07) + 1e-6 * Math.sin(i * 1.3);
    wallIn[i] = v + (i % 977 === 0 ? 8e-6 : 0);
    wallOut[i] = -0.8 * v;
  }
  const rec = { fs: recFs, spr, n, wallIn, wallOut, rTab, thetaEnd, thetaLock: thetaEnd - TAU, W: GROOVE_W, Vfs: 0.3, ecc: [1e-4, 0], warp: [{ k: 1, amp: 2e-4, ph: 0 }] };
  const sim = new TurntableSim(fs), a = new Float32Array(128), b = new Float32Array(128);
  const step = (sec) => { for (let i = 0; i < (sec * fs) / 128; i++) sim.process(a, b, 128); };
  const drop = (r) => { sim.s[2] = armAngleForRadius(r); sim.s[4] = 0.3e-3; sim.s[18] = 0.3e-3; sim.cueUp = false; sim.hOn = false; sim.auto = 0; };
  sim.setRecord(rec); step(0.02);
  sim.setMotor(true); sim.s[1] = sim.wSet; drop(0.1445); step(0.18);
  sim.platterHand(true); for (let i = 0; i < 12; i++) { sim.platterMove(i < 6 ? -0.04 : 0.04); step(0.004); } sim.platterHand(false);
  sim.bump(3); step(0.08);
  const rl = rTab[rTab.length - 1], [sx, sy] = stylusXY(armAngleForRadius(rl));
  drop(rl); sim.s[0] = thetaEnd - 0.5 - Math.atan2(sy, sx); step(0.12);
}

class VinylTurntableProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    try { warmupEngine(sampleRate); } catch {}
    this.sim = new TurntableSim(sampleRate);
    this.sampleCount = 0;
    this.tick = 0;
    this.busyMs = 0;
    this.loadFrames = 0;
    this.load = 0;
    this.recSeq = 0;
    this.scratch = new Float32Array(128);
    this.now = globalThis.performance && performance.now ? () => performance.now() : () => Date.now();
    this.port.onmessage = (ev) => this.handleMessage(ev.data);
    this.port.postMessage({ t: "ready", os: this.sim.OS, fs: sampleRate });
  }
  handleMessage(m) {
    const sim = this.sim;
    switch (m.t) {
      case "record": sim.setRecord(m.rec); this.recSeq = m.seq; break;
      case "set": sim.setParams(m); break;
      case "motor": sim.setMotor(m.on); break;
      case "speed": sim.setSpeed(m.rpm); break;
      case "cue": sim.setCue(m.up); break;
      case "hand": sim.hand(m.on, m.al); break;
      case "cueTo": sim.cueTo(m.al); break;
      case "platter": sim.platterHand(m.on); break;
      case "platterMove": sim.platterMove(m.d); break;
      case "bump": sim.bump(m.s); break;
    }
  }
  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || !out[0]) return true;
    const L = out[0], R = out[1] || this.scratch;
    const t0 = this.now();
    this.sim.process(L, R, L.length);
    this.busyMs += this.now() - t0;
    this.loadFrames += L.length;
    this.sampleCount += L.length;
    if (this.sampleCount >= 768) {
      this.sampleCount = 0;
      const tel = this.sim.telemetry();
      tel.t = "tel";
      tel.recSeq = this.recSeq;
      if (this.loadFrames >= sampleRate / 2) {
        this.load = this.busyMs / 1000 / (this.loadFrames / sampleRate);
        this.busyMs = 0;
        this.loadFrames = 0;
      }
      tel.load = this.load;
      if ((this.tick++ & 1) === 1) tel.view = this.sim.grooveSnapshot();
      this.port.postMessage(tel);
    }
    return true;
  }
}

registerProcessor("vinyl-turntable", VinylTurntableProcessor);
`;

export async function addTurntableWorkletModule(
  ctx: AudioContext,
): Promise<void> {
  const blob = new Blob([WORKLET_PROCESSOR_SOURCE], {
    type: "application/javascript",
  });
  const url = URL.createObjectURL(blob);
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
