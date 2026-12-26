export type FrostAlarmBackend = "webgpu" | "webgl" | "static";

export type FrostAlarmViewId = "hero" | "front" | "back";

export type FrostAlarmFinishId =
  "braun-yellow" | "signal-red" | "atelier-white" | "olive-drab" | "graphite";

export type FrostAlarmUnit = "F" | "C";

export interface FrostAlarmKnobs {
  finish: FrostAlarmFinishId;
  view: FrostAlarmViewId;
  alarmThreshold: number;
  tempOffset: number;
  nowColumn: number;
  unit: FrostAlarmUnit;
  roughness: number;
  grain: number;
  glassGlint: number;
  exposure: number;
  springStiffness: number;
  springDamping: number;
  sweepSpeedMs: number;
}

export interface LcdDisplayState {
  armed: boolean;
  frame: number;
  beat: boolean;
  alarmThreshold: number;
  tempOffset: number;
  nowColumn: number;
  unit: FrostAlarmUnit;
}

export interface FrostAlarmRendererHandle {
  setDisplayState: (state: LcdDisplayState) => void;
  setKnobs: (knobs: FrostAlarmKnobs) => void;
  setAppearance: (isDark: boolean) => void;
  setView: (view: FrostAlarmViewId) => void;
  refreshTypography: () => void;
  dispose: () => void;
}
