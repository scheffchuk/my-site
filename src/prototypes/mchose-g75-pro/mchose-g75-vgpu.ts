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
  type Texture,
} from "vgpu";
import {
  composeMatrix,
  invertAffine,
  orbitRig,
  perspective,
  rigPose,
  viewMatrices,
} from "vgpu/scene";
import type { KeyboardAudioEngine } from "./audio";
import { BOARD_DIMS, COLORWAYS, SWITCHES } from "./data";
import {
  getKeyboardMeshes,
  getKeycapWorldTravel,
  type RawMesh,
} from "./geometry";
import floorShadowShader from "./shaders/floor-shadow.wgsl";
import keyboardPbrShader from "./shaders/keyboard-pbr.wgsl";
import keyboardTranslucentShader from "./shaders/keyboard-translucent.wgsl";
import {
  hexToLinearRgba,
  KEY_STATE_COUNT,
  KeyboardSimulation,
  LAYER_STATE_COUNT,
} from "./simulation";
import {
  renderBatteryPackCanvas,
  renderFoamTextureCanvas,
  renderKeycapAtlasCanvas,
  renderPcbTextureCanvas,
} from "./textures";
import type {
  KeyboardKnobs,
  KeyboardRendererHandle,
  KeyboardViewId,
} from "./types";

const CAMERA_FOV_DEG = 26;
const DRAG_THRESHOLD_PX = 6;

function quatFromX(rotX: number): [number, number, number, number] {
  return [Math.sin(rotX * 0.5), 0, 0, Math.cos(rotX * 0.5)];
}

function toVgpuGeometry(gpu: Gpu, raw: RawMesh, label: string): Geometry {
  return geometry(gpu, {
    label,
    buffers: [
      {
        data: raw.vertices,
        attributes: {
          position: "float32x3",
          normal: "float32x3",
          uv: "float32x2",
          partInfo: "float32x4",
        },
      },
    ],
    indices: raw.indices,
  });
}

function uploadMipmappedCanvas(
  gpu: Gpu,
  sourceCanvas: HTMLCanvasElement,
  label: string,
  existing?: Texture,
): Texture {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;

  const tex =
    existing ??
    texture(gpu, {
      kind: "2d",
      size: [width, height],
      format: "rgba8unorm-srgb",
      mipLevelCount,
      usage: ["texture_binding", "copy_dst", "render_attachment"],
      label,
    });

  let current = sourceCanvas;
  let w = width;
  let h = height;

  for (let level = 0; level < mipLevelCount; level++) {
    gpu.gpu.queue.copyExternalImageToTexture(
      { source: current, flipY: false },
      { texture: tex.gpu, mipLevel: level },
      [w, h],
    );
    if (level + 1 < mipLevelCount) {
      const nextW = Math.max(1, w >> 1);
      const nextH = Math.max(1, h >> 1);
      const down = document.createElement("canvas");
      down.width = nextW;
      down.height = nextH;
      const ctx = down.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(current, 0, 0, nextW, nextH);
      }
      current = down;
      w = nextW;
      h = nextH;
    }
  }

  return tex;
}

export interface MountKeyboardVgpuOptions {
  container: HTMLDivElement;
  canvas: HTMLCanvasElement;
  initialKnobs: KeyboardKnobs;
  initialIsDark: boolean;
  audio: KeyboardAudioEngine;
  onPlayingChange: (playing: boolean) => void;
  onHoverKeyChange: (hovered: boolean) => void;
  onDraggingChange: (dragging: boolean) => void;
  onLayerPick: (layerId: number) => void;
  onReady: () => void;
  onUnavailable: () => void;
}

export function mountKeyboardVgpu({
  container,
  canvas,
  initialKnobs,
  initialIsDark,
  audio,
  onPlayingChange,
  onHoverKeyChange,
  onDraggingChange,
  onLayerPick,
  onReady,
  onUnavailable,
}: MountKeyboardVgpuOptions): KeyboardRendererHandle {
  let disposed = false;
  let rafId = 0;
  let isVisible = true;
  let gpu: Gpu | null = null;
  let knobs: KeyboardKnobs = { ...initialKnobs };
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

  const sim = new KeyboardSimulation(
    initialKnobs.view,
    initialKnobs.explode,
    audio,
    {
      onPlayingChange,
      onLayerPick,
    },
  );

  let renderFrame = () => {};
  let syncSize = () => {};
  let uploadKeycapAtlas = () => {};
  let computeLocalRay = (
    _clientX: number,
    _clientY: number,
  ): [number, number, number, number, number, number] | null => null;

  const tick = (nowMs: number) => {
    rafId = 0;
    if (disposed || !isVisible || !gpu || gpu.disposed) return;

    const dt =
      lastTimeMs === 0
        ? 1 / 60
        : Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;

    sim.step(dt, nowMs, knobs, reducedMotion);
    renderFrame();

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

  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastMoveTime = 0;
  let movedBeyondClick = false;
  let pressedKeyCode: string | null = null;

  const updateHover = (clientX: number, clientY: number) => {
    const ray = computeLocalRay(clientX, clientY);
    if (!ray) {
      if (sim.hoverKeyIndex !== -1) {
        sim.hoverKeyIndex = -1;
        onHoverKeyChange(false);
      }
      sim.hoverLayerIndex = -1;
      return;
    }
    const key = sim.raycastKeyInLocalSpace(
      ray[0],
      ray[1],
      ray[2],
      ray[3],
      ray[4],
      ray[5],
    );
    const nextIdx = key ? key.index : -1;
    if (sim.hoverKeyIndex !== nextIdx) {
      sim.hoverKeyIndex = nextIdx;
      onHoverKeyChange(nextIdx !== -1);
    }
    sim.hoverLayerIndex =
      nextIdx === -1
        ? sim.raycastAnatomyLayerInLocalSpace(
            ray[0],
            ray[1],
            ray[2],
            ray[3],
            ray[4],
            ray[5],
          )
        : 0;
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || activePointerId !== null) return;
    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
    lastMoveTime = performance.now();
    movedBeyondClick = false;
    pressedKeyCode = null;
    sim.velYaw = 0;
    sim.velPitch = 0;

    const ray = computeLocalRay(e.clientX, e.clientY);
    if (ray) {
      const hitKey = sim.raycastKeyInLocalSpace(
        ray[0],
        ray[1],
        ray[2],
        ray[3],
        ray[4],
        ray[5],
      );
      if (hitKey) {
        pressedKeyCode = hitKey.code;
        sim.pressKey(hitKey.code, performance.now(), true);
      }
    }

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
  };

  const onPointerMove = (e: PointerEvent) => {
    if (activePointerId === e.pointerId) {
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (!movedBeyondClick && dist >= DRAG_THRESHOLD_PX) {
        movedBeyondClick = true;
        if (pressedKeyCode) {
          sim.releaseKey(pressedKeyCode, false);
          pressedKeyCode = null;
        }
        sim.camMode = "drag";
        onDraggingChange(true);
      }

      if (movedBeyondClick) {
        const now = performance.now();
        const dt = Math.max(0.008, (now - lastMoveTime) / 1000);
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        const nextYaw = sim.yaw - dx * 0.0068;
        const nextPitch = Math.max(
          0.16,
          Math.min(1.55, sim.pitch + dy * 0.0068),
        );
        sim.velYaw = (nextYaw - sim.yaw) / dt;
        sim.velPitch = (nextPitch - sim.pitch) / dt;
        sim.yaw = nextYaw;
        sim.pitch = nextPitch;
        lastX = e.clientX;
        lastY = e.clientY;
        lastMoveTime = now;
      }
    } else if (e.pointerType === "mouse") {
      updateHover(e.clientX, e.clientY);
    }
  };

  const finishPointer = (e: PointerEvent, cancelled: boolean) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (pressedKeyCode) {
      sim.releaseKey(pressedKeyCode, !cancelled);
      pressedKeyCode = null;
    }

    if (movedBeyondClick) {
      onDraggingChange(false);
      sim.camMode = "coast";
    } else if (!cancelled && sim.explode > 0.18) {
      const ray = computeLocalRay(e.clientX, e.clientY);
      if (ray) {
        const hitKey = sim.raycastKeyInLocalSpace(
          ray[0],
          ray[1],
          ray[2],
          ray[3],
          ray[4],
          ray[5],
        );
        if (!hitKey) {
          const hitLayer = sim.raycastAnatomyLayerInLocalSpace(
            ray[0],
            ray[1],
            ray[2],
            ray[3],
            ray[4],
            ray[5],
          );
          if (hitLayer >= 0) {
            onLayerPick(hitLayer);
          }
        }
      }
    }
  };

  const onPointerUp = (e: PointerEvent) => finishPointer(e, false);
  const onPointerCancel = (e: PointerEvent) => finishPointer(e, true);
  const onPointerLeave = () => {
    if (sim.hoverKeyIndex !== -1) {
      sim.hoverKeyIndex = -1;
      onHoverKeyChange(false);
    }
    sim.hoverLayerIndex = -1;
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0012);
    sim.goalDistance = Math.max(3.1, Math.min(8.4, sim.goalDistance * factor));
  };

  const onDoubleClick = (e: MouseEvent) => {
    const ray = computeLocalRay(e.clientX, e.clientY);
    if (ray) {
      const hitKey = sim.raycastKeyInLocalSpace(
        ray[0],
        ray[1],
        ray[2],
        ray[3],
        ray[4],
        ray[5],
      );
      if (hitKey) return;
    }
    sim.applyViewPreset(knobs.view, false);
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dblclick", onDoubleClick);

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
          label: "mchose-g75-vgpu",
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
          clearColor: [0, 0, 0, 0],
          depth: true,
          msaa: 4,
          dpr: [1, 2],
          label: "g75-surface",
        });

        const linearSampler = sampler(gpu, {
          magFilter: "linear",
          minFilter: "linear",
          mipmapFilter: "linear",
          addressModeU: "clamp-to-edge",
          addressModeV: "clamp-to-edge",
          maxAnisotropy: 8,
        });

        const raw = getKeyboardMeshes();
        const geos = {
          keycaps: toVgpuGeometry(gpu, raw.keycaps, "g75-keycaps"),
          topFrame: toVgpuGeometry(gpu, raw.topFrame, "g75-top-frame"),
          switches: toVgpuGeometry(gpu, raw.switches, "g75-switches"),
          pcb: toVgpuGeometry(gpu, raw.pcb, "g75-pcb"),
          internalFoam: toVgpuGeometry(gpu, raw.internalFoam, "g75-foam"),
          bottomShell: toVgpuGeometry(gpu, raw.bottomShell, "g75-bottom"),
          translucent: toVgpuGeometry(gpu, raw.translucent, "g75-translucent"),
          shadowPlane: toVgpuGeometry(gpu, raw.shadowPlane, "g75-shadow"),
        };

        const keycapAtlasCanvas = renderKeycapAtlasCanvas(knobs.colorway);
        const pcbCanvas = renderPcbTextureCanvas();
        const batteryCanvas = renderBatteryPackCanvas();
        const foamCanvas = renderFoamTextureCanvas();

        const keycapAtlasTex = uploadMipmappedCanvas(
          gpu,
          keycapAtlasCanvas,
          "g75-tex-keycaps",
        );
        const pcbTex = uploadMipmappedCanvas(gpu, pcbCanvas, "g75-tex-pcb");
        const batteryTex = uploadMipmappedCanvas(
          gpu,
          batteryCanvas,
          "g75-tex-battery",
        );
        const foamTex = uploadMipmappedCanvas(gpu, foamCanvas, "g75-tex-foam");

        uploadKeycapAtlas = () => {
          if (disposed || !gpu || gpu.disposed) return;
          renderKeycapAtlasCanvas(knobs.colorway, keycapAtlasCanvas);
          uploadMipmappedCanvas(
            gpu,
            keycapAtlasCanvas,
            "g75-tex-keycaps",
            keycapAtlasTex,
          );
        };

        const keyStateBuffer = storage(gpu, KEY_STATE_COUNT * 16, "read");
        const layerStateBuffer = storage(gpu, LAYER_STATE_COUNT * 16, "read");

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
          target: [0, sim.targetY, 0],
          yaw: sim.yaw,
          pitch: sim.pitch,
          distance: sim.distance,
        });

        const boardModel = new Float32Array(16);
        const boardNormal = new Float32Array(16);
        const invBoardModel = new Float32Array(16);
        const boardQuat = quatFromX(BOARD_DIMS.typingAngleRad);
        composeMatrix(
          { position: [0, 0, 0], quaternion: boardQuat, scale: 1 },
          boardModel,
        );
        composeMatrix({ quaternion: boardQuat }, boardNormal);
        invertAffine(boardModel, invBoardModel);

        const cameraUniforms = uniforms(gpu, {
          viewProj: identity,
          cameraPos: [0, 3.2, 3.4, 1],
          env: [isDark ? 1 : 0, knobs.exposure, 0, 0],
        });

        const makeBoardUniforms = (
          useTex: number,
          metallic: number,
          clearcoat: number,
        ) =>
          uniforms(gpu!, {
            model: boardModel,
            normalMat: boardNormal,
            material: [knobs.roughness, metallic, knobs.grain, clearcoat],
            extra: [
              useTex,
              getKeycapWorldTravel(SWITCHES[knobs.switchType].travelMm),
              0,
              0,
            ],
            caseTopColor: hexToLinearRgba(COLORWAYS[knobs.colorway].caseTop),
            caseBottomColor: hexToLinearRgba(
              COLORWAYS[knobs.colorway].caseBottom,
            ),
            caseAccentColor: hexToLinearRgba(
              COLORWAYS[knobs.colorway].caseAccent,
            ),
            stemColor: hexToLinearRgba(SWITCHES[knobs.switchType].stemHex),
            housingColor: hexToLinearRgba(
              SWITCHES[knobs.switchType].housingHex,
            ),
          });

        const keycapUniforms = makeBoardUniforms(1, 0.0, 0.08);
        const frameUniforms = makeBoardUniforms(0, 0.02, 0.16);
        const switchUniforms = makeBoardUniforms(0, 0.04, 0.12);
        const pcbUniforms = makeBoardUniforms(1, 0.12, 0.24);
        const foamUniforms = makeBoardUniforms(0, 0.0, 0.0);
        const bottomUniforms = makeBoardUniforms(1, 0.04, 0.12);

        const translucentUniforms = uniforms(gpu, {
          model: boardModel,
          normalMat: boardNormal,
          deskRgb: [0, 0, 0, 1],
        });

        const shadowUniforms = uniforms(gpu, {
          model: boardModel,
          params: [0, isDark ? 1 : 0, 0, 0],
          deskRgb: [0, 0, 0, 1],
        });

        const makeOpaqueDraw = (
          geo: Geometry,
          objUniforms: ReturnType<typeof uniforms>,
          tex: Texture,
          label: string,
        ) =>
          draw(gpu!, {
            shader: keyboardPbrShader,
            geometry: geo as never,
            targets: [surf],
            cull: "back",
            depth: { write: true, compare: "less-equal" },
            set: {
              camera: cameraUniforms,
              board: objUniforms,
              albedoTex: tex,
              texSampler: linearSampler,
              keyStates: keyStateBuffer,
              layerStates: layerStateBuffer,
            },
            label,
          });

        const opaqueDraws = [
          makeOpaqueDraw(
            geos.bottomShell,
            bottomUniforms,
            batteryTex,
            "draw-bottom",
          ),
          makeOpaqueDraw(geos.internalFoam, foamUniforms, foamTex, "draw-foam"),
          makeOpaqueDraw(geos.pcb, pcbUniforms, pcbTex, "draw-pcb"),
          makeOpaqueDraw(
            geos.switches,
            switchUniforms,
            foamTex,
            "draw-switches",
          ),
          makeOpaqueDraw(
            geos.topFrame,
            frameUniforms,
            foamTex,
            "draw-top-frame",
          ),
          makeOpaqueDraw(
            geos.keycaps,
            keycapUniforms,
            keycapAtlasTex,
            "draw-keycaps",
          ),
        ];

        const shadowDraw = draw(gpu, {
          shader: floorShadowShader,
          geometry: geos.shadowPlane as never,
          targets: [surf],
          cull: "none",
          blend: "premultiplied",
          depth: { write: false, compare: "less-equal" },
          set: {
            camera: cameraUniforms,
            shadow: shadowUniforms,
          },
          label: "draw-shadow",
        });

        const translucentDraw = draw(gpu, {
          shader: keyboardTranslucentShader,
          geometry: geos.translucent as never,
          targets: [surf],
          cull: "none",
          blend: "premultiplied",
          depth: { write: false, compare: "less-equal" },
          set: {
            camera: cameraUniforms,
            board: translucentUniforms,
            layerStates: layerStateBuffer,
          },
          label: "draw-translucent",
        });

        const updateMatrices = () => {
          const aspect = Math.max(0.38, cssWidth / Math.max(1, cssHeight));
          const fitScale = aspect < 1.25 ? 1.25 / aspect : 1;
          camRig.yaw = sim.yaw;
          camRig.pitch = sim.pitch;
          camRig.distance = sim.distance * Math.min(3.1, fitScale);
          camRig.target[0] = aspect > 1.2 ? -0.22 * sim.explode : 0;
          camRig.target[1] = sim.targetY;
          rigPose(camRig, camPose);
          perspective(
            { fov: CAMERA_FOV_DEG, near: 0.1, far: 45 },
            aspect,
            projMat,
          );
          viewMatrices(camPose, projMat, camMats);
          invertAffine(camMats.view, invViewMat);
        };

        computeLocalRay = (clientX: number, clientY: number) => {
          const rect = canvas.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return null;
          updateMatrices();
          const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
          const aspect = rect.width / rect.height;
          const tanHalfFov = Math.tan(((CAMERA_FOV_DEG * Math.PI) / 180) * 0.5);
          const vx = ndcX * aspect * tanHalfFov;
          const vy = ndcY * tanHalfFov;
          const vz = -1;

          const rdx =
            invViewMat[0] * vx + invViewMat[4] * vy + invViewMat[8] * vz;
          const rdy =
            invViewMat[1] * vx + invViewMat[5] * vy + invViewMat[9] * vz;
          const rdz =
            invViewMat[2] * vx + invViewMat[6] * vy + invViewMat[10] * vz;
          const rLen = Math.hypot(rdx, rdy, rdz) || 1;
          const wdx = rdx / rLen;
          const wdy = rdy / rLen;
          const wdz = rdz / rLen;

          const wox = camPose.position[0];
          const woy = camPose.position[1];
          const woz = camPose.position[2];

          const lox =
            invBoardModel[0] * wox +
            invBoardModel[4] * woy +
            invBoardModel[8] * woz +
            invBoardModel[12];
          const loy =
            invBoardModel[1] * wox +
            invBoardModel[5] * woy +
            invBoardModel[9] * woz +
            invBoardModel[13];
          const loz =
            invBoardModel[2] * wox +
            invBoardModel[6] * woy +
            invBoardModel[10] * woz +
            invBoardModel[14];

          const ldx =
            invBoardModel[0] * wdx +
            invBoardModel[4] * wdy +
            invBoardModel[8] * wdz;
          const ldy =
            invBoardModel[1] * wdx +
            invBoardModel[5] * wdy +
            invBoardModel[9] * wdz;
          const ldz =
            invBoardModel[2] * wdx +
            invBoardModel[6] * wdy +
            invBoardModel[10] * wdz;

          return [lox, loy, loz, ldx, ldy, ldz];
        };

        const syncBoardPaletteUniforms = () => {
          const pal = COLORWAYS[knobs.colorway];
          const sw = SWITCHES[knobs.switchType];
          const topCol = hexToLinearRgba(pal.caseTop);
          const botCol = hexToLinearRgba(pal.caseBottom);
          const accCol = hexToLinearRgba(pal.caseAccent);
          const stemCol = hexToLinearRgba(sw.stemHex);
          const housCol = hexToLinearRgba(sw.housingHex);
          const travel = getKeycapWorldTravel(sw.travelMm);

          const all = [
            {
              u: keycapUniforms,
              useTex: 1,
              met: 0.0,
              coat: 0.08,
              rough: knobs.roughness,
              grain: knobs.grain,
            },
            {
              u: frameUniforms,
              useTex: 0,
              met: 0.02,
              coat: 0.16,
              rough: knobs.roughness * 0.94,
              grain: knobs.grain * 0.9,
            },
            {
              u: switchUniforms,
              useTex: 0,
              met: 0.04,
              coat: 0.12,
              rough: 0.4,
              grain: 0.08,
            },
            {
              u: pcbUniforms,
              useTex: 1,
              met: 0.14,
              coat: 0.28,
              rough: 0.34,
              grain: 0.04,
            },
            {
              u: foamUniforms,
              useTex: 0,
              met: 0.0,
              coat: 0.0,
              rough: 0.85,
              grain: 0.36,
            },
            {
              u: bottomUniforms,
              useTex: 1,
              met: 0.04,
              coat: 0.12,
              rough: knobs.roughness,
              grain: knobs.grain * 0.85,
            },
          ];
          for (const item of all) {
            item.u.set({
              material: [item.rough, item.met, item.grain, item.coat],
              extra: [item.useTex, travel, 0, 0],
              caseTopColor: topCol,
              caseBottomColor: botCol,
              caseAccentColor: accCol,
              stemColor: stemCol,
              housingColor: housCol,
            });
          }
        };

        renderFrame = () => {
          if (disposed || !gpu || gpu.disposed) return;
          updateMatrices();
          syncBoardPaletteUniforms();

          cameraUniforms.set({
            viewProj: camMats.viewProjection,
            cameraPos: [
              camPose.position[0],
              camPose.position[1],
              camPose.position[2],
              1,
            ],
            env: [isDark ? 1 : 0, knobs.exposure, 0, 0],
          });

          translucentUniforms.set({
            deskRgb: [sim.deskRgb[0], sim.deskRgb[1], sim.deskRgb[2], 1],
          });

          shadowUniforms.set({
            params: [sim.explode, isDark ? 1 : 0, 0, 0],
            deskRgb: [sim.deskRgb[0], sim.deskRgb[1], sim.deskRgb[2], 1],
          });

          keyStateBuffer.write(sim.keyStates);
          layerStateBuffer.write(sim.layerStates);

          frame(gpu, (f) => {
            f.pass(surf, (pass) => {
              pass.draw(shadowDraw);
              for (const d of opaqueDraws) {
                pass.draw(d);
              }
              pass.draw(translucentDraw);
            });
          });
        };

        syncSize = () => {
          if (disposed || !gpu || gpu.disposed || surf.disposed) return;
          const rect = container.getBoundingClientRect();
          cssWidth = Math.max(300, Math.round(rect.width));
          cssHeight = Math.max(300, Math.round(rect.height));
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          surf.resize([
            Math.max(1, Math.round(cssWidth * dpr)),
            Math.max(1, Math.round(cssHeight * dpr)),
          ]);
          renderFrame();
        };

        syncSize();
        onReady();
        kickLoop();
      } catch {
        fail();
      }
    })();
  }

  return {
    setKnobs(next) {
      const colorwayChanged = knobs.colorway !== next.colorway;
      knobs = { ...next };
      if (colorwayChanged) {
        uploadKeycapAtlas();
      }
    },
    setAppearance(dark) {
      isDark = dark;
    },
    setView(view: KeyboardViewId) {
      sim.applyViewPreset(view, reducedMotion);
    },
    pressKey(code, fromUser = true) {
      if (fromUser && sim.isDemoRunning()) {
        sim.stopDemo();
      }
      sim.pressKey(code, performance.now(), true);
    },
    releaseKey(code) {
      sim.releaseKey(code, true);
    },
    releaseAllKeys() {
      sim.releaseAllKeys();
    },
    startDemo(customText) {
      sim.startDemo(performance.now(), customText);
    },
    stopDemo() {
      sim.stopDemo();
    },
    resetCamera() {
      sim.applyViewPreset(knobs.view, reducedMotion);
    },
    dispose() {
      disposed = true;
      sim.stopDemo();
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("dblclick", onDoubleClick);
      if (gpu && !gpu.disposed) {
        gpu.dispose();
      }
      gpu = null;
    },
  };
}
