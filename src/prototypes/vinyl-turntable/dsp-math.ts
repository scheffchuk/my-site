import {
  KNOTS_PER_REV,
  PIVOT_AZIMUTH,
  PIVOT_TO_SPINDLE,
  PIVOT_X,
  PIVOT_Y,
  TAU,
  TONEARM_LENGTH,
} from "./data";

// RIAA equalization time constants (seconds)
export const RIAA_T1 = 3180e-6;
export const RIAA_T2 = 318e-6;
export const RIAA_T3 = 75e-6;

function riaaRecordMagnitude(freqHz: number): number {
  const w = TAU * freqHz;
  return (
    (Math.hypot(1, w * RIAA_T1) * Math.hypot(1, w * RIAA_T3)) /
    Math.hypot(1, w * RIAA_T2)
  );
}

export const RIAA_GAIN_1KHZ = riaaRecordMagnitude(1000);

export function onePoleAlpha(cutoffHz: number, sampleRate: number): number {
  return 1 - Math.exp((-TAU * cutoffHz) / sampleRate);
}

export interface SeededRng {
  (): number;
  gauss(): number;
}

export function createSeededRng(seed: number): SeededRng {
  let state = seed >>> 0;
  const uniform = (() => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  }) as SeededRng;

  uniform.gauss = () => {
    const u1 = Math.max(1e-12, 1 - uniform());
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(TAU * uniform());
  };

  return uniform;
}

// Tonearm swing angle (radians, world frame) placing stylus at spindle radius r
export function armAngleForRadius(radiusM: number): number {
  const cosAngle =
    (PIVOT_TO_SPINDLE * PIVOT_TO_SPINDLE +
      TONEARM_LENGTH * TONEARM_LENGTH -
      radiusM * radiusM) /
    (2 * PIVOT_TO_SPINDLE * TONEARM_LENGTH);
  return (
    PIVOT_AZIMUTH + Math.PI + Math.acos(Math.max(-1, Math.min(1, cosAngle)))
  );
}

export function stylusWorldXY(armAngle: number): [number, number] {
  return [
    PIVOT_X + TONEARM_LENGTH * Math.cos(armAngle),
    PIVOT_Y + TONEARM_LENGTH * Math.sin(armAngle),
  ];
}

export const ARM_REST_ANGLE = armAngleForRadius(0.172);

// Catmull-Rom interpolation on the monotonic spiral radius table
export function sampleGrooveRadius(rTab: Float64Array, theta: number): number {
  const idxFloat = theta * (KNOTS_PER_REV / TAU);
  const len = rTab.length;
  if (idxFloat <= 0) return rTab[0]!;
  if (idxFloat >= len - 1) return rTab[len - 1]!;
  const i = Math.floor(idxFloat);
  const f = idxFloat - i;
  const p1 = rTab[i]!;
  const p2 = rTab[i + 1]!;
  const p0 = i > 0 ? rTab[i - 1]! : 2 * p1 - p2;
  const p3 = i + 2 < len ? rTab[i + 2]! : 2 * p2 - p1;
  return (
    p1 +
    0.5 *
      f *
      (p2 -
        p0 +
        f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)))
  );
}

// Inverse lookup: unwrapped groove angle for a given radius
export function grooveAngleForRadius(
  rTab: Float64Array,
  radiusM: number,
): number {
  let lo = 0;
  let hi = rTab.length - 1;
  if (radiusM >= rTab[0]!) return 0;
  if (radiusM <= rTab[hi]!) return (hi * TAU) / KNOTS_PER_REV;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (rTab[mid]! > radiusM) lo = mid;
    else hi = mid;
  }
  const span = rTab[lo]! - rTab[hi]!;
  const frac = span > 0 ? (rTab[lo]! - radiusM) / span : 0;
  return ((lo + frac) * TAU) / KNOTS_PER_REV;
}
