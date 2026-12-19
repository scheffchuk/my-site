import {
  compute,
  effect,
  frame,
  init,
  sampler,
  storage,
  surface,
  target,
  texture,
  uniforms,
  type Frame,
  type Gpu,
  type Surface,
  type Target,
  type Texture,
} from "vgpu";
import type { GeoLocation } from "./astronomy";
import {
  computeBaseHorizonHaze,
  computeSunDirection,
  OCEAN_CAMERA_PRESETS,
  OCEAN_CASCADES,
  OCEAN_GRAVITY,
  OCEAN_GRID_SIZE,
  OCEAN_LOOP_MS,
  OCEAN_LOOP_SECONDS,
  resolveOceanSky,
} from "./data";
import atmoMultiscatterShader from "./shaders/atmo-multiscatter.wgsl";
import atmoSkyviewShader from "./shaders/atmo-skyview.wgsl";
import atmoTransmittanceShader from "./shaders/atmo-transmittance.wgsl";
import bloomDownShader from "./shaders/bloom-down.wgsl";
import bloomUpShader from "./shaders/bloom-up.wgsl";
import boundsDilateShader from "./shaders/bounds-dilate.wgsl";
import boundsGlobalShader from "./shaders/bounds-global.wgsl";
import boundsTilesShader from "./shaders/bounds-tiles.wgsl";
import fft256Shader from "./shaders/fft-256.wgsl";
import lutCapillaryShader from "./shaders/lut-capillary.wgsl";
import lutCloudFoamShader from "./shaders/lut-cloud-foam.wgsl";
import oceanPostShader from "./shaders/ocean-post.wgsl";
import oceanRenderShader from "./shaders/ocean-render.wgsl";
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

  // Upload mip 0 directly from the decoded image with top-left origin
  gpu.gpu.queue.copyExternalImageToTexture(
    { source: img, flipY: false },
    { texture: tex.gpu, mipLevel: 0 },
    [width, height],
  );

  // Build mip chain via high-quality 2D canvas downsampling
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
  let lastSkySunY = Number.NaN;
  let frameCounter = 0;

  const baseHaze = computeBaseHorizonHaze();

  let renderStep: (
    timeMs: number,
    targetOverride?: Target,
    overrideDims?: [number, number],
    cameraOverride?: OceanCameraPresetId,
    skyOverride?: Exclude<OceanSkyMode, "auto">,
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
      if (prevRafNow > 0) {
        const dt = now - prevRafNow;
        updateDrs(dt, now);
        const clampedDt = Math.min(dt, 100);
        simTimeMs =
          (((simTimeMs + clampedDt * effective.speed) % OCEAN_LOOP_MS) +
            OCEAN_LOOP_MS) %
          OCEAN_LOOP_MS;
      }
      prevRafNow = now;

      const [tw, th] = computeDesiredSize(now);
      syncSurfaceSize(tw, th);
      renderStep(simTimeMs);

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
      simTimeMs = ((timeMs % OCEAN_LOOP_MS) + OCEAN_LOOP_MS) % OCEAN_LOOP_MS;
      if (camera) {
        knobs = { ...knobs, camera };
      }
      renderStep(simTimeMs, undefined, undefined, camera);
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
          renderStep(simTimeMs);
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
    // Start loading NASA star atlas immediately in parallel with GPU init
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
        gpu.onError(() => {
          if (!disposed) fail();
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

        const lutTex = texture(gpu, {
          kind: "2d",
          size: [OCEAN_GRID_SIZE, OCEAN_GRID_SIZE],
          format: "rgba16float",
          usage: ["storage_binding", "texture_binding"],
          label: "ocean-lut",
        });
        const capTex = texture(gpu, {
          kind: "2d",
          size: [128, 128],
          format: "rgba16float",
          usage: ["storage_binding", "texture_binding"],
          label: "ocean-capillary",
        });
        const makeFieldTex = (label: string) =>
          texture(gpu!, {
            kind: "2d",
            size: [OCEAN_GRID_SIZE, OCEAN_GRID_SIZE],
            format: "rgba16float",
            usage: ["storage_binding", "texture_binding"],
            label,
          });
        const hd0Tex = makeFieldTex("ocean-hd0");
        const sl0Tex = makeFieldTex("ocean-sl0");
        const hd1Tex = makeFieldTex("ocean-hd1");
        const sl1Tex = makeFieldTex("ocean-sl1");

        // Cloudless physical atmosphere LUT textures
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

        // Placeholder 1x1 black star atlas swapped once NASA WebP finishes loading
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

        const linearSampler = sampler(gpu, {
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
        const initialSpectrumBuf = storage(
          gpu,
          2 * gridCells * 16,
          "read-write",
        );
        const fftBufA = storage(gpu, 6 * gridCells * 8, "read-write");
        const fftBufB = storage(gpu, 6 * gridCells * 8, "read-write");
        const tileBoundsBuf = storage(gpu, 1024 * 16, "read-write");
        const globalBoundsBuf = storage(gpu, 16, "read-write");
        const blockMaxBuf = storage(gpu, 1024 * 4, "read-write");
        const blockMinBuf = storage(gpu, 1024 * 4, "read-write");

        const spectrumUniforms = uniforms(gpu, {
          controls: [
            knobs.windSpeed,
            knobs.waveHeight,
            OCEAN_GRAVITY,
            OCEAN_LOOP_SECONDS,
          ],
        });
        const evolveUniforms = uniforms(gpu, {
          timing: [0, 1 / OCEAN_LOOP_SECONDS, 0, 0],
        });
        const bakeUniforms = uniforms(gpu, {
          chop: [
            OCEAN_CASCADES[0].choppiness * knobs.choppiness,
            OCEAN_CASCADES[1].choppiness * knobs.choppiness,
            1 / OCEAN_CASCADES[0].domainLength,
            1 / OCEAN_CASCADES[1].domainLength,
          ],
        });
        const skyViewUniforms = uniforms(gpu, {
          sunHaze: [0, 0.2, 0.98, 1.0],
        });

        const defaultCam = OCEAN_CAMERA_PRESETS[knobs.camera];
        const defaultSun = computeSunDirection(
          knobs.sunElevation,
          knobs.sunAzimuth,
        );
        const renderUniforms = uniforms(gpu, {
          viewport: [renderW, renderH, 0, 0],
          camera: [
            defaultCam.height,
            defaultCam.pitchSin,
            defaultCam.pitchCos,
            defaultCam.focal,
          ],
          sunDir: [defaultSun[0], defaultSun[1], defaultSun[2], 22.0],
          hazeFoam: [baseHaze[0], baseHaze[1], baseHaze[2], knobs.foam],
          grading: [knobs.exposure, 0, 0, 1],
          moonDir: [0, -1, 0, 0.0046],
          moonLight: [0, 1, 0, 0.5],
          eqRowX: [1, 0, 0, 0],
          eqRowY: [0, 1, 0, 0],
          eqRowZ: [0, 0, 1, 0],
          night: [0, 0.65, 0.015, 0.0002],
        });

        const lutCloudFoamComp = compute(gpu, lutCloudFoamShader, {
          set: { lutOut: lutTex },
          label: "ocean-lut-cloud-foam",
        });
        const lutCapillaryComp = compute(gpu, lutCapillaryShader, {
          set: { capOut: capTex },
          label: "ocean-lut-capillary",
        });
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
            hd0Out: hd0Tex,
            sl0Out: sl0Tex,
            hd1Out: hd1Tex,
            sl1Out: sl1Tex,
          },
          label: "ocean-surface-bake",
        });
        const boundsTilesComp = compute(gpu, boundsTilesShader, {
          set: { spatialFields: fftBufA, tileBounds: tileBoundsBuf },
          label: "ocean-bounds-tiles",
        });
        const boundsGlobalComp = compute(gpu, boundsGlobalShader, {
          set: { tileBounds: tileBoundsBuf, globalBounds: globalBoundsBuf },
          label: "ocean-bounds-global",
        });
        const boundsDilateComp = compute(gpu, boundsDilateShader, {
          set: {
            tileBounds: tileBoundsBuf,
            globalBounds: globalBoundsBuf,
            blockMax: blockMaxBuf,
            blockMin: blockMinBuf,
          },
          label: "ocean-bounds-dilate",
        });

        const oceanEffect = effect(gpu, oceanRenderShader, {
          set: {
            params: renderUniforms,
            linearSampler,
            hd0Tex,
            sl0Tex,
            hd1Tex,
            sl1Tex,
            lutTex,
            capTex,
            blockMax: blockMaxBuf,
            blockMin: blockMinBuf,
            globalBounds: globalBoundsBuf,
            clampSampler,
            starSampler,
            transTex,
            skyViewTex,
            starTex,
          },
          label: "ocean-render",
        });

        // HDR scene target + 6-level dual-filter Karis-averaged bloom chain + AgX composite
        const g = gpu;
        let hdrW = Math.max(64, renderW);
        let hdrH = Math.max(64, renderH);
        const hdrTarget = target(g, {
          size: [hdrW, hdrH],
          format: "rgba16float",
          label: "ocean-hdr",
        });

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
          p: [1.35, 0.1, 0, 0.1] as [number, number, number, number],
          q: [1.05, 1.06, -0.19, BLOOM_LEVELS] as [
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
          lutCloudFoamComp.compile(),
          lutCapillaryComp.compile(),
          atmoTransComp.compile(),
          atmoMsComp.compile(),
          atmoSkyViewComp.compile(),
          spectrumInitComp.compile(),
          spectrumTimeComp.compile(),
          fftRowComp.compile(),
          fftColComp.compile(),
          surfaceBakeComp.compile(),
          boundsTilesComp.compile(),
          boundsGlobalComp.compile(),
          boundsDilateComp.compile(),
          oceanEffect.compile(surf),
          oceanEffect.compile(hdrTarget),
          ...bloomDownEffects.map((fx, m) => fx.compile(bloomDownTargets[m]!)),
          ...bloomUpEffects.map((fx, m) => fx.compile(bloomUpTargets[m]!)),
          postEffect.compile(surf),
        ]);

        if (disposed || gpu.disposed) return;

        // Bake static LUTs + physical transmittance & multi-scatter LUTs once on GPU
        frame(gpu, (f) => {
          f.computePass({ label: "ocean-static-luts" }, (pass) => {
            pass.dispatch(lutCloudFoamComp, 16, 16, 1);
            pass.dispatch(lutCapillaryComp, 8, 8, 1);
            pass.dispatch(atmoTransComp, 32, 8, 1);
            pass.dispatch(atmoMsComp, 4, 4, 1);
          });
        });

        // Swap in full NASA SVS 2020 star atlas when loaded
        void starAtlasPromise.then((img) => {
          if (!img || disposed || !gpu || gpu.disposed) return;
          const prevStarTex = starTex;
          starTex = uploadMipmappedStarAtlas(gpu, img);
          oceanEffect.set({ starTex });
          prevStarTex.destroy();
          starAtlasReady = true;
          if (wavesReady) {
            renderStep(simTimeMs);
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

          const loopFrac = (((timeSec / OCEAN_LOOP_SECONDS) % 1) + 1) % 1;
          const capShift = 16.0 * loopFrac;
          const { celestial } = resolved;

          const sunVec = resolved.isAstronomical
            ? celestial.moon.sunDirection
            : computeSunDirection(effective.sunElevation, effective.sunAzimuth);

          const needSkyLut =
            resolved.isAstronomical &&
            (!Number.isFinite(lastSkySunY) ||
              Math.abs(sunVec[1] - lastSkySunY) > 1e-4);

          if (needSkyLut) {
            lastSkySunY = sunVec[1];
            skyViewUniforms.set({
              sunHaze: [sunVec[0], sunVec[1], sunVec[2], 1.0],
            });
          }

          // Wider sky-friendly FOV & subtle pitch lift in astronomical mode to frame Milky Way, Moon & ocean road
          const pitchLift = resolved.isAstronomical
            ? resolved.celestial.isNight
              ? 0.14
              : 0.06
            : 0;
          const basePitch = Math.atan2(camPreset.pitchSin, camPreset.pitchCos);
          const adjPitch = basePitch + pitchLift;
          const focal = resolved.isAstronomical
            ? camPreset.focal * 0.72
            : camPreset.focal;

          renderUniforms.set({
            viewport: [w, h, timeSec, capShift],
            camera: [
              camPreset.height,
              Math.sin(adjPitch),
              Math.cos(adjPitch),
              focal,
            ],
            sunDir: [
              sunVec[0],
              sunVec[1],
              sunVec[2],
              resolved.sunIlluminanceScale,
            ],
            hazeFoam: [baseHaze[0], baseHaze[1], baseHaze[2], effective.foam],
            grading: [
              resolved.exposure,
              resolved.isAstronomical ? 1 : 0,
              Math.sin(resolved.headingRad),
              Math.cos(resolved.headingRad),
            ],
            moonDir: [
              celestial.moon.moonDirection[0],
              celestial.moon.moonDirection[1],
              celestial.moon.moonDirection[2],
              celestial.moon.angularRadiusRad,
            ],
            moonLight: [
              celestial.moon.illuminationDirection[0],
              celestial.moon.illuminationDirection[1],
              celestial.moon.illuminationDirection[2],
              celestial.moon.illuminatedFraction,
            ],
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
            night: [
              celestial.starVisibility,
              celestial.moonSurfaceRadiance,
              resolved.starRadianceScale,
              celestial.earthshineScale,
            ],
          });

          if (resolved.isAstronomical) {
            syncBloomSizes(w, h);
            const bloomStrength = 0.1 - 0.048 * celestial.nightAdaptation;
            postUniforms.set({
              p: [resolved.exposure, bloomStrength, frameCounter % 64, 0.1],
              q: [1.05, 1.06, -0.19, BLOOM_LEVELS],
            });
          }

          return { needSkyLut, isAstronomical: resolved.isAstronomical };
        };

        const encodeRenderPasses = (
          f: Frame,
          drawTarget: Target | Surface,
          isAstronomical: boolean,
        ) => {
          if (!isAstronomical) {
            f.pass({ target: drawTarget, clear: false }, oceanEffect);
            return;
          }
          f.pass({ target: hdrTarget, clear: false }, oceanEffect);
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

        renderStep = (
          timeMs: number,
          targetOverride?: Target,
          overrideDims?: [number, number],
          cameraOverride?: OceanCameraPresetId,
          skyOverride?: Exclude<OceanSkyMode, "auto">,
        ) => {
          if (disposed || !gpu || gpu.disposed || !surf || surf.disposed) {
            return;
          }
          const effective = getEffectiveKnobs();
          const wrappedMs =
            ((timeMs % OCEAN_LOOP_MS) + OCEAN_LOOP_MS) % OCEAN_LOOP_MS;
          const timeSec = wrappedMs / 1000;
          const drawTarget = targetOverride ?? surf;
          const [tw, th] = overrideDims ?? [renderW, renderH];

          const needSpectrumRebake =
            Math.abs(effective.windSpeed - lastWind) > 1e-4 ||
            Math.abs(effective.waveHeight - lastWaveHeight) > 1e-4;

          if (needSpectrumRebake) {
            lastWind = effective.windSpeed;
            lastWaveHeight = effective.waveHeight;
            spectrumUniforms.set({
              controls: [
                effective.windSpeed,
                effective.waveHeight,
                OCEAN_GRAVITY,
                OCEAN_LOOP_SECONDS,
              ],
            });
          }

          evolveUniforms.set({
            timing: [timeSec, 1 / OCEAN_LOOP_SECONDS, 0, 0],
          });
          bakeUniforms.set({
            chop: [
              OCEAN_CASCADES[0].choppiness * effective.choppiness,
              OCEAN_CASCADES[1].choppiness * effective.choppiness,
              1 / OCEAN_CASCADES[0].domainLength,
              1 / OCEAN_CASCADES[1].domainLength,
            ],
          });
          frameCounter += 1;
          const { needSkyLut, isAstronomical } = syncRenderUniforms(
            tw,
            th,
            timeSec,
            effective,
            cameraOverride,
            skyOverride,
          );

          frame(gpu, (f) => {
            f.computePass({ label: "ocean-sim-compute" }, (pass) => {
              if (needSkyLut) {
                pass.dispatch(atmoSkyViewComp, 32, 18, 1);
              }
              if (needSpectrumRebake) {
                pass.dispatch(spectrumInitComp, 16, 16, 2);
              }
              pass.dispatch(spectrumTimeComp, 16, 16, 2);
              pass.dispatch(fftRowComp, OCEAN_GRID_SIZE, 6, 1);
              pass.dispatch(fftColComp, OCEAN_GRID_SIZE, 6, 1);
              pass.dispatch(surfaceBakeComp, 16, 16, 1);
              pass.dispatch(boundsTilesComp, 32, 32, 1);
              pass.dispatch(boundsGlobalComp, 1, 1, 1);
              pass.dispatch(boundsDilateComp, 4, 4, 1);
            });
            encodeRenderPasses(f, drawTarget, isAstronomical);
          });
          wavesReady = true;
        };

        redrawOnly = (nextW: number, nextH: number) => {
          if (disposed || !gpu || gpu.disposed || !surf || surf.disposed) {
            return;
          }
          syncSurfaceSize(nextW, nextH);
          const effective = getEffectiveKnobs();
          const { needSkyLut, isAstronomical } = syncRenderUniforms(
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
            encodeRenderPasses(f, surf!, isAstronomical);
          });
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
            renderStep(timeMs, offscreen, [w, h], camera, skyOverride);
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

        renderStep(simTimeMs);
        onReady(buildDebugHandle());
        kickLoop();
      } catch {
        fail();
      }
    })();
  }

  return {
    setKnobs: (nextKnobs: OceanKnobs) => {
      knobs = nextKnobs;
      if (wavesReady && paused) {
        renderStep(simTimeMs);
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
        renderStep(simTimeMs);
      }
    },
    setLocation: (nextLocation: GeoLocation) => {
      location = nextLocation;
      if (wavesReady) {
        renderStep(simTimeMs);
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
