export type NobodyToolId = "hand" | "flashlight" | "water" | "dryer";

export type NobodyDisplayMode = "portrait" | "clay" | "albedo" | "wireframe";

export type NobodyBackend = "webgpu" | "webgl" | "static";

export interface NobodyKnobs {
  age: number;
  temperature: number;
  tool: NobodyToolId;
  displayMode: NobodyDisplayMode;
  melanin: number;
  bloodFlush: number;
  sssStrength: number;
  poreDetail: number;
  wetness: number;
  keyIntensity: number;
  fillIntensity: number;
  rimIntensity: number;
  exposure: number;
  gazeTracking: boolean;
  softTissueStiffness: number;
}

export interface AgeMetrics {
  weights: readonly [number, number, number, number];
  youngBlend: number;
  oldBlend: number;
  wrinkleDepth: number;
  sag: number;
  headScale: number;
  shoulderScale: number;
  interpupillaryM: number;
  eyelidDroopM: number;
  hairSilvering: number;
  hairlineRecede: number;
  stubbleDensity: number;
  freckleStrength: number;
  ageSpotStrength: number;
  reboundScale: number;
}

export interface RawHeadMesh {
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  vertexCount: number;
  indexCount: number;
  positions: Float32Array<ArrayBuffer>;
  normals: Float32Array<ArrayBuffer>;
  softness: Float32Array<ArrayBuffer>;
}

export interface RawEyeMesh {
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer>;
  vertexCount: number;
  indexCount: number;
}

export interface RawHairMesh {
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  vertexCount: number;
  indexCount: number;
}

export interface NobodyRendererHandle {
  setKnobs: (knobs: NobodyKnobs) => void;
  setAppearance: (isDark: boolean) => void;
  resetCamera: () => void;
  splashBurst: () => void;
  dispose: () => void;
}
