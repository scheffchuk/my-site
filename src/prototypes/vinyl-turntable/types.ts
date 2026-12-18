export type StylusProfileId = "elliptical" | "conical" | "microline";

export type DeckFinishId =
  "obsidian" | "silver" | "sand" | "cosmic-orange" | "anodized-silver";

export type SpeedPresetId = "33" | "45" | "78";

export type VinylPressingStyle =
  "solid" | "translucent" | "smoked" | "splatter";

export type DeckControlId =
  "startStop" | "speed33" | "speed45" | "cueLever" | "pitch";

export type SynthPresetId = "midnight-study" | "glass-nocturne";

export type RecordPresetId = "everything-in-its-right-place" | SynthPresetId;

export interface PressingCondition {
  noise: number;
  dust: number;
  scratches: number;
  warp: number;
  offCenter: number;
  echo: number;
}

export interface VinylDialKnobs {
  colorVinyl: boolean;
  vinylColor: string;
  vinylStyle: VinylPressingStyle;
  deckFinish: DeckFinishId;
  speed: SpeedPresetId;
  volume: number;
  cartridge: {
    stylus: StylusProfileId;
    trackingForce: number;
    antiSkate: number;
    mainsHum: number;
  };
  pressing: {
    surfaceNoise: number;
    dust: number;
    scratches: number;
    warp: number;
    offCenter: number;
  };
}

export interface TrackMark {
  title: string;
  theta0: number;
  theta1: number;
}

export interface WarpHarmonic {
  k: number;
  amp: number;
  ph: number;
}

export interface ScratchSegment {
  r0: number;
  r1: number;
  phi0: number;
  phi1: number;
}

export interface CutRecord {
  fs: number;
  spr: number;
  n: number;
  wallIn: Float32Array;
  wallOut: Float32Array;
  rTab: Float64Array;
  thetaEnd: number;
  thetaLock: number;
  W: number;
  Vfs: number;
  deEssDb: number;
  truncated: boolean;
  tracks: TrackMark[];
  ecc: [number, number];
  warp: WarpHarmonic[];
  scratches: ScratchSegment[];
  condition: PressingCondition;
}

export interface ModulationMap {
  data: Uint8Array;
  cols: number;
  rows: number;
}

export interface RecordPreset {
  id: RecordPresetId;
  title: string;
  subtitle: string;
  catalogNo: string;
  seed: number;
  audioUrl?: string;
  tracks: readonly string[];
}

export interface TurntableTelemetry {
  thp: number;
  wp: number;
  al: number;
  zb: number;
  ze: number;
  xi: number;
  cueUp: boolean;
  motor: boolean;
  hand: boolean;
  auto: number;
  theta: number;
  r: number;
  err: number;
  vg: number;
  hc: number;
  xg: number;
  nIn: number;
  nOut: number;
  loss: number;
  peak: number;
  load?: number;
  recSeq?: number;
  view?: Float32Array;
}

export interface CameraOrbitState {
  az: number;
  el: number;
  zoom: number;
  zoomTarget: number;
  resetting: boolean;
}

export interface RenderFrameState {
  thp: number;
  al: number;
  zt: number;
  ze: number;
  xi: number;
  cueUp: boolean;
  zoom: number;
  az: number;
  el: number;
  motor: boolean;
  rpm: number;
  pitchPercent: number;
  isLightAppearance: boolean;
  colorVinyl: boolean;
  vinylColorRgb: [number, number, number];
  vinylColorAlpha: number;
  vinylStyle: VinylPressingStyle;
  deckFinish: DeckFinishId;
  pressedControl: DeckControlId | null;
  timeSec: number;
}

export interface DeckFinishPalette {
  body: [number, number, number];
  plate: [number, number, number];
  plateRoughness: number;
  plateMetalness: number;
  platter: [number, number, number];
  buttons: [number, number, number];
  tower: [number, number, number];
  armTube: [number, number, number];
  shell: [number, number, number];
  holder: [number, number, number];
  strobe: [number, number, number];
}
