import type {
  AgeMetrics,
  NobodyDisplayMode,
  NobodyKnobs,
  NobodyQualityMode,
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
  yaw: -0.115,
  pitch: 0.055,
  distance: 1.44,
  minDistance: 0.3,
  maxDistance: 2.15,
  targetX: -0.004,
  targetY: -0.008,
  targetZ: 0.03,
  fovDeg: 14.06,
} as const;

export const STUDIO_FLUX_DEFAULT = 60_000;

export const DEFAULT_NOBODY_KNOBS: NobodyKnobs = {
  age: DEFAULT_AGE,
  temperature: ROOM_TEMP_C,
  tool: "hand",
  qualityMode: "auto",
  audioEnabled: false,
  displayMode: "portrait",
  melanin: 1.0,
  bloodFlush: 1.0,
  sssStrength: 1.0,
  poreDetail: 1.0,
  wetness: 0.0,
  keyIntensity: 1.0,
  fillIntensity: 0.13,
  rimIntensity: 0.14,
  exposure: 1.85,
  gazeTracking: true,
  softTissueStiffness: 1.0,
};

export const NOBODY_DIALKIT_SCHEMA = {
  age: [DEFAULT_NOBODY_KNOBS.age, MIN_AGE, MAX_AGE, 1] as [
    number,
    number,
    number,
    number,
  ],
  temperature: [
    DEFAULT_NOBODY_KNOBS.temperature,
    MIN_TEMP_C,
    MAX_TEMP_C,
    1,
  ] as [number, number, number, number],
  tool: {
    type: "select" as const,
    options: [
      { value: "hand", label: "Hand (Pull cheek)" },
      { value: "flashlight", label: "Flashlight (1)" },
      { value: "water", label: "Splash water (2)" },
      { value: "dryer", label: "Hair dryer (3)" },
    ],
    default: DEFAULT_NOBODY_KNOBS.tool,
  },
  qualityMode: {
    type: "select" as const,
    options: [
      { value: "auto", label: "Auto (GPU detect)" },
      { value: "full", label: "Full (Water + 1024 UV)" },
      { value: "light", label: "Light (512 UV, no water)" },
    ],
    default: DEFAULT_NOBODY_KNOBS.qualityMode,
  },
  audioEnabled: DEFAULT_NOBODY_KNOBS.audioEnabled,
  randomize: { type: "action" as const, label: "Randomize" },
  reset: { type: "action" as const, label: "Reset" },
};

const TOOL_IDS: readonly NobodyToolId[] = [
  "hand",
  "flashlight",
  "water",
  "dryer",
];

const SHIRT_SCALE_ANCHORS = [
  [0.73, 0.8, 0.77],
  [0.95, 0.95, 0.95],
  [1, 1, 1],
  [1, 1, 1],
] as const;

const SHIRT_OFFSET_ANCHORS = [
  [0, 0.013, -0.005],
  [0, 0.007, -0.002],
  [0, 0, 0],
  [0, 0.016, 0],
] as const;

const DISPLAY_TO_INTERNAL = [
  [8, 8, 1],
  [18, 16.3, 1],
  [24, 24, 1.25],
  [42, 40.5, 0.95],
  [58, 58, 1],
] as const;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mapInternalAge(displayAge: number): number {
  const y = clamp(displayAge, MIN_AGE, MAX_AGE);
  if (y <= MIN_AGE || y >= DEFAULT_AGE) return y;
  let i = 0;
  while (
    i < DISPLAY_TO_INTERNAL.length - 2 &&
    y > DISPLAY_TO_INTERNAL[i + 1][0]
  ) {
    i += 1;
  }
  const [a, p, m] = DISPLAY_TO_INTERNAL[i];
  const [b, q, n] = DISPLAY_TO_INTERNAL[i + 1];
  const h = b - a;
  const t = (y - a) / h;
  const r = 1 - t;
  return (
    r * r * (p * (1 + 2 * t) + h * t * m) +
    t * t * (q * (3 - 2 * t) - h * r * n)
  );
}

function c1Ramp(u: number, corner = 0.16): number {
  const clamped = clamp(u, 0, 1);
  const t = clamped < 0.5 ? clamped : 1 - clamped;
  const y =
    (t < corner ? (t * t) / (2 * corner) : t - corner * 0.5) / (1 - corner);
  return clamped < 0.5 ? y : 1 - y;
}

const SEGMENT_SKEW = [0.12, 0.0, 0.28] as const;

function computeAgeWeights(
  displayAge: number,
): [number, number, number, number] {
  const y = mapInternalAge(displayAge);
  const weights: [number, number, number, number] = [0, 0, 0, 0];
  if (y === DEFAULT_AGE) {
    weights[2] = 1;
    return weights;
  }
  let seg = 0;
  while (seg < 2 && y > KEY_AGES[seg + 1]) {
    seg += 1;
  }
  const u = (y - KEY_AGES[seg]) / (KEY_AGES[seg + 1] - KEY_AGES[seg]);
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

export function computeAgeMetrics(displayAge: number): AgeMetrics {
  const internalAge = mapInternalAge(displayAge);
  const weights = computeAgeWeights(displayAge);
  const shirtScale: [number, number, number] = [
    mix4(weights, [
      SHIRT_SCALE_ANCHORS[0][0],
      SHIRT_SCALE_ANCHORS[1][0],
      SHIRT_SCALE_ANCHORS[2][0],
      SHIRT_SCALE_ANCHORS[3][0],
    ]),
    mix4(weights, [
      SHIRT_SCALE_ANCHORS[0][1],
      SHIRT_SCALE_ANCHORS[1][1],
      SHIRT_SCALE_ANCHORS[2][1],
      SHIRT_SCALE_ANCHORS[3][1],
    ]),
    mix4(weights, [
      SHIRT_SCALE_ANCHORS[0][2],
      SHIRT_SCALE_ANCHORS[1][2],
      SHIRT_SCALE_ANCHORS[2][2],
      SHIRT_SCALE_ANCHORS[3][2],
    ]),
  ];
  const shirtOffset: [number, number, number] = [
    mix4(weights, [
      SHIRT_OFFSET_ANCHORS[0][0],
      SHIRT_OFFSET_ANCHORS[1][0],
      SHIRT_OFFSET_ANCHORS[2][0],
      SHIRT_OFFSET_ANCHORS[3][0],
    ]),
    mix4(weights, [
      SHIRT_OFFSET_ANCHORS[0][1],
      SHIRT_OFFSET_ANCHORS[1][1],
      SHIRT_OFFSET_ANCHORS[2][1],
      SHIRT_OFFSET_ANCHORS[3][1],
    ]),
    mix4(weights, [
      SHIRT_OFFSET_ANCHORS[0][2],
      SHIRT_OFFSET_ANCHORS[1][2],
      SHIRT_OFFSET_ANCHORS[2][2],
      SHIRT_OFFSET_ANCHORS[3][2],
    ]),
  ];
  return {
    weights,
    internalAge,
    shirtScale,
    shirtOffset,
    hairSilvering: mix4(weights, [0.0, 0.02, 0.45, 0.94]),
    stubbleDensity: mix4(weights, [0.0, 0.42, 0.88, 0.55]),
    reboundScale: mix4(weights, [0.6, 0.85, 1.0, 6.0]),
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

export function parseQualityMode(value: string): NobodyQualityMode {
  if (value === "auto" || value === "full" || value === "light") {
    return value;
  }
  return DEFAULT_NOBODY_KNOBS.qualityMode;
}

export function displayModeIndex(mode: NobodyDisplayMode): number {
  if (mode === "clay") return 1;
  if (mode === "albedo") return 2;
  if (mode === "wireframe") return 3;
  return 0;
}

export function createRandomNobodyKnobs(): Pick<
  NobodyKnobs,
  "age" | "temperature" | "tool"
> {
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(Math.random() * items.length)] ?? items[0];
  const ageChoices = [8, 16, 24, 38, 58, 74, 90] as const;
  const tempChoices = [-12, -4, 4, 21, 34, 42] as const;
  return {
    age: pick(ageChoices),
    temperature: pick(tempChoices),
    tool: pick(TOOL_IDS),
  };
}
