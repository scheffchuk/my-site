import type { CelestialFrame } from "./astronomy";

export type OceanCameraPresetId = "open-sea" | "low-swell" | "aerial";

export type OceanSkyMode =
  "auto" | "night" | "twilight" | "live" | "custom" | "day";

export type OceanBackend = "webgpu" | "webgl" | "static";

export interface OceanCameraPreset {
  readonly id: OceanCameraPresetId;
  readonly label: string;
  readonly shortcut: "1" | "2" | "3";
  readonly height: number;
  readonly pitchSin: number;
  readonly pitchCos: number;
  readonly focal: number;
}

export interface OceanCascadeSpec {
  readonly domainLength: number;
  readonly windSpeed: number;
  readonly amplitude: number;
  readonly choppiness: number;
  readonly windDirX: number;
  readonly windDirZ: number;
  readonly minWaveNumber: number;
  readonly seed: number;
}

export interface OceanKnobs {
  readonly skyMode: OceanSkyMode;
  readonly localHour: number;
  readonly headingOffset: number;
  readonly starBrightness: number;
  readonly camera: OceanCameraPresetId;
  readonly speed: number;
  readonly choppiness: number;
  readonly waveHeight: number;
  readonly windSpeed: number;
  readonly sunElevation: number;
  readonly sunAzimuth: number;
  readonly foam: number;
  readonly clouds: number;
  readonly exposure: number;
}

export interface ResolvedOceanSky {
  readonly isAstronomical: boolean;
  readonly effectiveMode: Exclude<OceanSkyMode, "auto">;
  readonly celestial: CelestialFrame;
  readonly headingRad: number;
  readonly headingDeg: number;
  readonly exposure: number;
  readonly sunIlluminanceScale: number;
  readonly starRadianceScale: number;
  readonly cloudCoverage: number;
}

export interface OceanDebugHandle {
  readonly ready: boolean;
  readonly backend: OceanBackend;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly timeMs: number;
  readonly camera: OceanCameraPresetId;
  readonly skyMode: OceanSkyMode;
  readonly starAtlasReady: boolean;
  readonly renderAt: (
    timeMs: number,
    camera?: OceanCameraPresetId,
  ) => Promise<void>;
  readonly capturePngDataUrl: (
    width: number,
    height: number,
    timeMs: number,
    camera?: OceanCameraPresetId,
    skyOverride?: Exclude<OceanSkyMode, "auto">,
  ) => Promise<string | null>;
}
