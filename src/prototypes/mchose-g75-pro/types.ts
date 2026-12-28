export type ColorwayId =
  | "glacier-blue"
  | "white-yellow"
  | "white-pink"
  | "black-pink"
  | "matcha-cream";

export type SwitchId = "matcha-latte-v2" | "cabbage-tofu-v2";

export type KeyboardViewId = "hero" | "top" | "low" | "anatomy";

export type LightingEffectId =
  | "rainbow-wave"
  | "keystroke-ripple"
  | "matcha-breathe"
  | "glacier-frost"
  | "reactive-glow"
  | "heatmap"
  | "off";

export type KeyboardBackend = "webgpu" | "webgl" | "static";

export type KeyZone = "alpha" | "mod" | "accent" | "space" | "nav" | "fn";

export interface KeyDef {
  readonly index: number;
  readonly code: string;
  readonly label: string;
  readonly shiftLabel?: string;
  readonly row: number;
  readonly xU: number;
  readonly yU: number;
  readonly widthU: number;
  readonly zone: KeyZone;
  readonly stabilized?: boolean;
  readonly worldX: number;
  readonly worldZ: number;
  readonly widthWorld: number;
  readonly depthWorld: number;
  readonly atlasCol: number;
  readonly atlasRow: number;
}

export interface AnatomyLayerDef {
  readonly id: number;
  readonly key: string;
  readonly name: string;
  readonly shortName: string;
  readonly thicknessMm: string;
  readonly spec: string;
  readonly explodeUnits: number;
  readonly badgeColor: string;
}

export interface ColorwayPalette {
  readonly id: ColorwayId;
  readonly label: string;
  readonly swatch: string;
  readonly caseTop: string;
  readonly caseBottom: string;
  readonly caseAccent: string;
  readonly wellFloor: string;
  readonly sidePrinted?: boolean;
  readonly gradientRows?: boolean;
  readonly alphaRows: readonly [string, string, string, string, string, string];
  readonly mod: string;
  readonly accent: string;
  readonly space: string;
  readonly legendAlpha: string;
  readonly legendMod: string;
  readonly legendAccent: string;
}

export interface SwitchSpec {
  readonly id: SwitchId;
  readonly name: string;
  readonly feel: string;
  readonly travelMm: number;
  readonly stemHex: string;
  readonly housingHex: string;
  readonly swatchHex: string;
  readonly bodyFreqHz: number;
  readonly clickFreqHz: number;
  readonly releaseFreqHz: number;
  readonly warmth: number;
}

export interface KeyboardKnobs {
  colorway: ColorwayId;
  switchType: SwitchId;
  view: KeyboardViewId;
  explode: number;
  layerSpacing: number;
  activeLayer: number;
  lightingEffect: LightingEffectId;
  lightingIntensity: number;
  lightingSpeed: number;
  volume: number;
  thock: number;
  pitch: number;
  roughness: number;
  grain: number;
  exposure: number;
}

export interface TypingStroke {
  readonly atMs: number;
  readonly code: string;
  readonly down: boolean;
}

export interface KeyboardRendererHandle {
  setKnobs: (knobs: KeyboardKnobs) => void;
  setAppearance: (isDark: boolean) => void;
  setView: (view: KeyboardViewId) => void;
  pressKey: (code: string, fromUser?: boolean) => void;
  releaseKey: (code: string) => void;
  releaseAllKeys: () => void;
  startDemo: (customText?: string) => void;
  stopDemo: () => void;
  resetCamera: () => void;
  dispose: () => void;
}
