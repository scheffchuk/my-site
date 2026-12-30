export type NobodyToolId = "hand" | "flashlight" | "water" | "dryer";

export type NobodyDisplayMode = "portrait" | "clay" | "albedo" | "wireframe";

export type NobodyBackend = "webgpu" | "webgl" | "static";

export type Vec3 = [number, number, number];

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
  internalAge: number;
  youngBlend: number;
  oldBlend: number;
  wrinkleDepth: number;
  sag: number;
  headScale: number;
  shirtScale: readonly [number, number, number];
  shirtOffset: readonly [number, number, number];
  interpupillaryM: number;
  eyelidDroopM: number;
  hairSilvering: number;
  hairlineRecede: number;
  stubbleDensity: number;
  reboundScale: number;
  grabStrengthScale: number;
}

export interface HeadMeta {
  version: number;
  vertexCount: number;
  indexCount: number;
  eyeRadius: number;
  eyes: Record<"8" | "24" | "58" | "90", [Vec3, Vec3]>;
  shirtScale: [Vec3, Vec3, Vec3, Vec3];
  shirtOffset: [Vec3, Vec3, Vec3, Vec3];
}

export interface HeadMeshAsset {
  meta: HeadMeta;
  vertexCount: number;
  indexCount: number;
  indices: Uint32Array<ArrayBuffer>;
  indicesU16: Uint16Array<ArrayBuffer>;
  gpuBaseData: Float32Array<ArrayBuffer>;
  pos58: Float32Array<ArrayBuffer>;
  delta8: Float32Array<ArrayBuffer>;
  delta24: Float32Array<ArrayBuffer>;
  delta90: Float32Array<ArrayBuffer>;
  deltaBlink: Float32Array<ArrayBuffer>;
  norm58: Float32Array<ArrayBuffer>;
  normDelta8: Float32Array<ArrayBuffer>;
  normDelta24: Float32Array<ArrayBuffer>;
  normDelta90: Float32Array<ArrayBuffer>;
  uvs: Float32Array<ArrayBuffer>;
  metaAttrs: Float32Array<ArrayBuffer>;
}

export interface ShirtMeshAsset {
  vertexCount: number;
  indexCount: number;
  gpuData: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  indicesU16: Uint16Array<ArrayBuffer>;
}

export interface MouthMeshAsset {
  vertexCount: number;
  indexCount: number;
  gpuData: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  indicesU16: Uint16Array<ArrayBuffer>;
}

export interface HairStrandsAsset {
  strandCount: number;
  gpuData: Float32Array<ArrayBuffer>;
}

export interface NobodyAssets {
  head: HeadMeshAsset;
  shirt: ShirtMeshAsset;
  mouth: MouthMeshAsset;
  hair: HairStrandsAsset;
  skinAlbedo: readonly [ImageBitmap, ImageBitmap, ImageBitmap, ImageBitmap];
  skinDetail: readonly [ImageBitmap, ImageBitmap, ImageBitmap, ImageBitmap];
  hairRootMask: ImageBitmap;
  eyeIrisLeft: ImageBitmap;
  eyeIrisRight: ImageBitmap;
  eyeSclera: ImageBitmap;
  eyeCaustic: ImageBitmap;
}

export interface NobodyRendererHandle {
  setKnobs: (knobs: NobodyKnobs) => void;
  setAppearance: (isDark: boolean) => void;
  resetCamera: () => void;
  dispose: () => void;
}
