import type {
  AgeMetrics,
  NobodyDisplayMode,
  NobodyKnobs,
  NobodyToolId,
} from "./types";

export const KEY_AGES = [8, 24, 58, 90] as const;
export const MIN_AGE = 8;
export const MAX_AGE = 90;
const DEFAULT_AGE = 58;

export const MIN_TEMP_C = -15;
export const MAX_TEMP_C = 45;
export const ROOM_TEMP_C = 21;

export const CAMERA_DEFAULTS = {
  yaw: 0.19,
  pitch: 0.025,
  distance: 1.24,
  minDistance: 0.42,
  maxDistance: 1.85,
  targetX: 0,
  targetY: -0.024,
  targetZ: 0.024,
  fovDeg: 17.5,
} as const;

export const STUDIO_FLUX_DEFAULT = 60_000;

export const DEFAULT_NOBODY_KNOBS: NobodyKnobs = {
  age: DEFAULT_AGE,
  temperature: ROOM_TEMP_C,
  tool: "hand",
  displayMode: "portrait",
  melanin: 1.0,
  bloodFlush: 1.0,
  sssStrength: 1.0,
  poreDetail: 1.0,
  wetness: 0.0,
  keyIntensity: 1.05,
  fillIntensity: 0.22,
  rimIntensity: 0.28,
  exposure: 1.16,
  gazeTracking: true,
  softTissueStiffness: 1.0,
};

const TOOL_IDS: readonly NobodyToolId[] = [
  "hand",
  "flashlight",
  "water",
  "dryer",
];

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function c1Ramp(u: number, corner = 0.16): number {
  const clamped = clamp(u, 0, 1);
  const t = clamped < 0.5 ? clamped : 1 - clamped;
  const y =
    (t < corner ? (t * t) / (2 * corner) : t - corner * 0.5) / (1 - corner);
  return clamped < 0.5 ? y : 1 - y;
}

const SEGMENT_SKEW = [0.12, 0.0, 0.26] as const;

function computeAgeWeights(age: number): [number, number, number, number] {
  const clamped = clamp(age, MIN_AGE, MAX_AGE);
  const weights: [number, number, number, number] = [0, 0, 0, 0];
  if (clamped === DEFAULT_AGE) {
    weights[2] = 1;
    return weights;
  }
  let seg = 0;
  while (seg < 2 && clamped > KEY_AGES[seg + 1]) {
    seg += 1;
  }
  const u = (clamped - KEY_AGES[seg]) / (KEY_AGES[seg + 1] - KEY_AGES[seg]);
  const t = c1Ramp(u + SEGMENT_SKEW[seg] * u * (1 - u));
  weights[seg] = 1 - t;
  weights[seg + 1] = t;
  return weights;
}

function mix4(
  w: readonly [number, number, number, number],
  values: readonly [number, number, number, number],
): number {
  return (
    w[0] * values[0] + w[1] * values[1] + w[2] * values[2] + w[3] * values[3]
  );
}

export function computeAgeMetrics(age: number): AgeMetrics {
  const weights = computeAgeWeights(age);
  const youngBlend = weights[0] + weights[1] * 0.38;
  const oldBlend = weights[3];
  return {
    weights,
    youngBlend,
    oldBlend,
    wrinkleDepth: mix4(weights, [0.0, 0.14, 1.0, 1.68]),
    sag: mix4(weights, [0.0, 0.08, 1.0, 2.1]),
    headScale: mix4(weights, [0.91, 0.99, 1.0, 0.995]),
    shoulderScale: mix4(weights, [0.76, 0.96, 1.0, 0.98]),
    interpupillaryM: mix4(weights, [0.0582, 0.0636, 0.0638, 0.0638]),
    eyelidDroopM: mix4(weights, [-0.0014, -0.0002, 0.0, 0.0011]),
    hairSilvering: mix4(weights, [0.0, 0.02, 0.44, 0.92]),
    hairlineRecede: mix4(weights, [0.0, 0.14, 0.56, 0.96]),
    stubbleDensity: mix4(weights, [0.0, 0.24, 0.68, 0.42]),
    freckleStrength: mix4(weights, [0.78, 0.22, 0.08, 0.0]),
    ageSpotStrength: mix4(weights, [0.0, 0.0, 0.28, 0.85]),
    reboundScale: mix4(weights, [0.65, 0.85, 1.0, 3.6]),
  };
}

export function computePupilRadiusMm(flux: number, age: number): number {
  const p = (Math.max(100, flux) / 846) ** 0.41;
  const d0 = 7.75 - 5.75 * (p / (p + 2));
  const diameter =
    d0 +
    (age - 28.58) * (0.02132 - 0.009562 * d0) +
    0.0025 * Math.max(0, age - 58) -
    0.0068 * Math.min(40, Math.max(0, 58 - age));
  return clamp(diameter * 0.5, 0.95, 3.6);
}

export function parseToolId(value: string): NobodyToolId {
  if (
    value === "hand" ||
    value === "flashlight" ||
    value === "water" ||
    value === "dryer"
  ) {
    return value;
  }
  return DEFAULT_NOBODY_KNOBS.tool;
}

export function parseDisplayMode(value: string): NobodyDisplayMode {
  if (
    value === "portrait" ||
    value === "clay" ||
    value === "albedo" ||
    value === "wireframe"
  ) {
    return value;
  }
  return DEFAULT_NOBODY_KNOBS.displayMode;
}

export function displayModeIndex(mode: NobodyDisplayMode): number {
  if (mode === "clay") return 1;
  if (mode === "albedo") return 2;
  if (mode === "wireframe") return 3;
  return 0;
}

export function createRandomNobodyKnobs(): NobodyKnobs {
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(Math.random() * items.length)] ?? items[0];
  const ageChoices = [8, 16, 24, 38, 58, 74, 90] as const;
  const tempChoices = [-12, -4, 4, 21, 34, 42] as const;
  return {
    ...DEFAULT_NOBODY_KNOBS,
    age: pick(ageChoices),
    temperature: pick(tempChoices),
    tool: pick(TOOL_IDS),
    displayMode: "portrait",
    melanin: Number((0.72 + Math.random() * 0.72).toFixed(2)),
    bloodFlush: Number((0.75 + Math.random() * 0.65).toFixed(2)),
    sssStrength: Number((0.7 + Math.random() * 0.7).toFixed(2)),
    poreDetail: Number((0.6 + Math.random() * 0.9).toFixed(2)),
    wetness: Number(
      (Math.random() < 0.35 ? 0.35 + Math.random() * 0.5 : 0).toFixed(2),
    ),
    keyIntensity: Number((0.8 + Math.random() * 0.6).toFixed(2)),
    fillIntensity: Number((0.12 + Math.random() * 0.28).toFixed(2)),
    rimIntensity: Number((0.18 + Math.random() * 0.45).toFixed(2)),
    exposure: Number((1.0 + Math.random() * 0.28).toFixed(2)),
  };
}
