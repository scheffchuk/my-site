import {
  compute,
  draw,
  frame,
  geometry,
  init,
  sampler,
  storage,
  surface,
  target,
  texture,
  uniforms,
  type Gpu,
  type Texture,
} from "vgpu";
import { loadNobodyAssets } from "./assets";
import { CAMERA_DEFAULTS, displayModeIndex } from "./data";
import {
  computeBurleyWeightVecs,
  computeStudioSoftboxes,
  createShadowAtlasData,
  fillShadowAtlasData,
  getLtcAmpRgba16f,
  getLtcMatRgba16f,
} from "./ltc";
import {
  computeEyeTransform,
  cross3,
  eulerYxzMatrix,
  interpolateEyeCenter,
  lookAtMatrix,
  multiplyMat4,
  normalize3,
  perspectiveMatrix,
} from "./math";
import { attachNobodyPointerControls } from "./pointer-controls";
import backdropShader from "./shaders/backdrop.wgsl";
import bloomDown0Shader from "./shaders/bloom-down-0.wgsl";
import bloomDownShader from "./shaders/bloom-down.wgsl";
import bloomUpShader from "./shaders/bloom-up.wgsl";
import eyeShader from "./shaders/eye.wgsl";
import hairAlbumShader from "./shaders/hair-album.wgsl";
import hairLutShader from "./shaders/hair-lut.wgsl";
import hairPrepareShader from "./shaders/hair-prepare.wgsl";
import hairShader from "./shaders/hair.wgsl";
import headDeformShader from "./shaders/head-deform.wgsl";
import headSkinShader from "./shaders/head-skin.wgsl";
import headWireShader from "./shaders/head-wire.wgsl";
import mouthShader from "./shaders/mouth.wgsl";
import particleShader from "./shaders/particles.wgsl";
import postFilmShader from "./shaders/post-film.wgsl";
import shadowAtlasShader from "./shaders/shadow-atlas.wgsl";
import shirtShader from "./shaders/shirt.wgsl";
import taaShader from "./shaders/taa.wgsl";
import uvGbufferShader from "./shaders/uv-gbuffer.wgsl";
import uvLightingShader from "./shaders/uv-lighting.wgsl";
import uvSssBlurShader from "./shaders/uv-sss-blur.wgsl";
import uvSssCombineShader from "./shaders/uv-sss-combine.wgsl";
import uvWetnessShader from "./shaders/uv-wetness.wgsl";
import { MAX_PARTICLES, NobodySimulation, PARTICLE_FLOATS } from "./simulation";
import type { NobodyKnobs, NobodyRendererHandle, Vec3 } from "./types";

const UV_SIM_SIZE = 256;
const UV_SIM_HALF = 128;
const UV_WET_SIZE = 512;
const SHADOW_ATLAS_W = 512;
const SHADOW_ATLAS_H = 256;
const BLOOM_LEVELS = 4;
const HAIR_RIBBON_INDICES = new Uint16Array([0, 1, 2, 2, 1, 3]);
const HAIR_INDIRECT_RESET = new Uint32Array([
  6, 0, 0, 0, 0, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
]);

function halton(index: number, base: number): number {
  let f = 1;
  let r = 0;
  let i = index + 1;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

const MIP_BLIT_WGSL = `
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var linSamp: sampler;
struct VsOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vid: u32) -> VsOut {
  let p = vec2f(f32((vid << 1u) & 2u), f32(vid & 2u)) * 2.0 - 1.0;
  return VsOut(vec4f(p, 0.0, 1.0), vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5));
}
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  return textureSample(srcTex, linSamp, in.uv);
}
`;

function createMipGenerator(device: GPUDevice) {
  const mod = device.createShaderModule({ code: MIP_BLIT_WGSL });
  const samp = device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
  });
  const pipelines = new Map<GPUTextureFormat, GPURenderPipeline>();
  const getPipeline = (format: GPUTextureFormat) => {
    let pipe = pipelines.get(format);
    if (!pipe) {
      pipe = device.createRenderPipeline({
        layout: "auto",
        vertex: { module: mod, entryPoint: "vs" },
        fragment: { module: mod, entryPoint: "fs", targets: [{ format }] },
      });
      pipelines.set(format, pipe);
    }
    return pipe;
  };
  return (
    tex: GPUTexture,
    format: GPUTextureFormat,
    layers: number,
    mipLevels: number,
  ) => {
    if (mipLevels <= 1) return;
    const pipe = getPipeline(format);
    const enc = device.createCommandEncoder();
    for (let layer = 0; layer < layers; layer++) {
      for (let mip = 1; mip < mipLevels; mip++) {
        const bg = device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            {
              binding: 0,
              resource: tex.createView({
                dimension: "2d",
                baseMipLevel: mip - 1,
                mipLevelCount: 1,
                baseArrayLayer: layer,
                arrayLayerCount: 1,
              }),
            },
            { binding: 1, resource: samp },
          ],
        });
        const pass = enc.beginRenderPass({
          colorAttachments: [
            {
              view: tex.createView({
                dimension: "2d",
                baseMipLevel: mip,
                mipLevelCount: 1,
                baseArrayLayer: layer,
                arrayLayerCount: 1,
              }),
              loadOp: "clear",
              storeOp: "store",
            },
          ],
        });
        pass.setPipeline(pipe);
        pass.setBindGroup(0, bg);
        pass.draw(3);
        pass.end();
      }
    }
    device.queue.submit([enc.finish()]);
  };
}

function mipCountFor(w: number, h: number): number {
  return Math.floor(Math.log2(Math.max(w, h))) + 1;
}

function uploadBitmap2D(
  gpu: Gpu,
  bitmap: ImageBitmap,
  format: GPUTextureFormat,
  label: string,
  genMips?: (
    tex: GPUTexture,
    fmt: GPUTextureFormat,
    layers: number,
    mips: number,
  ) => void,
) {
  const mipLevelCount = genMips ? mipCountFor(bitmap.width, bitmap.height) : 1;
  const tex = texture(gpu, {
    label,
    kind: "2d",
    size: [bitmap.width, bitmap.height],
    format,
    mipLevelCount,
    usage: ["texture_binding", "copy_dst", "render_attachment"],
  });
  gpu.gpu.queue.copyExternalImageToTexture(
    { source: bitmap },
    { texture: tex.gpu },
    [bitmap.width, bitmap.height, 1],
  );
  if (genMips && mipLevelCount > 1) {
    genMips(tex.gpu, format, 1, mipLevelCount);
  }
  return tex;
}

function uploadBitmapArray(
  gpu: Gpu,
  bitmaps: readonly ImageBitmap[],
  format: GPUTextureFormat,
  label: string,
  genMips?: (
    tex: GPUTexture,
    fmt: GPUTextureFormat,
    layers: number,
    mips: number,
  ) => void,
) {
  const w = bitmaps[0].width;
  const h = bitmaps[0].height;
  const mipLevelCount = genMips ? mipCountFor(w, h) : 1;
  const tex = texture(gpu, {
    label,
    kind: "2d-array",
    size: [w, h],
    layers: bitmaps.length,
    format,
    mipLevelCount,
    usage: ["texture_binding", "copy_dst", "render_attachment"],
  });
  for (let i = 0; i < bitmaps.length; i++) {
    gpu.gpu.queue.copyExternalImageToTexture(
      { source: bitmaps[i] },
      { texture: tex.gpu, origin: [0, 0, i] },
      [w, h, 1],
    );
  }
  if (genMips && mipLevelCount > 1) {
    genMips(tex.gpu, format, bitmaps.length, mipLevelCount);
  }
  return tex;
}

function makeStorage2D(
  gpu: Gpu,
  width: number,
  height: number,
  label: string,
): Texture {
  return texture(gpu, {
    label,
    kind: "2d",
    size: [Math.max(1, width), Math.max(1, height)],
    format: "rgba16float",
    usage: ["texture_binding", "storage_binding"],
  });
}

export interface MountNobodyVgpuOptions {
  container: HTMLDivElement;
  canvas: HTMLCanvasElement;
  initialKnobs: NobodyKnobs;
  initialIsDark: boolean;
  onCursorStateChange: (
    state: "orbit" | "grab-ready" | "grabbing" | "tool",
  ) => void;
  onReady: () => void;
  onUnavailable: () => void;
}

export function mountNobodyVgpu({
  container,
  canvas,
  initialKnobs,
  initialIsDark,
  onCursorStateChange,
  onReady,
  onUnavailable,
}: MountNobodyVgpuOptions): NobodyRendererHandle {
  let disposed = false;
  let rafId = 0;
  let isVisible = true;
  let gpu: Gpu | null = null;
  const rawBuffers: GPUBuffer[] = [];
  const destroyRawBuffers = () => {
    for (const buf of rawBuffers) {
      buf.destroy();
    }
    rawBuffers.length = 0;
  };
  let knobs: NobodyKnobs = { ...initialKnobs };
  let isDark = initialIsDark;
  let cssWidth = 960;
  let cssHeight = 640;
  let lastTimeMs = 0;
  let inFlight = 0;
  let resizePending = false;
  let wetCooldownSec = 0;

  const reducedMotionQuery = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  let reducedMotion = reducedMotionQuery.matches;
  const onReducedMotionChange = () => {
    reducedMotion = reducedMotionQuery.matches;
  };
  reducedMotionQuery.addEventListener("change", onReducedMotionChange);

  const sim = new NobodySimulation();
  let renderFrame = (_dt = 1 / 60) => {};
  let syncSize = () => {};
  let resetTemporalHistory = () => {};
  let computeWorldRay = (
    _clientX: number,
    _clientY: number,
  ): { origin: Vec3; dir: Vec3; ndcX: number; ndcY: number } | null => null;

  const tick = (nowMs: number) => {
    rafId = 0;
    if (disposed || !isVisible || !gpu || gpu.disposed) return;
    if (resizePending) {
      if (inFlight > 0) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      resizePending = false;
      syncSize();
    }
    if (inFlight >= 2) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    const dt =
      lastTimeMs === 0
        ? 1 / 60
        : Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;
    renderFrame(dt);
    if (!disposed && isVisible && gpu && !gpu.disposed) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const scheduleTick = () => {
    if (disposed || !isVisible || !gpu || gpu.disposed || rafId !== 0) return;
    lastTimeMs = 0;
    rafId = requestAnimationFrame(tick);
  };

  const resizeObserver = new ResizeObserver(() => {
    resizePending = true;
    if (inFlight === 0 && gpu && !gpu.disposed && isVisible) {
      resizePending = false;
      syncSize();
      renderFrame(1 / 60);
    }
  });
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const nextVisible = entries.some((entry) => entry.isIntersecting);
      if (nextVisible === isVisible) return;
      isVisible = nextVisible;
      if (isVisible) {
        scheduleTick();
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    { threshold: 0.01 },
  );
  intersectionObserver.observe(container);

  const detachControls = attachNobodyPointerControls({
    canvas,
    sim,
    getKnobs: () => knobs,
    computeWorldRay: (x, y) => computeWorldRay(x, y),
    onCursorStateChange,
  });

  let unavailableSent = false;
  const failToFallback = () => {
    if (disposed || unavailableSent) return;
    unavailableSent = true;
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (gpu && !gpu.disposed) {
      destroyRawBuffers();
      gpu.dispose();
    }
    gpu = null;
    onUnavailable();
  };

  const boot = async () => {
    if (typeof navigator === "undefined" || !("gpu" in navigator)) {
      failToFallback();
      return;
    }

    try {
      const [initRes, assetsRes] = await Promise.allSettled([
        init({ powerPreference: "high-performance", label: "nobody-vgpu" }),
        loadNobodyAssets(),
      ]);

      if (initRes.status !== "fulfilled") {
        failToFallback();
        return;
      }
      const instance = initRes.value;
      if (disposed || unavailableSent || assetsRes.status !== "fulfilled") {
        instance.dispose();
        if (assetsRes.status !== "fulfilled") {
          failToFallback();
        }
        return;
      }
      const assets = assetsRes.value;
      gpu = instance;
      instance.onError(() => {
        failToFallback();
      });

      const surf = surface(instance, canvas, {
        depth: false,
        alphaMode: "opaque",
        label: "nobody-surface",
      });

      const rect0 = container.getBoundingClientRect();
      cssWidth = Math.max(320, Math.round(rect0.width));
      cssHeight = Math.max(240, Math.round(rect0.height));
      const dpr0 = Math.min(window.devicePixelRatio || 1, 2);
      const pxW0 = Math.max(1, Math.round(cssWidth * dpr0));
      const pxH0 = Math.max(1, Math.round(cssHeight * dpr0));
      canvas.width = pxW0;
      canvas.height = pxH0;
      surf.resize([pxW0, pxH0]);

      const hdrTarget = target(instance, {
        label: "nobody-hdr",
        size: [pxW0, pxH0],
        format: "rgba16float",
        depth: "depth32float",
        msaa: false,
      });

      const shadowAtlasTarget = target(instance, {
        label: "nobody-shadow-atlas",
        size: [SHADOW_ATLAS_W, SHADOW_ATLAS_H],
        format: "r8unorm",
        depth: "depth32float",
      });
      const shadowAtlasDepth = shadowAtlasTarget.depth;
      if (!shadowAtlasDepth) {
        failToFallback();
        return;
      }

      const uvGbufferTarget = target(instance, {
        label: "nobody-uv-gbuffer",
        size: [UV_SIM_SIZE, UV_SIM_SIZE],
        colors: [{ format: "rgba16float" }, { format: "rgba16float" }],
        depth: false,
      });

      const uvVisTex = makeStorage2D(
        instance,
        UV_SIM_SIZE,
        UV_SIM_SIZE,
        "nobody-uv-vis",
      );
      const uvTransTex = makeStorage2D(
        instance,
        UV_SIM_SIZE,
        UV_SIM_SIZE,
        "nobody-uv-trans",
      );
      const uvIrradTex = makeStorage2D(
        instance,
        UV_SIM_SIZE,
        UV_SIM_SIZE,
        "nobody-uv-irrad",
      );
      const uvSssTmpTex = makeStorage2D(
        instance,
        UV_SIM_SIZE,
        UV_SIM_SIZE,
        "nobody-uv-sss-tmp",
      );
      const uvSssHalfTmpTex = makeStorage2D(
        instance,
        UV_SIM_HALF,
        UV_SIM_HALF,
        "nobody-uv-sss-half-tmp",
      );
      const sss05Tex = makeStorage2D(
        instance,
        UV_SIM_SIZE,
        UV_SIM_SIZE,
        "nobody-sss-05",
      );
      const sss1Tex = makeStorage2D(
        instance,
        UV_SIM_SIZE,
        UV_SIM_SIZE,
        "nobody-sss-10",
      );
      const sss2Tex = makeStorage2D(
        instance,
        UV_SIM_HALF,
        UV_SIM_HALF,
        "nobody-sss-20",
      );
      const sss4Tex = makeStorage2D(
        instance,
        UV_SIM_HALF,
        UV_SIM_HALF,
        "nobody-sss-40",
      );
      const uvWideSssTex = makeStorage2D(
        instance,
        UV_SIM_SIZE,
        UV_SIM_SIZE,
        "nobody-uv-wide-sss",
      );
      const wetTexA = makeStorage2D(
        instance,
        UV_WET_SIZE,
        UV_WET_SIZE,
        "nobody-wet-a",
      );
      const wetTexB = makeStorage2D(
        instance,
        UV_WET_SIZE,
        UV_WET_SIZE,
        "nobody-wet-b",
      );

      const hairTableTex = texture(instance, {
        label: "nobody-hair-lut-3d",
        kind: "3d",
        size: [64, 32, 32],
        format: "rgba16float",
        usage: ["texture_binding", "storage_binding"],
      });
      const hairAlbumTex = texture(instance, {
        label: "nobody-hair-album-2d",
        kind: "2d",
        size: [32, 32],
        format: "rgba16float",
        usage: ["texture_binding", "storage_binding"],
      });

      interface ScreenPostResources {
        width: number;
        height: number;
        taaA: Texture;
        taaB: Texture;
        bloomDown: Texture[];
        bloomUp: Texture[];
      }

      const createScreenPost = (w: number, h: number): ScreenPostResources => {
        const taaA = makeStorage2D(instance, w, h, "nobody-taa-a");
        const taaB = makeStorage2D(instance, w, h, "nobody-taa-b");
        const bloomDown: Texture[] = [];
        const bloomUp: Texture[] = [];
        for (let i = 0; i < BLOOM_LEVELS; i++) {
          const bw = Math.max(2, w >> (i + 2));
          const bh = Math.max(2, h >> (i + 2));
          bloomDown.push(
            makeStorage2D(instance, bw, bh, `nobody-bloom-down-${i}`),
          );
          bloomUp.push(makeStorage2D(instance, bw, bh, `nobody-bloom-up-${i}`));
        }
        return { width: w, height: h, taaA, taaB, bloomDown, bloomUp };
      };

      const destroyScreenPost = (res: ScreenPostResources) => {
        res.taaA.destroy();
        res.taaB.destroy();
        for (const t of res.bloomDown) t.destroy();
        for (const t of res.bloomUp) t.destroy();
      };

      let screenPost = createScreenPost(pxW0, pxH0);

      const linSamp = sampler(instance, {
        magFilter: "linear",
        minFilter: "linear",
        mipmapFilter: "linear",
        addressModeU: "clamp-to-edge",
        addressModeV: "clamp-to-edge",
      });

      const wrapSamp = sampler(instance, {
        magFilter: "linear",
        minFilter: "linear",
        mipmapFilter: "linear",
        addressModeU: "repeat",
        addressModeV: "clamp-to-edge",
      });

      const shadowCmpSamp = sampler(instance, {
        magFilter: "linear",
        minFilter: "linear",
        compare: "less-equal",
      });

      const genMips = createMipGenerator(instance.gpu);

      const skinAlbedoTex = uploadBitmapArray(
        instance,
        assets.skinAlbedo,
        "rgba8unorm-srgb",
        "nobody-skin-albedo",
        genMips,
      );
      const skinDetailTex = uploadBitmapArray(
        instance,
        assets.skinDetail,
        "rgba8unorm",
        "nobody-skin-detail",
        genMips,
      );
      const hairTau58Tex = uploadBitmap2D(
        instance,
        assets.hairTau58,
        "rgba8unorm",
        "nobody-hair-tau-58",
        genMips,
      );
      const hairTauYoungTex = uploadBitmap2D(
        instance,
        assets.hairTauYoung,
        "rgba8unorm",
        "nobody-hair-tau-young",
        genMips,
      );
      const hairKokTex = uploadBitmap2D(
        instance,
        assets.hairKok58,
        "rgba8unorm",
        "nobody-hair-kok-58",
        genMips,
      );
      const eyeIrisTex = uploadBitmapArray(
        instance,
        [assets.eyeIrisLeft, assets.eyeIrisRight],
        "rgba8unorm-srgb",
        "nobody-eye-iris",
      );
      const eyeIrisHeightTex = uploadBitmap2D(
        instance,
        assets.eyeIrisHeight,
        "rgba8unorm",
        "nobody-eye-iris-height",
      );
      const eyeScleraTex = uploadBitmap2D(
        instance,
        assets.eyeSclera,
        "rgba8unorm",
        "nobody-eye-sclera",
      );
      const eyeCausticTex = uploadBitmap2D(
        instance,
        assets.eyeCaustic,
        "rgba8unorm",
        "nobody-eye-caustic",
      );

      const ltcMatTex = texture(instance, {
        label: "nobody-ltc-mat",
        kind: "2d",
        size: [16, 8],
        format: "rgba16float",
        usage: ["texture_binding", "copy_dst"],
      });
      instance.gpu.queue.writeTexture(
        { texture: ltcMatTex.gpu },
        getLtcMatRgba16f(),
        { bytesPerRow: 16 * 8, rowsPerImage: 8 },
        [16, 8, 1],
      );

      const ltcAmpTex = texture(instance, {
        label: "nobody-ltc-amp",
        kind: "2d",
        size: [16, 8],
        format: "rgba16float",
        usage: ["texture_binding", "copy_dst"],
      });
      instance.gpu.queue.writeTexture(
        { texture: ltcAmpTex.gpu },
        getLtcAmpRgba16f(),
        { bytesPerRow: 16 * 8, rowsPerImage: 8 },
        [16, 8, 1],
      );

      const headBaseBuf = storage(
        instance,
        assets.head.gpuBaseData.byteLength,
        "read",
      );
      headBaseBuf.write(assets.head.gpuBaseData);

      const headLiveBuf = storage(
        instance,
        assets.head.vertexCount * 20 * 4,
        "read-write",
      );

      const headIndicesBuf = storage(
        instance,
        assets.head.indices.byteLength,
        "read",
      );
      headIndicesBuf.write(assets.head.indices);

      const headIndexGpuBuf = instance.gpu.createBuffer({
        label: "nobody-head-index-buf",
        size: assets.head.indices.byteLength,
        usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
      });
      rawBuffers.push(headIndexGpuBuf);
      instance.gpu.queue.writeBuffer(headIndexGpuBuf, 0, assets.head.indices);
      const headIndexedGeo = {
        indexBuffer: headIndexGpuBuf,
        indexFormat: "uint32" as const,
        indexCount: assets.head.indexCount,
      };

      const hairRibbonIndexGpuBuf = instance.gpu.createBuffer({
        label: "nobody-hair-ribbon-index-buf",
        size: HAIR_RIBBON_INDICES.byteLength,
        usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
      });
      rawBuffers.push(hairRibbonIndexGpuBuf);
      instance.gpu.queue.writeBuffer(
        hairRibbonIndexGpuBuf,
        0,
        HAIR_RIBBON_INDICES,
      );
      const hairRibbonGeo = {
        indexBuffer: hairRibbonIndexGpuBuf,
        indexFormat: "uint16" as const,
        indexCount: HAIR_RIBBON_INDICES.length,
      };

      const hairStrandsBuf = storage(
        instance,
        assets.hair.gpuData.byteLength,
        "read",
      );
      hairStrandsBuf.write(assets.hair.gpuData);

      const hairPreparedBuf = storage(
        instance,
        assets.hair.strandCount * 64,
        "read-write",
      );
      const hairFringeIdxBuf = storage(
        instance,
        assets.hair.strandCount * 4,
        "read-write",
      );
      const hairCoreIdxBuf = storage(
        instance,
        assets.hair.strandCount * 4,
        "read-write",
      );
      const hairIndirectBuf = storage(instance, 64, {
        access: "read-write",
        indirect: true,
      });
      hairIndirectBuf.write(HAIR_INDIRECT_RESET);

      const particleBuf = storage(
        instance,
        MAX_PARTICLES * PARTICLE_FLOATS * 4,
        "read",
      );

      const shirtGeo = geometry(instance, {
        label: "nobody-shirt-geo",
        buffers: [
          {
            data: assets.shirt.gpuData,
            attributes: {
              pos: "float32x3",
              norm: "float32x3",
              uv: "float32x2",
              d8Rib: "float32x4",
            },
          },
        ],
        indices: assets.shirt.indices,
      });

      const mouthGeo = geometry(instance, {
        label: "nobody-mouth-geo",
        buffers: [
          {
            data: assets.mouth.gpuData,
            attributes: {
              pos: "float32x3",
              norm: "float32x3",
              kind: "float32",
            },
          },
        ],
        indices: assets.mouth.indices,
      });

      const deformUniforms = uniforms(instance, {
        headMatrix: new Float32Array(16),
        ageWeights: [0, 0, 1, 0],
        pullAnchor: [0, 0, 0, 0],
        pullDelta: [0, 0, 0, 0],
        animParams: [0, 0, 0, 0],
        counts: [assets.head.vertexCount, 0, 0, 0],
      });

      const shadowAtlasData = createShadowAtlasData();

      const shadowAtlasUniforms = uniforms(instance, {
        viewProj: shadowAtlasData.viewProj,
        lightOrigin: shadowAtlasData.lightOrigin,
        lightFwd: shadowAtlasData.lightFwd,
      });

      const initBurley = computeBurleyWeightVecs(knobs.sssStrength);
      const sceneUniforms = uniforms(instance, {
        viewProj: new Float32Array(16),
        prevViewProj: new Float32Array(16),
        headMatrix: new Float32Array(16),
        cameraPos: [0, 0, 1.44, 0.123],
        camRight: [1, 0, 0, 1.5],
        camUp: [0, 1, 0, 0],
        camFwd: [0, 0, -1, 1],
        ageWeights: [0, 0, 1, 0],
        keyCenter: [-0.8, 0.85, 0.75, 2.6],
        keyHalfU: [0.6, 0, 0, 0],
        keyHalfV: [0, 1.0, 0, 0],
        keyRad: [1, 1, 1, 0],
        fillCenter: [1.6, 0.4, 0.1, 8.6],
        fillHalfU: [1.8, 0, 0, 0],
        fillHalfV: [0, 1.2, 0, 0],
        fillRad: [0.13, 0.13, 0.13, 0],
        rimCenter: [0.9, 0.6, -0.8, 0.42],
        rimHalfU: [0.15, 0, 0, 0.052],
        rimHalfV: [0, 0.7, 0, 0],
        rimRad: [0.14, 0.14, 0.14, 0],
        flashPos: [0, 0, 0.25, 0],
        flashDir: [0, 0, -1, 0],
        dryerPos: [0, 0, 0.25, 0],
        dryerDir: [0, 0, -1, 0],
        skinParams: [1, 1, 1, 1],
        envParams: [0, 0, 0, 0],
        renderParams: [0, 1.85, 0.45, 0.85],
        shirtScale: [1, 1, 1, 0],
        shirtOffset: [0, 0, 0, 0],
        cameraOptics: [1.385, 0.0085, pxH0, 0],
        jitterParams: [0, 0, 0, 0],
        burleyW0: initBurley.w0,
        burleyW1: initBurley.w1,
        burleyW2: initBurley.w2,
        burleyW05: initBurley.w05,
        burleyW10: initBurley.w10,
        burleyW20: initBurley.w20,
        burleyW40: initBurley.w40,
      });

      const eyeUniforms = uniforms(instance, {
        leftMatrix: new Float32Array(16),
        rightMatrix: new Float32Array(16),
        eyeParams: [1.62, 0, 0, 0],
      });

      const hairPrepUniforms = uniforms(instance, {
        counts: [assets.hair.strandCount, 0, 0, 0],
      });
      const hairCoreUniforms = uniforms(instance, { params: [0, 0, 0, 0] });
      const hairFringeUniforms = uniforms(instance, { params: [1, 0, 0, 0] });
      const wetUniforms = uniforms(instance, { params: [1 / 60, 0, 0, 0] });
      const taaUniforms = uniforms(instance, { params: [1, 2.2, 0, 0] });
      const postUniforms = uniforms(instance, {
        params: [1.85, 0, 0, 0.42],
        dofParams: [1, 0.85, 0, 0],
      });

      const hairLutCompute = compute(instance, hairLutShader, {
        label: "nobody-hair-lut-cs",
        set: { tableOut: hairTableTex },
      });
      const hairAlbumCompute = compute(instance, hairAlbumShader, {
        label: "nobody-hair-album-cs",
        set: { tableIn: hairTableTex, albumOut: hairAlbumTex },
      });

      frame(instance, (f) => {
        f.computePass({ label: "hair-lut-boot" }, (pass) => {
          pass.dispatch(hairLutCompute, 16, 8, 8);
          pass.dispatch(hairAlbumCompute, 4, 4, 1);
        });
      });

      const deformCompute = compute(instance, headDeformShader, {
        label: "nobody-deform-cs",
        set: {
          u: deformUniforms,
          baseVerts: headBaseBuf,
          liveVerts: headLiveBuf,
        },
      });

      const wetComputeAtoB = compute(instance, uvWetnessShader, {
        label: "nobody-wet-ab-cs",
        set: {
          S: sceneUniforms,
          W: wetUniforms,
          uvPosTex: uvGbufferTarget.colors[0],
          uvNormTex: uvGbufferTarget.colors[1],
          prevWetTex: wetTexA,
          nextWetTex: wetTexB,
          linSamp,
        },
      });

      const wetComputeBtoA = compute(instance, uvWetnessShader, {
        label: "nobody-wet-ba-cs",
        set: {
          S: sceneUniforms,
          W: wetUniforms,
          uvPosTex: uvGbufferTarget.colors[0],
          uvNormTex: uvGbufferTarget.colors[1],
          prevWetTex: wetTexB,
          nextWetTex: wetTexA,
          linSamp,
        },
      });

      const uvLightingCompute = compute(instance, uvLightingShader, {
        label: "nobody-uv-lighting-cs",
        set: {
          S: sceneUniforms,
          SA: shadowAtlasUniforms,
          uvPosTex: uvGbufferTarget.colors[0],
          uvNormTex: uvGbufferTarget.colors[1],
          shadowAtlas: shadowAtlasDepth,
          shadowCmpSamp,
          linSamp,
          skinAlbedoTex,
          hairTau58Tex,
          hairTauYoungTex,
          hairKokTex,
          visOut: uvVisTex,
          transOut: uvTransTex,
          irradOut: uvIrradTex,
        },
      });

      const hairPrepareCompute = compute(instance, hairPrepareShader, {
        label: "nobody-hair-prepare-cs",
        set: {
          S: sceneUniforms,
          SA: shadowAtlasUniforms,
          HP: hairPrepUniforms,
          liveVerts: headLiveBuf,
          strands: hairStrandsBuf,
          shadowAtlas: shadowAtlasDepth,
          shadowCmpSamp,
          hairTableTex,
          hairAlbumTex,
          linSamp,
          prepared: hairPreparedBuf,
          fringeIndices: hairFringeIdxBuf,
          coreIndices: hairCoreIdxBuf,
          indirect: hairIndirectBuf,
        },
      });

      const makeSssPair = (
        srcTex: Texture,
        tmpTex: Texture,
        dstTex: Texture,
        sigmaMm: number,
        tag: string,
      ) => {
        const uH = uniforms(instance, { params: [1, 0, sigmaMm, 0] });
        const uV = uniforms(instance, { params: [0, 1, sigmaMm, 0] });
        const passH = compute(instance, uvSssBlurShader, {
          label: `nobody-sss-${tag}-h`,
          set: {
            B: uH,
            srcTex,
            uvPosTex: uvGbufferTarget.colors[0],
            linSamp,
            dstTex: tmpTex,
          },
        });
        const passV = compute(instance, uvSssBlurShader, {
          label: `nobody-sss-${tag}-v`,
          set: {
            B: uV,
            srcTex: tmpTex,
            uvPosTex: uvGbufferTarget.colors[0],
            linSamp,
            dstTex,
          },
        });
        return [passH, passV] as const;
      };

      const [sss05H, sss05V] = makeSssPair(
        uvIrradTex,
        uvSssTmpTex,
        sss05Tex,
        0.5,
        "05",
      );
      const [sss10H, sss10V] = makeSssPair(
        sss05Tex,
        uvSssTmpTex,
        sss1Tex,
        0.866,
        "10",
      );
      const [sss20H, sss20V] = makeSssPair(
        sss1Tex,
        uvSssHalfTmpTex,
        sss2Tex,
        1.732,
        "20",
      );
      const [sss40H, sss40V] = makeSssPair(
        sss2Tex,
        uvSssHalfTmpTex,
        sss4Tex,
        3.464,
        "40",
      );
      const sssCombineCompute = compute(instance, uvSssCombineShader, {
        label: "nobody-sss-combine-cs",
        set: {
          S: sceneUniforms,
          sss05Tex,
          sss1Tex,
          sss2Tex,
          sss4Tex,
          linSamp,
          wideSssOut: uvWideSssTex,
        },
      });

      const shadowAtlasDraw = draw(instance, {
        label: "nobody-shadow-atlas-draw",
        shader: shadowAtlasShader,
        geometry: headIndexedGeo,
        instances: 8,
        cull: "back",
        writeMask: [],
        depth: { write: true, compare: "less-equal" },
        set: {
          SA: shadowAtlasUniforms,
          liveVerts: headLiveBuf,
        },
      });

      const uvGbufferDraw = draw(instance, {
        label: "nobody-uv-gbuffer-draw",
        shader: uvGbufferShader,
        vertices: assets.head.indexCount,
        cull: "none",
        depth: false,
        set: {
          liveVerts: headLiveBuf,
          headIndices: headIndicesBuf,
        },
      });

      const backdropDraw = draw(instance, {
        label: "nobody-backdrop-draw",
        shader: backdropShader,
        vertices: 3,
        depth: { write: false, compare: "less-equal" },
        set: { S: sceneUniforms },
      });

      const mouthDraw = draw(instance, {
        label: "nobody-mouth-draw",
        shader: mouthShader,
        geometry: mouthGeo,
        cull: "none",
        depth: { write: true, compare: "less-equal" },
        set: { S: sceneUniforms },
      });

      const headDraw = draw(instance, {
        label: "nobody-head-draw",
        shader: headSkinShader,
        geometry: headIndexedGeo,
        cull: "back",
        depth: { write: true, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          liveVerts: headLiveBuf,
          linSamp,
          skinAlbedoTex,
          skinDetailTex,
          hairTau58Tex,
          hairTauYoungTex,
          hairKokTex,
          ltcMatTex,
          ltcAmpTex,
          uvVisTex,
          uvTransTex,
          uvWetTex: wetTexB,
          uvWideSssTex,
        },
      });

      const headWireDraw = draw(instance, {
        label: "nobody-head-wire-draw",
        shader: headWireShader,
        vertices: assets.head.indexCount,
        cull: "none",
        depth: { write: true, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          liveVerts: headLiveBuf,
          headIndices: headIndicesBuf,
          linSamp,
          skinAlbedoTex,
        },
      });

      const eyeDraw = draw(instance, {
        label: "nobody-eye-draw",
        shader: eyeShader,
        vertices: 44 * 24 * 6,
        instances: 2,
        cull: "none",
        depth: { write: true, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          E: eyeUniforms,
          SA: shadowAtlasUniforms,
          linSamp,
          wrapSamp,
          irisTex: eyeIrisTex,
          irisHeightTex: eyeIrisHeightTex,
          scleraTex: eyeScleraTex,
          causticTex: eyeCausticTex,
          shadowAtlas: shadowAtlasDepth,
          shadowCmpSamp,
        },
      });

      const shirtDraw = draw(instance, {
        label: "nobody-shirt-draw",
        shader: shirtShader,
        geometry: shirtGeo,
        cull: "none",
        depth: { write: true, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          SA: shadowAtlasUniforms,
          shadowAtlas: shadowAtlasDepth,
          shadowCmpSamp,
        },
      });

      const hairCoreDraw = draw(instance, {
        label: "nobody-hair-core-draw",
        shader: hairShader,
        entry: { vertex: "vs_main", fragment: "fs_core" },
        geometry: hairRibbonGeo,
        cull: "none",
        depth: { write: true, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          HP: hairCoreUniforms,
          prepared: hairPreparedBuf,
          strandIndices: hairCoreIdxBuf,
        },
      });

      const hairFringeDraw = draw(instance, {
        label: "nobody-hair-fringe-draw",
        shader: hairShader,
        entry: { vertex: "vs_main", fragment: "fs_fringe" },
        geometry: hairRibbonGeo,
        cull: "none",
        blend: {
          color: { src: "src-alpha", dst: "one-minus-src-alpha" },
          alpha: { src: "zero", dst: "one" },
        },
        depth: { write: false, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          HP: hairFringeUniforms,
          prepared: hairPreparedBuf,
          strandIndices: hairFringeIdxBuf,
        },
      });

      const particleDraw = draw(instance, {
        label: "nobody-particle-draw",
        shader: particleShader,
        vertices: 6,
        instances: 0,
        cull: "none",
        blend: {
          color: { src: "src-alpha", dst: "one-minus-src-alpha" },
          alpha: { src: "zero", dst: "one" },
        },
        depth: { write: false, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          particles: particleBuf,
        },
      });

      const taaComputeAtoB = compute(instance, taaShader, {
        label: "nobody-taa-ab-cs",
        set: {
          T: taaUniforms,
          currTex: hdrTarget.color,
          histTex: screenPost.taaA,
          linSamp,
          outTex: screenPost.taaB,
        },
      });

      const taaComputeBtoA = compute(instance, taaShader, {
        label: "nobody-taa-ba-cs",
        set: {
          T: taaUniforms,
          currTex: hdrTarget.color,
          histTex: screenPost.taaB,
          linSamp,
          outTex: screenPost.taaA,
        },
      });

      const bloomDown0A = compute(instance, bloomDown0Shader, {
        label: "nobody-bloom-down-0-a",
        set: {
          srcTex: screenPost.taaA,
          linSamp,
          dstTex: screenPost.bloomDown[0],
        },
      });
      const bloomDown0B = compute(instance, bloomDown0Shader, {
        label: "nobody-bloom-down-0-b",
        set: {
          srcTex: screenPost.taaB,
          linSamp,
          dstTex: screenPost.bloomDown[0],
        },
      });

      const bloomDownComputes = Array.from(
        { length: BLOOM_LEVELS - 1 },
        (_, i) =>
          compute(instance, bloomDownShader, {
            label: `nobody-bloom-down-${i + 1}`,
            set: {
              srcTex: screenPost.bloomDown[i],
              linSamp,
              dstTex: screenPost.bloomDown[i + 1],
            },
          }),
      );

      const bloomUpComputes = Array.from({ length: BLOOM_LEVELS - 1 }, (_, i) =>
        compute(instance, bloomUpShader, {
          label: `nobody-bloom-up-${i}`,
          set: {
            lowTex:
              i === BLOOM_LEVELS - 2
                ? screenPost.bloomDown[BLOOM_LEVELS - 1]
                : screenPost.bloomUp[i + 1],
            curTex: screenPost.bloomDown[i],
            linSamp,
            dstTex: screenPost.bloomUp[i],
          },
        }),
      );

      const postDrawA = draw(instance, {
        label: "nobody-post-draw-a",
        shader: postFilmShader,
        vertices: 3,
        depth: false,
        set: {
          u: postUniforms,
          hdrTex: screenPost.taaA,
          bloomTex: screenPost.bloomUp[0],
          linSamp,
        },
      });

      const postDrawB = draw(instance, {
        label: "nobody-post-draw-b",
        shader: postFilmShader,
        vertices: 3,
        depth: false,
        set: {
          u: postUniforms,
          hdrTex: screenPost.taaB,
          bloomTex: screenPost.bloomUp[0],
          linSamp,
        },
      });

      await Promise.all([
        shadowAtlasDraw.compile(shadowAtlasTarget),
        uvGbufferDraw.compile(uvGbufferTarget),
        backdropDraw.compile(hdrTarget),
        mouthDraw.compile(hdrTarget),
        headDraw.compile(hdrTarget),
        headWireDraw.compile(hdrTarget),
        eyeDraw.compile(hdrTarget),
        shirtDraw.compile(hdrTarget),
        hairCoreDraw.compile(hdrTarget),
        hairFringeDraw.compile(hdrTarget),
        particleDraw.compile(hdrTarget),
        postDrawA.compile(surf),
        postDrawB.compile(surf),
      ]);

      const rebindScreenPost = () => {
        taaComputeAtoB.set({
          currTex: hdrTarget.color,
          histTex: screenPost.taaA,
          outTex: screenPost.taaB,
        });
        taaComputeBtoA.set({
          currTex: hdrTarget.color,
          histTex: screenPost.taaB,
          outTex: screenPost.taaA,
        });
        bloomDown0A.set({
          srcTex: screenPost.taaA,
          dstTex: screenPost.bloomDown[0],
        });
        bloomDown0B.set({
          srcTex: screenPost.taaB,
          dstTex: screenPost.bloomDown[0],
        });
        for (let i = 0; i < BLOOM_LEVELS - 1; i++) {
          bloomDownComputes[i].set({
            srcTex: screenPost.bloomDown[i],
            dstTex: screenPost.bloomDown[i + 1],
          });
        }
        for (let i = 0; i < BLOOM_LEVELS - 1; i++) {
          bloomUpComputes[i].set({
            lowTex:
              i === BLOOM_LEVELS - 2
                ? screenPost.bloomDown[BLOOM_LEVELS - 1]
                : screenPost.bloomUp[i + 1],
            curTex: screenPost.bloomDown[i],
            dstTex: screenPost.bloomUp[i],
          });
        }
        postDrawA.set({
          hdrTex: screenPost.taaA,
          bloomTex: screenPost.bloomUp[0],
        });
        postDrawB.set({
          hdrTex: screenPost.taaB,
          bloomTex: screenPost.bloomUp[0],
        });
      };

      let lastCamOrigin: Vec3 = [0, 0, 1.44];
      let lastCamRight: Vec3 = [1, 0, 0];
      let lastCamUp: Vec3 = [0, 1, 0];
      let lastCamFwd: Vec3 = [0, 0, -1];
      let lastTanHalfFov = Math.tan((CAMERA_DEFAULTS.fovDeg * Math.PI) / 360);
      let lastAspect = 1.5;
      let prevViewProj = new Float32Array(16);
      let frameIndex = 0;
      let wetPing = false;
      let taaPing = false;
      let historyFrames = 0;
      let lastCamSig = "";
      let lastDeformSig = "";
      let lastHairSig = "";
      let lastLightingSig = "";
      let lastSssStrength = knobs.sssStrength;
      let cachedBurley = initBurley;
      let lastBoundWetTex: Texture = wetTexB;

      resetTemporalHistory = () => {
        historyFrames = 0;
        lastDeformSig = "";
        lastHairSig = "";
        lastLightingSig = "";
      };

      computeWorldRay = (clientX: number, clientY: number) => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
        const dir = normalize3([
          lastCamFwd[0] +
            lastCamRight[0] * (ndcX * lastAspect * lastTanHalfFov) +
            lastCamUp[0] * (ndcY * lastTanHalfFov),
          lastCamFwd[1] +
            lastCamRight[1] * (ndcX * lastAspect * lastTanHalfFov) +
            lastCamUp[1] * (ndcY * lastTanHalfFov),
          lastCamFwd[2] +
            lastCamRight[2] * (ndcX * lastAspect * lastTanHalfFov) +
            lastCamUp[2] * (ndcY * lastTanHalfFov),
        ]);
        return { origin: lastCamOrigin, dir, ndcX, ndcY };
      };

      syncSize = () => {
        if (!gpu || gpu.disposed) return;
        const rect = container.getBoundingClientRect();
        cssWidth = Math.max(320, Math.round(rect.width));
        cssHeight = Math.max(240, Math.round(rect.height));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pxW = Math.max(1, Math.round(cssWidth * dpr));
        const pxH = Math.max(1, Math.round(cssHeight * dpr));
        if (canvas.width !== pxW || canvas.height !== pxH) {
          canvas.width = pxW;
          canvas.height = pxH;
          surf.resize([pxW, pxH]);
          hdrTarget.resize([pxW, pxH]);
          destroyScreenPost(screenPost);
          screenPost = createScreenPost(pxW, pxH);
          rebindScreenPost();
          historyFrames = 0;
          lastHairSig = "";
        }
      };

      const deformWorkgroups = Math.ceil(assets.head.vertexCount / 64);
      const hairWorkgroups = Math.ceil(assets.hair.strandCount / 64);
      const uvWorkgroups = UV_SIM_SIZE / 8;
      const uvHalfWorkgroups = UV_SIM_HALF / 8;
      const uvWetWorkgroups = UV_WET_SIZE / 8;

      renderFrame = (dt = 1 / 60) => {
        if (!gpu || gpu.disposed) return;
        const snap = sim.step(dt, knobs, reducedMotion);
        const pxW = screenPost.width;
        const pxH = screenPost.height;
        const aspect = Math.max(0.4, cssWidth / Math.max(1, cssHeight));
        const baseFovRad = (CAMERA_DEFAULTS.fovDeg * Math.PI) / 180;
        const fovRad =
          aspect < 0.9
            ? 2 *
              Math.atan(
                (Math.tan(baseFovRad * 0.5) * 0.9) / Math.max(aspect, 0.44),
              )
            : baseFovRad;
        const tanHalfFov = Math.tan(fovRad * 0.5);

        const cy = Math.cos(snap.yaw);
        const sy = Math.sin(snap.yaw);
        const cp = Math.cos(snap.pitch);
        const sp = Math.sin(snap.pitch);
        const camOrigin: Vec3 = [
          snap.targetX + snap.distance * cp * sy,
          snap.targetY + snap.distance * sp,
          snap.targetZ + snap.distance * cp * cy,
        ];
        const camTarget: Vec3 = [snap.targetX, snap.targetY, snap.targetZ];
        const camFwd = normalize3([
          camTarget[0] - camOrigin[0],
          camTarget[1] - camOrigin[1],
          camTarget[2] - camOrigin[2],
        ]);
        const camRight = normalize3(cross3(camFwd, [0, 1, 0]));
        const camUp = cross3(camRight, camFwd);

        const viewMat = lookAtMatrix(camOrigin, camTarget, [0, 1, 0]);
        const projMat = perspectiveMatrix(fovRad, aspect, 0.04, 8.0);

        const jIdx = frameIndex & 15;
        const jxPx = halton(jIdx, 2) - 0.5;
        const jyPx = halton(jIdx, 3) - 0.5;
        const jxNdc = (jxPx * 1.5) / Math.max(1, pxW);
        const jyNdc = (jyPx * 1.5) / Math.max(1, pxH);
        const projJittered = new Float32Array(projMat);
        projJittered[8] += jxNdc;
        projJittered[9] += jyNdc;
        const viewProjection = multiplyMat4(projJittered, viewMat);

        const camSig = `${snap.yaw.toFixed(4)}|${snap.pitch.toFixed(4)}|${snap.distance.toFixed(4)}|${snap.headYaw.toFixed(3)}|${snap.headPitch.toFixed(3)}|${knobs.age}|${knobs.displayMode}|${snap.pullActive}|${snap.pullDelta[0].toFixed(3)}|${snap.pullDelta[1].toFixed(3)}|${snap.pullDelta[2].toFixed(3)}`;
        const isMoving =
          camSig !== lastCamSig ||
          snap.pullActive > 0.5 ||
          snap.blink > 0.02 ||
          snap.flashlightOn > 0.5 ||
          snap.dryerOn > 0.5 ||
          snap.activeParticles > 0;
        lastCamSig = camSig;

        if (frameIndex === 0) {
          prevViewProj = new Float32Array(viewProjection);
        }

        lastCamOrigin = camOrigin;
        lastCamRight = camRight;
        lastCamUp = camUp;
        lastCamFwd = camFwd;
        lastTanHalfFov = tanHalfFov;
        lastAspect = aspect;

        const headMat = eulerYxzMatrix(
          snap.headYaw,
          -snap.headPitch,
          snap.headRoll,
        );

        const [keyBox, fillBox, rimBox] = computeStudioSoftboxes(
          snap.yaw,
          snap.pitch,
          knobs,
          snap.flashlightOn,
        );

        const qYaw = Math.round(snap.headYaw / 0.015);
        const qPitch = Math.round(snap.headPitch / 0.015);
        const qRoll = Math.round(snap.headRoll / 0.015);
        const deformSig = `${qYaw}|${qPitch}|${qRoll}|${knobs.age}|${snap.blink.toFixed(2)}|${snap.squint.toFixed(2)}|${snap.pullActive}|${snap.pullDelta[0].toFixed(3)}|${snap.pullDelta[1].toFixed(3)}|${snap.pullDelta[2].toFixed(3)}`;
        const deformDirty = deformSig !== lastDeformSig;
        if (deformDirty) {
          lastDeformSig = deformSig;
        }
        const lightingSig = `${snap.yaw.toFixed(3)}|${snap.pitch.toFixed(3)}|${deformSig}|${snap.flashlightOn}|${snap.flashlightPos[0].toFixed(3)}|${snap.flashlightPos[1].toFixed(3)}|${snap.flashlightPos[2].toFixed(3)}|${knobs.melanin}|${knobs.bloodFlush}|${knobs.sssStrength}|${knobs.keyIntensity}|${knobs.fillIntensity}|${knobs.rimIntensity}`;
        const lightingDirty = lightingSig !== lastLightingSig;
        if (lightingDirty) {
          lastLightingSig = lightingSig;
          fillShadowAtlasData(keyBox, rimBox, shadowAtlasData);
          shadowAtlasUniforms.set({
            viewProj: shadowAtlasData.viewProj,
            lightOrigin: shadowAtlasData.lightOrigin,
            lightFwd: shadowAtlasData.lightFwd,
          });
        }
        const displayIdx = displayModeIndex(knobs.displayMode);
        const hairSig = `${snap.yaw.toFixed(3)}|${snap.pitch.toFixed(3)}|${snap.distance.toFixed(3)}|${deformSig}|${snap.wetness.toFixed(2)}|${snap.dryerOn}|${snap.flashlightOn}|${snap.flashlightPos[0].toFixed(3)}|${snap.flashlightPos[1].toFixed(3)}|${snap.flashlightPos[2].toFixed(3)}|${snap.flashlightDir[0].toFixed(3)}|${snap.flashlightDir[1].toFixed(3)}|${snap.flashlightDir[2].toFixed(3)}|${knobs.keyIntensity}|${knobs.fillIntensity}|${knobs.rimIntensity}|${pxW}|${pxH}`;
        const hairDirty =
          displayIdx === 0 &&
          (snap.dryerOn > 0.5 ||
            snap.coldFactor > 0.05 ||
            hairSig !== lastHairSig);
        if (hairDirty) {
          lastHairSig = hairSig;
        }

        const wetSourceLive =
          snap.wetness > 0.005 ||
          snap.sweat > 0.005 ||
          snap.dryerOn > 0.5 ||
          snap.activeParticles > 0;
        if (wetSourceLive) {
          wetCooldownSec = 16;
        } else if (wetCooldownSec > 0) {
          wetCooldownSec = Math.max(0, wetCooldownSec - dt);
        }
        const wetActive = wetSourceLive || wetCooldownSec > 0 || frameIndex < 2;
        const hasWetSurface = wetSourceLive || wetCooldownSec > 0;

        if (knobs.sssStrength !== lastSssStrength) {
          lastSssStrength = knobs.sssStrength;
          cachedBurley = computeBurleyWeightVecs(knobs.sssStrength);
        }

        const w = snap.ageMetrics.weights;
        deformUniforms.set({
          headMatrix: headMat,
          ageWeights: [w[0], w[1], w[2], w[3]],
          pullAnchor: [
            snap.pullAnchor[0],
            snap.pullAnchor[1],
            snap.pullAnchor[2],
            snap.pullActive,
          ],
          pullDelta: [
            snap.pullDelta[0],
            snap.pullDelta[1],
            snap.pullDelta[2],
            snap.pullFlush,
          ],
          animParams: [
            snap.blink,
            snap.breatheLevel,
            snap.shiverPhase,
            snap.coldFactor,
          ],
          counts: [assets.head.vertexCount, snap.squint, 0, 0],
        });

        const focusDist = Math.max(0.22, snap.distance - 0.048);
        const apertureRadiusM = 0.085 / (2 * 5.0);

        sceneUniforms.set({
          viewProj: viewProjection,
          prevViewProj,
          headMatrix: headMat,
          cameraPos: [
            lastCamOrigin[0],
            lastCamOrigin[1],
            lastCamOrigin[2],
            tanHalfFov,
          ],
          camRight: [lastCamRight[0], lastCamRight[1], lastCamRight[2], aspect],
          camUp: [lastCamUp[0], lastCamUp[1], lastCamUp[2], snap.timeSec],
          camFwd: [lastCamFwd[0], lastCamFwd[1], lastCamFwd[2], isDark ? 1 : 0],
          ageWeights: [w[0], w[1], w[2], w[3]],
          keyCenter: [
            keyBox.center[0],
            keyBox.center[1],
            keyBox.center[2],
            keyBox.area,
          ],
          keyHalfU: [keyBox.halfU[0], keyBox.halfU[1], keyBox.halfU[2], 0],
          keyHalfV: [keyBox.halfV[0], keyBox.halfV[1], keyBox.halfV[2], 0],
          keyRad: [
            keyBox.radiance[0],
            keyBox.radiance[1],
            keyBox.radiance[2],
            0,
          ],
          fillCenter: [
            fillBox.center[0],
            fillBox.center[1],
            fillBox.center[2],
            fillBox.area,
          ],
          fillHalfU: [fillBox.halfU[0], fillBox.halfU[1], fillBox.halfU[2], 0],
          fillHalfV: [fillBox.halfV[0], fillBox.halfV[1], fillBox.halfV[2], 0],
          fillRad: [
            fillBox.radiance[0],
            fillBox.radiance[1],
            fillBox.radiance[2],
            0,
          ],
          rimCenter: [
            rimBox.center[0],
            rimBox.center[1],
            rimBox.center[2],
            rimBox.area,
          ],
          rimHalfU: [
            rimBox.halfU[0],
            rimBox.halfU[1],
            rimBox.halfU[2],
            rimBox.blockerZ,
          ],
          rimHalfV: [rimBox.halfV[0], rimBox.halfV[1], rimBox.halfV[2], 0],
          rimRad: [
            rimBox.radiance[0],
            rimBox.radiance[1],
            rimBox.radiance[2],
            0,
          ],
          flashPos: [
            snap.flashlightPos[0],
            snap.flashlightPos[1],
            snap.flashlightPos[2],
            snap.flashlightOn,
          ],
          flashDir: [
            snap.flashlightDir[0],
            snap.flashlightDir[1],
            snap.flashlightDir[2],
            0,
          ],
          dryerPos: [
            snap.dryerPos[0],
            snap.dryerPos[1],
            snap.dryerPos[2],
            snap.dryerOn,
          ],
          dryerDir: [snap.dryerDir[0], snap.dryerDir[1], snap.dryerDir[2], 0],
          skinParams: [
            knobs.melanin,
            knobs.bloodFlush,
            knobs.sssStrength,
            knobs.poreDetail,
          ],
          envParams: [
            snap.wetness,
            snap.sweat,
            snap.coldFactor,
            snap.heatFactor,
          ],
          renderParams: [
            displayIdx,
            knobs.exposure,
            snap.ageMetrics.hairSilvering,
            snap.ageMetrics.stubbleDensity,
          ],
          shirtScale: [
            snap.ageMetrics.shirtScale[0],
            snap.ageMetrics.shirtScale[1],
            snap.ageMetrics.shirtScale[2],
            w[0],
          ],
          shirtOffset: [
            snap.ageMetrics.shirtOffset[0],
            snap.ageMetrics.shirtOffset[1],
            snap.ageMetrics.shirtOffset[2],
            snap.breatheLevel,
          ],
          cameraOptics: [focusDist, apertureRadiusM, pxH, 0],
          jitterParams: [jxPx, jyPx, frameIndex, hasWetSurface ? 1 : 0],
          burleyW0: cachedBurley.w0,
          burleyW1: cachedBurley.w1,
          burleyW2: cachedBurley.w2,
          burleyW05: cachedBurley.w05,
          burleyW10: cachedBurley.w10,
          burleyW20: cachedBurley.w20,
          burleyW40: cachedBurley.w40,
        });

        const eyeCenterL = interpolateEyeCenter(assets.head.meta, w, 0);
        const eyeCenterR = interpolateEyeCenter(assets.head.meta, w, 1);
        eyeUniforms.set({
          leftMatrix: computeEyeTransform(
            headMat,
            eyeCenterL,
            snap.gazeYaw,
            snap.gazePitch,
          ),
          rightMatrix: computeEyeTransform(
            headMat,
            eyeCenterR,
            snap.gazeYaw,
            snap.gazePitch,
          ),
          eyeParams: [snap.pupilRadiusM * 1000, snap.blink, snap.wetness, 0],
        });

        wetUniforms.set({
          params: [
            dt,
            snap.activeParticles > 0 && knobs.tool === "water" ? 1 : 0,
            0,
            0,
          ],
        });

        const taaAlpha =
          historyFrames === 0
            ? 1.0
            : isMoving
              ? 0.34
              : Math.max(0.1, 1 / (historyFrames + 1));
        const taaGamma = isMoving ? 1.5 : 2.8;
        taaUniforms.set({
          params: [taaAlpha, taaGamma, jxPx, jyPx],
        });

        postUniforms.set({
          params: [
            knobs.exposure,
            displayIdx,
            snap.timeSec,
            displayIdx === 0 ? 0.44 : 0.0,
          ],
          dofParams: [displayIdx === 0 ? 1 : 0, 0.85, frameIndex, 0],
        });

        if (snap.activeParticles > 0) {
          particleBuf.write(
            snap.particleData.subarray(
              0,
              snap.activeParticles * PARTICLE_FLOATS,
            ),
          );
        }

        const wetOutTex = wetActive
          ? wetPing
            ? wetTexA
            : wetTexB
          : wetPing
            ? wetTexB
            : wetTexA;
        const wetCompute = wetPing ? wetComputeBtoA : wetComputeAtoB;
        if (wetOutTex !== lastBoundWetTex) {
          lastBoundWetTex = wetOutTex;
          headDraw.set({ uvWetTex: wetOutTex });
        }

        const taaCompute = taaPing ? taaComputeBtoA : taaComputeAtoB;
        const bloomDown0 = taaPing ? bloomDown0A : bloomDown0B;
        const activePostDraw = taaPing ? postDrawA : postDrawB;

        const screenWgX = Math.ceil(pxW / 8);
        const screenWgY = Math.ceil(pxH / 8);

        if (displayIdx === 0 && hairDirty) {
          hairIndirectBuf.write(HAIR_INDIRECT_RESET);
        }

        inFlight += 1;
        frame(gpu, (f) => {
          f.computePass({ label: "head-deform" }, (pass) => {
            pass.dispatch(deformCompute, deformWorkgroups);
          });

          if (lightingDirty) {
            f.pass(
              {
                target: shadowAtlasTarget,
                clear: [0, 0, 0, 1],
                clearDepth: 1,
              },
              (pass) => {
                pass.draw(shadowAtlasDraw);
              },
            );
          }

          if (deformDirty) {
            f.pass(
              {
                target: uvGbufferTarget,
                clear: [0, 0, 0, 0],
              },
              (pass) => {
                pass.draw(uvGbufferDraw);
              },
            );
          }

          if (wetActive || lightingDirty || (displayIdx === 0 && hairDirty)) {
            f.computePass({ label: "uv-lighting-sss-and-hair" }, (pass) => {
              if (wetActive) {
                pass.dispatch(wetCompute, uvWetWorkgroups, uvWetWorkgroups);
              }
              if (lightingDirty) {
                pass.dispatch(uvLightingCompute, uvWorkgroups, uvWorkgroups);
                pass.dispatch(sss05H, uvWorkgroups, uvWorkgroups);
                pass.dispatch(sss05V, uvWorkgroups, uvWorkgroups);
                pass.dispatch(sss10H, uvWorkgroups, uvWorkgroups);
                pass.dispatch(sss10V, uvWorkgroups, uvWorkgroups);
                pass.dispatch(sss20H, uvHalfWorkgroups, uvHalfWorkgroups);
                pass.dispatch(sss20V, uvHalfWorkgroups, uvHalfWorkgroups);
                pass.dispatch(sss40H, uvHalfWorkgroups, uvHalfWorkgroups);
                pass.dispatch(sss40V, uvHalfWorkgroups, uvHalfWorkgroups);
                pass.dispatch(sssCombineCompute, uvWorkgroups, uvWorkgroups);
              }
              if (displayIdx === 0 && hairDirty) {
                pass.dispatch(hairPrepareCompute, hairWorkgroups);
              }
            });
          }

          f.pass(
            {
              target: hdrTarget,
              clear: [0.016, 0.017, 0.019, 0],
              clearDepth: 1,
            },
            (pass) => {
              pass.draw(mouthDraw);
              if (displayIdx === 3) {
                pass.draw(headWireDraw);
              } else {
                pass.draw(headDraw);
              }
              pass.draw(eyeDraw);
              pass.draw(shirtDraw);
              if (displayIdx === 0) {
                pass.draw(hairCoreDraw, {
                  indirect: { buffer: hairIndirectBuf, offset: 32 },
                });
              }
              pass.draw(backdropDraw);
              if (displayIdx === 0) {
                pass.draw(hairFringeDraw, {
                  indirect: { buffer: hairIndirectBuf, offset: 0 },
                });
              }
              if (snap.activeParticles > 0) {
                pass.draw(particleDraw, { instances: snap.activeParticles });
              }
            },
          );

          f.computePass({ label: "camera-post" }, (pass) => {
            pass.dispatch(taaCompute, screenWgX, screenWgY);
            const bw0 = Math.max(2, pxW >> 2);
            const bh0 = Math.max(2, pxH >> 2);
            pass.dispatch(bloomDown0, Math.ceil(bw0 / 8), Math.ceil(bh0 / 8));
            for (let i = 0; i < BLOOM_LEVELS - 1; i++) {
              const bw = Math.max(2, pxW >> (i + 3));
              const bh = Math.max(2, pxH >> (i + 3));
              pass.dispatch(
                bloomDownComputes[i],
                Math.ceil(bw / 8),
                Math.ceil(bh / 8),
              );
            }
            for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
              const bw = Math.max(2, pxW >> (i + 2));
              const bh = Math.max(2, pxH >> (i + 2));
              pass.dispatch(
                bloomUpComputes[i],
                Math.ceil(bw / 8),
                Math.ceil(bh / 8),
              );
            }
          });

          f.pass({ target: surf, clear: [0.016, 0.017, 0.019, 1] }, (pass) => {
            pass.draw(activePostDraw);
          });
        });
        const onWorkDone = () => {
          inFlight = Math.max(0, inFlight - 1);
          if (
            inFlight === 0 &&
            resizePending &&
            !disposed &&
            isVisible &&
            gpu &&
            !gpu.disposed
          ) {
            scheduleTick();
          }
        };
        gpu.gpu.queue.onSubmittedWorkDone().then(onWorkDone, onWorkDone);

        prevViewProj = new Float32Array(viewProjection);
        if (wetActive) {
          wetPing = !wetPing;
        }
        taaPing = !taaPing;
        frameIndex += 1;
        historyFrames = isMoving
          ? Math.min(historyFrames + 1, 3)
          : Math.min(historyFrames + 1, 24);
      };

      if (disposed || unavailableSent || !gpu || gpu.disposed) {
        return;
      }
      syncSize();
      renderFrame(1 / 60);
      if (disposed || unavailableSent || !gpu || gpu.disposed) {
        return;
      }
      onReady();
      scheduleTick();
    } catch {
      failToFallback();
    }
  };

  void boot();

  return {
    setKnobs(next: NobodyKnobs) {
      if (
        next.wetness < knobs.wetness ||
        next.temperature < knobs.temperature
      ) {
        wetCooldownSec = Math.max(wetCooldownSec, 16);
      }
      knobs = { ...next };
      resetTemporalHistory();
    },
    setAppearance(nextDark: boolean) {
      isDark = nextDark;
      resetTemporalHistory();
    },
    resetCamera() {
      sim.resetCamera();
      resetTemporalHistory();
    },
    dispose() {
      disposed = true;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      detachControls();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
      if (gpu && !gpu.disposed) {
        destroyRawBuffers();
        gpu.dispose();
      }
      gpu = null;
    },
  };
}
