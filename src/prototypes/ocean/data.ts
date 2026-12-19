import {
  calculateCelestialFrame,
  findBestNightDate,
  findSunsetDate,
  type GeoLocation,
} from "./astronomy";
import type {
  OceanCameraPreset,
  OceanCameraPresetId,
  OceanCascadeSpec,
  OceanKnobs,
  OceanSkyMode,
  ResolvedOceanSky,
} from "./types";

export const OCEAN_GRID_SIZE = 256;
export const OCEAN_CAP_SIZE = 128;
export const OCEAN_LOOP_SECONDS = 10.0;
export const OCEAN_LOOP_MS = 10_000;
export const OCEAN_GRAVITY = 9.81;

export const OCEAN_CASCADES: readonly [OceanCascadeSpec, OceanCascadeSpec] = [
  {
    domainLength: 180.0,
    windSpeed: 19.0,
    amplitude: 9.5e-6,
    choppiness: 1.4,
    windDirX: 0.65,
    windDirZ: 0.76,
    minWaveNumber: 0.0,
    seed: 0x1337cafe,
  },
  {
    domainLength: 23.0,
    windSpeed: 13.0,
    amplitude: 4.8e-4,
    choppiness: 1.35,
    windDirX: 0.74,
    windDirZ: 0.67,
    minWaveNumber: 0.28,
    seed: 0x9e3779b9,
  },
];

export const OCEAN_CAMERA_PRESETS: Record<
  OceanCameraPresetId,
  OceanCameraPreset
> = {
  "open-sea": {
    id: "open-sea",
    label: "Open Sea",
    shortcut: "1",
    height: 6.2,
    pitchSin: -0.154727,
    pitchCos: 0.987907,
    focal: 1.35,
  },
  "low-swell": {
    id: "low-swell",
    label: "Low Swell",
    shortcut: "2",
    height: 2.4,
    pitchSin: -0.05,
    pitchCos: 0.99875,
    focal: 1.35,
  },
  aerial: {
    id: "aerial",
    label: "Aerial",
    shortcut: "3",
    height: 14.0,
    pitchSin: -0.25,
    pitchCos: 0.96825,
    focal: 1.2,
  },
};

// Default sun direction matches (0.24, 0.182, 0.9535) normalized
const DEFAULT_SUN_ELEVATION_DEG = 10.5;
const DEFAULT_SUN_AZIMUTH_DEG = 14.13;

export const DEFAULT_OCEAN_KNOBS: OceanKnobs = {
  skyMode: "auto",
  localHour: 22.5,
  headingOffset: 0,
  starBrightness: 1.0,
  camera: "open-sea",
  speed: 1.0,
  choppiness: 1.0,
  waveHeight: 1.0,
  windSpeed: 1.0,
  sunElevation: DEFAULT_SUN_ELEVATION_DEG,
  sunAzimuth: DEFAULT_SUN_AZIMUTH_DEG,
  foam: 1.0,
  exposure: 1.1,
};

const SKY_ZENITH: readonly [number, number, number] = [0.012, 0.1101953, 0.42];
const SKY_HORIZON: readonly [number, number, number] = [
  0.2, 0.3595313, 0.5404688,
];

export function computeBaseHorizonHaze(): [number, number, number] {
  const blend = Math.exp(-3.4 * 0.004);
  return [
    SKY_ZENITH[0] + (SKY_HORIZON[0] - SKY_ZENITH[0]) * blend,
    SKY_ZENITH[1] + (SKY_HORIZON[1] - SKY_ZENITH[1]) * blend,
    SKY_ZENITH[2] + (SKY_HORIZON[2] - SKY_ZENITH[2]) * blend,
  ];
}

export function computeSunDirection(
  elevationDeg: number,
  azimuthDeg: number,
): [number, number, number] {
  if (
    Math.abs(elevationDeg - DEFAULT_SUN_ELEVATION_DEG) < 0.01 &&
    Math.abs(azimuthDeg - DEFAULT_SUN_AZIMUTH_DEG) < 0.01
  ) {
    const len = Math.hypot(0.24, 0.182, 0.9535);
    return [0.24 / len, 0.182 / len, 0.9535 / len];
  }
  const elev = (elevationDeg * Math.PI) / 180;
  const azim = (azimuthDeg * Math.PI) / 180;
  const cosE = Math.cos(elev);
  return [cosE * Math.sin(azim), Math.sin(elev), cosE * Math.cos(azim)];
}

export function parseCameraPreset(value: string): OceanCameraPresetId {
  return value === "low-swell" || value === "aerial" ? value : "open-sea";
}

export function parseSkyMode(value: string): OceanSkyMode {
  return value === "night" ||
    value === "twilight" ||
    value === "live" ||
    value === "custom" ||
    value === "day"
    ? value
    : "auto";
}

function dateForLocalSolarHour(
  referenceDate: Date,
  location: GeoLocation,
  localHour: number,
): Date {
  // Compute UTC midnight for reference date, then apply approximate solar zone offset
  const baseUtc = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
    0,
    0,
    0,
  );
  const utcHours = localHour - location.longitude / 15;
  return new Date(baseUtc + utcHours * 3600 * 1000);
}

// Memoize best-night / sunset search by rounded location & UTC day so per-frame resolve is O(1)
let cachedSearchKey = "";
let cachedNightDate = new Date();
let cachedSunsetDate = new Date();

function getCachedAstronomicalMoments(
  referenceDate: Date,
  location: GeoLocation,
): { nightDate: Date; sunsetDate: Date } {
  const dayKey = `${referenceDate.getUTCFullYear()}-${referenceDate.getUTCMonth()}-${referenceDate.getUTCDate()}:${location.latitude.toFixed(2)},${location.longitude.toFixed(2)}`;
  if (dayKey !== cachedSearchKey) {
    cachedSearchKey = dayKey;
    cachedNightDate = findBestNightDate(referenceDate, location);
    cachedSunsetDate = findSunsetDate(referenceDate, location);
  }
  return { nightDate: cachedNightDate, sunsetDate: cachedSunsetDate };
}

export function resolveOceanSky(
  knobs: OceanKnobs,
  isDark: boolean,
  nowDate: Date,
  location: GeoLocation,
  skyOverride?: Exclude<OceanSkyMode, "auto">,
): ResolvedOceanSky {
  const effectiveMode: Exclude<OceanSkyMode, "auto"> =
    skyOverride ??
    (knobs.skyMode === "auto" ? (isDark ? "night" : "day") : knobs.skyMode);

  const isAstronomical = effectiveMode !== "day";
  let targetDate = nowDate;

  if (effectiveMode === "night") {
    targetDate = getCachedAstronomicalMoments(nowDate, location).nightDate;
  } else if (effectiveMode === "twilight") {
    targetDate = getCachedAstronomicalMoments(nowDate, location).sunsetDate;
  } else if (effectiveMode === "custom") {
    targetDate = dateForLocalSolarHour(nowDate, location, knobs.localHour);
  }

  const celestial = calculateCelestialFrame(targetDate, location);
  const headingDeg =
    (((celestial.defaultHeadingDeg + knobs.headingOffset) % 360) + 360) % 360;
  const headingRad = (headingDeg * Math.PI) / 180;

  // Exposure: classic uses knob directly; astronomical uses dark-adapted AgX exposure
  const exposureMultiplier = knobs.exposure / 1.1;
  const exposure = isAstronomical
    ? celestial.adaptedExposure * exposureMultiplier
    : knobs.exposure;

  return {
    isAstronomical,
    effectiveMode,
    celestial,
    headingRad,
    headingDeg,
    exposure,
    sunIlluminanceScale: 14.0,
    starRadianceScale: celestial.starRadianceScale * knobs.starBrightness,
  };
}

export function createRandomOceanKnobs(): OceanKnobs {
  const cameras: readonly OceanCameraPresetId[] = [
    "open-sea",
    "low-swell",
    "aerial",
  ];
  const modes: readonly OceanSkyMode[] = ["night", "twilight", "live", "day"];
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(Math.random() * items.length)] ?? items[0];
  const round = (val: number, step: number) => Math.round(val / step) * step;

  return {
    skyMode: pick(modes),
    localHour: round(Math.random() * 24, 0.25),
    headingOffset: round(-45 + Math.random() * 90, 5),
    starBrightness: round(0.9 + Math.random() * 0.9, 0.05),
    camera: pick(cameras),
    speed: round(0.6 + Math.random() * 1.1, 0.05),
    choppiness: round(0.6 + Math.random() * 1.0, 0.05),
    waveHeight: round(0.7 + Math.random() * 0.7, 0.05),
    windSpeed: round(0.75 + Math.random() * 0.65, 0.05),
    sunElevation: round(5 + Math.random() * 24, 0.5),
    sunAzimuth: round(-35 + Math.random() * 70, 1),
    foam: round(0.4 + Math.random() * 1.2, 0.05),
    exposure: round(0.95 + Math.random() * 0.35, 0.05),
  };
}
