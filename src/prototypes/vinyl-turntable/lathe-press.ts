import {
  DEFAULT_PRESSING_CONDITION,
  GROOVE_HALF_WIDTH,
  KNOTS_PER_REV,
  LEADIN_RADIUS,
  LOCK_GROOVE_RADIUS,
  MIN_LAND_WIDTH,
  PROGRAM_INNER_RADIUS,
  PROGRAM_OUTER_RADIUS,
  REV_DURATION_S,
  TAU,
} from "./data";
import {
  createSeededRng,
  grooveAngleForRadius,
  onePoleAlpha,
  RIAA_GAIN_1KHZ,
  RIAA_T1,
  RIAA_T2,
  RIAA_T3,
  sampleGrooveRadius,
} from "./dsp-math";
import type { RawStereoTrack } from "./synth-records";
import type {
  CutRecord,
  ModulationMap,
  PressingCondition,
  ScratchSegment,
  TrackMark,
  WarpHarmonic,
} from "./types";

const SQRT2 = Math.SQRT2;

export interface LatheOptions {
  cutPeak?: number;
  aMax?: number;
  ellipticalHz?: number;
  zMax?: number;
  maxExtra?: number;
}

// Look-ahead high-frequency (>3 kHz) acceleration limiter for realistic cutter-head slew
function limitHighFreqAcceleration(
  signal: Float32Array,
  fs: number,
  accelScale: number,
  aMax: number,
): number {
  const len = signal.length;
  const highBand = new Float32Array(len);
  const gainEnv = new Float32Array(len);
  const alphaSplit = onePoleAlpha(3000, fs);
  const fsSq = fs * fs;

  let low = 0;
  let prev1 = 0;
  let prev2 = 0;
  let triggered = false;

  for (let i = 0; i < len; i++) {
    low += alphaSplit * (signal[i]! - low);
    const high = signal[i]! - low;
    highBand[i] = high;
    const accel = Math.abs(high - 2 * prev1 + prev2) * fsSq * accelScale;
    prev2 = prev1;
    prev1 = high;
    if (accel > aMax) {
      gainEnv[i] = aMax / accel;
      triggered = true;
    } else {
      gainEnv[i] = 1;
    }
  }
  if (!triggered) return 0;

  const kAttack = onePoleAlpha(1 / 0.0008, fs);
  const kRelease = onePoleAlpha(1 / 0.03, fs);

  let smooth = 1;
  for (let i = len - 1; i >= 0; i--) {
    smooth = Math.min(gainEnv[i]!, smooth + (1 - smooth) * kAttack);
    gainEnv[i] = smooth;
  }

  smooth = 1;
  let minGain = 1;
  for (let i = 0; i < len; i++) {
    smooth = Math.min(gainEnv[i]!, smooth + (1 - smooth) * kRelease);
    signal[i] = signal[i]! - highBand[i]! * (1 - smooth);
    if (smooth < minGain) minGain = smooth;
  }
  return -20 * Math.log10(minGain);
}

// Apply RIAA pre-emphasis and integrate wall velocity into normal displacement (metres)
function riaaEmphasizeAndIntegrate(
  signal: Float32Array,
  fs: number,
  scale: number,
): void {
  const len = signal.length;
  const k2 = 2 * fs;
  const b0 = (1 + RIAA_T1 * k2) / (1 + RIAA_T2 * k2);
  const b1 = (1 - RIAA_T1 * k2) / (1 + RIAA_T2 * k2);
  const a1 = (1 - RIAA_T2 * k2) / (1 + RIAA_T2 * k2);
  const leak = Math.exp((-TAU * 5) / fs);
  const kDc = onePoleAlpha(5, fs);
  const quadCoeff = 1 / (24 * fs);

  let prevIn = 0;
  let prevOut = 0;
  let uM2 = 0;
  let uM1 = 0;
  let integral = 0;
  let dcTracker = 0;

  const stepShelf = (v: number) => {
    const out = b0 * v + b1 * prevIn - a1 * prevOut;
    prevIn = v;
    prevOut = out;
    return out;
  };

  let u0 = stepShelf(signal[0] ?? 0);
  for (let i = 0; i < len; i++) {
    const u1 = stepShelf(i + 1 < len ? signal[i + 1]! : 0);
    integral = leak * integral + (-uM2 + 13 * uM1 + 13 * u0 - u1) * quadCoeff;
    dcTracker += kDc * (integral - dcTracker);
    signal[i] = scale * (RIAA_T3 * u0 + integral - dcTracker);
    uM2 = uM1;
    uM1 = u0;
    u0 = u1;
  }
}

// Look-ahead depth control to keep vertical excursions safely seated in the lacquer
function applyDepthControl(
  wallIn: Float32Array,
  wallOut: Float32Array,
  fs: number,
  zMax: number,
): void {
  const len = wallIn.length;
  const excess = new Float32Array(len);
  let any = false;
  for (let i = 0; i < len; i++) {
    const lift = (wallIn[i]! + wallOut[i]!) / SQRT2 - zMax;
    if (lift > 0) {
      excess[i] = lift;
      any = true;
    }
  }
  if (!any) return;

  const win = Math.round(0.12 * fs);
  const deque = new Int32Array(2 * win + 2);
  const peakEnv = new Float32Array(len);
  const cap = deque.length;
  let head = 0;
  let tail = 0;

  for (let i = 0; i < len + win; i++) {
    if (i < len) {
      while (
        head !== tail &&
        excess[deque[(tail + cap - 1) % cap]!]! <= excess[i]!
      ) {
        tail = (tail + cap - 1) % cap;
      }
      deque[tail] = i;
      tail = (tail + 1) % cap;
    }
    while (head !== tail && deque[head]! < i - 2 * win) {
      head = (head + 1) % cap;
    }
    if (i >= win) {
      peakEnv[i - win] = head !== tail ? excess[deque[head]!]! : 0;
    }
  }

  const half = win >> 1;
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? excess : peakEnv;
    const dst = pass ? peakEnv : excess;
    let sum = 0;
    for (let i = -half; i < len + half; i++) {
      if (i + half < len) sum += src[i + half]!;
      if (i - half - 1 >= 0) sum -= src[i - half - 1]!;
      if (i >= 0 && i < len) dst[i] = sum / (2 * half + 1);
    }
  }

  for (let i = 0; i < len; i++) {
    const cutDeeper = (peakEnv[i]! / SQRT2) * 1.02;
    wallIn[i] = wallIn[i]! - cutDeeper;
    wallOut[i] = wallOut[i]! - cutDeeper;
  }
}

export function cutGrooves(
  tracks: readonly RawStereoTrack[],
  fs: number,
  options: LatheOptions = {},
): CutRecord {
  const spr = fs * REV_DURATION_S;
  const cutPeak = options.cutPeak ?? 0.14;
  const aMax = options.aMax ?? 12000;
  const leadIn = Math.round(3 * spr);
  const gap = Math.round(2 * spr);
  const tail = Math.round(1 * spr);

  // Theoretical max revolutions that can ever fit between outer and inner program radii
  const maxPhysicalRevs = Math.ceil(
    (PROGRAM_OUTER_RADIUS - PROGRAM_INNER_RADIUS) /
      (2 * GROOVE_HALF_WIDTH + MIN_LAND_WIDTH),
  );
  const maxProgSamples = Math.floor((maxPhysicalRevs + 4) * spr);

  let progSamples = leadIn + tail;
  let preTruncated = false;
  const clampedTracks: { L: Float32Array; R: Float32Array; title: string }[] =
    [];
  for (let idx = 0; idx < tracks.length; idx++) {
    const track = tracks[idx]!;
    const gapBefore = idx > 0 ? gap : 0;
    const remaining = maxProgSamples - (progSamples + gapBefore);
    if (remaining <= 0) {
      preTruncated = true;
      break;
    }
    const right = track.R ?? track.L;
    const len = Math.min(track.L.length, right.length, remaining);
    if (len < track.L.length) preTruncated = true;
    clampedTracks.push({
      L: len < track.L.length ? track.L.subarray(0, len) : track.L,
      R: len < right.length ? right.subarray(0, len) : right,
      title: track.title,
    });
    progSamples += gapBefore + len;
  }

  const alloc = progSamples + Math.ceil(19 * spr);
  const innerBuf = new Float32Array(alloc);
  const outerBuf = new Float32Array(alloc);
  const rawMarks: { title: string; i0: number; i1: number }[] = [];

  let cursor = leadIn;
  let peak = 1e-3;
  for (const track of clampedTracks) {
    innerBuf.set(track.L, cursor);
    outerBuf.set(track.R, cursor);
    for (let i = 0; i < track.L.length; i++) {
      peak = Math.max(peak, Math.abs(track.L[i]!), Math.abs(track.R[i]!));
    }
    rawMarks.push({
      title: track.title,
      i0: cursor,
      i1: cursor + track.L.length,
    });
    cursor += track.L.length + gap;
  }

  const Vfs = cutPeak / peak;
  const scale = Vfs / RIAA_GAIN_1KHZ;
  const xa = innerBuf.subarray(0, progSamples);
  const xb = outerBuf.subarray(0, progSamples);

  // Subsonic high-pass (7 Hz) + elliptical bass mono filter (150 Hz)
  const kSub = onePoleAlpha(7, fs);
  const kEllip = onePoleAlpha(options.ellipticalHz ?? 150, fs);
  let lpA = 0;
  let lpB = 0;
  let lpSide = 0;
  for (let i = 0; i < progSamples; i++) {
    lpA += kSub * (xa[i]! - lpA);
    lpB += kSub * (xb[i]! - lpB);
    const l = xa[i]! - lpA;
    const r = xb[i]! - lpB;
    const mid = 0.5 * (l + r);
    let side = 0.5 * (l - r);
    lpSide += kEllip * (side - lpSide);
    side -= lpSide;
    xa[i] = mid + side;
    xb[i] = mid - side;
  }

  const accelScale = scale * (RIAA_T1 / RIAA_T2) * RIAA_T3;
  const deEssDb = Math.max(
    limitHighFreqAcceleration(xa, fs, accelScale, aMax),
    limitHighFreqAcceleration(xb, fs, accelScale, aMax),
  );

  riaaEmphasizeAndIntegrate(xa, fs, scale);
  riaaEmphasizeAndIntegrate(xb, fs, scale);
  for (let i = 0; i < progSamples; i++) {
    xb[i] = -xb[i]!;
  }
  applyDepthControl(xa, xb, fs, options.zMax ?? 9e-6);

  // Variable-pitch spiral packing
  const revsProg = Math.ceil(progSamples / spr);
  const excIn = new Float64Array(revsProg + 2);
  const excOut = new Float64Array(revsProg + 2);
  for (let i = 0; i < progSamples; i++) {
    const rev = (i / spr) | 0;
    const dIn = -xa[i]! * SQRT2;
    const dOut = -xb[i]! * SQRT2;
    if (dIn > excIn[rev]!) excIn[rev] = dIn;
    if (dOut > excOut[rev]!) excOut[rev] = dOut;
  }

  const pitch = new Float64Array(revsProg);
  const gapRevs = new Uint8Array(revsProg);
  for (let m = 0; m + 1 < rawMarks.length; m++) {
    const revIdx = Math.floor((rawMarks[m]!.i1 + gap * 0.25) / spr);
    if (revIdx >= 0 && revIdx < revsProg) gapRevs[revIdx] = 1;
  }

  let totalRadialNeed = 0;
  for (let rev = 0; rev < revsProg; rev++) {
    pitch[rev] =
      2 * GROOVE_HALF_WIDTH +
      MIN_LAND_WIDTH +
      Math.max(excIn[rev]!, excIn[rev + 1]!) +
      Math.max(excOut[rev]!, excOut[rev + 1]!);
    if (rev < 2) {
      pitch[rev] = (LEADIN_RADIUS - PROGRAM_OUTER_RADIUS) / 2;
    } else {
      if (gapRevs[rev]) pitch[rev] = pitch[rev]! + 0.6e-3;
      totalRadialNeed += pitch[rev]!;
    }
  }

  const availableRadius = PROGRAM_OUTER_RADIUS - PROGRAM_INNER_RADIUS;
  const maxExtra = options.maxExtra ?? 160e-6;
  const extraPerRev = Math.max(
    0,
    Math.min(
      maxExtra,
      (availableRadius - totalRadialNeed) / Math.max(1, revsProg - 2),
    ),
  );

  let revsUsed = revsProg;
  let accumRadius = 0;
  let truncated = false;
  for (let rev = 2; rev < revsProg; rev++) {
    pitch[rev] = pitch[rev]! + extraPerRev;
    accumRadius += pitch[rev]!;
    if (accumRadius > availableRadius) {
      revsUsed = rev;
      truncated = true;
      break;
    }
  }
  if (truncated) {
    progSamples = Math.floor(revsUsed * spr);
  }

  let usedRadialSum = 0;
  for (let rev = 0; rev < revsUsed; rev++) usedRadialSum += pitch[rev]!;
  const rEndProg = LEADIN_RADIUS - usedRadialSum;
  const leadOutRevs = Math.max(
    2,
    Math.ceil((rEndProg - LOCK_GROOVE_RADIUS) / 6.4e-3),
  );
  const progKnots = Math.ceil((progSamples / spr) * KNOTS_PER_REV);
  const leadOutKnots = leadOutRevs * KNOTS_PER_REV;
  const lockKnots = Math.round(1.5 * KNOTS_PER_REV);
  const totalKnots = progKnots + leadOutKnots + lockKnots + 1;

  const knotPitch = new Float64Array(totalKnots);
  const scratchPitch = new Float64Array(totalKnots);
  const rTab = new Float64Array(totalKnots);

  let leadOutPitch = (rEndProg - LOCK_GROOVE_RADIUS) / leadOutRevs;
  for (let iter = 0; iter < 3; iter++) {
    for (let k = 0; k < totalKnots; k++) {
      knotPitch[k] =
        k < progKnots
          ? pitch[Math.min(revsUsed - 1, (k / KNOTS_PER_REV) | 0)]!
          : k < progKnots + leadOutKnots
            ? leadOutPitch
            : 0;
    }
    const radiusWin = 8;
    for (let pass = 0; pass < 2; pass++) {
      const src = pass ? scratchPitch : knotPitch;
      const dst = pass ? knotPitch : scratchPitch;
      for (let k = 0; k < totalKnots; k++) {
        let sum = 0;
        for (let j = -radiusWin; j <= radiusWin; j++) {
          const q = k + j;
          sum += q < 0 ? src[0]! : q >= totalKnots ? 0 : src[q]!;
        }
        dst[k] = sum / (2 * radiusWin + 1);
      }
    }
    let r = LEADIN_RADIUS;
    for (let k = 0; k < totalKnots; k++) {
      rTab[k] = r;
      r -= knotPitch[k]! / KNOTS_PER_REV;
    }
    leadOutPitch += (rTab[totalKnots - 1]! - LOCK_GROOVE_RADIUS) / leadOutRevs;
  }

  const thetaEnd = ((totalKnots - 1) * TAU) / KNOTS_PER_REV;
  const finalSamples = Math.min(alloc, Math.ceil((thetaEnd * spr) / TAU));
  if (truncated) {
    innerBuf.fill(0, progSamples, finalSamples);
    outerBuf.fill(0, progSamples, finalSamples);
  }

  const trackMarks: TrackMark[] = rawMarks
    .filter((m) => m.i0 < progSamples)
    .map((m) => ({
      title: m.title,
      theta0: (m.i0 * TAU) / spr,
      theta1: (Math.min(m.i1, progSamples) * TAU) / spr,
    }));

  return {
    fs,
    spr,
    n: finalSamples,
    wallIn: innerBuf.subarray(0, finalSamples),
    wallOut: outerBuf.subarray(0, finalSamples),
    rTab,
    thetaEnd,
    thetaLock: thetaEnd - TAU,
    W: GROOVE_HALF_WIDTH,
    Vfs,
    deEssDb,
    truncated: truncated || preTruncated,
    tracks: trackMarks,
    ecc: [0, 0],
    warp: [],
    scratches: [],
    condition: { ...DEFAULT_PRESSING_CONDITION },
  };
}

const ROUGH_WHITE_M = 0.7e-9;
const ROUGH_RED_M = 1.3e-9;
const ECHO_COEFF = 0.006;

export function pressRecord(
  rec: CutRecord,
  cond: Partial<PressingCondition> = DEFAULT_PRESSING_CONDITION,
  seed = 7,
): CutRecord {
  const merged: PressingCondition = { ...DEFAULT_PRESSING_CONDITION, ...cond };
  const { wallIn, wallOut, n, spr, rTab, thetaEnd } = rec;
  const rand = createSeededRng(seed);
  const revSamples = Math.round(spr);
  const metersPerSample = (i: number) =>
    (TAU * sampleGrooveRadius(rTab, (i * TAU) / spr)) / spr;

  // 1. Groove pre/post-echo from neighbouring groove wall deformation
  const echoGain = ECHO_COEFF * merged.echo;
  if (echoGain > 0) {
    const kEcho = onePoleAlpha(2500, rec.fs);
    let lpA = 0;
    let lpB = 0;
    for (let i = 0; i + revSamples < n; i++) {
      lpA += kEcho * (wallOut[i + revSamples]! - lpA);
      wallIn[i] = wallIn[i]! - echoGain * lpA;
      lpB += kEcho * (wallIn[i]! - lpB);
      wallOut[i + revSamples] =
        wallOut[i + revSamples]! - 0.35 * echoGain * lpB;
    }
  }

  // 2. Independent microscopic vinyl grain (white) + pressing waviness (red)
  if (merged.noise > 0) {
    let s = Math.imul(seed, 2654435761) >>> 0 || 1;
    const normTri = Math.sqrt(6) / 65536;
    const leak = Math.exp((-TAU * 12) / rec.fs);
    const whiteAmp = ROUGH_WHITE_M * merged.noise * normTri;
    const redAmp = ROUGH_RED_M * merged.noise * normTri;
    let redA = 0;
    let redB = 0;
    for (let i = 0; i < n; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      redA = redA * leak + redAmp * ((s & 65535) + (s >>> 16) - 65535);
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      redB = redB * leak + redAmp * ((s & 65535) + (s >>> 16) - 65535);
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      wallIn[i] =
        wallIn[i]! + redA + whiteAmp * ((s & 65535) + (s >>> 16) - 65535);
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      wallOut[i] =
        wallOut[i]! + redB + whiteAmp * ((s & 65535) + (s >>> 16) - 65535);
    }
  }

  // 3. Dust particles sitting on one or both walls
  const addDustBump = (
    arr: Float32Array,
    center: number,
    height: number,
    halfSpan: number,
  ) => {
    for (let j = -halfSpan; j <= halfSpan; j++) {
      const idx = center + j;
      if (idx >= 0 && idx < n) {
        arr[idx] =
          arr[idx]! + height * 0.5 * (1 + Math.cos((Math.PI * j) / halfSpan));
      }
    }
  };
  const dustCount = Math.round((merged.dust * 6 * n) / spr);
  for (let d = 0; d < dustCount; d++) {
    const idx = (rand() * n) | 0;
    const size = Math.min(40e-6, 5e-6 * Math.exp(0.7 * rand.gauss()));
    const halfSpan = Math.max(2, Math.round(size / metersPerSample(idx)));
    const height = size * (0.2 + 0.3 * rand());
    const which = rand();
    if (which < 0.4) addDustBump(wallIn, idx, height, halfSpan);
    else if (which < 0.8) addDustBump(wallOut, idx, height, halfSpan);
    else {
      addDustBump(wallIn, idx, height, halfSpan);
      addDustBump(wallOut, idx, height, halfSpan);
    }
  }

  // 4. Radial scratches gouging across groove turns with raised lips
  const scratchCount = Math.round(merged.scratches * 12);
  const scratches: ScratchSegment[] = [];
  for (let sIdx = 0; sIdx < scratchCount; sIdx++) {
    const r0 = 0.062 + rand() * 0.07;
    const len = 0.003 + rand() * 0.022;
    const phi0 = rand() * TAU;
    const slant = (rand() - 0.5) * 0.3;
    const depth = (1.5 + 4.5 * rand()) * 1e-6;
    const sigma = (15 + 25 * rand()) * 1e-6;
    scratches.push({ r0, r1: r0 + len, phi0, phi1: phi0 + slant });

    let prevTurn: number | null = null;
    let prevR = r0;
    for (let rr = r0; rr <= r0 + len; rr += 20e-6) {
      const phi = phi0 + (slant * (rr - r0)) / len;
      const turn = (grooveAngleForRadius(rTab, rr) - phi) / TAU;
      if (prevTurn !== null && Math.floor(turn) !== Math.floor(prevTurn)) {
        const crossing = Math.max(Math.floor(turn), Math.floor(prevTurn));
        const frac = (crossing - prevTurn) / (turn - prevTurn);
        const rCross = prevR + frac * (rr - prevR);
        const theta = TAU * crossing + phi0 + (slant * (rCross - r0)) / len;
        const center = Math.round((theta * spr) / TAU);
        if (theta > 0 && theta < thetaEnd) {
          const ds = metersPerSample(center);
          const halfSpan = Math.ceil((4 * sigma) / ds);
          for (let j = -halfSpan; j <= halfSpan; j++) {
            const idx = center + j;
            if (idx < 0 || idx >= n) continue;
            const x = j * ds;
            const lip = (Math.abs(x) - 2.2 * sigma) / (0.6 * sigma);
            const profile =
              depth *
              (-Math.exp((-x * x) / (2 * sigma * sigma)) +
                0.6 * Math.exp(-0.5 * lip * lip));
            wallIn[idx] = wallIn[idx]! + profile;
            wallOut[idx] = wallOut[idx]! + profile;
          }
        }
      }
      prevTurn = turn;
      prevR = rr;
    }
  }

  // 5. Spindle hole eccentricity + 3-harmonic rim warp
  const eccMag = merged.offCenter * 1e-3;
  const eccAngle = rand() * TAU;
  rec.ecc = [eccMag * Math.cos(eccAngle), eccMag * Math.sin(eccAngle)];
  const warpAmp = merged.warp * 1e-3;
  const warp: WarpHarmonic[] =
    warpAmp > 0
      ? [
          { k: 1, amp: warpAmp * 0.7, ph: rand() * TAU },
          { k: 2, amp: warpAmp * 0.35, ph: rand() * TAU },
          { k: 3, amp: warpAmp * 0.12, ph: rand() * TAU },
        ]
      : [];
  rec.warp = warp;
  rec.scratches = scratches;
  rec.condition = merged;
  return rec;
}

// Per-revolution x angle RMS lateral slope map used by the WebGL2 groove shader
export function buildModulationMap(rec: CutRecord, cols = 512): ModulationMap {
  const { wallIn, wallOut, n, spr, rTab, thetaEnd } = rec;
  const rows = Math.ceil(thetaEnd / TAU) + 1;
  const accum = new Float32Array(rows * cols);
  const data = new Uint8Array(rows * cols);
  const samplesPerCol = spr / cols;

  for (let i = 0; i + 1 < n; i++) {
    const diff = wallIn[i + 1]! - wallIn[i]! - (wallOut[i + 1]! - wallOut[i]!);
    const rev = (i / spr) | 0;
    const col = ((i - rev * spr) / samplesPerCol) | 0;
    const idx = rev * cols + col;
    if (idx >= 0 && idx < accum.length) {
      accum[idx] = accum[idx]! + diff * diff;
    }
  }

  for (let row = 0; row < rows; row++) {
    const ds = (TAU * sampleGrooveRadius(rTab, (row + 0.5) * TAU)) / spr;
    for (let col = 0; col < cols; col++) {
      const slope = Math.sqrt(accum[row * cols + col]! / samplesPerCol) / ds;
      data[row * cols + col] = Math.min(
        255,
        Math.round(255 * Math.sqrt(slope / 0.6)),
      );
    }
  }
  return { data, cols, rows };
}

// Fast visual preview record for frame-0 rendering while the full 48 kHz cut completes
export function buildInitialDiscPreview(
  titles: readonly string[],
  cond: PressingCondition = DEFAULT_PRESSING_CONDITION,
): { rec: CutRecord; vis: ModulationMap } {
  const totalRevs = 64;
  const totalKnots = totalRevs * KNOTS_PER_REV + 1;
  const rTab = new Float64Array(totalKnots);
  const rand = createSeededRng(101);
  for (let k = 0; k < totalKnots; k++) {
    const t = k / (totalKnots - 1);
    rTab[k] = LEADIN_RADIUS - t * (LEADIN_RADIUS - LOCK_GROOVE_RADIUS);
  }
  const cols = 256;
  const rows = totalRevs + 1;
  const data = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const isGap = r === 22 || r === 36 || r < 2 || r > 56;
    const base = isGap ? 6 : 75 + 95 * Math.abs(Math.sin(r * 0.42 + 0.7));
    for (let c = 0; c < cols; c++) {
      const mod =
        base * (0.72 + 0.28 * Math.sin((c / cols) * TAU * 3 + r * 0.6));
      data[r * cols + c] = Math.min(255, Math.round(mod + rand() * 18));
    }
  }
  const thetaEnd = totalRevs * TAU;
  const rec: CutRecord = {
    fs: 48000,
    spr: 48000 * REV_DURATION_S,
    n: 0,
    wallIn: new Float32Array(0),
    wallOut: new Float32Array(0),
    rTab,
    thetaEnd,
    thetaLock: thetaEnd - TAU,
    W: GROOVE_HALF_WIDTH,
    Vfs: 1,
    deEssDb: 0,
    truncated: false,
    tracks: titles.map((title, idx) => ({
      title,
      theta0: (2 + idx * 18) * TAU,
      theta1: (19 + idx * 18) * TAU,
    })),
    ecc: [0, 0],
    warp: [{ k: 1, amp: cond.warp * 0.7e-3, ph: 1.1 }],
    scratches: [
      { r0: 0.088, r1: 0.104, phi0: 1.4, phi1: 1.48 },
      { r0: 0.118, r1: 0.132, phi0: 4.1, phi1: 4.02 },
    ],
    condition: { ...cond },
  };
  return { rec, vis: { data, cols, rows } };
}
