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
  yaw: -0.105,
  pitch: 0.048,
  distance: 1.38,
  minDistance: 0.32,
  maxDistance: 2.15,
  targetX: -0.004,
  targetY: -0.012,
  targetZ: 0.03,
  fovDeg: 14.06,
} as const;

export const STUDIO_FLUX_DEFAULT = 60_000;

const DEFAULT_NOBODY_KNOBS: NobodyKnobs = {
  age: DEFAULT_AGE,
  temperature: ROOM_TEMP_C,
  tool: "hand",
  displayMode: "portrait",
  melanin: 1.0,
  bloodFlush: 1.0,
  sssStrength: 1.0,
  poreDetail: 1.0,
  wetness: 0.0,
  keyIntensity: 1.0,
  fillIntensity: 0.13,
  rimIntensity: 0.14,
  exposure: 1.92,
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
  displayMode: {
    type: "select" as const,
    options: [
      { value: "portrait", label: "Studio Portrait" },
      { value: "clay", label: "Clay Sculpture" },
      { value: "albedo", label: "Skin Albedo" },
      { value: "wireframe", label: "Mesh Wireframe" },
    ],
    default: DEFAULT_NOBODY_KNOBS.displayMode,
  },
  skin: {
    _collapsed: true,
    melanin: [DEFAULT_NOBODY_KNOBS.melanin, 0.5, 2.0, 0.02] as [
      number,
      number,
      number,
      number,
    ],
    bloodFlush: [DEFAULT_NOBODY_KNOBS.bloodFlush, 0.5, 2.0, 0.02] as [
      number,
      number,
      number,
      number,
    ],
    sssStrength: [DEFAULT_NOBODY_KNOBS.sssStrength, 0, 1.8, 0.05] as [
      number,
      number,
      number,
      number,
    ],
    poreDetail: [DEFAULT_NOBODY_KNOBS.poreDetail, 0, 2.0, 0.05] as [
      number,
      number,
      number,
      number,
    ],
    wetness: [DEFAULT_NOBODY_KNOBS.wetness, 0, 1.0, 0.02] as [
      number,
      number,
      number,
      number,
    ],
  },
  lighting: {
    _collapsed: true,
    keyIntensity: [DEFAULT_NOBODY_KNOBS.keyIntensity, 0.2, 2.0, 0.05] as [
      number,
      number,
      number,
      number,
    ],
    fillIntensity: [DEFAULT_NOBODY_KNOBS.fillIntensity, 0, 0.8, 0.01] as [
      number,
      number,
      number,
      number,
    ],
    rimIntensity: [DEFAULT_NOBODY_KNOBS.rimIntensity, 0, 0.8, 0.01] as [
      number,
      number,
      number,
      number,
    ],
    exposure: [DEFAULT_NOBODY_KNOBS.exposure, 1.0, 2.6, 0.05] as [
      number,
      number,
      number,
      number,
    ],
  },
  behavior: {
    _collapsed: true,
    gazeTracking: DEFAULT_NOBODY_KNOBS.gazeTracking,
    softTissueStiffness: [
      DEFAULT_NOBODY_KNOBS.softTissueStiffness,
      0.4,
      2.0,
      0.05,
    ] as [number, number, number, number],
  },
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

function mapInternalAge(displayAge: number): number {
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
    youngBlend: weights[0] + weights[1] * 0.6,
    oldBlend: weights[3],
    wrinkleDepth: mix4(weights, [0.0, 0.1, 1.0, 1.6]),
    sag: mix4(weights, [0.0, 0.08, 1.0, 2.2]),
    headScale: mix4(weights, [0.9, 1.0, 1.0, 1.0]),
    shirtScale,
    shirtOffset,
    interpupillaryM: mix4(weights, [0.0579, 0.0638, 0.0638, 0.0638]),
    eyelidDroopM: mix4(weights, [-0.0016, 0.0, 0.0, 0.001]),
    hairSilvering: mix4(weights, [0.0, 0.02, 0.45, 0.94]),
    hairlineRecede: mix4(weights, [0.0, 0.08, 0.58, 0.95]),
    stubbleDensity: mix4(weights, [0.0, 0.42, 0.88, 0.55]),
    reboundScale: mix4(weights, [0.6, 0.85, 1.0, 6.0]),
    grabStrengthScale: mix4(weights, [0.4, 1.0, 1.0, 0.9]),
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
    melanin: Number((0.8 + Math.random() * 0.55).toFixed(2)),
    bloodFlush: Number((0.8 + Math.random() * 0.5).toFixed(2)),
    sssStrength: Number((0.75 + Math.random() * 0.55).toFixed(2)),
    poreDetail: Number((0.75 + Math.random() * 0.65).toFixed(2)),
    wetness: Number(
      (Math.random() < 0.35 ? 0.35 + Math.random() * 0.55 : 0).toFixed(2),
    ),
    keyIntensity: Number((0.82 + Math.random() * 0.42).toFixed(2)),
    fillIntensity: Number((0.08 + Math.random() * 0.16).toFixed(2)),
    rimIntensity: Number((0.1 + Math.random() * 0.22).toFixed(2)),
    exposure: Number((1.65 + Math.random() * 0.4).toFixed(2)),
    gazeTracking: Math.random() > 0.15,
    softTissueStiffness: Number((0.65 + Math.random() * 0.85).toFixed(2)),
  };
}
