import {
  draw,
  frame,
  geometry,
  init,
  sampler,
  storage,
  surface,
  texture,
  uniforms,
  type Geometry,
  type Gpu,
} from "vgpu";
import {
  invertAffine,
  orbitRig,
  perspective,
  rigPose,
  viewMatrices,
} from "vgpu/scene";
import { CAMERA_DEFAULTS, displayModeIndex } from "./data";
import { getEyeballMesh, getHairMesh, getHeadBustMesh } from "./geometry";
import {
  computeEyeTransform,
  computeStudioLightDirs,
  eulerYxzMatrix,
  normalize3,
} from "./math";
import { attachNobodyPointerControls } from "./pointer-controls";
import backdropShader from "./shaders/backdrop.wgsl";
import eyeShader from "./shaders/eye.wgsl";
import hairShader from "./shaders/hair.wgsl";
import headSkinShader from "./shaders/head-skin.wgsl";
import particleShader from "./shaders/particles.wgsl";
import { MAX_PARTICLES, NobodySimulation, PARTICLE_FLOATS } from "./simulation";
import { getSkinReflectanceLut } from "./skin-optics";
import type {
  NobodyKnobs,
  NobodyRendererHandle,
  RawEyeMesh,
  RawHairMesh,
  RawHeadMesh,
} from "./types";

function toHeadGeometry(gpu: Gpu, raw: RawHeadMesh): Geometry {
  return geometry(gpu, {
    label: "nobody-head-geo",
    buffers: [
      {
        data: raw.vertices,
        attributes: {
          position: "float32x3",
          normal: "float32x3",
          uv: "float32x2",
          anatomy: "float32x4",
          youngDelta: "float32x3",
          oldDelta: "float32x3",
        },
      },
    ],
    indices: raw.indices,
  });
}

function toEyeGeometry(gpu: Gpu, raw: RawEyeMesh): Geometry {
  return geometry(gpu, {
    label: "nobody-eye-geo",
    buffers: [
      {
        data: raw.vertices,
        attributes: {
          position: "float32x3",
          normal: "float32x3",
          uv: "float32x2",
        },
      },
    ],
    indices: raw.indices,
  });
}

function toHairGeometry(gpu: Gpu, raw: RawHairMesh): Geometry {
  return geometry(gpu, {
    label: "nobody-hair-geo",
    buffers: [
      {
        data: raw.vertices,
        attributes: {
          position: "float32x3",
          normal: "float32x3",
          strandInfo: "float32x4",
          tangentXZ: "float32x2",
        },
      },
    ],
    indices: raw.indices,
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
  ): {
    origin: [number, number, number];
    dir: [number, number, number];
    ndcX: number;
    ndcY: number;
  } | null => null;

  const tick = (nowMs: number) => {
    rafId = 0;
    if (disposed || !isVisible || !gpu || gpu.disposed) return;
    const dt =
      lastTimeMs === 0
        ? 1 / 60
        : Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;
    renderFrame(dt);
    rafId = requestAnimationFrame(tick);
  };

  const kickLoop = () => {
    if (disposed || !isVisible || !gpu || gpu.disposed || rafId !== 0) return;
    lastTimeMs = 0;
    rafId = requestAnimationFrame(tick);
  };

  const resizeObserver = new ResizeObserver(() => {
    syncSize();
  });
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      isVisible = Boolean(entry?.isIntersecting);
      if (isVisible) {
        kickLoop();
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(container);

  const detachPointerControls = attachNobodyPointerControls({
    canvas,
    sim,
    getKnobs: () => knobs,
    computeWorldRay: (x, y) => computeWorldRay(x, y),
    onCursorStateChange,
  });

  const fail = () => {
    if (!disposed) onUnavailable();
  };

  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    fail();
  } else {
    (async () => {
      try {
        const initializedGpu = await init({
          powerPreference: "high-performance",
          label: "nobody-vgpu",
        });

        if (disposed) {
          initializedGpu.dispose();
          return;
        }

        gpu = initializedGpu;
        gpu.onError(() => {
          if (!disposed) fail();
        });

        const surf = surface(gpu, canvas, {
          autoResize: false,
          alphaMode: "premultiplied",
          clearColor: [0, 0, 0, 1],
          depth: true,
          msaa: 4,
          dpr: [1, 2],
          label: "nobody-surface",
        });

        const lutData = getSkinReflectanceLut();
        const skinLutTex = texture(gpu, {
          kind: "2d",
          size: [lutData.width, lutData.height],
          format: "rgba8unorm",
          usage: ["texture_binding", "copy_dst"],
          label: "nobody-skin-lut",
        });
        gpu.gpu.queue.writeTexture(
          { texture: skinLutTex.gpu },
          lutData.data.buffer,
          { bytesPerRow: lutData.width * 4, rowsPerImage: lutData.height },
          [lutData.width, lutData.height, 1],
        );

        const lutSampler = sampler(gpu, {
          magFilter: "linear",
          minFilter: "linear",
          addressModeU: "clamp-to-edge",
          addressModeV: "clamp-to-edge",
        });

        const headGeo = toHeadGeometry(gpu, getHeadBustMesh());
        const eyeGeo = toEyeGeometry(gpu, getEyeballMesh());
        const hairGeo = toHairGeometry(gpu, getHairMesh());

        const particleStorage = storage(
          gpu,
          MAX_PARTICLES * PARTICLE_FLOATS * 4,
          "read",
        );

        const identity = new Float32Array([
          1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
        ]);
        const projMat = new Float32Array(16);
        const camMats = {
          view: new Float32Array(16),
          viewProjection: new Float32Array(16),
        };
        const invViewMat = new Float32Array(16);
        const camPose = {
          position: new Float32Array(3),
          quaternion: new Float32Array(4),
        };
        const camRig = orbitRig({
          target: [
            CAMERA_DEFAULTS.targetX,
            CAMERA_DEFAULTS.targetY,
            CAMERA_DEFAULTS.targetZ,
          ],
          yaw: sim.yaw,
          pitch: sim.pitch,
          distance: sim.distance,
        });

        const headModel = new Float32Array(16);
        const headNormalMat = new Float32Array(16);
        const leftEyeModel = new Float32Array(16);
        const leftEyeNormal = new Float32Array(16);
        const rightEyeModel = new Float32Array(16);
        const rightEyeNormal = new Float32Array(16);

        const backdropUniforms = uniforms(gpu, {
          params: [isDark ? 1 : 0, 0, 0, 0],
          flash: [0, 0, 0, 0],
        });

        const headUniforms = uniforms(gpu, {
          viewProj: identity,
          headModel: identity,
          headNormalMat: identity,
          cameraPos: [0, 0, 1.4, 1],
          ageA: [0, 0, 1, 0],
          ageB: [0.44, 0.68, 0.08, 0.28],
          skinParams: [1, 1, 1, 1],
          lightIntensity: [1, 0.2, 0.25, 0],
          keyDir: [-0.5, 0.6, 0.6, 1.15],
          fillDir: [0.9, 0.25, 0.1, 0],
          rimDir: [0.6, 0.45, -0.6, 0],
          stateA: [0, 0, 0, 0],
          stateB: [0, 0, 0, 0],
          pullAnchor: [0, 0, 0, 0],
          pullDelta: [0, 0, 0, 0],
          flashPos: [0, 0, 0.25, 0],
          flashDir: [0, 0, -1, 0],
          dryerPos: [0, 0, 0.25, 0],
          dryerDir: [0, 0, -1, 0],
        });

        const makeEyeUniforms = () =>
          uniforms(gpu!, {
            viewProj: identity,
            model: identity,
            normalMat: identity,
            cameraPos: [0, 0, 1.4, 1],
            eyeParams: [0.0016, 1.15, 0, 0],
            keyDir: [-0.5, 0.6, 0.6, 0],
            rimDir: [0.6, 0.45, -0.6, 0],
            flashPos: [0, 0, 0.25, 0],
            flashDir: [0, 0, -1, 0],
            lightIntensity: [1, 0.2, 0.25, 0],
          });

        const leftEyeUniforms = makeEyeUniforms();
        const rightEyeUniforms = makeEyeUniforms();

        const hairUniforms = uniforms(gpu, {
          viewProj: identity,
          headModel: identity,
          headNormalMat: identity,
          cameraPos: [0, 0, 1.4, 1],
          ageParams: [0, 0.44, 0.56, 1.15],
          stateA: [0, 0, 0, 0],
          keyDir: [-0.5, 0.6, 0.6, 0],
          rimDir: [0.6, 0.45, -0.6, 0],
          dryerPos: [0, 0, 0.25, 0],
          dryerDir: [0, 0, -1, 0],
          lightIntensity: [1, 0.2, 0.25, 0],
        });

        const particleUniforms = uniforms(gpu, {
          viewProj: identity,
          camRight: [1, 0, 0, 0],
          camUp: [0, 1, 0, 0],
          params: [0, 0, 0, 0],
        });

        const backdropDraw = draw(gpu, {
          shader: backdropShader,
          vertices: 3,
          targets: [surf],
          cull: "none",
          depth: { write: false, compare: "always" },
          set: { u: backdropUniforms },
          label: "draw-nobody-backdrop",
        });

        const headDraw = draw(gpu, {
          shader: headSkinShader,
          geometry: headGeo as never,
          targets: [surf],
          cull: "none",
          depth: { write: true, compare: "less-equal" },
          set: {
            scene: headUniforms,
            skinLut: skinLutTex,
            lutSampler,
          },
          label: "draw-nobody-head",
        });

        const leftEyeDraw = draw(gpu, {
          shader: eyeShader,
          geometry: eyeGeo as never,
          targets: [surf],
          cull: "back",
          depth: { write: true, compare: "less-equal" },
          set: { eye: leftEyeUniforms },
          label: "draw-nobody-eye-left",
        });

        const rightEyeDraw = draw(gpu, {
          shader: eyeShader,
          geometry: eyeGeo as never,
          targets: [surf],
          cull: "back",
          depth: { write: true, compare: "less-equal" },
          set: { eye: rightEyeUniforms },
          label: "draw-nobody-eye-right",
        });

        const hairDraw = draw(gpu, {
          shader: hairShader,
          geometry: hairGeo as never,
          targets: [surf],
          cull: "none",
          depth: { write: true, compare: "less-equal" },
          set: { hair: hairUniforms },
          label: "draw-nobody-hair",
        });

        const particleDraw = draw(gpu, {
          shader: particleShader,
          vertices: 6,
          targets: [surf],
          cull: "none",
          blend: "premultiplied",
          depth: { write: false, compare: "less-equal" },
          set: {
            u: particleUniforms,
            particles: particleStorage,
          },
          label: "draw-nobody-particles",
        });

        const updateMatrices = () => {
          const aspect = Math.max(0.45, cssWidth / Math.max(1, cssHeight));
          const portraitBoost = aspect < 0.9 ? 0.92 / aspect : 1;
          camRig.yaw = sim.yaw;
          camRig.pitch = sim.pitch;
          camRig.distance = sim.distance * Math.min(1.85, portraitBoost);
          camRig.target[0] = CAMERA_DEFAULTS.targetX;
          camRig.target[1] = CAMERA_DEFAULTS.targetY;
          camRig.target[2] = CAMERA_DEFAULTS.targetZ;
          rigPose(camRig, camPose);
          perspective(
            { fov: CAMERA_DEFAULTS.fovDeg, near: 0.08, far: 12 },
            aspect,
            projMat,
          );
          viewMatrices(camPose, projMat, camMats);
          invertAffine(camMats.view, invViewMat);
        };

        computeWorldRay = (clientX: number, clientY: number) => {
          const rect = canvas.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return null;
          updateMatrices();
          const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
          const aspect = rect.width / rect.height;
          const tanHalf = Math.tan(
            ((CAMERA_DEFAULTS.fovDeg * Math.PI) / 180) * 0.5,
          );
          const vx = ndcX * aspect * tanHalf;
          const vy = ndcY * tanHalf;
          const vz = -1;

          const rx =
            invViewMat[0] * vx + invViewMat[4] * vy + invViewMat[8] * vz;
          const ry =
            invViewMat[1] * vx + invViewMat[5] * vy + invViewMat[9] * vz;
          const rz =
            invViewMat[2] * vx + invViewMat[6] * vy + invViewMat[10] * vz;

          return {
            origin: [
              camPose.position[0],
              camPose.position[1],
              camPose.position[2],
            ],
            dir: normalize3(rx, ry, rz),
            ndcX,
            ndcY,
          };
        };

        syncSize = () => {
          if (disposed || !gpu || gpu.disposed) return;
          const rect = container.getBoundingClientRect();
          const w = Math.max(1, Math.round(rect.width));
          const h = Math.max(1, Math.round(rect.height));
          cssWidth = w;
          cssHeight = h;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          surf.resize([
            Math.max(1, Math.round(w * dpr)),
            Math.max(1, Math.round(h * dpr)),
          ]);
        };

        renderFrame = (dt = 1 / 60) => {
          if (disposed || !gpu || gpu.disposed) return;
          const snap = sim.step(dt, knobs, reducedMotion);
          updateMatrices();

          eulerYxzMatrix(
            snap.headYaw,
            snap.headPitch,
            snap.headRoll,
            0,
            0,
            0,
            1,
            headModel,
          );
          eulerYxzMatrix(
            snap.headYaw,
            snap.headPitch,
            snap.headRoll,
            0,
            0,
            0,
            1,
            headNormalMat,
          );

          computeEyeTransform(
            1,
            headModel,
            headNormalMat,
            snap.gazeYaw,
            snap.gazePitch,
            snap.ageMetrics.interpupillaryM,
            snap.ageMetrics.headScale,
            leftEyeModel,
            leftEyeNormal,
          );
          computeEyeTransform(
            -1,
            headModel,
            headNormalMat,
            snap.gazeYaw,
            snap.gazePitch,
            snap.ageMetrics.interpupillaryM,
            snap.ageMetrics.headScale,
            rightEyeModel,
            rightEyeNormal,
          );

          const lights = computeStudioLightDirs(snap.yaw, snap.pitch);
          const modeIdx = displayModeIndex(knobs.displayMode);

          backdropUniforms.set({
            params: [
              isDark ? 1 : 0,
              snap.coldFactor,
              snap.heatFactor,
              snap.timeSec,
            ],
            flash: [
              snap.flashlightPos[0] * 3.8,
              snap.flashlightPos[1] * 3.8,
              snap.flashlightPos[2],
              snap.flashlightOn,
            ],
          });

          headUniforms.set({
            viewProj: camMats.viewProjection,
            headModel,
            headNormalMat,
            cameraPos: [
              camPose.position[0],
              camPose.position[1],
              camPose.position[2],
              1,
            ],
            ageA: [
              snap.ageMetrics.youngBlend,
              snap.ageMetrics.oldBlend,
              snap.ageMetrics.wrinkleDepth,
              snap.ageMetrics.eyelidDroopM,
            ],
            ageB: [
              snap.ageMetrics.hairSilvering,
              snap.ageMetrics.stubbleDensity,
              snap.ageMetrics.freckleStrength,
              snap.ageMetrics.ageSpotStrength,
            ],
            skinParams: [
              knobs.melanin,
              knobs.bloodFlush,
              knobs.sssStrength,
              knobs.poreDetail,
            ],
            lightIntensity: [
              knobs.keyIntensity,
              knobs.fillIntensity,
              knobs.rimIntensity,
              modeIdx,
            ],
            keyDir: [
              lights.key[0],
              lights.key[1],
              lights.key[2],
              knobs.exposure,
            ],
            fillDir: [lights.fill[0], lights.fill[1], lights.fill[2], 0],
            rimDir: [lights.rim[0], lights.rim[1], lights.rim[2], 0],
            stateA: [snap.blink, snap.squint, snap.gazePitch, snap.timeSec],
            stateB: [
              snap.wetness,
              snap.sweat,
              snap.coldFactor,
              snap.heatFactor,
            ],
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
          });

          const eyeShared = {
            viewProj: camMats.viewProjection,
            cameraPos: [
              camPose.position[0],
              camPose.position[1],
              camPose.position[2],
              1,
            ],
            eyeParams: [snap.pupilRadiusM, knobs.exposure, snap.blink, 0],
            keyDir: [lights.key[0], lights.key[1], lights.key[2], 0],
            rimDir: [lights.rim[0], lights.rim[1], lights.rim[2], 0],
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
            lightIntensity: [
              knobs.keyIntensity,
              knobs.fillIntensity,
              knobs.rimIntensity,
              modeIdx,
            ],
          };
          leftEyeUniforms.set({
            ...eyeShared,
            model: leftEyeModel,
            normalMat: leftEyeNormal,
          });
          rightEyeUniforms.set({
            ...eyeShared,
            model: rightEyeModel,
            normalMat: rightEyeNormal,
          });

          hairUniforms.set({
            viewProj: camMats.viewProjection,
            headModel,
            headNormalMat,
            cameraPos: [
              camPose.position[0],
              camPose.position[1],
              camPose.position[2],
              1,
            ],
            ageParams: [
              snap.ageMetrics.youngBlend,
              snap.ageMetrics.hairSilvering,
              snap.ageMetrics.hairlineRecede,
              knobs.exposure,
            ],
            stateA: [snap.blink, snap.squint, snap.gazePitch, snap.timeSec],
            keyDir: [lights.key[0], lights.key[1], lights.key[2], 0],
            rimDir: [lights.rim[0], lights.rim[1], lights.rim[2], 0],
            dryerPos: [
              snap.dryerPos[0],
              snap.dryerPos[1],
              snap.dryerPos[2],
              snap.dryerOn,
            ],
            dryerDir: [snap.dryerDir[0], snap.dryerDir[1], snap.dryerDir[2], 0],
            lightIntensity: [
              knobs.keyIntensity,
              knobs.fillIntensity,
              knobs.rimIntensity,
              modeIdx,
            ],
          });

          if (snap.activeParticles > 0) {
            particleStorage.write(
              snap.particleData.subarray(
                0,
                snap.activeParticles * PARTICLE_FLOATS,
              ) as Float32Array<ArrayBuffer>,
            );
            particleUniforms.set({
              viewProj: camMats.viewProjection,
              camRight: [invViewMat[0], invViewMat[1], invViewMat[2], 0],
              camUp: [invViewMat[4], invViewMat[5], invViewMat[6], 0],
              params: [snap.timeSec, 0, 0, 0],
            });
          }

          frame(gpu, (f) => {
            f.pass(surf, (pass) => {
              pass.draw(backdropDraw);
              pass.draw(headDraw);
              pass.draw(leftEyeDraw);
              pass.draw(rightEyeDraw);
              pass.draw(hairDraw);
              if (snap.activeParticles > 0) {
                pass.draw(particleDraw, { instances: snap.activeParticles });
              }
            });
          });
        };

        syncSize();
        renderFrame(1 / 60);
        onReady();
        kickLoop();
      } catch {
        fail();
      }
    })();
  }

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
    splashBurst() {
      sim.triggerSplashBurst();
    },
    dispose() {
      disposed = true;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      detachPointerControls();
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
