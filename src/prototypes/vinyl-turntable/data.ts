import type {
  DeckFinishId,
  DeckFinishPalette,
  PressingCondition,
  RecordPreset,
  RecordPresetId,
  SpeedPresetId,
  StylusProfileId,
  VinylDialKnobs,
  VinylPressingStyle,
} from "./types";

export const TAU = Math.PI * 2;

// Nominal 33 1/3 RPM cutting rate
const RPM_33 = 100 / 3;
export const OMEGA_33 = (TAU * RPM_33) / 60;
export const REV_DURATION_S = 60 / RPM_33;

// Standard 12-inch LP radii (metres)
export const DISC_RADIUS = 0.1508;
export const LEADIN_RADIUS = 0.149;
export const PROGRAM_OUTER_RADIUS = 0.1463;
export const PROGRAM_INNER_RADIUS = 0.0603;
export const LOCK_GROOVE_RADIUS = 0.0532;
export const LABEL_RADIUS = 0.05;

// 90-degree stereo V-groove geometry
export const GROOVE_HALF_WIDTH = 30e-6;
export const MIN_LAND_WIDTH = 15e-6;
export const KNOTS_PER_REV = 64;

// 9-inch tonearm (Baerwald alignment: 66.0 mm / 120.9 mm null radii)
export const TONEARM_LENGTH = 0.2286;
export const PIVOT_TO_SPINDLE = Math.sqrt(
  TONEARM_LENGTH * TONEARM_LENGTH - 0.066 * 0.1209,
);
export const HEADSHELL_OFFSET = Math.asin(
  (0.066 + 0.1209) / (2 * TONEARM_LENGTH),
);
export const PIVOT_AZIMUTH = (27 * Math.PI) / 180;
export const PIVOT_X = PIVOT_TO_SPINDLE * Math.cos(PIVOT_AZIMUTH);
export const PIVOT_Y = PIVOT_TO_SPINDLE * Math.sin(PIVOT_AZIMUTH);

// Camera defaults
export const DEFAULT_CAMERA_AZ = -0.5;
export const DEFAULT_CAMERA_EL = 0.6;

export const SPEED_RPM: Record<SpeedPresetId, number> = {
  "33": 33.3333,
  "45": 45,
  "78": 78.26,
};

export const DEFAULT_PRESSING_CONDITION: PressingCondition = {
  noise: 1.0,
  dust: 0.25,
  scratches: 0.2,
  warp: 0.3,
  offCenter: 0.15,
  echo: 1.0,
};

export const DEFAULT_VINYL_KNOBS: VinylDialKnobs = {
  colorVinyl: false,
  vinylColor: "#b91c1c",
  vinylStyle: "translucent",
  deckFinish: "obsidian",
  speed: "33",
  volume: 0.85,
  cartridge: {
    stylus: "elliptical",
    trackingForce: 1.8,
    antiSkate: 1.8,
    mainsHum: 0,
  },
  pressing: {
    surfaceNoise: 1.0,
    dust: 0.25,
    scratches: 0.2,
    warp: 0.3,
    offCenter: 0.15,
  },
};

// Swappable records (bundled audio cut + synthesized EPs cut on-device by the lathe)
export const RECORD_PRESETS: readonly RecordPreset[] = [
  {
    id: "everything-in-its-right-place",
    title: "Everything In Its Right Place",
    subtitle: "Radiohead · 4:11",
    catalogNo: "KID-A01",
    seed: 17,
    audioUrl: "/prototypes/vinyl-turntable/everything-in-its-right-place.mp3",
    tracks: ["Everything In Its Right Place"],
  },
  {
    id: "midnight-study",
    title: "Midnight Study EP",
    subtitle: "Synthesized · 3 tracks",
    catalogNo: "SH-001",
    seed: 7,
    tracks: ["Warm Rhodes Groove", "Calibration Band", "Nocturnal Arps"],
  },
  {
    id: "glass-nocturne",
    title: "Glass Nocturne EP",
    subtitle: "Synthesized · 2 tracks",
    catalogNo: "SH-002",
    seed: 23,
    tracks: ["Rain on Shibuya", "Harmonic Etude"],
  },
];

export const DEFAULT_RECORD_ID: RecordPresetId =
  "everything-in-its-right-place";

// Curated translucent/colored vinyl pressings used by DialKit Randomize
const COLORED_VINYL_SWATCHES = [
  "#b91c1c", // Ruby Red
  "#1d4ed8", // Cobalt Blue
  "#0f766e", // Seafoam Teal
  "#d97706", // Amber Honey
  "#6d28d9", // Smoked Violet
  "#e7e0d2", // Bone Cream
  "#be185d", // Magenta Wax
] as const;

export const DECK_FINISH_PALETTES: Record<DeckFinishId, DeckFinishPalette> = {
  obsidian: {
    body: [0.012, 0.012, 0.013],
    plate: [0.045, 0.047, 0.052],
    plateRoughness: 0.46,
    plateMetalness: 0.75,
    platter: [0.075, 0.075, 0.08],
    buttons: [0.028, 0.028, 0.03],
    tower: [0.02, 0.02, 0.022],
    armTube: [0.3, 0.3, 0.32],
    shell: [0.014, 0.014, 0.015],
    holder: [0.8, 0.36, 0.05],
    strobe: [0.02, 0.02, 0.022],
  },
  silver: {
    body: [0.018, 0.018, 0.02],
    plate: [0.34, 0.35, 0.37],
    plateRoughness: 0.34,
    plateMetalness: 0.88,
    platter: [0.38, 0.39, 0.41],
    buttons: [0.24, 0.25, 0.27],
    tower: [0.035, 0.035, 0.038],
    armTube: [0.58, 0.59, 0.62],
    shell: [0.024, 0.024, 0.027],
    holder: [0.85, 0.32, 0.06],
    strobe: [0.14, 0.14, 0.15],
  },
  sand: {
    body: [0.04, 0.035, 0.03],
    plate: [0.26, 0.235, 0.205],
    plateRoughness: 0.54,
    plateMetalness: 0.22,
    platter: [0.09, 0.088, 0.085],
    buttons: [0.15, 0.135, 0.118],
    tower: [0.03, 0.028, 0.026],
    armTube: [0.48, 0.43, 0.36],
    shell: [0.025, 0.022, 0.02],
    holder: [0.76, 0.28, 0.12],
    strobe: [0.05, 0.045, 0.04],
  },
  "cosmic-orange": {
    body: [0.26, 0.052, 0.008],
    plate: [0.78, 0.175, 0.018],
    plateRoughness: 0.34,
    plateMetalness: 0.78,
    platter: [0.1, 0.095, 0.092],
    buttons: [0.46, 0.105, 0.014],
    tower: [0.022, 0.02, 0.02],
    armTube: [0.58, 0.54, 0.5],
    shell: [0.02, 0.02, 0.022],
    holder: [0.85, 0.84, 0.82],
    strobe: [0.18, 0.04, 0.008],
  },
  "anodized-silver": {
    body: [0.44, 0.455, 0.48],
    plate: [0.66, 0.675, 0.7],
    plateRoughness: 0.28,
    plateMetalness: 0.88,
    platter: [0.6, 0.615, 0.64],
    buttons: [0.56, 0.575, 0.6],
    tower: [0.018, 0.018, 0.02],
    armTube: [0.74, 0.75, 0.78],
    shell: [0.016, 0.016, 0.018],
    holder: [0.85, 0.34, 0.05],
    strobe: [0.42, 0.435, 0.46],
  },
};

export function hexToLinearRgb(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, "");
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : cleaned;
  const parsed = Number.parseInt(full, 16);
  if (!Number.isFinite(parsed) || full.length !== 6) {
    return [0.48, 0.015, 0.015];
  }
  const r = ((parsed >> 16) & 255) / 255;
  const g = ((parsed >> 8) & 255) / 255;
  const b = (parsed & 255) / 255;
  return [r * r, g * g, b * b];
}

export function createRandomVinylKnobs() {
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(Math.random() * items.length)]!;
  const finishes: readonly DeckFinishId[] = [
    "obsidian",
    "silver",
    "sand",
    "cosmic-orange",
    "anodized-silver",
  ];
  const styli: readonly StylusProfileId[] = [
    "elliptical",
    "conical",
    "microline",
  ];
  const styles: readonly VinylPressingStyle[] = [
    "solid",
    "translucent",
    "smoked",
    "splatter",
  ];
  const colorVinyl = Math.random() > 0.2;
  return {
    colorVinyl,
    vinylColor: pick(COLORED_VINYL_SWATCHES),
    vinylStyle: pick(styles),
    deckFinish: pick(finishes),
    speed: "33" as SpeedPresetId,
    cartridge: {
      stylus: pick(styli),
      trackingForce: Number((1.2 + Math.random() * 1.6).toFixed(2)),
      antiSkate: Number((1.2 + Math.random() * 1.6).toFixed(2)),
      mainsHum:
        Math.random() > 0.7 ? Number((Math.random() * 0.45).toFixed(2)) : 0,
    },
    pressing: {
      surfaceNoise: Number((0.4 + Math.random() * 1.8).toFixed(2)),
      dust: Number((0.1 + Math.random() * 1.1).toFixed(2)),
      scratches: Number((Math.random() * 0.7).toFixed(2)),
      warp: Number((0.1 + Math.random() * 0.9).toFixed(2)),
      offCenter: Number((0.05 + Math.random() * 0.5).toFixed(2)),
    },
  };
}
