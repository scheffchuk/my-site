import type {
  FrostAlarmFinishId,
  FrostAlarmKnobs,
  FrostAlarmUnit,
  FrostAlarmViewId,
  LcdDisplayState,
} from "./types";

export const COLS = 48;
export const ROWS = 16;
const DEFAULT_NOW = 14;
const DEFAULT_ALARM = 34.0;
export const LAST_FRAME = 13;
export const BEAT_INTERVAL_MS = 500;

export const HOURS = ["6PM", "9PM", "12AM", "3AM", "6AM"] as const;

export interface FinishPalette {
  readonly label: string;
  readonly faceStops: readonly [string, string, string];
  readonly backStops: readonly [string, string, string];
  readonly sideHex: string;
  readonly inkHex: string;
  readonly lipShadow: string;
  readonly lipHighlight: string;
  readonly signalHex: string;
  readonly signalBellHex: string;
  readonly backDetailInk: string;
}

export const FINISH_PALETTES: Record<FrostAlarmFinishId, FinishPalette> = {
  "braun-yellow": {
    label: "Braun Yellow",
    faceStops: ["#ffcd1f", "#f8be00", "#eeb000"],
    backStops: ["#f5bb00", "#ebb000", "#dea300"],
    sideHex: "#f2b600",
    inkHex: "#17150f",
    lipShadow: "rgba(156, 111, 0, 0.48)",
    lipHighlight: "rgba(255, 224, 122, 0.58)",
    signalHex: "#ff4b12",
    signalBellHex: "#17150f",
    backDetailInk: "rgba(23, 21, 15, 0.45)",
  },
  "signal-red": {
    label: "Signal Red",
    faceStops: ["#e8482c", "#d63b21", "#bf3019"],
    backStops: ["#d43a20", "#c3321a", "#ad2914"],
    sideHex: "#cc351c",
    inkHex: "#16110e",
    lipShadow: "rgba(110, 22, 8, 0.55)",
    lipHighlight: "rgba(255, 160, 134, 0.45)",
    signalHex: "#f7bd00",
    signalBellHex: "#17150f",
    backDetailInk: "rgba(22, 17, 14, 0.48)",
  },
  "atelier-white": {
    label: "Atelier White",
    faceStops: ["#f2efe7", "#e8e4da", "#dcd7cb"],
    backStops: ["#e7e3d9", "#ddd8cc", "#d0cabd"],
    sideHex: "#e1ddd2",
    inkHex: "#1c1b18",
    lipShadow: "rgba(110, 104, 92, 0.42)",
    lipHighlight: "rgba(255, 255, 252, 0.8)",
    signalHex: "#ff4b12",
    signalBellHex: "#17150f",
    backDetailInk: "rgba(28, 27, 24, 0.4)",
  },
  "olive-drab": {
    label: "Olive Drab",
    faceStops: ["#6e775c", "#5d664c", "#4d553e"],
    backStops: ["#5f684e", "#525a43", "#444b37"],
    sideHex: "#576047",
    inkHex: "#ece9dc",
    lipShadow: "rgba(26, 30, 19, 0.65)",
    lipHighlight: "rgba(176, 188, 152, 0.35)",
    signalHex: "#ff4b12",
    signalBellHex: "#17150f",
    backDetailInk: "rgba(236, 233, 220, 0.45)",
  },
  graphite: {
    label: "Graphite",
    faceStops: ["#34363a", "#282a2e", "#1e2023"],
    backStops: ["#2b2d31", "#222428", "#1a1b1e"],
    sideHex: "#24262a",
    inkHex: "#ebe8dc",
    lipShadow: "rgba(0, 0, 0, 0.72)",
    lipHighlight: "rgba(255, 255, 255, 0.16)",
    signalHex: "#ff4b12",
    signalBellHex: "#17150f",
    backDetailInk: "rgba(235, 232, 220, 0.42)",
  },
};

export const DEFAULT_FROST_ALARM_KNOBS: FrostAlarmKnobs = {
  finish: "braun-yellow",
  view: "hero",
  alarmThreshold: DEFAULT_ALARM,
  tempOffset: 0,
  nowColumn: DEFAULT_NOW,
  unit: "F",
  roughness: 0.42,
  grain: 0.26,
  glassGlint: 1.0,
  exposure: 1.02,
  springStiffness: 420,
  springDamping: 41,
  sweepSpeedMs: 70,
};

const FINISH_IDS: readonly FrostAlarmFinishId[] = [
  "braun-yellow",
  "signal-red",
  "atelier-white",
  "olive-drab",
  "graphite",
];

const VIEW_IDS: readonly FrostAlarmViewId[] = ["hero", "front", "back"];

export function parseFinishId(value: unknown): FrostAlarmFinishId {
  return FINISH_IDS.includes(value as FrostAlarmFinishId)
    ? (value as FrostAlarmFinishId)
    : DEFAULT_FROST_ALARM_KNOBS.finish;
}

export function parseViewId(value: unknown): FrostAlarmViewId {
  return VIEW_IDS.includes(value as FrostAlarmViewId)
    ? (value as FrostAlarmViewId)
    : DEFAULT_FROST_ALARM_KNOBS.view;
}

export function parseUnit(value: unknown): FrostAlarmUnit {
  return value === "C" ? "C" : "F";
}

export function createRandomFrostAlarmKnobs(): FrostAlarmKnobs {
  const finish =
    FINISH_IDS[Math.floor(Math.random() * FINISH_IDS.length)] ?? "braun-yellow";
  const alarmThreshold = Math.round((30 + Math.random() * 10) * 2) / 2;
  const tempOffset = Math.round((-6 + Math.random() * 14) * 2) / 2;
  const nowColumn = Math.floor(6 + Math.random() * 28);
  const unit: FrostAlarmUnit = Math.random() < 0.3 ? "C" : "F";
  const roughness = Math.round((0.28 + Math.random() * 0.34) * 50) / 50;
  const grain = Math.round((0.12 + Math.random() * 0.32) * 50) / 50;
  const glassGlint = Math.round((0.65 + Math.random() * 0.85) * 20) / 20;

  return {
    ...DEFAULT_FROST_ALARM_KNOBS,
    finish,
    view: "hero",
    alarmThreshold,
    tempOffset,
    nowColumn,
    unit,
    roughness,
    grain,
    glassGlint,
  };
}

const tempAt = (hours: number) => -4.26 + 10.36 * Math.exp(-hours / 8.3);

const BASE_CURVE_F = Array.from(
  { length: COLS },
  (_, c) => (tempAt((c + 0.5) / 4) * 9) / 5 + 32,
);

function buildCurveF(tempOffset: number): number[] {
  return BASE_CURVE_F.map((t) => t + tempOffset);
}

function toDisplayTemp(tempF: number, unit: FrostAlarmUnit): number {
  const v = unit === "C" ? ((tempF - 32) * 5) / 9 : tempF;
  return Math.round(v * 10) / 10;
}

export function rowOf(tempF: number, tempOffset: number): number {
  return Math.max(0, Math.min(ROWS - 1, Math.floor(tempF - tempOffset - 28)));
}

const SEGMENTS: Record<string, string> = {
  "0": "abcdef",
  "1": "bc",
  "2": "abged",
  "3": "abgcd",
  "4": "fgbc",
  "5": "afgcd",
  "6": "afgedc",
  "7": "abc",
  "8": "abcdefg",
  "9": "abcfgd",
  "-": "g",
  O: "abcdef",
  F: "aefg",
  " ": "",
};

export const SEGMENT_SETS: Record<
  string,
  ReadonlySet<string>
> = Object.fromEntries(
  Object.entries(SEGMENTS).map(([ch, bars]) => [ch, new Set(bars)]),
);

export interface DigitSize {
  readonly W: number;
  readonly H: number;
  readonly T: number;
  readonly G: number;
}

export const BIG: DigitSize = { W: 84, H: 140, T: 17, G: 1.6 };
export const SMALL: DigitSize = { W: 22, H: 36, T: 5, G: 0.7 };
export const SLANT_DEG = -6;
export const SLANT_RAD = (SLANT_DEG * Math.PI) / 180;

export type PolyPoint = readonly [number, number];

function buildSegmentPolygons(
  W: number,
  H: number,
  T: number,
  G: number,
): Record<string, readonly PolyPoint[]> {
  const h = T / 2;
  const across = (y: number): readonly PolyPoint[] => {
    const x1 = h + G;
    const x2 = W - h - G;
    return [
      [x1, y],
      [x1 + h, y - h],
      [x2 - h, y - h],
      [x2, y],
      [x2 - h, y + h],
      [x1 + h, y + h],
    ];
  };
  const down = (x: number, y1: number, y2: number): readonly PolyPoint[] => [
    [x, y1],
    [x + h, y1 + h],
    [x + h, y2 - h],
    [x, y2],
    [x - h, y2 - h],
    [x - h, y1 + h],
  ];

  return {
    a: across(h),
    g: across(H / 2),
    d: across(H - h),
    f: down(h, h + G, H / 2 - G),
    b: down(W - h, h + G, H / 2 - G),
    e: down(h, H / 2 + G, H - h - G),
    c: down(W - h, H / 2 + G, H - h - G),
  };
}

export const BIG_BARS = buildSegmentPolygons(BIG.W, BIG.H, BIG.T, BIG.G);
export const SMALL_BARS = buildSegmentPolygons(
  SMALL.W,
  SMALL.H,
  SMALL.T,
  SMALL.G,
);

export const MINUS_POINTS: readonly PolyPoint[] = (() => {
  const h = BIG.T / 2;
  const x1 = 4;
  const x2 = 52;
  const y = 14 + BIG.H / 2;
  return [
    [x1, y],
    [x1 + h, y - h],
    [x2 - h, y - h],
    [x2, y],
    [x2 - h, y + h],
    [x1 + h, y + h],
  ];
})();

export const DOTS: Record<string, readonly string[]> = {
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
};

export const GX = 204;
export const GY = 176;
export const PITCH = 5;
export const CELL = 4.2;

function formatSignedSmall(val: number): [string, string, string] {
  const abs = Math.abs(val);
  if (val < 0) {
    const s = Math.min(9.9, abs).toFixed(1);
    return ["-", s[0]!, s[2]!];
  }
  const s = Math.min(99.9, abs).toFixed(1).padStart(4, " ");
  return [s[0]!, s[1]!, s[3]!];
}

export function deriveLcdMetrics(state: LcdDisplayState) {
  const { armed, frame, beat, alarmThreshold, tempOffset, nowColumn, unit } =
    state;
  const clampedNow = Math.max(0, Math.min(COLS - 1, Math.round(nowColumn)));
  const curveF = buildCurveF(tempOffset);
  const outdoorF = curveF[clampedNow]!;
  const lowF = Math.min(...curveF);

  const outdoor = toDisplayTemp(outdoorF, unit);
  const low = toDisplayTemp(lowF, unit);
  const alarmDisplay = toDisplayTemp(alarmThreshold, unit);

  const alarmRow = rowOf(alarmThreshold, tempOffset);
  const crossing = curveF.findIndex((t) => t < alarmThreshold);

  const readoutChars: readonly [string, string, string] =
    frame < 1
      ? [" ", " ", " "]
      : armed
        ? formatSignedSmall(alarmDisplay)
        : ["O", "F", "F"];

  const bell = armed && frame >= 1 && frame !== 2 && frame !== 4;
  const lineCols = armed ? Math.max(0, Math.min(COLS, (frame - 4) * 6)) : 0;
  const marker = armed && frame >= LAST_FRAME - 1 && crossing >= 0;
  const pointOn = armed && frame >= 1;

  const bigAbs = Math.min(99.9, Math.abs(outdoor)).toFixed(1).padStart(4, " ");
  const lowChars = formatSignedSmall(low);

  return {
    curveF,
    nowColumn: clampedNow,
    outdoor,
    low,
    alarmDisplay,
    alarmRow,
    crossing,
    readout: readoutChars,
    bell,
    lineCols,
    marker,
    pointOn,
    big: bigAbs,
    outdoorNegative: outdoor < 0,
    lowChars,
    beat,
    unit,
  };
}

export function formatFrostAlarmAriaLabel(state: LcdDisplayState): string {
  const { outdoor, low, alarmDisplay, unit } = deriveLcdMetrics(state);
  const unitName = unit === "C" ? "Celsius" : "Fahrenheit";
  return `Outdoor ${outdoor.toFixed(1)} degrees ${unitName} and falling. Forecast low ${low.toFixed(1)} degrees. Frost alarm ${
    state.armed ? `on, at ${alarmDisplay.toFixed(1)} degrees` : "off"
  }.`;
}

export function pointsToSvgString(points: readonly PolyPoint[]): string {
  return points.map(([x, y]) => `${x},${y}`).join(" ");
}

export function buildDotTextSvgPath(
  text: string,
  x: number,
  y: number,
  pitch: number,
): string {
  const s = pitch * 0.86;
  let d = "";
  [...text].forEach((ch, i) => {
    const glyph = DOTS[ch];
    if (!glyph) return;
    glyph.forEach((row, r) => {
      [...row].forEach((cellChar, c) => {
        if (cellChar === "#") {
          d += `M${x + (i * 6 + c) * pitch} ${y + r * pitch}h${s}v${s}h${-s}z`;
        }
      });
    });
  });
  return d;
}

export function buildGraphSvgPath(state: LcdDisplayState): string {
  const { curveF, nowColumn, alarmRow, crossing, lineCols, marker, beat } =
    deriveLcdMetrics(state);
  const cell = (c: number, r: number) =>
    `M${GX + c * PITCH} ${GY + (ROWS - 1 - r) * PITCH}h${CELL}v${CELL}h${-CELL}z`;

  let d = "";
  for (let c = 0; c < COLS; c++) {
    const top = rowOf(curveF[c]!, state.tempOffset);
    const solid = c < nowColumn || (c === nowColumn && beat);
    for (let r = 0; r < ROWS; r++) {
      let on = solid ? r <= top : r === top;
      if (r === alarmRow && c < lineCols && c % 2 === 0) {
        on = solid ? !on : true;
      }
      if (on) {
        d += cell(c, r);
      }
    }
  }
  if (marker && crossing >= 0) {
    const r = Math.min(ROWS - 3, alarmRow + 2);
    d += cell(crossing, r);
    for (const k of [-1, 0, 1]) {
      const col = crossing + k;
      if (col >= 0 && col < COLS) d += cell(col, r + 1);
    }
    for (let k = -2; k <= 2; k++) {
      const col = crossing + k;
      if (col >= 0 && col < COLS) d += cell(col, r + 2);
    }
  }
  return d;
}

// 1px in the 540x540 design space equals 0.004 world units -> 2.16 x 2.16 x 0.52 casing.
export const DESIGN_PX = 540;
export const UNIT_SCALE = 0.004;

export const DEVICE_DIMS = {
  size: DESIGN_PX * UNIT_SCALE,
  half: (DESIGN_PX * UNIT_SCALE) / 2,
  depth: 0.52,
  halfDepth: 0.26,
  cornerRadius: 0.088,
  edgeBevel: 0.032,
  bezelPx: { left: 18, top: 18, width: 504, height: 328 },
  lcdPx: { left: 40, top: 46, width: 460, height: 270 },
  switchPx: { left: 244, top: 375, width: 256, height: 108 },
  thumbPx: { inset: 8, width: 120, height: 92, travel: 120 },
  bezelRecess: 0.024,
  lcdDepthOffset: 0.056,
  glassZOffset: 0.012,
  switchWellDepth: 0.084,
  thumbDepth: 0.112,
  thumbProtrude: 0.034,
} as const;

export function pxToWorldX(px: number): number {
  return (px - DESIGN_PX / 2) * UNIT_SCALE;
}

export function pxToWorldY(px: number): number {
  return (DESIGN_PX / 2 - px) * UNIT_SCALE;
}

export const VIEW_PRESETS: Record<
  FrostAlarmViewId,
  { rotY: number; rotX: number }
> = {
  hero: { rotY: -0.28, rotX: 0.14 },
  front: { rotY: 0, rotX: 0.02 },
  back: { rotY: Math.PI - 0.24, rotX: 0.1 },
};
