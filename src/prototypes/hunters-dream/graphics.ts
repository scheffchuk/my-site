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
export type ProfilePreset = keyof typeof profiles;

const pixelBudget = {
  performance: 1_500_000,
  balanced: 2_800_000,
  high: 8_300_000,
  cinematic: 8_300_000,
  custom: 8_300_000,
};

// High targets mid-range discrete and Apple Pro/Max GPUs: cap internal 3D
// scene pixels around ~1512p (~70% linear of 4K) and reconstruct native 4K
// via TAAU, cutting fragment shading in half while staying 1:1 at <= 1440p.
const taauSceneBudget: Partial<Record<Settings["preset"], number>> = {
  high: 4_100_000,
};

export function drawingPixelRatio(
  settings: Settings,
  width: number,
  height: number,
  dpr: number,
  interacting: boolean,
  temporalUpscale = false,
) {
  const budget =
    settings.original && interacting ? 820_000 : pixelBudget[settings.preset];
  const base = Math.min(dpr, 2, Math.sqrt(budget / (width * height)));
  return temporalUpscale ? base : base * settings.scale;
}

export function sceneRenderSize(
  outputWidth: number,
  outputHeight: number,
  settings: Settings,
  temporalActive: boolean,
) {
  if (!temporalActive) return [outputWidth, outputHeight] as const;
  const userScale = Math.min(1, Math.max(0.5, settings.scale));
  const internalBudget = taauSceneBudget[settings.preset];
  const budgetScale =
    internalBudget && outputWidth * outputHeight > internalBudget
      ? Math.sqrt(internalBudget / (outputWidth * outputHeight))
      : 1;
  const ratio = Math.min(userScale, budgetScale);
  if (ratio >= 0.995) return [outputWidth, outputHeight] as const;
  return [
    Math.max(1, Math.round(outputWidth * ratio)),
    Math.max(1, Math.round(outputHeight * ratio)),
  ] as const;
}

export function effectSizes(
  width: number,
  height: number,
  preset: Settings["preset"],
) {
  // Use one divisor for both axes so wide or portrait views keep square texels.
  function fit(divisor: number, maxWidth: number, maxHeight: number) {
    const scale = Math.max(divisor, width / maxWidth, height / maxHeight);
    return [
      Math.min(maxWidth, Math.max(1, Math.ceil(width / scale))),
      Math.min(maxHeight, Math.max(1, Math.ceil(height / scale))),
    ] as const;
  }
  const quarter = fit(4, 960, 540);
  return {
    ao: fit(2, 1280, 720),
    mist:
      preset === "balanced" || preset === "performance"
        ? quarter
        : fit(2, 960, 540),
    glow: quarter,
  };
}

export type DeviceProfile = {
  adapter: string;
  coarsePointer: boolean;
  maxTextureSize?: number;
  hdr?: boolean;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  saveData?: boolean;
};

const SOFTWARE_OR_LOW_GPU =
  /swiftshader|llvmpipe|softpipe|lavapipe|basic render|\bwarp\b|software renderer|mesa offscreen|virgl|vmware|virtualbox|svga3d|videocore|powervr|mali-|adreno(?:\(tm\)|\s)+[2-6]\d{2}|tegra/;

function classifyGpu(
  adapter: string,
  hardwareConcurrency?: number,
): ProfilePreset {
  const gpu = adapter.toLowerCase();
  if (!gpu) return "balanced";
  if (SOFTWARE_OR_LOW_GPU.test(gpu)) return "performance";

  const laptop = /\b(laptop|mobile|max-q)\b/.test(gpu);

  // Apple Silicon (explicit model in Chromium/ANGLE, or masked "Apple GPU" in Safari/Firefox)
  const appleM = gpu.match(/\bapple\s+m(\d+)(?:\s+(pro|max|ultra))?\b/);
  if (appleM) {
    const gen = Number(appleM[1]);
    const tier = appleM[2];
    if (tier === "ultra" || (tier === "max" && gen >= 3)) return "cinematic";
    if (tier === "max" || tier === "pro") return "high";
    return "balanced";
  }
  if (/\bapple\s+gpu\b/.test(gpu)) {
    return typeof hardwareConcurrency === "number" && hardwareConcurrency >= 12
      ? "high"
      : "balanced";
  }

  // NVIDIA RTX (workstation vs GeForce)
  const rtx = gpu.match(/\brtx\s*(?:pro\s+)?a?(\d{4})\b/);
  if (rtx) {
    const num = Number(rtx[1]);
    const workstation =
      /\b(quadro|ada|rtx\s+pro|rtx\s+a\d{4})\b/.test(gpu) || num % 100 === 0;
    if (workstation) {
      if (num >= 5000 && !laptop) return "cinematic";
      if (num >= 3000) return "high";
      return "balanced";
    }
    const series = Math.floor(num / 1000);
    const model = num % 1000;
    const boosted = /\b(ti|super)\b/.test(gpu);
    if (series >= 5) {
      if (model >= 70) return laptop ? "high" : "cinematic";
      if (model >= 60) return "high";
      return laptop ? "balanced" : "high";
    }
    if (series === 4) {
      if (model >= 80 || (model === 70 && boosted))
        return laptop ? "high" : "cinematic";
      if (model >= 60) return "high";
      return laptop ? "balanced" : "high";
    }
    if (series === 3) {
      if (model >= 80) return laptop ? "high" : "cinematic";
      if (model >= 60) return "high";
      return "balanced";
    }
    if (series === 2) {
      if (model >= 70) return laptop ? "balanced" : "high";
      return "balanced";
    }
  }
  if (/\btitan\s+(?:rtx|v|xp)\b/.test(gpu)) return "high";

  // NVIDIA GTX / GT / MX / Quadro
  const gtx = gpu.match(/\bgtx\s*(\d{3,4})\b/);
  if (gtx) {
    const num = Number(gtx[1]);
    if (num === 1080 || (num === 1070 && /\bti\b/.test(gpu)))
      return laptop ? "balanced" : "high";
    if (num >= 1050 || num === 970 || num === 980) return "balanced";
    return "performance";
  }
  const quadroP = gpu.match(/\bquadro\s+p(\d{3,4})\b/);
  if (quadroP) return Number(quadroP[1]) >= 2000 ? "balanced" : "performance";
  if (
    /\b(?:geforce\s+(?:gt|mx)|mx\s*\d{3}|gt\s*\d{3,4}|quadro\s+[km]\d|nvidia\s+t(?:400|600|1000))\b/.test(
      gpu,
    )
  ) {
    return "performance";
  }

  // AMD Radeon discrete & workstation
  const rx4 = gpu.match(/\brx\s*(\d{4})([ms])?\b/);
  if (rx4) {
    const num = Number(rx4[1]);
    const amdLaptop = laptop || Boolean(rx4[2]);
    const series = Math.floor(num / 1000);
    const model = num % 1000;
    if (series >= 9) {
      if (model >= 70) return amdLaptop ? "high" : "cinematic";
      return "high";
    }
    if (series >= 7) {
      if (model >= 900) return amdLaptop ? "high" : "cinematic";
      if (model >= 600) return "high";
      return "balanced";
    }
    if (series === 6) {
      if (model >= 900) return amdLaptop ? "high" : "cinematic";
      if (model >= 600) return "high";
      return "balanced";
    }
    if (series === 5) {
      if (model >= 700) return amdLaptop ? "balanced" : "high";
      return "balanced";
    }
  }
  const radeonProW = gpu.match(/\bradeon\s+pro\s+w(\d{4})\b/);
  if (radeonProW) {
    const num = Number(radeonProW[1]);
    if (num >= 7800 && !laptop) return "cinematic";
    if (num >= 6600) return "high";
    return "balanced";
  }
  if (/\bradeon\b.*\b80[56]0s\b/.test(gpu)) return "high";
  const rx3 = gpu.match(/\brx\s*(\d{3})\b/);
  if (rx3) {
    const num = Number(rx3[1]);
    return num >= 570 || num === 480 || num === 470
      ? "balanced"
      : "performance";
  }
  if (/\b(?:radeon\s+vii|vega\s*(?:56|64))\b/.test(gpu)) return "balanced";
  if (/\bradeon\b.*\b(?:r[23457]\b|hd\s*\d{4}|vega\s*[36]\b)/.test(gpu))
    return "performance";
  // Mesa radeonsi codenames when marketing name is omitted
  if (/\bnavi31\b/.test(gpu)) return laptop ? "high" : "cinematic";
  if (/\b(?:navi32|navi21|navi22|gfx1201)\b/.test(gpu)) return "high";

  // Intel Arc / Iris / UHD / HD
  const arcDiscrete = gpu.match(/\barc(?:\(tm\))?\s+([abc])(\d{3})\b/);
  if (arcDiscrete) {
    const gen = arcDiscrete[1];
    const num = Number(arcDiscrete[2]);
    if ((gen === "a" && num >= 750) || (gen >= "b" && num >= 570))
      return laptop ? "balanced" : "high";
    return "balanced";
  }
  if (/\b(?:iris|arc)\b/.test(gpu)) return "balanced";
  if (
    /\bintel\b.*\b(?:uhd|hd\s+graphics|gma|bay\s+trail|cherry|braswell|apollo|gemini|jasper)\b/.test(
      gpu,
    )
  ) {
    return "performance";
  }

  return "balanced";
}

export function detectDefaultPreset(device: DeviceProfile): ProfilePreset {
  if (device.saveData || device.coarsePointer || device.hdr === false) {
    return "performance";
  }
  if (
    typeof device.maxTextureSize === "number" &&
    device.maxTextureSize > 0 &&
    device.maxTextureSize < 4096
  ) {
    return "performance";
  }
  if (
    typeof device.deviceMemory === "number" &&
    device.deviceMemory > 0 &&
    device.deviceMemory <= 2
  ) {
    return "performance";
  }
  if (
    typeof device.hardwareConcurrency === "number" &&
    device.hardwareConcurrency > 0 &&
    device.hardwareConcurrency <= 2
  ) {
    return "performance";
  }

  const preset = classifyGpu(device.adapter, device.hardwareConcurrency);
  if (preset === "performance") return preset;

  const constrained =
    (typeof device.deviceMemory === "number" &&
      device.deviceMemory > 0 &&
      device.deviceMemory <= 4) ||
    (typeof device.hardwareConcurrency === "number" &&
      device.hardwareConcurrency > 0 &&
      device.hardwareConcurrency <= 4);
  if (constrained && (preset === "high" || preset === "cinematic")) {
    return "balanced";
  }
  return preset;
}

export function defaults(preset: ProfilePreset = "balanced"): Settings {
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
