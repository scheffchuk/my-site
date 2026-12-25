import {
  compute,
  draw,
  effect,
  frame,
  init,
  pingPong,
  sampler,
  storage,
  surface,
  target,
  texture,
  uniforms,
  type Draw,
  type Frame,
  type Gpu,
  type PingPongTargets,
  type Surface,
  type Target,
  type Texture,
} from "vgpu";
import type { GeoLocation } from "./astronomy";
import {
  computeOceanSlopeVariance,
  OCEAN_BAND_EDGES,
  OCEAN_BASE_AMPLITUDE,
  OCEAN_BASE_CHOPPY_SCALE,
  OCEAN_BASE_HEIGHT_SCALE,
  OCEAN_BASE_WIND_SPEED,
  OCEAN_CAMERA_PRESETS,
  OCEAN_GRAVITY,
  OCEAN_GRID_SIZE,
  OCEAN_JONSWAP_GAMMA,
  OCEAN_PATCH_SIZES,
  OCEAN_REF_PATCH_SIZE,
  OCEAN_SMALL_WAVE_CUTOFF,
  OCEAN_WIND_DIR,
  resolveOceanSky,
} from "./data";
import atmoMultiscatterShader from "./shaders/atmo-multiscatter.wgsl";
import atmoSkyviewShader from "./shaders/atmo-skyview.wgsl";
import atmoTransmittanceShader from "./shaders/atmo-transmittance.wgsl";
import bloomDownShader from "./shaders/bloom-down.wgsl";
import bloomUpShader from "./shaders/bloom-up.wgsl";
import fft256Shader from "./shaders/fft-256.wgsl";
import foamUpdateShader from "./shaders/foam-update.wgsl";
import oceanPostShader from "./shaders/ocean-post.wgsl";
import oceanSkyShader from "./shaders/ocean-sky.wgsl";
import oceanWaterShader from "./shaders/ocean-water.wgsl";
import spectrumInitShader from "./shaders/spectrum-init.wgsl";
import spectrumTimeShader from "./shaders/spectrum-time.wgsl";
import surfaceBakeShader from "./shaders/surface-bake.wgsl";
import { loadStarAtlasImage } from "./star-atlas";
import type {
  OceanCameraPresetId,
  OceanDebugHandle,
  OceanKnobs,
  OceanSkyMode,
} from "./types";

const DPR_CAP = 2;
const MIN_DRS_SCALE = 0.5;
const MAX_DRS_SCALE = 1.0;
const TARGET_FRAME_MS = 16.67;
const BLOOM_LEVELS = 6;
const WATER_RINGS = 384;
const WATER_SEGMENTS = 512;
const WATER_VERTICES = 6 * WATER_RINGS * WATER_SEGMENTS;
const FOAM_MAP_SIZE = 1024;
const FOAM_THRESHOLD = 0.9;
const FOAM_SOFTNESS = 0.08;
const FOAM_LIFETIME_SEC = 5.0;
const HAZE_DISTANCE = 2500.0;
const BASE_ROUGHNESS = 0.22;
const MICRO_SCALE = 0.19;
const MICRO_ANGLE = (51 * Math.PI) / 180;
const MICRO_GAIN = 1.0;
const RIPPLE_GAIN = 1.5;
const NEAR_PLANE = 0.1;
// Wrap continuous wave time at 10 minutes so f32 dispersion phase stays crisp
const TIME_WRAP_MS = 600_000;

export interface OceanVgpuController {
  setKnobs: (knobs: OceanKnobs) => void;
  setPaused: (paused: boolean) => void;
  setAppearance: (isDark: boolean) => void;
  setLocation: (location: GeoLocation) => void;
  getDebugHandle: () => OceanDebugHandle;
  dispose: () => void;
}

interface MountOceanVgpuOptions {
  container: HTMLDivElement;
  canvas: HTMLCanvasElement;
  initialKnobs: OceanKnobs;
  initialPaused: boolean;
  initialIsDark: boolean;
  initialLocation: GeoLocation;
  onReady: (handle: OceanDebugHandle) => void;
  onUnavailable: () => void;
}

function fitEvenDimensions(
  rawW: number,
  rawH: number,
  maxDim: number,
): [number, number] {
  const rw = Math.max(1, rawW);
  const rh = Math.max(1, rawH);
  const fit = Math.min(1, maxDim / Math.max(rw, rh));
  const w = Math.max(64, Math.min(maxDim, Math.round(rw * fit) & ~1));
  const h = Math.max(64, Math.min(maxDim, Math.round(rh * fit) & ~1));
  return [w, h];
}

function readCssNumber(
  style: CSSStyleDeclaration,
  name: string,
  fallback: number,
): number {
  const raw = style.getPropertyValue(name).trim();
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function computeDaySunDirection(
  elevationDeg: number,
  azimuthDeg: number,
): [number, number, number] {
  const elev = (elevationDeg * Math.PI) / 180;
  const azim = (azimuthDeg * Math.PI) / 180;
  const cosE = Math.cos(elev);
  // Looking along -Z at heading = 0: +X is right, +Y is up, -Z is forward
  return [cosE * Math.sin(azim), Math.sin(elev), -cosE * Math.cos(azim)];
}

function buildCameraBasis(
  width: number,
  height: number,
  camY: number,
  pitchRad: number,
  headingRad: number,
  focal: number,
): {
  viewProjection: Float32Array;
  eye: [number, number, number];
  rayForward: [number, number, number];
  rayRight: [number, number, number];
  rayUp: [number, number, number];
} {
  const aspect = width / Math.max(height, 1);
  const refDim =
    width < height
      ? width * Math.pow(height / Math.max(width, 1), 0.42)
      : height;
  const tanY = (0.5 * height) / Math.max(refDim * focal, 1e-4);
  const f = 1 / tanY;

  const sinP = Math.sin(pitchRad);
  const cosP = Math.cos(pitchRad);
  const sinH = Math.sin(headingRad);
  const cosH = Math.cos(headingRad);

  // Heading clockwise from True North (-Z): right = (cosH, 0, sinH), forward = (sinH*cosP, sinP, -cosH*cosP)
  const right: [number, number, number] = [cosH, 0, sinH];
  const forward: [number, number, number] = [sinH * cosP, sinP, -cosH * cosP];
  // up = cross(right, forward)
  const up: [number, number, number] = [-sinH * sinP, cosP, cosH * sinP];
  const eye: [number, number, number] = [0, camY, 0];

  const dotRightEye = right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2];
  const dotUpEye = up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2];
  const dotFwdEye =
    forward[0] * eye[0] + forward[1] * eye[1] + forward[2] * eye[2];

  // Column-major view matrix (rows: right, up, -forward)
  const view = [
    right[0],
    up[0],
    -forward[0],
    0,
    right[1],
    up[1],
    -forward[1],
    0,
    right[2],
    up[2],
    -forward[2],
    0,
    -dotRightEye,
    -dotUpEye,
    dotFwdEye,
    1,
  ];

  // Column-major reversed-Z infinite far projection (near -> 1, inf -> 0)
  const projection = [
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    0,
    -1,
    0,
    0,
    NEAR_PLANE,
    0,
  ];

  const viewProjection = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += projection[k * 4 + row]! * view[col * 4 + k]!;
      }
      viewProjection[col * 4 + row] = sum;
    }
  }

  return {
    viewProjection,
    eye,
    rayForward: forward,
    rayRight: [
      right[0] * tanY * aspect,
      right[1] * tanY * aspect,
      right[2] * tanY * aspect,
    ],
    rayUp: [up[0] * tanY, up[1] * tanY, up[2] * tanY],
  };
}

function uploadMipmappedStarAtlas(gpu: Gpu, img: HTMLImageElement): Texture {
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  const mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;

  const tex = texture(gpu, {
    kind: "2d",
    size: [width, height],
    format: "rgba8unorm-srgb",
    mipLevelCount,
    usage: ["texture_binding", "copy_dst", "render_attachment"],
    label: "ocean-nasa-stars",
  });

  gpu.gpu.queue.copyExternalImageToTexture(
    { source: img, flipY: false },
    { texture: tex.gpu, mipLevel: 0 },
    [width, height],
  );

  let srcW = width;
  let srcH = height;
  let srcCanvas: HTMLCanvasElement | HTMLImageElement = img;

  for (let level = 1; level < mipLevelCount; level++) {
    const nextW = Math.max(1, srcW >> 1);
    const nextH = Math.max(1, srcH >> 1);
    const canvas = document.createElement("canvas");
    canvas.width = nextW;
    canvas.height = nextH;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(srcCanvas, 0, 0, nextW, nextH);
      gpu.gpu.queue.copyExternalImageToTexture(
        { source: canvas, flipY: false },
        { texture: tex.gpu, mipLevel: level },
        [nextW, nextH],
      );
    }
    srcCanvas = canvas;
    srcW = nextW;
    srcH = nextH;
  }

  return tex;
}

export function mountOceanVgpu({
  container,
  canvas,
  initialKnobs,
  initialPaused,
  initialIsDark,
  initialLocation,
  onReady,
  onUnavailable,
}: MountOceanVgpuOptions): OceanVgpuController {
  let disposed = false;
  let rafId = 0;
  let isVisible = true;
  let gpu: Gpu | null = null;
  let surf: Surface | null = null;

  let knobs: OceanKnobs = initialKnobs;
  let paused = initialPaused;
  let isDark = initialIsDark;
  let location: GeoLocation = initialLocation;
  let simTimeMs = 0;
  let prevRafNow = 0;

  let baseW = 640;
  let baseH = 400;
  let renderW = 640;
  let renderH = 400;
  let maxTexDim = 4096;
  let resScale = MAX_DRS_SCALE;
  let safeCeiling = MAX_DRS_SCALE;
  let drsCooldown = 0;
  let slowStreak = 0;
  let goodStreak = 0;
  let emaDt = TARGET_FRAME_MS;
  let lastResizeAt = 0;
  let resizeSettlePending = false;
  let wavesReady = false;
  let starAtlasReady = false;
  let liveFps = 60;
  let fpsFrames = 0;
  let fpsMark = performance.now();
  let lastWind = -1;
  let lastWaveHeight = -1;
  let lastChop = -1;
  let lastSkySunY = Number.NaN;
  let foamResetPending = true;
  let slopeVariance: [number, number, number] = computeOceanSlopeVariance(
    initialKnobs.windSpeed,
    initialKnobs.waveHeight,
  );
  let frameCounter = 0;

  let renderStep: (
    timeMs: number,
    deltaSec: number,
    targetOverride?: Target,
    overrideDims?: [number, number],
    cameraOverride?: OceanCameraPresetId,
    skyOverride?: Exclude<OceanSkyMode, "auto">,
    forceFoamReset?: boolean,
  ) => void = () => {};
  let redrawOnly: (w: number, h: number) => void = () => {};
  let captureOffscreen: (
    w: number,
    h: number,
    timeMs: number,
    camera?: OceanCameraPresetId,
    skyOverride?: Exclude<OceanSkyMode, "auto">,
  ) => Promise<string | null> = async () => null;

  const getEffectiveKnobs = (): OceanKnobs => {
    const style = getComputedStyle(container);
    return {
      ...knobs,
      speed: readCssNumber(style, "--ocean-speed", knobs.speed),
      choppiness: readCssNumber(style, "--ocean-chop", knobs.choppiness),
      waveHeight: readCssNumber(style, "--ocean-amplitude", knobs.waveHeight),
      windSpeed: readCssNumber(style, "--ocean-wind", knobs.windSpeed),
      sunElevation: readCssNumber(
        style,
        "--ocean-sun-elevation",
        knobs.sunElevation,
      ),
      sunAzimuth: readCssNumber(style, "--ocean-sun-azimuth", knobs.sunAzimuth),
      foam: readCssNumber(style, "--ocean-foam", knobs.foam),
      clouds: readCssNumber(style, "--ocean-clouds", knobs.clouds),
      exposure: readCssNumber(style, "--ocean-exposure", knobs.exposure),
    };
  };

  const updateDrs = (dt: number, now: number) => {
    if (dt <= 0 || dt > 250 || now - lastResizeAt < 350) return;
    emaDt = emaDt * 0.78 + dt * 0.22;
    if (drsCooldown > 0) {
      drsCooldown -= 1;
      return;
    }
    if (dt > 19.0) slowStreak += 1;
    else slowStreak = 0;

    if ((emaDt > 17.6 || slowStreak >= 2) && resScale > MIN_DRS_SCALE) {
      const worst = Math.max(emaDt, dt);
      const factor = Math.max(0.78, Math.min(0.92, Math.sqrt(15.6 / worst)));
      const next = Math.max(
        MIN_DRS_SCALE,
        Math.round(resScale * factor * 100) / 100,
      );
      if (next < resScale) {
        safeCeiling = Math.min(
          safeCeiling,
          Math.max(MIN_DRS_SCALE, Number((resScale - 0.04).toFixed(2))),
        );
        resScale = next;
        drsCooldown = 18;
        slowStreak = 0;
        goodStreak = 0;
        emaDt = TARGET_FRAME_MS;
      }
      return;
    }

    if (emaDt < 16.85 && dt < 17.8) {
      goodStreak += 1;
      if (goodStreak >= 180 && resScale < safeCeiling) {
        resScale = Math.min(
          safeCeiling,
          Math.round((resScale + 0.03) * 100) / 100,
        );
        drsCooldown = 24;
        goodStreak = 0;
      }
    } else {
      goodStreak = 0;
    }
  };

  const computeDesiredSize = (now: number): [number, number] => {
    if (resizeSettlePending && now - lastResizeAt >= 400) {
      resizeSettlePending = false;
      safeCeiling = MAX_DRS_SCALE;
      if (baseW * baseH <= 1.6e6 && resScale < MAX_DRS_SCALE) {
        resScale = MAX_DRS_SCALE;
        drsCooldown = 12;
      }
    }
    return fitEvenDimensions(baseW * resScale, baseH * resScale, maxTexDim);
  };

  const syncSurfaceSize = (nextW: number, nextH: number) => {
    const [w, h] = fitEvenDimensions(nextW, nextH, maxTexDim);
    renderW = w;
    renderH = h;
    if (surf && !surf.disposed) {
      const [curW, curH] = surf.size;
      if (curW !== w || curH !== h) {
        surf.resize([w, h]);
      }
    }
  };

  const tick = (now: number) => {
    rafId = 0;
    if (disposed || !isVisible || !gpu || gpu.disposed) return;

    if (!paused) {
      const effective = getEffectiveKnobs();
      let deltaSec = 0;
      if (prevRafNow > 0) {
        const dt = now - prevRafNow;
        updateDrs(dt, now);
        const clampedDt = Math.min(dt, 100);
        deltaSec = (clampedDt * effective.speed) / 1000;
        simTimeMs =
          (((simTimeMs + clampedDt * effective.speed) % TIME_WRAP_MS) +
            TIME_WRAP_MS) %
          TIME_WRAP_MS;
      }
      prevRafNow = now;

      const [tw, th] = computeDesiredSize(now);
      syncSurfaceSize(tw, th);
      renderStep(simTimeMs, deltaSec);

      fpsFrames += 1;
      const elapsed = now - fpsMark;
      if (elapsed >= 500) {
        const instFps = emaDt > 0 ? 1000 / emaDt : 60;
        const winFps = (fpsFrames * 1000) / elapsed;
        liveFps = Math.min(instFps, winFps > 0 ? winFps : instFps);
        fpsFrames = 0;
        fpsMark = now;
      }

      rafId = requestAnimationFrame(tick);
    } else {
      prevRafNow = 0;
    }
  };

  const kickLoop = () => {
    if (disposed || !isVisible || !gpu || gpu.disposed) return;
    if (!paused && rafId === 0) {
      prevRafNow = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  const buildDebugHandle = (): OceanDebugHandle => ({
    get ready() {
      return wavesReady && !disposed;
    },
    backend: "webgpu",
    get width() {
      return renderW;
    },
    get height() {
      return renderH;
    },
    get fps() {
      return liveFps;
    },
    get timeMs() {
      return simTimeMs;
    },
    get camera() {
      return knobs.camera;
    },
    get skyMode() {
      return knobs.skyMode;
    },
    get starAtlasReady() {
      return starAtlasReady;
    },
    renderAt: async (timeMs: number, camera?: OceanCameraPresetId) => {
      if (disposed || !gpu || gpu.disposed) return;
      simTimeMs = ((timeMs % TIME_WRAP_MS) + TIME_WRAP_MS) % TIME_WRAP_MS;
      if (camera) {
        knobs = { ...knobs, camera };
      }
      renderStep(simTimeMs, 0, undefined, undefined, camera, undefined, true);
      await gpu.gpu.queue.onSubmittedWorkDone();
    },
    capturePngDataUrl: async (
      w: number,
      h: number,
      timeMs: number,
      camera?: OceanCameraPresetId,
      skyOverride?: Exclude<OceanSkyMode, "auto">,
    ) => captureOffscreen(w, h, timeMs, camera, skyOverride),
  });

  const resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (!entry) return;
    const { width, height } = entry.contentRect;
    if (width <= 0 || height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    const [nw, nh] = fitEvenDimensions(width * dpr, height * dpr, maxTexDim);
    if (nw !== baseW || nh !== baseH) {
      baseW = nw;
      baseH = nh;
      lastResizeAt = performance.now();
      drsCooldown = 20;
      slowStreak = 0;
      goodStreak = 0;
      emaDt = TARGET_FRAME_MS;
      resizeSettlePending = true;
    }

    if (wavesReady) {
      const [tw, th] = computeDesiredSize(performance.now());
      if (tw !== renderW || th !== renderH) {
        redrawOnly(tw, th);
      }
    }
  });
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      isVisible = Boolean(entry?.isIntersecting);
      if (isVisible) {
        if (wavesReady) {
          renderStep(simTimeMs, 0);
        }
        kickLoop();
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    { threshold: 0.01 },
  );
  intersectionObserver.observe(container);

  const fail = () => {
    if (!disposed) {
      onUnavailable();
    }
  };

  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    fail();
  } else {
    const starAtlasPromise = loadStarAtlasImage().catch(() => null);

    (async () => {
      try {
        const initializedGpu = await init({
          powerPreference: "high-performance",
          label: "ocean-vgpu",
        });

        if (disposed) {
          initializedGpu.dispose();
          return;
        }

        gpu = initializedGpu;
        gpu.onError((err) => {
          if (disposed) return;
          if (process.env.NODE_ENV !== "production") {
            console.warn("[ocean-vgpu] gpu.onError:", err.code, err.where);
          }
          fail();
        });

        maxTexDim = initializedGpu.gpu.limits.maxTextureDimension2D || 4096;

        const rect = container.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
        [baseW, baseH] = fitEvenDimensions(
          (rect.width || window.innerWidth) * dpr,
          (rect.height || window.innerHeight) * dpr,
          maxTexDim,
        );
        [renderW, renderH] = fitEvenDimensions(
          baseW * resScale,
          baseH * resScale,
          maxTexDim,
        );

        surf = surface(gpu, canvas, {
          autoResize: false,
          alphaMode: "opaque",
          clearColor: [0, 0, 0, 1],
          size: [renderW, renderH],
          dpr: 1,
          label: "ocean-surface",
        });

        const makeFieldTex = (label: string) =>
          texture(gpu!, {
            kind: "2d",
            size: [OCEAN_GRID_SIZE, OCEAN_GRID_SIZE],
            format: "rgba16float",
            usage: ["storage_binding", "texture_binding"],
            label,
          });
        const field0Tex = makeFieldTex("ocean-field0");
        const field1Tex = makeFieldTex("ocean-field1");
        const field2Tex = makeFieldTex("ocean-field2");

        // Persistent split-precision Jacobian foam history (1024^2 rg16float ping-pong)
        const foamPair: PingPongTargets = pingPong(
          gpu,
          FOAM_MAP_SIZE,
          FOAM_MAP_SIZE,
          {
            format: "rg16float",
            clearColor: [0, 0, 0, 0],
            label: "ocean-foam",
          },
        );

        // Physical maritime atmosphere LUTs
        const transTex = texture(gpu, {
          kind: "2d",
          size: [256, 64],
          format: "rgba16float",
          usage: ["storage_binding", "texture_binding"],
          label: "ocean-atmo-trans",
        });
        const msTex = texture(gpu, {
          kind: "2d",
          size: [32, 32],
          format: "rgba16float",
          usage: ["storage_binding", "texture_binding"],
          label: "ocean-atmo-ms",
        });
        const skyViewTex = texture(gpu, {
          kind: "2d",
          size: [256, 144],
          format: "rgba16float",
          usage: ["storage_binding", "texture_binding"],
          label: "ocean-atmo-skyview",
        });

        let starTex = texture(gpu, {
          kind: "2d",
          size: [1, 1],
          format: "rgba8unorm-srgb",
          usage: ["texture_binding", "copy_dst"],
          label: "ocean-stars-placeholder",
        });
        gpu.gpu.queue.writeTexture(
          { texture: starTex.gpu },
          new Uint8Array([0, 0, 0, 255]),
          { bytesPerRow: 4, rowsPerImage: 1 },
          { width: 1, height: 1 },
        );

        const repeatSampler = sampler(gpu, {
          addressModeU: "repeat",
          addressModeV: "repeat",
          magFilter: "linear",
          minFilter: "linear",
        });
        const clampSampler = sampler(gpu, {
          addressModeU: "clamp-to-edge",
          addressModeV: "clamp-to-edge",
          magFilter: "linear",
          minFilter: "linear",
        });
        const starSampler = sampler(gpu, {
          addressModeU: "repeat",
          addressModeV: "clamp-to-edge",
          magFilter: "linear",
          minFilter: "linear",
          mipmapFilter: "linear",
        });

        const gridCells = OCEAN_GRID_SIZE * OCEAN_GRID_SIZE;
        // 3 cascades x vec4<f32> (h0(k), conj(h0(-k)))
        const initialSpectrumBuf = storage(
          gpu,
          3 * gridCells * 16,
          "read-write",
        );
        // 3 cascades x 3 fields (h, dx, dz) x vec2<f32>
        const fftBufA = storage(gpu, 9 * gridCells * 8, "read-write");
        const fftBufB = storage(gpu, 9 * gridCells * 8, "read-write");

        const spectrumUniforms = uniforms(gpu, {
          controls: [
            OCEAN_BASE_WIND_SPEED * knobs.windSpeed,
            OCEAN_SMALL_WAVE_CUTOFF,
            OCEAN_GRAVITY,
            OCEAN_JONSWAP_GAMMA,
          ],
          windAmp: [
            OCEAN_WIND_DIR[0],
            OCEAN_WIND_DIR[1],
            OCEAN_BASE_AMPLITUDE,
            OCEAN_REF_PATCH_SIZE,
          ],
          patchSizes: [
            OCEAN_PATCH_SIZES[0],
            OCEAN_PATCH_SIZES[1],
            OCEAN_PATCH_SIZES[2],
            0,
          ],
          bandEdges: [
            OCEAN_BAND_EDGES[0],
            OCEAN_BAND_EDGES[1],
            OCEAN_BAND_EDGES[2],
            1e30,
          ],
        });
        const evolveUniforms = uniforms(gpu, {
          timing: [0, OCEAN_GRAVITY, 0, 0],
          patchSizes: [
            OCEAN_PATCH_SIZES[0],
            OCEAN_PATCH_SIZES[1],
            OCEAN_PATCH_SIZES[2],
            0,
          ],
        });
        const bakeUniforms = uniforms(gpu, {
          scales: [
            OCEAN_BASE_HEIGHT_SCALE * knobs.waveHeight,
            OCEAN_BASE_CHOPPY_SCALE * knobs.choppiness,
            0,
            0,
          ],
        });
        const foamUniforms = uniforms(gpu, {
          params: [OCEAN_PATCH_SIZES[0], FOAM_THRESHOLD, FOAM_SOFTNESS, 1.0],
          flags: [1, 0, 0, 0],
        });
        const skyViewUniforms = uniforms(gpu, {
          sunHaze: [0, 0.2, 0.98, 1.0],
        });

        const initCam = buildCameraBasis(
          renderW,
          renderH,
          OCEAN_CAMERA_PRESETS[knobs.camera].height,
          Math.atan2(
            OCEAN_CAMERA_PRESETS[knobs.camera].pitchSin,
            OCEAN_CAMERA_PRESETS[knobs.camera].pitchCos,
          ),
          0,
          OCEAN_CAMERA_PRESETS[knobs.camera].focal,
        );
        const sceneUniforms = uniforms(gpu, {
          viewProjection: initCam.viewProjection,
          cameraPosTime: [initCam.eye[0], initCam.eye[1], initCam.eye[2], 0],
          rayRightHaze: [
            initCam.rayRight[0],
            initCam.rayRight[1],
            initCam.rayRight[2],
            HAZE_DISTANCE,
          ],
          rayUpRough: [
            initCam.rayUp[0],
            initCam.rayUp[1],
            initCam.rayUp[2],
            BASE_ROUGHNESS,
          ],
          rayForwardExp: [
            initCam.rayForward[0],
            initCam.rayForward[1],
            initCam.rayForward[2],
            1.1,
          ],
          sunDir: [0.24, 0.182, -0.9535, 14.0],
          moonDir: [0, -1, 0, 0.0046],
          moonLight: [0, 1, 0, 0.5],
          eqRowX: [1, 0, 0, 0],
          eqRowY: [0, 1, 0, 0],
          eqRowZ: [0, 0, 1, 0],
          night: [0, 0, 0, 0],
          slopeVariance: [
            slopeVariance[0],
            slopeVariance[1],
            slopeVariance[2],
            knobs.foam,
          ],
          patchSizes: [
            OCEAN_PATCH_SIZES[0],
            OCEAN_PATCH_SIZES[1],
            OCEAN_PATCH_SIZES[2],
            knobs.clouds,
          ],
          windMicro: [
            OCEAN_WIND_DIR[0],
            OCEAN_WIND_DIR[1],
            MICRO_SCALE,
            MICRO_GAIN,
          ],
          microRotGain: [
            Math.cos(MICRO_ANGLE),
            Math.sin(MICRO_ANGLE),
            RIPPLE_GAIN,
            0,
          ],
        });

        // Compute kernels
        const atmoTransComp = compute(gpu, atmoTransmittanceShader, {
          set: { transOut: transTex },
          label: "ocean-atmo-trans",
        });
        const atmoMsComp = compute(gpu, atmoMultiscatterShader, {
          set: { transTex, clampSampler, msOut: msTex },
          label: "ocean-atmo-ms",
        });
        const atmoSkyViewComp = compute(gpu, atmoSkyviewShader, {
          set: {
            skyCfg: skyViewUniforms,
            transTex,
            msTex,
            clampSampler,
            skyViewOut: skyViewTex,
          },
          label: "ocean-atmo-skyview",
        });
        const spectrumInitComp = compute(gpu, spectrumInitShader, {
          set: { cfg: spectrumUniforms, initialSpectrum: initialSpectrumBuf },
          label: "ocean-spectrum-init",
        });
        const spectrumTimeComp = compute(gpu, spectrumTimeShader, {
          set: {
            evo: evolveUniforms,
            initialSpectrum: initialSpectrumBuf,
            spectralFields: fftBufA,
          },
          label: "ocean-spectrum-time",
        });
        const fftRowComp = compute(gpu, fft256Shader, {
          set: { fftInput: fftBufA, fftOutput: fftBufB },
          label: "ocean-fft-rows",
        });
        const fftColComp = compute(gpu, fft256Shader, {
          set: { fftInput: fftBufB, fftOutput: fftBufA },
          label: "ocean-fft-cols",
        });
        const surfaceBakeComp = compute(gpu, surfaceBakeShader, {
          set: {
            bake: bakeUniforms,
            spatialFields: fftBufA,
            field0Out: field0Tex,
            field1Out: field1Tex,
            field2Out: field2Tex,
          },
          label: "ocean-surface-bake",
        });

        const foamUpdateEffect = effect(gpu, foamUpdateShader, {
          set: {
            cfg: foamUniforms,
            field0Tex,
            prevFoamTex: foamPair.read,
            repeatSampler,
          },
          label: "ocean-foam-update",
        });

        // HDR target with reversed-Z depth32float for sky triangle + radial water mesh
        const g = gpu;
        let hdrW = Math.max(64, renderW);
        let hdrH = Math.max(64, renderH);
        const hdrTarget = target(g, {
          size: [hdrW, hdrH],
          format: "rgba16float",
          depth: "depth32float",
          label: "ocean-hdr",
        });

        const skyDraw: Draw = draw(g, {
          shader: oceanSkyShader,
          vertices: 3,
          depth: false,
          label: "ocean-sky",
          set: {
            scene: sceneUniforms,
            clampSampler,
            starSampler,
            transTex,
            skyViewTex,
            starTex,
          },
        });

        const waterDraw: Draw = draw(g, {
          shader: oceanWaterShader,
          vertices: WATER_VERTICES,
          cull: "none",
          depth: { compare: "greater" },
          label: "ocean-water",
          set: {
            scene: sceneUniforms,
            repeatSampler,
            clampSampler,
            starSampler,
            field0Tex,
            field1Tex,
            field2Tex,
            foamTex: foamPair.read,
            transTex,
            skyViewTex,
            starTex,
          },
        });

        // 6-level dual-filter Karis-averaged bloom chain + highlight-knee AgX composite
        const bloomDownTargets: Target[] = [];
        const bloomUpTargets: Target[] = [];
        const bloomDownUniformsList = Array.from({ length: BLOOM_LEVELS }, () =>
          uniforms(g, {
            texel: [0, 0, 0, 0] as [number, number, number, number],
            invDst: [0, 0, 0, 0] as [number, number, number, number],
          }),
        );
        const bloomUpUniformsList = Array.from(
          { length: BLOOM_LEVELS - 1 },
          () =>
            uniforms(g, {
              texel: [0, 0, 0, 0] as [number, number, number, number],
              invDst: [0, 0, 0, 0] as [number, number, number, number],
            }),
        );

        for (let m = 0; m < BLOOM_LEVELS; m++) {
          const bw = Math.max(1, hdrW >> (m + 1));
          const bh = Math.max(1, hdrH >> (m + 1));
          bloomDownTargets.push(
            target(g, {
              size: [bw, bh],
              format: "rgba16float",
              label: `ocean-bloom-down-${m}`,
            }),
          );
          if (m < BLOOM_LEVELS - 1) {
            bloomUpTargets.push(
              target(g, {
                size: [bw, bh],
                format: "rgba16float",
                label: `ocean-bloom-up-${m}`,
              }),
            );
          }
        }

        const bloomDownEffects = bloomDownTargets.map((_, m) =>
          effect(g, bloomDownShader, {
            set: {
              cfg: bloomDownUniformsList[m]!,
              srcTex: m === 0 ? hdrTarget : bloomDownTargets[m - 1]!,
              linearSampler: clampSampler,
            },
            label: `ocean-bloom-down-fx-${m}`,
          }),
        );

        const bloomUpEffects = bloomUpTargets.map((_, m) =>
          effect(g, bloomUpShader, {
            set: {
              cfg: bloomUpUniformsList[m]!,
              loTex:
                m === BLOOM_LEVELS - 2
                  ? bloomDownTargets[BLOOM_LEVELS - 1]!
                  : bloomUpTargets[m + 1]!,
              hiTex: bloomDownTargets[m]!,
              linearSampler: clampSampler,
            },
            label: `ocean-bloom-up-fx-${m}`,
          }),
        );

        const postUniforms = uniforms(g, {
          p: [1.0, 0.06, 0, 0.14] as [number, number, number, number],
          q: [1.14, 1.05, 0.0, BLOOM_LEVELS] as [
            number,
            number,
            number,
            number,
          ],
        });
        const postEffect = effect(g, oceanPostShader, {
          set: {
            post: postUniforms,
            hdrTex: hdrTarget,
            bloomTex: bloomUpTargets[0]!,
            linearSampler: clampSampler,
          },
          label: "ocean-post",
        });

        const syncBloomSizes = (w: number, h: number, force = false) => {
          const nw = Math.max(2, w);
          const nh = Math.max(2, h);
          if (!force && nw === hdrW && nh === hdrH) return;
          hdrW = nw;
          hdrH = nh;
          hdrTarget.resize([nw, nh]);
          let prevW = nw;
          let prevH = nh;
          for (let m = 0; m < BLOOM_LEVELS; m++) {
            const bw = Math.max(1, nw >> (m + 1));
            const bh = Math.max(1, nh >> (m + 1));
            bloomDownTargets[m]!.resize([bw, bh]);
            bloomDownUniformsList[m]!.set({
              texel: [1 / prevW, 1 / prevH, m === 0 ? 1 : 0, 0],
              invDst: [1 / bw, 1 / bh, 0, 0],
            });
            if (m < BLOOM_LEVELS - 1) {
              bloomUpTargets[m]!.resize([bw, bh]);
              const loW = Math.max(1, nw >> (m + 2));
              const loH = Math.max(1, nh >> (m + 2));
              bloomUpUniformsList[m]!.set({
                texel: [1 / loW, 1 / loH, 1.0, 1.0],
                invDst: [1 / bw, 1 / bh, 0, 0],
              });
            }
            prevW = bw;
            prevH = bh;
          }
        };
        syncBloomSizes(hdrW, hdrH, true);

        await Promise.all([
          atmoTransComp.compile(),
          atmoMsComp.compile(),
          atmoSkyViewComp.compile(),
          spectrumInitComp.compile(),
          spectrumTimeComp.compile(),
          fftRowComp.compile(),
          fftColComp.compile(),
          surfaceBakeComp.compile(),
          foamUpdateEffect.compile(foamPair.write),
          skyDraw.compile(hdrTarget),
          waterDraw.compile(hdrTarget),
          ...bloomDownEffects.map((fx, m) => fx.compile(bloomDownTargets[m]!)),
          ...bloomUpEffects.map((fx, m) => fx.compile(bloomUpTargets[m]!)),
          postEffect.compile(surf),
        ]);

        if (disposed || gpu.disposed) return;

        // Bake maritime transmittance & multi-scatter LUTs once on GPU
        frame(gpu, (f) => {
          f.computePass({ label: "ocean-static-luts" }, (pass) => {
            pass.dispatch(atmoTransComp, 32, 8, 1);
            pass.dispatch(atmoMsComp, 4, 4, 1);
          });
          // Clear both foam ping-pong halves cleanly
          f.pass({ target: foamPair.read, clear: [0, 0, 0, 0] }, () => {});
          f.pass({ target: foamPair.write, clear: [0, 0, 0, 0] }, () => {});
        });

        // Swap in full NASA SVS 2020 star atlas when loaded
        void starAtlasPromise.then((img) => {
          if (!img || disposed || !gpu || gpu.disposed) return;
          const prevStarTex = starTex;
          starTex = uploadMipmappedStarAtlas(gpu, img);
          skyDraw.set({ starTex });
          waterDraw.set({ starTex });
          prevStarTex.destroy();
          starAtlasReady = true;
          if (wavesReady) {
            redrawOnly(renderW, renderH);
          }
        });

        const syncRenderUniforms = (
          w: number,
          h: number,
          timeSec: number,
          effective: OceanKnobs,
          cameraOverride?: OceanCameraPresetId,
          skyOverride?: Exclude<OceanSkyMode, "auto">,
        ) => {
          const camPreset =
            OCEAN_CAMERA_PRESETS[cameraOverride ?? effective.camera];
          const resolved = resolveOceanSky(
            effective,
            isDark,
            new Date(),
            location,
            skyOverride,
          );
          const { celestial } = resolved;

          const sunVec = resolved.isAstronomical
            ? celestial.moon.sunDirection
            : computeDaySunDirection(
                effective.sunElevation,
                effective.sunAzimuth,
              );

          const needSkyLut =
            !Number.isFinite(lastSkySunY) ||
            Math.abs(sunVec[1] - lastSkySunY) > 1e-4;

          if (needSkyLut) {
            lastSkySunY = sunVec[1];
            skyViewUniforms.set({
              sunHaze: [sunVec[0], sunVec[1], sunVec[2], 1.0],
            });
          }

          const pitchLift = resolved.isAstronomical
            ? celestial.isNight
              ? 0.14
              : 0.06
            : 0.04;
          const basePitch = Math.atan2(camPreset.pitchSin, camPreset.pitchCos);
          const adjPitch = basePitch + pitchLift;
          const focal = resolved.isAstronomical
            ? camPreset.focal * 0.72
            : camPreset.focal * 0.86;
          // Keep eye safely above largest displaced wave crests
          const safeCamY = Math.max(
            camPreset.height,
            2.8 * Math.max(1.0, effective.waveHeight),
          );

          const cam = buildCameraBasis(
            w,
            h,
            safeCamY,
            adjPitch,
            resolved.headingRad,
            focal,
          );

          const nightAdapt = resolved.isAstronomical
            ? celestial.nightAdaptation
            : 0;

          sceneUniforms.set({
            viewProjection: cam.viewProjection,
            cameraPosTime: [cam.eye[0], cam.eye[1], cam.eye[2], timeSec],
            rayRightHaze: [
              cam.rayRight[0],
              cam.rayRight[1],
              cam.rayRight[2],
              HAZE_DISTANCE,
            ],
            rayUpRough: [
              cam.rayUp[0],
              cam.rayUp[1],
              cam.rayUp[2],
              BASE_ROUGHNESS,
            ],
            rayForwardExp: [
              cam.rayForward[0],
              cam.rayForward[1],
              cam.rayForward[2],
              resolved.exposure,
            ],
            sunDir: [
              sunVec[0],
              sunVec[1],
              sunVec[2],
              resolved.sunIlluminanceScale,
            ],
            moonDir: resolved.isAstronomical
              ? [
                  celestial.moon.moonDirection[0],
                  celestial.moon.moonDirection[1],
                  celestial.moon.moonDirection[2],
                  celestial.moon.angularRadiusRad,
                ]
              : [0, -1, 0, 0.0046],
            moonLight: resolved.isAstronomical
              ? [
                  celestial.moon.illuminationDirection[0],
                  celestial.moon.illuminationDirection[1],
                  celestial.moon.illuminationDirection[2],
                  celestial.moon.illuminatedFraction,
                ]
              : [0, 1, 0, 0],
            eqRowX: [
              celestial.eqRowX[0],
              celestial.eqRowX[1],
              celestial.eqRowX[2],
              0,
            ],
            eqRowY: [
              celestial.eqRowY[0],
              celestial.eqRowY[1],
              celestial.eqRowY[2],
              0,
            ],
            eqRowZ: [
              celestial.eqRowZ[0],
              celestial.eqRowZ[1],
              celestial.eqRowZ[2],
              0,
            ],
            night: resolved.isAstronomical
              ? [
                  celestial.starVisibility,
                  celestial.moonSurfaceRadiance,
                  resolved.starRadianceScale,
                  celestial.earthshineScale,
                ]
              : [0, 0, 0, 0],
            slopeVariance: [
              slopeVariance[0],
              slopeVariance[1],
              slopeVariance[2],
              effective.foam,
            ],
            patchSizes: [
              OCEAN_PATCH_SIZES[0],
              OCEAN_PATCH_SIZES[1],
              OCEAN_PATCH_SIZES[2],
              resolved.cloudCoverage,
            ],
            windMicro: [
              OCEAN_WIND_DIR[0],
              OCEAN_WIND_DIR[1],
              MICRO_SCALE,
              MICRO_GAIN,
            ],
            microRotGain: [
              Math.cos(MICRO_ANGLE),
              Math.sin(MICRO_ANGLE),
              RIPPLE_GAIN,
              nightAdapt,
            ],
          });

          syncBloomSizes(w, h);
          const bloomStrength = resolved.isAstronomical
            ? 0.085 - 0.038 * nightAdapt
            : 0.045;
          // Warm-neutral in daylight/sunset, cool marine white balance under night sky
          const warmth = resolved.isAstronomical
            ? 0.015 - 0.16 * nightAdapt
            : 0.015;
          const saturation = resolved.isAstronomical
            ? 1.18 - 0.1 * nightAdapt
            : 1.22;
          postUniforms.set({
            p: [1.0, bloomStrength, frameCounter % 64, 0.16],
            q: [saturation, 1.06, warmth, BLOOM_LEVELS],
          });

          return { needSkyLut };
        };

        const encodeRenderPasses = (f: Frame, drawTarget: Target | Surface) => {
          f.pass({ target: hdrTarget, clearDepth: 0 }, (pass) => {
            pass.draw(skyDraw);
            pass.draw(waterDraw);
          });
          for (let m = 0; m < BLOOM_LEVELS; m++) {
            f.pass(
              { target: bloomDownTargets[m]!, clear: false },
              bloomDownEffects[m]!,
            );
          }
          for (let m = BLOOM_LEVELS - 2; m >= 0; m--) {
            f.pass(
              { target: bloomUpTargets[m]!, clear: false },
              bloomUpEffects[m]!,
            );
          }
          f.pass({ target: drawTarget, clear: false }, postEffect);
        };

        const syncWaveParams = (effective: OceanKnobs) => {
          const windChanged = Math.abs(effective.windSpeed - lastWind) > 1e-4;
          const heightChanged =
            Math.abs(effective.waveHeight - lastWaveHeight) > 1e-4;
          const chopChanged = Math.abs(effective.choppiness - lastChop) > 1e-4;

          if (windChanged || heightChanged) {
            slopeVariance = computeOceanSlopeVariance(
              effective.windSpeed,
              effective.waveHeight,
            );
          }
          if (windChanged) {
            lastWind = effective.windSpeed;
            spectrumUniforms.set({
              controls: [
                OCEAN_BASE_WIND_SPEED * effective.windSpeed,
                OCEAN_SMALL_WAVE_CUTOFF,
                OCEAN_GRAVITY,
                OCEAN_JONSWAP_GAMMA,
              ],
            });
          }
          if (heightChanged || chopChanged) {
            lastWaveHeight = effective.waveHeight;
            lastChop = effective.choppiness;
            bakeUniforms.set({
              scales: [
                OCEAN_BASE_HEIGHT_SCALE * effective.waveHeight,
                OCEAN_BASE_CHOPPY_SCALE * effective.choppiness,
                0,
                0,
              ],
            });
          }
          if (windChanged || heightChanged || chopChanged) {
            foamResetPending = true;
          }
          return { needSpectrumRebake: windChanged };
        };

        renderStep = (
          timeMs: number,
          deltaSec: number,
          targetOverride?: Target,
          overrideDims?: [number, number],
          cameraOverride?: OceanCameraPresetId,
          skyOverride?: Exclude<OceanSkyMode, "auto">,
          forceFoamReset = false,
        ) => {
          if (disposed || !gpu || gpu.disposed || !surf || surf.disposed) {
            return;
          }
          const effective = getEffectiveKnobs();
          const wrappedMs =
            ((timeMs % TIME_WRAP_MS) + TIME_WRAP_MS) % TIME_WRAP_MS;
          const timeSec = wrappedMs / 1000;
          const drawTarget = targetOverride ?? surf;
          const [tw, th] = overrideDims ?? [renderW, renderH];

          const { needSpectrumRebake } = syncWaveParams(effective);
          const resetFoam = forceFoamReset || foamResetPending;
          foamResetPending = false;

          evolveUniforms.set({
            timing: [timeSec, OCEAN_GRAVITY, 0, 0],
          });

          const decayFactor =
            deltaSec > 0 ? Math.exp(-deltaSec / FOAM_LIFETIME_SEC) : 1.0;
          foamUniforms.set({
            params: [
              OCEAN_PATCH_SIZES[0],
              FOAM_THRESHOLD,
              FOAM_SOFTNESS,
              decayFactor,
            ],
            flags: [resetFoam ? 1 : 0, 0, 0, 0],
          });

          frameCounter += 1;
          const { needSkyLut } = syncRenderUniforms(
            tw,
            th,
            timeSec,
            effective,
            cameraOverride,
            skyOverride,
          );

          foamUpdateEffect.set({ prevFoamTex: foamPair.read });

          frame(gpu, (f) => {
            f.computePass({ label: "ocean-sim-compute" }, (pass) => {
              if (needSkyLut) {
                pass.dispatch(atmoSkyViewComp, 32, 18, 1);
              }
              if (needSpectrumRebake) {
                pass.dispatch(spectrumInitComp, 16, 16, 3);
              }
              pass.dispatch(spectrumTimeComp, 16, 16, 3);
              pass.dispatch(fftRowComp, OCEAN_GRID_SIZE, 9, 1);
              pass.dispatch(fftColComp, OCEAN_GRID_SIZE, 9, 1);
              pass.dispatch(surfaceBakeComp, 16, 16, 1);
            });

            f.pass({ target: foamPair.write, clear: false }, foamUpdateEffect);
            foamPair.swap();
            waterDraw.set({ foamTex: foamPair.read });

            encodeRenderPasses(f, drawTarget);
          });
          wavesReady = true;
        };

        redrawOnly = (nextW: number, nextH: number) => {
          if (disposed || !gpu || gpu.disposed || !surf || surf.disposed) {
            return;
          }
          syncSurfaceSize(nextW, nextH);
          const effective = getEffectiveKnobs();
          const { needSkyLut } = syncRenderUniforms(
            renderW,
            renderH,
            simTimeMs / 1000,
            effective,
          );
          frame(gpu, (f) => {
            if (needSkyLut) {
              f.computePass({ label: "ocean-skyview" }, (pass) => {
                pass.dispatch(atmoSkyViewComp, 32, 18, 1);
              });
            }
            encodeRenderPasses(f, surf!);
          });
        };

        const runFoamWarmup = (
          targetTimeMs: number,
          steps: number,
          stepMs: number,
        ) => {
          if (!gpu || gpu.disposed) return;
          const effective = getEffectiveKnobs();
          const { needSpectrumRebake } = syncWaveParams(effective);
          for (let i = steps; i >= 1; i--) {
            const tStep = Math.max(0, targetTimeMs - i * stepMs);
            const wrappedMs =
              ((tStep % TIME_WRAP_MS) + TIME_WRAP_MS) % TIME_WRAP_MS;
            const isFirst = i === steps;
            evolveUniforms.set({
              timing: [wrappedMs / 1000, OCEAN_GRAVITY, 0, 0],
            });
            foamUniforms.set({
              params: [
                OCEAN_PATCH_SIZES[0],
                FOAM_THRESHOLD,
                FOAM_SOFTNESS,
                isFirst ? 1.0 : Math.exp(-(stepMs / 1000) / FOAM_LIFETIME_SEC),
              ],
              flags: [isFirst ? 1 : 0, 0, 0, 0],
            });
            foamUpdateEffect.set({ prevFoamTex: foamPair.read });
            frame(gpu, (f) => {
              f.computePass({ label: "ocean-foam-warmup" }, (pass) => {
                if (isFirst && needSpectrumRebake) {
                  pass.dispatch(spectrumInitComp, 16, 16, 3);
                }
                pass.dispatch(spectrumTimeComp, 16, 16, 3);
                pass.dispatch(fftRowComp, OCEAN_GRID_SIZE, 9, 1);
                pass.dispatch(fftColComp, OCEAN_GRID_SIZE, 9, 1);
                pass.dispatch(surfaceBakeComp, 16, 16, 1);
              });
              f.pass(
                { target: foamPair.write, clear: false },
                foamUpdateEffect,
              );
              foamPair.swap();
            });
          }
          foamResetPending = false;
        };

        captureOffscreen = async (
          w: number,
          h: number,
          timeMs: number,
          camera?: OceanCameraPresetId,
          skyOverride?: Exclude<OceanSkyMode, "auto">,
        ) => {
          if (disposed || !gpu || gpu.disposed) return null;
          const offscreen = target(gpu, {
            size: [w, h],
            format: "rgba8unorm",
            label: "ocean-capture",
          });
          try {
            // Warm up persistent foam trails across the 3.2 s leading up to timeMs (compute + foam only)
            runFoamWarmup(timeMs, 8, 400);
            renderStep(
              timeMs,
              0.4,
              offscreen,
              [w, h],
              camera,
              skyOverride,
              false,
            );
            const device = gpu.gpu;
            const bytesPerRow = Math.ceil((w * 4) / 256) * 256;
            const readBuf = device.createBuffer({
              size: bytesPerRow * h,
              usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
            });
            try {
              const enc = device.createCommandEncoder();
              enc.copyTextureToBuffer(
                { texture: offscreen.color.gpu },
                { buffer: readBuf, bytesPerRow },
                { width: w, height: h },
              );
              device.queue.submit([enc.finish()]);
              await readBuf.mapAsync(GPUMapMode.READ);
              const mapped = new Uint8Array(readBuf.getMappedRange());
              const outCanvas = document.createElement("canvas");
              outCanvas.width = w;
              outCanvas.height = h;
              const ctx = outCanvas.getContext("2d");
              if (!ctx) return null;
              const img = ctx.createImageData(w, h);
              for (let y = 0; y < h; y++) {
                img.data.set(
                  mapped.subarray(y * bytesPerRow, y * bytesPerRow + w * 4),
                  y * w * 4,
                );
              }
              readBuf.unmap();
              ctx.putImageData(img, 0, 0);
              return outCanvas.toDataURL("image/png");
            } finally {
              readBuf.destroy();
            }
          } finally {
            offscreen.color.destroy();
          }
        };

        // Seed foam trails with compute-only warmup, then render the first frame
        runFoamWarmup(simTimeMs, 4, 400);
        renderStep(simTimeMs, 0.4);
        onReady(buildDebugHandle());
        kickLoop();
      } catch (err) {
        if (process.env.NODE_ENV !== "production") {
          console.warn("[ocean-vgpu] init error:", err);
        }
        fail();
      }
    })();
  }

  return {
    setKnobs: (nextKnobs: OceanKnobs) => {
      knobs = nextKnobs;
      if (wavesReady && paused) {
        renderStep(simTimeMs, 0);
      }
    },
    setPaused: (nextPaused: boolean) => {
      paused = nextPaused;
      if (!paused) {
        kickLoop();
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    setAppearance: (nextIsDark: boolean) => {
      if (isDark === nextIsDark) return;
      isDark = nextIsDark;
      if (wavesReady) {
        redrawOnly(renderW, renderH);
      }
    },
    setLocation: (nextLocation: GeoLocation) => {
      location = nextLocation;
      if (wavesReady) {
        redrawOnly(renderW, renderH);
      }
    },
    getDebugHandle: buildDebugHandle,
    dispose: () => {
      disposed = true;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      if (surf && !surf.disposed) {
        surf.dispose();
        surf = null;
      }
      if (gpu && !gpu.disposed) {
        gpu.dispose();
        gpu = null;
      }
    },
  };
}
