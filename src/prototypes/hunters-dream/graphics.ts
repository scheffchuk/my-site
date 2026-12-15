export const presets = [
  "performance",
  "balanced",
  "high",
  "cinematic",
  "custom",
] as const;
export const skies = ["moon", "blood", "dawn"] as const;
export const passes = [
  "beauty",
  "albedo",
  "normals",
  "occlusion",
  "shadows",
] as const;

export type Settings = {
  preset: (typeof presets)[number];
  sky: (typeof skies)[number];
  pass: (typeof passes)[number];
  original: boolean;
  detail: boolean;
  temporal: boolean;
  animate: boolean;
  adaptive: boolean;
  shadows: number;
  fog: number;
  bloom: number;
  ao: number;
  reflection: number;
  moon: number;
  lamps: number;
  foliage: number;
  scale: number;
};
export const profiles = {
  performance: [0, 0.4, 0, 0, 0.15, 10],
  balanced: [0, 0.78, 0.24, 0.55, 0.5, 17],
  high: [1024, 1, 0.35, 0.8, 0.8, 29],
  cinematic: [2048, 1, 0.45, 1, 1, 60],
};
export function defaults(preset: keyof typeof profiles = "balanced"): Settings {
  const [shadows, fog, bloom, ao, reflection, foliage] = profiles[preset];
  return {
    preset,
    sky: "moon",
    pass: "beauty",
    original: false,
    detail: preset !== "performance",
    temporal: preset !== "performance",
    animate: true,
    adaptive: preset === "balanced" || preset === "performance",
    shadows,
    fog,
    bloom,
    ao,
    reflection,
    foliage,
    scale: 1,
    moon: 1,
    lamps: 1,
  };
}
export type Metrics = {
  fps: number;
  ms: number;
  calls: number;
  triangles: number;
  width: number;
  height: number;
  memory: number;
  detail: number;
  adapter: string;
  stage: number;
  section: "" | "garden" | "workshop" | "field" | "overlook" | "gate";
  loading: boolean;
  fallback: boolean;
};
export const empty: Metrics = {
  fps: 0,
  ms: 0,
  calls: 0,
  triangles: 0,
  width: 0,
  height: 0,
  memory: 0,
  detail: 0,
  adapter: "",
  stage: 0,
  section: "",
  loading: true,
  fallback: false,
};
