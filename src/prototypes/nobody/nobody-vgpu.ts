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
} from "vgpu";
import { loadNobodyAssets } from "./assets";
import { CAMERA_DEFAULTS, displayModeIndex } from "./data";
import { computeStudioSoftboxes, getLtcTableRgba32f } from "./ltc";
import {
  computeEyeTransform,
  cross3,
  eulerYxzMatrix,
  lookAtMatrix,
  multiplyMat4,
  normalize3,
  orthoMatrix,
  perspectiveMatrix,
} from "./math";
import { attachNobodyPointerControls } from "./pointer-controls";
import backdropShader from "./shaders/backdrop.wgsl";
import eyeShader from "./shaders/eye.wgsl";
import hairShader from "./shaders/hair.wgsl";
import headDeformShader from "./shaders/head-deform.wgsl";
import headSkinShader from "./shaders/head-skin.wgsl";
import mouthShader from "./shaders/mouth.wgsl";
import particleShader from "./shaders/particles.wgsl";
import postFilmShader from "./shaders/post-film.wgsl";
import shadowShader from "./shaders/shadow.wgsl";
import shirtShader from "./shaders/shirt.wgsl";
import { MAX_PARTICLES, NobodySimulation, PARTICLE_FLOATS } from "./simulation";
import type {
  HeadMeta,
  NobodyKnobs,
  NobodyRendererHandle,
  Vec3,
} from "./types";

function uploadBitmap2D(
  gpu: Gpu,
  bitmap: ImageBitmap,
  format: GPUTextureFormat,
  label: string,
) {
  const tex = texture(gpu, {
    label,
    kind: "2d",
    size: [bitmap.width, bitmap.height],
    format,
    usage: ["texture_binding", "copy_dst", "render_attachment"],
  });
  gpu.gpu.queue.copyExternalImageToTexture(
    { source: bitmap },
    { texture: tex.gpu },
    [bitmap.width, bitmap.height, 1],
  );
  return tex;
}

function uploadBitmapArray(
  gpu: Gpu,
  bitmaps: readonly ImageBitmap[],
  format: GPUTextureFormat,
  label: string,
) {
  const w = bitmaps[0].width;
  const h = bitmaps[0].height;
  const tex = texture(gpu, {
    label,
    kind: "2d-array",
    size: [w, h],
    layers: bitmaps.length,
    format,
    usage: ["texture_binding", "copy_dst", "render_attachment"],
  });
  for (let i = 0; i < bitmaps.length; i++) {
    gpu.gpu.queue.copyExternalImageToTexture(
      { source: bitmaps[i] },
      { texture: tex.gpu, origin: [0, 0, i] },
      [w, h, 1],
    );
  }
  return tex;
}

function interpolateEyeCenter(
  meta: HeadMeta,
  weights: readonly [number, number, number, number],
  side: 0 | 1,
): Vec3 {
  const e8 = meta.eyes["8"][side];
  const e24 = meta.eyes["24"][side];
  const e58 = meta.eyes["58"][side];
  const e90 = meta.eyes["90"][side];
  return [
    weights[0] * e8[0] +
      weights[1] * e24[0] +
      weights[2] * e58[0] +
      weights[3] * e90[0],
    weights[0] * e8[1] +
      weights[1] * e24[1] +
      weights[2] * e58[1] +
      weights[3] * e90[1],
    weights[0] * e8[2] +
      weights[1] * e24[2] +
      weights[2] * e58[2] +
      weights[3] * e90[2],
  ];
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
  let knobs: NobodyKnobs = { ...initialKnobs };
  let isDark = initialIsDark;
  let cssWidth = 960;
  let cssHeight = 640;
  let lastTimeMs = 0;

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
  let computeWorldRay = (
    _clientX: number,
    _clientY: number,
  ): { origin: Vec3; dir: Vec3; ndcX: number; ndcY: number } | null => null;

  const tick = (nowMs: number) => {
    rafId = 0;
    if (disposed || !isVisible || !gpu || gpu.disposed) return;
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
    syncSize();
    if (gpu && !gpu.disposed && isVisible) {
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
      const [instance, assets] = await Promise.all([
        init({ powerPreference: "high-performance", label: "nobody-vgpu" }),
        loadNobodyAssets(),
      ]);

      if (disposed) {
        instance.dispose();
        return;
      }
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
        label: "nobody-hdr-msaa",
        size: [pxW0, pxH0],
        format: "rgba16float",
        depth: "depth24plus",
        msaa: 4,
      });

      const shadowTarget = target(instance, {
        label: "nobody-key-shadow",
        size: [1024, 1024],
        format: "rgba16float",
        depth: "depth24plus",
      });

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

      const skinAlbedoTex = uploadBitmapArray(
        instance,
        assets.skinAlbedo,
        "rgba8unorm-srgb",
        "nobody-skin-albedo",
      );
      const skinDetailTex = uploadBitmapArray(
        instance,
        assets.skinDetail,
        "rgba8unorm",
        "nobody-skin-detail",
      );
      const hairRootTex = uploadBitmap2D(
        instance,
        assets.hairRootMask,
        "rgba8unorm",
        "nobody-hair-root",
      );
      const eyeIrisTex = uploadBitmapArray(
        instance,
        [assets.eyeIrisLeft, assets.eyeIrisRight],
        "rgba8unorm-srgb",
        "nobody-eye-iris",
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

      const ltcTex = texture(instance, {
        label: "nobody-ltc-table",
        kind: "2d",
        size: [16, 16],
        format: "rgba32float",
        usage: ["texture_binding", "copy_dst"],
      });
      instance.gpu.queue.writeTexture(
        { texture: ltcTex.gpu },
        getLtcTableRgba32f(),
        { bytesPerRow: 16 * 16, rowsPerImage: 16 },
        [16, 16, 1],
      );

      const headBaseBuf = storage(
        instance,
        assets.head.gpuBaseData.byteLength,
        "read",
      );
      headBaseBuf.write(assets.head.gpuBaseData);

      const headLiveBuf = storage(
        instance,
        assets.head.vertexCount * 16 * 4,
        "read-write",
      );

      const headIndicesBuf = storage(
        instance,
        assets.head.indices.byteLength,
        "read",
      );
      headIndicesBuf.write(assets.head.indices);

      const hairStrandsBuf = storage(
        instance,
        assets.hair.gpuData.byteLength,
        "read",
      );
      hairStrandsBuf.write(assets.hair.gpuData);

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

      const shadowUniforms = uniforms(instance, {
        lightViewProj: new Float32Array(16),
      });

      const sceneUniforms = uniforms(instance, {
        viewProj: new Float32Array(16),
        lightViewProj: new Float32Array(16),
        headMatrix: new Float32Array(16),
        cameraPos: [0, 0, 1.5, 0.123],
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
      });

      const eyeUniforms = uniforms(instance, {
        leftMatrix: new Float32Array(16),
        rightMatrix: new Float32Array(16),
        eyeParams: [1.62, 0, 0, 0],
      });

      const postUniforms = uniforms(instance, {
        params: [1.85, 0, 0, 0],
      });

      const deformCompute = compute(instance, headDeformShader, {
        label: "nobody-deform-cs",
        set: {
          u: deformUniforms,
          baseVerts: headBaseBuf,
          liveVerts: headLiveBuf,
        },
      });

      const shadowDraw = draw(instance, {
        label: "nobody-shadow-draw",
        shader: shadowShader,
        vertices: assets.head.indexCount,
        cull: "none",
        depth: { write: true, compare: "less-equal" },
        set: {
          u: shadowUniforms,
          liveVerts: headLiveBuf,
          headIndices: headIndicesBuf,
        },
      });

      const backdropDraw = draw(instance, {
        label: "nobody-backdrop-draw",
        shader: backdropShader,
        vertices: 3,
        depth: false,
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
        vertices: assets.head.indexCount,
        cull: "none",
        depth: { write: true, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          liveVerts: headLiveBuf,
          headIndices: headIndicesBuf,
          linSamp,
          skinAlbedoTex,
          skinDetailTex,
          hairRootTex,
          ltcTex,
          shadowTex: shadowTarget.color,
        },
      });

      const eyeDraw = draw(instance, {
        label: "nobody-eye-draw",
        shader: eyeShader,
        vertices: 40 * 22 * 6,
        instances: 2,
        cull: "none",
        depth: { write: true, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          E: eyeUniforms,
          linSamp,
          wrapSamp,
          irisTex: eyeIrisTex,
          scleraTex: eyeScleraTex,
          causticTex: eyeCausticTex,
          shadowTex: shadowTarget.color,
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
          shadowTex: shadowTarget.color,
          linSamp,
        },
      });

      const hairDraw = draw(instance, {
        label: "nobody-hair-draw",
        shader: hairShader,
        vertices: assets.hair.strandCount * 12,
        cull: "none",
        blend: "alpha",
        depth: { write: true, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          liveVerts: headLiveBuf,
          strands: hairStrandsBuf,
          shadowTex: shadowTarget.color,
          linSamp,
        },
      });

      const particleDraw = draw(instance, {
        label: "nobody-particle-draw",
        shader: particleShader,
        vertices: 6,
        instances: 0,
        cull: "none",
        blend: "alpha",
        depth: { write: false, compare: "less-equal" },
        set: {
          S: sceneUniforms,
          particles: particleBuf,
        },
      });

      const postDraw = draw(instance, {
        label: "nobody-post-draw",
        shader: postFilmShader,
        vertices: 3,
        depth: false,
        set: {
          u: postUniforms,
          hdrTex: hdrTarget.color,
          linSamp,
        },
      });

      let lastCamOrigin: Vec3 = [0, 0, 1.5];
      let lastCamRight: Vec3 = [1, 0, 0];
      let lastCamUp: Vec3 = [0, 1, 0];
      let lastCamFwd: Vec3 = [0, 0, -1];
      let lastTanHalfFov = Math.tan((CAMERA_DEFAULTS.fovDeg * Math.PI) / 360);
      let lastAspect = 1.5;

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
          postDraw.set({ hdrTex: hdrTarget.color });
        }
      };

      const workgroups = Math.ceil(assets.head.vertexCount / 64);

      renderFrame = (dt = 1 / 60) => {
        if (!gpu || gpu.disposed) return;
        const snap = sim.step(dt, knobs, reducedMotion);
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
        const viewProjection = multiplyMat4(projMat, viewMat);

        lastCamOrigin = camOrigin;
        lastCamRight = camRight;
        lastCamUp = camUp;
        lastCamFwd = camFwd;
        lastTanHalfFov = tanHalfFov;
        lastAspect = aspect;

        const headMat = eulerYxzMatrix(
          snap.headYaw,
          snap.headPitch,
          snap.headRoll,
        );

        const [keyBox, fillBox, rimBox] = computeStudioSoftboxes(
          snap.yaw,
          snap.pitch,
          knobs,
          snap.flashlightOn,
        );

        const lightView = lookAtMatrix(
          keyBox.center,
          [0, -0.02, 0.02],
          [0, 1, 0],
        );
        const lightProj = orthoMatrix(-0.24, 0.24, -0.28, 0.2, 0.55, 2.35);
        const lightViewProj = multiplyMat4(lightProj, lightView);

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

        shadowUniforms.set({ lightViewProj });

        const displayIdx = displayModeIndex(knobs.displayMode);
        sceneUniforms.set({
          viewProj: viewProjection,
          lightViewProj,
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
          eyeParams: [snap.pupilRadiusM * 1000, snap.blink, 0, 0],
        });

        postUniforms.set({
          params: [knobs.exposure, displayIdx, snap.timeSec, 0],
        });

        if (snap.activeParticles > 0) {
          particleBuf.write(
            snap.particleData.subarray(
              0,
              snap.activeParticles * PARTICLE_FLOATS,
            ),
          );
        }

        frame(gpu, (f) => {
          f.computePass((pass) => {
            pass.dispatch(deformCompute, workgroups);
          });

          f.pass(
            {
              target: shadowTarget,
              clear: [1, 1, 0, 1],
              clearDepth: 1,
            },
            (pass) => {
              pass.draw(shadowDraw);
            },
          );

          f.pass(
            {
              target: hdrTarget,
              clear: [0.016, 0.017, 0.019, 1],
              clearDepth: 1,
            },
            (pass) => {
              pass.draw(backdropDraw);
              pass.draw(mouthDraw);
              pass.draw(headDraw);
              pass.draw(eyeDraw);
              pass.draw(shirtDraw);
              if (displayIdx === 0) {
                pass.draw(hairDraw);
              }
              if (snap.activeParticles > 0) {
                pass.draw(particleDraw, { instances: snap.activeParticles });
              }
            },
          );

          f.pass({ target: surf, clear: false }, (pass) => {
            pass.draw(postDraw);
          });
        });
      };

      syncSize();
      renderFrame(1 / 60);
      onReady();
      scheduleTick();
    } catch {
      failToFallback();
    }
  };

  void boot();

  return {
    setKnobs(next: NobodyKnobs) {
      knobs = { ...next };
    },
    setAppearance(nextDark: boolean) {
      isDark = nextDark;
    },
    resetCamera() {
      sim.resetCamera();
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
        gpu.dispose();
      }
      gpu = null;
    },
  };
}
