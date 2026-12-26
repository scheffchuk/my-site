import {
  draw,
  frame,
  geometry,
  init,
  sampler,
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
  multiplyMatrices,
  orbitRig,
  perspective,
  rigPose,
  viewMatrices,
} from "vgpu/scene";
import { DEVICE_DIMS, FINISH_PALETTES, UNIT_SCALE, VIEW_PRESETS } from "./data";
import {
  getFrostAlarmMeshes,
  SWITCH_LOCAL_BOUNDS,
  type RawMeshData,
} from "./geometry";
import coverGlassShader from "./shaders/cover-glass.wgsl";
import devicePbrShader from "./shaders/device-pbr.wgsl";
import floorShadowShader from "./shaders/floor-shadow.wgsl";
import {
  createFlatBumpCanvas,
  createSolidColorCanvas,
  renderBackplateBumpCanvas,
  renderBackplateCanvas,
  renderBackSpecBumpCanvas,
  renderBackSpecPlateCanvas,
  renderBezelCanvas,
  renderFaceplateCanvas,
  renderLcdCanvas,
  renderScrewHeadCanvases,
  renderSwitchWellCanvas,
  renderVentMeshCanvas,
} from "./textures";
import type {
  FrostAlarmKnobs,
  FrostAlarmRendererHandle,
  FrostAlarmViewId,
  LcdDisplayState,
} from "./types";

const CAMERA_FOV_DEG = 30;
const DRAG_CLICK_THRESHOLD_PX = 6;
const THUMB_TRAVEL_WORLD = DEVICE_DIMS.thumbPx.travel * UNIT_SCALE;

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function quatFromYXZ(
  rotY: number,
  rotX: number,
): [number, number, number, number] {
  const cy = Math.cos(rotY * 0.5);
  const sy = Math.sin(rotY * 0.5);
  const cx = Math.cos(rotX * 0.5);
  const sx = Math.sin(rotX * 0.5);
  return [cy * sx, sy * cx, -sy * sx, cy * cx];
}

function toVgpuGeometry(gpu: Gpu, raw: RawMeshData, label: string): Geometry {
  return geometry(gpu, {
    label,
    buffers: [
      {
        data: raw.vertices,
        attributes: {
          position: "float32x3",
          normal: "float32x3",
          uv: "float32x2",
          tangent: "float32x4",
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
  format: "rgba8unorm-srgb" | "rgba8unorm" = "rgba8unorm-srgb",
): Texture {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;

  const tex =
    existing ??
    texture(gpu, {
      kind: "2d",
      size: [width, height],
      format,
      mipLevelCount,
      usage: ["texture_binding", "copy_dst", "render_attachment"],
      label,
    });

  let currentCanvas: HTMLCanvasElement = sourceCanvas;
  let w = width;
  let h = height;

  for (let level = 0; level < mipLevelCount; level++) {
    gpu.gpu.queue.copyExternalImageToTexture(
      { source: currentCanvas, flipY: false },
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
        ctx.drawImage(currentCanvas, 0, 0, nextW, nextH);
      }
      currentCanvas = down;
      w = nextW;
      h = nextH;
    }
  }

  return tex;
}

function rayIntersectsAabb(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  bounds: typeof SWITCH_LOCAL_BOUNDS,
): boolean {
  let tMin = 0;
  let tMax = 100;

  const axes: readonly [number, number, number, number][] = [
    [ox, dx, bounds.minX, bounds.maxX],
    [oy, dy, bounds.minY, bounds.maxY],
    [oz, dz, bounds.minZ, bounds.maxZ],
  ];

  for (const [o, d, bMin, bMax] of axes) {
    if (Math.abs(d) < 1e-6) {
      if (o < bMin || o > bMax) return false;
    } else {
      let t1 = (bMin - o) / d;
      let t2 = (bMax - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }
  return tMax >= 0;
}

interface MountFrostAlarmVgpuOptions {
  container: HTMLDivElement;
  canvas: HTMLCanvasElement;
  initialDisplay: LcdDisplayState;
  initialKnobs: FrostAlarmKnobs;
  initialIsDark: boolean;
  fontFamily?: string;
  onToggleSwitch: () => void;
  onSwitchHoverChange?: (hovered: boolean) => void;
  onDraggingChange?: (dragging: boolean) => void;
  onReady: () => void;
  onUnavailable: () => void;
}

export function mountFrostAlarmVgpu({
  container,
  canvas,
  initialDisplay,
  initialKnobs,
  initialIsDark,
  fontFamily,
  onToggleSwitch,
  onSwitchHoverChange,
  onDraggingChange,
  onReady,
  onUnavailable,
}: MountFrostAlarmVgpuOptions): FrostAlarmRendererHandle {
  let disposed = false;
  let rafId = 0;
  let isVisible = true;
  let gpu: Gpu | null = null;

  let displayState: LcdDisplayState = { ...initialDisplay };
  let knobs: FrostAlarmKnobs = { ...initialKnobs };
  let isDark = initialIsDark;
  let cssWidth = 640;
  let cssHeight = 640;

  const reducedMotionQuery = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  const finePointerQuery = window.matchMedia(
    "(hover: hover) and (pointer: fine)",
  );
  let reducedMotion = reducedMotionQuery.matches;
  let allowHover = finePointerQuery.matches && !reducedMotion;

  const handleMotionChange = () => {
    reducedMotion = reducedMotionQuery.matches;
    allowHover = finePointerQuery.matches && !reducedMotion;
    if (reducedMotion) {
      sim.thumbSlide = displayState.armed ? 1 : 0;
      sim.thumbVel = 0;
    }
    kickLoop();
  };
  reducedMotionQuery.addEventListener("change", handleMotionChange);
  finePointerQuery.addEventListener("change", handleMotionChange);

  const initialPreset = VIEW_PRESETS.hero;
  const sim = {
    rotY: initialPreset.rotY,
    rotX: initialPreset.rotX,
    targetRotY: initialPreset.rotY,
    targetRotX: initialPreset.rotX,
    velY: 0,
    velX: 0,
    mode: "spring" as "spring" | "drag" | "coast",
    hovering: false,
    hoverSwitch: false,
    hoverNx: 0,
    hoverNy: 0,
    hoverTiltY: 0,
    hoverTiltX: 0,
    thumbSlide: initialDisplay.armed ? 1 : 0,
    thumbVel: 0,
    thumbPress: 0,
    thumbPressVel: 0,
    hoverBoost: 0,
    pressingSwitch: false,
    lastTime: 0,
  };

  let renderFrame = () => {};
  let syncSize = () => {};
  let uploadLcd = () => {};
  let uploadFinishTextures = () => {};
  let uploadTypographyCanvases = () => {};
  let hitTestSwitch = (_clientX: number, _clientY: number) => false;

  const tick = (now: number) => {
    rafId = 0;
    if (disposed || !isVisible || !gpu || gpu.disposed) return;

    const dt =
      sim.lastTime === 0
        ? 1 / 60
        : Math.min(0.05, Math.max(0.001, (now - sim.lastTime) / 1000));
    sim.lastTime = now;

    let active = false;

    if (sim.mode === "spring") {
      const k = reducedMotion ? 280 : 120;
      const c = reducedMotion ? 34 : 19;
      const dy = sim.targetRotY - sim.rotY;
      const dx = sim.targetRotX - sim.rotX;
      sim.velY += (dy * k - sim.velY * c) * dt;
      sim.velX += (dx * k - sim.velX * c) * dt;
      sim.rotY += sim.velY * dt;
      sim.rotX += sim.velX * dt;

      if (
        Math.abs(dy) > 0.0005 ||
        Math.abs(dx) > 0.0005 ||
        Math.abs(sim.velY) > 0.0005 ||
        Math.abs(sim.velX) > 0.0005
      ) {
        active = true;
      } else {
        sim.rotY = sim.targetRotY;
        sim.rotX = sim.targetRotX;
        sim.velY = 0;
        sim.velX = 0;
      }
    } else if (sim.mode === "coast") {
      const damping = Math.exp(-5.4 * dt);
      sim.rotY += sim.velY * dt;
      sim.rotX = Math.max(-0.85, Math.min(0.85, sim.rotX + sim.velX * dt));
      sim.velY *= damping;
      sim.velX *= damping;
      if (Math.abs(sim.velY) > 0.006 || Math.abs(sim.velX) > 0.006) {
        active = true;
      } else {
        sim.velY = 0;
        sim.velX = 0;
        sim.targetRotY = sim.rotY;
        sim.targetRotX = sim.rotX;
      }
    } else {
      active = true;
    }

    // Subtle interactive pointer tilt when hovering
    const desiredHoverY =
      allowHover && sim.hovering && sim.mode !== "drag"
        ? sim.hoverNx * 0.065
        : 0;
    const desiredHoverX =
      allowHover && sim.hovering && sim.mode !== "drag"
        ? sim.hoverNy * 0.05
        : 0;
    const hoverBlend = 1 - Math.exp(-11 * dt);
    sim.hoverTiltY += (desiredHoverY - sim.hoverTiltY) * hoverBlend;
    sim.hoverTiltX += (desiredHoverX - sim.hoverTiltX) * hoverBlend;
    if (
      Math.abs(desiredHoverY - sim.hoverTiltY) > 0.0003 ||
      Math.abs(desiredHoverX - sim.hoverTiltX) > 0.0003
    ) {
      active = true;
    } else {
      sim.hoverTiltY = desiredHoverY;
      sim.hoverTiltX = desiredHoverX;
    }

    // Tactile substepped spring slide for the 3D ribbed switch thumb (unconditionally stable at any frame dt)
    const targetSlide = displayState.armed ? 1 : 0;
    if (reducedMotion) {
      sim.thumbSlide = targetSlide;
      sim.thumbVel = 0;
    } else {
      const sk = knobs.springStiffness;
      const sc = knobs.springDamping;
      let rem = dt;
      while (rem > 0) {
        const h = Math.min(rem, 1 / 240);
        sim.thumbVel +=
          ((targetSlide - sim.thumbSlide) * sk - sim.thumbVel * sc) * h;
        sim.thumbSlide = Math.max(
          0,
          Math.min(1, sim.thumbSlide + sim.thumbVel * h),
        );
        rem -= h;
      }
      if (
        Math.abs(targetSlide - sim.thumbSlide) > 0.0008 ||
        Math.abs(sim.thumbVel) > 0.002
      ) {
        active = true;
      } else {
        sim.thumbSlide = targetSlide;
        sim.thumbVel = 0;
      }
    }

    // Physical depression into switch well while pointer holds the thumb
    const targetPress = sim.pressingSwitch && !reducedMotion ? 1 : 0;
    {
      let rem = dt;
      while (rem > 0) {
        const h = Math.min(rem, 1 / 240);
        sim.thumbPressVel +=
          ((targetPress - sim.thumbPress) * 380 - sim.thumbPressVel * 39) * h;
        sim.thumbPress = Math.max(
          0,
          Math.min(1, sim.thumbPress + sim.thumbPressVel * h),
        );
        rem -= h;
      }
    }
    if (
      Math.abs(targetPress - sim.thumbPress) > 0.001 ||
      Math.abs(sim.thumbPressVel) > 0.002
    ) {
      active = true;
    } else {
      sim.thumbPress = targetPress;
      sim.thumbPressVel = 0;
    }

    // Hover highlight boost on switch thumb
    const targetBoost = sim.hoverSwitch || sim.pressingSwitch ? 1 : 0;
    sim.hoverBoost += (targetBoost - sim.hoverBoost) * (1 - Math.exp(-16 * dt));
    if (Math.abs(targetBoost - sim.hoverBoost) > 0.003) {
      active = true;
    } else {
      sim.hoverBoost = targetBoost;
    }

    renderFrame();

    if (active) {
      rafId = requestAnimationFrame(tick);
    } else {
      sim.lastTime = 0;
    }
  };

  const kickLoop = () => {
    if (disposed || !isVisible || !gpu || gpu.disposed || rafId !== 0) return;
    sim.lastTime = 0;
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
        renderFrame();
        kickLoop();
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(container);

  // Pointer interaction: click 3D switch to toggle, drag anywhere to orbit
  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastMoveTime = 0;
  let movedBeyondClick = false;
  let pointerDownOnSwitch = false;

  const setHoveredSwitch = (next: boolean) => {
    if (sim.hoverSwitch !== next) {
      sim.hoverSwitch = next;
      onSwitchHoverChange?.(next);
      kickLoop();
    }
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
    pointerDownOnSwitch = hitTestSwitch(e.clientX, e.clientY);
    sim.pressingSwitch = pointerDownOnSwitch;
    sim.velY = 0;
    sim.velX = 0;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if capture unsupported
    }
    kickLoop();
  };

  const onPointerMove = (e: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      sim.hoverNx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      sim.hoverNy = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    }

    if (activePointerId === e.pointerId) {
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (!movedBeyondClick && dist >= DRAG_CLICK_THRESHOLD_PX) {
        movedBeyondClick = true;
        sim.pressingSwitch = false;
        sim.mode = "drag";
        onDraggingChange?.(true);
      }

      if (movedBeyondClick) {
        const now = performance.now();
        const dt = Math.max(0.008, (now - lastMoveTime) / 1000);
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        const dRotY = dx * 0.0085;
        const dRotX = dy * 0.0068;

        sim.rotY += dRotY;
        sim.rotX = Math.max(-0.85, Math.min(0.85, sim.rotX + dRotX));
        sim.velY = sim.velY * 0.35 + (dRotY / dt) * 0.65;
        sim.velX = sim.velX * 0.35 + (dRotX / dt) * 0.65;
        lastMoveTime = now;
      }

      lastX = e.clientX;
      lastY = e.clientY;
      kickLoop();
    } else {
      setHoveredSwitch(hitTestSwitch(e.clientX, e.clientY));
      if (sim.hovering && allowHover) {
        kickLoop();
      }
    }
  };

  const finishPointer = (e: PointerEvent, cancelled: boolean) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    sim.pressingSwitch = false;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (movedBeyondClick) {
      onDraggingChange?.(false);
      sim.mode = "coast";
      sim.velY = Math.max(-9, Math.min(9, sim.velY));
      sim.velX = Math.max(-4.5, Math.min(4.5, sim.velX));
      kickLoop();
    } else if (!cancelled && pointerDownOnSwitch) {
      onToggleSwitch();
      kickLoop();
    } else {
      kickLoop();
    }
  };

  const onPointerUp = (e: PointerEvent) => finishPointer(e, false);
  const onPointerCancel = (e: PointerEvent) => finishPointer(e, true);
  const onPointerEnter = () => {
    sim.hovering = true;
    kickLoop();
  };
  const onPointerLeave = () => {
    sim.hovering = false;
    sim.hoverNx = 0;
    sim.hoverNy = 0;
    setHoveredSwitch(false);
    kickLoop();
  };

  const onDoubleClick = (e: MouseEvent) => {
    if (hitTestSwitch(e.clientX, e.clientY)) return;
    const preset = VIEW_PRESETS.hero;
    sim.targetRotY = sim.rotY + shortestAngleDelta(sim.rotY, preset.rotY);
    sim.targetRotX = preset.rotX;
    sim.mode = "spring";
    kickLoop();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerenter", onPointerEnter);
  canvas.addEventListener("pointerleave", onPointerLeave);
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
          label: "frost-alarm-vgpu",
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
          label: "frost-alarm-surface",
        });

        const linearSampler = sampler(gpu, {
          magFilter: "linear",
          minFilter: "linear",
          mipmapFilter: "linear",
          addressModeU: "clamp-to-edge",
          addressModeV: "clamp-to-edge",
          maxAnisotropy: 8,
        });

        const raw = getFrostAlarmMeshes();
        const geos = {
          faceplate: toVgpuGeometry(gpu, raw.faceplate, "fa-faceplate"),
          chassisSides: toVgpuGeometry(gpu, raw.chassisSides, "fa-sides"),
          backplate: toVgpuGeometry(gpu, raw.backplate, "fa-backplate"),
          backSpecPlate: toVgpuGeometry(gpu, raw.backSpecPlate, "fa-back-spec"),
          backRecessFloor: toVgpuGeometry(
            gpu,
            raw.backRecessFloor,
            "fa-back-recess",
          ),
          backBatteryDoor: toVgpuGeometry(
            gpu,
            raw.backBatteryDoor,
            "fa-back-battery",
          ),
          backScrews: toVgpuGeometry(gpu, raw.backScrews, "fa-back-screws"),
          bezelFrame: toVgpuGeometry(gpu, raw.bezelFrame, "fa-bezel"),
          lcdPlane: toVgpuGeometry(gpu, raw.lcdPlane, "fa-lcd"),
          coverGlass: toVgpuGeometry(gpu, raw.coverGlass, "fa-glass"),
          switchCollar: toVgpuGeometry(gpu, raw.switchCollar, "fa-collar"),
          switchWellFloor: toVgpuGeometry(
            gpu,
            raw.switchWellFloor,
            "fa-well-floor",
          ),
          switchThumb: toVgpuGeometry(gpu, raw.switchThumb, "fa-thumb"),
          shadowPlane: toVgpuGeometry(gpu, raw.shadowPlane, "fa-shadow"),
        };

        // Procedural 2D canvases (albedo + tangent-space bump maps)
        const initPalette = FINISH_PALETTES[knobs.finish];
        const faceplateCanvas = renderFaceplateCanvas(
          undefined,
          fontFamily,
          knobs.finish,
        );
        const bezelCanvas = renderBezelCanvas(undefined, fontFamily);
        const backplateCanvas = renderBackplateCanvas(
          undefined,
          fontFamily,
          knobs.finish,
        );
        const backplateBumpCanvas = renderBackplateBumpCanvas(
          undefined,
          fontFamily,
        );
        const backSpecCanvas = renderBackSpecPlateCanvas(undefined, fontFamily);
        const backSpecBumpCanvas = renderBackSpecBumpCanvas();
        const ventMeshCanvas = renderVentMeshCanvas();
        const screwCanvases = renderScrewHeadCanvases();
        const flatBumpCanvas = createFlatBumpCanvas();
        const lcdCanvas = renderLcdCanvas(displayState);
        const wellCanvas = renderSwitchWellCanvas(undefined, knobs.finish);
        const sideCanvas = createSolidColorCanvas(initPalette.sideHex, 16);
        const collarCanvas = createSolidColorCanvas("#0a0a0b", 16);
        const thumbCanvas = createSolidColorCanvas("#333538", 16);

        const faceplateTex = uploadMipmappedCanvas(
          gpu,
          faceplateCanvas,
          "fa-tex-faceplate",
        );
        const bezelTex = uploadMipmappedCanvas(
          gpu,
          bezelCanvas,
          "fa-tex-bezel",
        );
        const backplateTex = uploadMipmappedCanvas(
          gpu,
          backplateCanvas,
          "fa-tex-backplate",
        );
        const backplateBumpTex = uploadMipmappedCanvas(
          gpu,
          backplateBumpCanvas,
          "fa-tex-backplate-bump",
          undefined,
          "rgba8unorm",
        );
        const backSpecTex = uploadMipmappedCanvas(
          gpu,
          backSpecCanvas,
          "fa-tex-back-spec",
        );
        const backSpecBumpTex = uploadMipmappedCanvas(
          gpu,
          backSpecBumpCanvas,
          "fa-tex-back-spec-bump",
          undefined,
          "rgba8unorm",
        );
        const ventMeshTex = uploadMipmappedCanvas(
          gpu,
          ventMeshCanvas,
          "fa-tex-vent-mesh",
        );
        const screwTex = uploadMipmappedCanvas(
          gpu,
          screwCanvases.albedo,
          "fa-tex-screw",
        );
        const screwBumpTex = uploadMipmappedCanvas(
          gpu,
          screwCanvases.bump,
          "fa-tex-screw-bump",
          undefined,
          "rgba8unorm",
        );
        const flatBumpTex = uploadMipmappedCanvas(
          gpu,
          flatBumpCanvas,
          "fa-tex-flat-bump",
          undefined,
          "rgba8unorm",
        );
        const lcdTex = uploadMipmappedCanvas(gpu, lcdCanvas, "fa-tex-lcd");
        const wellTex = uploadMipmappedCanvas(gpu, wellCanvas, "fa-tex-well");
        const sideTex = uploadMipmappedCanvas(gpu, sideCanvas, "fa-tex-side");
        const collarTex = uploadMipmappedCanvas(
          gpu,
          collarCanvas,
          "fa-tex-collar",
        );
        const thumbTex = uploadMipmappedCanvas(
          gpu,
          thumbCanvas,
          "fa-tex-thumb",
        );

        uploadLcd = () => {
          if (disposed || !gpu || gpu.disposed) return;
          renderLcdCanvas(displayState, lcdCanvas);
          uploadMipmappedCanvas(gpu, lcdCanvas, "fa-tex-lcd", lcdTex);
          renderFrame();
        };

        uploadFinishTextures = () => {
          if (disposed || !gpu || gpu.disposed) return;
          const pal = FINISH_PALETTES[knobs.finish];
          renderFaceplateCanvas(faceplateCanvas, fontFamily, knobs.finish);
          renderBackplateCanvas(backplateCanvas, fontFamily, knobs.finish);
          renderSwitchWellCanvas(wellCanvas, knobs.finish);
          createSolidColorCanvas(pal.sideHex, 16, sideCanvas);
          uploadMipmappedCanvas(
            gpu,
            faceplateCanvas,
            "fa-tex-faceplate",
            faceplateTex,
          );
          uploadMipmappedCanvas(
            gpu,
            backplateCanvas,
            "fa-tex-backplate",
            backplateTex,
          );
          uploadMipmappedCanvas(gpu, wellCanvas, "fa-tex-well", wellTex);
          uploadMipmappedCanvas(gpu, sideCanvas, "fa-tex-side", sideTex);
          renderFrame();
        };

        uploadTypographyCanvases = () => {
          if (disposed || !gpu || gpu.disposed) return;
          renderFaceplateCanvas(faceplateCanvas, fontFamily, knobs.finish);
          renderBezelCanvas(bezelCanvas, fontFamily);
          renderBackplateCanvas(backplateCanvas, fontFamily, knobs.finish);
          renderBackplateBumpCanvas(backplateBumpCanvas, fontFamily);
          renderBackSpecPlateCanvas(backSpecCanvas, fontFamily);
          uploadMipmappedCanvas(
            gpu,
            faceplateCanvas,
            "fa-tex-faceplate",
            faceplateTex,
          );
          uploadMipmappedCanvas(gpu, bezelCanvas, "fa-tex-bezel", bezelTex);
          uploadMipmappedCanvas(
            gpu,
            backplateCanvas,
            "fa-tex-backplate",
            backplateTex,
          );
          uploadMipmappedCanvas(
            gpu,
            backplateBumpCanvas,
            "fa-tex-backplate-bump",
            backplateBumpTex,
            "rgba8unorm",
          );
          uploadMipmappedCanvas(
            gpu,
            backSpecCanvas,
            "fa-tex-back-spec",
            backSpecTex,
          );
          renderFrame();
        };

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
          target: [0, -0.02, 0],
          yaw: 0,
          pitch: 0.04,
          distance: 5.4,
        });

        const deviceModel = new Float32Array(16);
        const deviceNormal = new Float32Array(16);
        const invDeviceModel = new Float32Array(16);
        const thumbLocal = new Float32Array(16);
        const thumbModel = new Float32Array(16);

        const cameraUniforms = uniforms(gpu, {
          viewProj: identity,
          cameraPos: [0, 0.2, 5.4, 1],
          env: [isDark ? 1 : 0, knobs.exposure, knobs.glassGlint, 0],
        });

        // Material uniform blocks:
        // material: [roughness, metallic, grainStrength, clearcoat]
        // extra:    [envIntensity, hoverLift, isLcd, bumpScale]
        const faceplateUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.42, 0.0, 0.26, 0.14],
          extra: [0.62, 0, 0, 0],
        });
        const backplateUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.44, 0.0, 0.24, 0.1],
          extra: [0.56, 0, 0, 1.35],
        });
        const backSpecUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.3, 0.24, 0.0, 0.28],
          extra: [0.92, 0, 0, 1.4],
        });
        const backRecessUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.88, 0.0, 0.0, 0.0],
          extra: [0.1, 0, 0, 0],
        });
        const screwUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.26, 0.86, 0.0, 0.18],
          extra: [1.15, 0, 0, 2.2],
        });
        const sidesUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.44, 0.0, 0.28, 0.12],
          extra: [0.58, 0, 0, 0],
        });
        const bezelUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.22, 0.04, 0.0, 0.45],
          extra: [0.95, 0, 0, 0],
        });
        const lcdUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.52, 0.06, 0.0, 0.0],
          extra: [0.42, 0, 1.0, 0],
        });
        const collarUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.68, 0.0, 0.12, 0.0],
          extra: [0.28, 0, 0, 0],
        });
        const wellFloorUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.48, 0.0, 0.1, 0.05],
          extra: [0.35, 0, 0, 0],
        });
        const thumbUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          material: [0.34, 0.12, 0.14, 0.24],
          extra: [0.85, 0, 0, 0],
        });
        const glassUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
        });
        const shadowUniforms = uniforms(gpu, {
          model: identity,
          params: [1, 0, isDark ? 1 : 0, 0],
        });

        const makeOpaqueDraw = (
          geo: Geometry,
          objUniforms: ReturnType<typeof uniforms>,
          albedoTex: Texture,
          bumpTex: Texture,
          label: string,
        ) =>
          draw(gpu!, {
            shader: devicePbrShader,
            geometry: geo as never,
            targets: [surf],
            cull: "back",
            depth: { write: true, compare: "less-equal" },
            set: {
              camera: cameraUniforms,
              object: objUniforms,
              albedoTex,
              bumpTex,
              texSampler: linearSampler,
            },
            label,
          });

        const opaqueDraws = [
          makeOpaqueDraw(
            geos.faceplate,
            faceplateUniforms,
            faceplateTex,
            flatBumpTex,
            "draw-faceplate",
          ),
          makeOpaqueDraw(
            geos.chassisSides,
            sidesUniforms,
            sideTex,
            flatBumpTex,
            "draw-sides",
          ),
          makeOpaqueDraw(
            geos.backplate,
            backplateUniforms,
            backplateTex,
            backplateBumpTex,
            "draw-backplate",
          ),
          makeOpaqueDraw(
            geos.backBatteryDoor,
            backplateUniforms,
            backplateTex,
            backplateBumpTex,
            "draw-back-battery",
          ),
          makeOpaqueDraw(
            geos.backSpecPlate,
            backSpecUniforms,
            backSpecTex,
            backSpecBumpTex,
            "draw-back-spec",
          ),
          makeOpaqueDraw(
            geos.backRecessFloor,
            backRecessUniforms,
            ventMeshTex,
            flatBumpTex,
            "draw-back-recess",
          ),
          makeOpaqueDraw(
            geos.backScrews,
            screwUniforms,
            screwTex,
            screwBumpTex,
            "draw-back-screws",
          ),
          makeOpaqueDraw(
            geos.bezelFrame,
            bezelUniforms,
            bezelTex,
            flatBumpTex,
            "draw-bezel",
          ),
          makeOpaqueDraw(
            geos.lcdPlane,
            lcdUniforms,
            lcdTex,
            flatBumpTex,
            "draw-lcd",
          ),
          makeOpaqueDraw(
            geos.switchCollar,
            collarUniforms,
            collarTex,
            flatBumpTex,
            "draw-collar",
          ),
          makeOpaqueDraw(
            geos.switchWellFloor,
            wellFloorUniforms,
            wellTex,
            flatBumpTex,
            "draw-well-floor",
          ),
          makeOpaqueDraw(
            geos.switchThumb,
            thumbUniforms,
            thumbTex,
            flatBumpTex,
            "draw-thumb",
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

        const glassDraw = draw(gpu, {
          shader: coverGlassShader,
          geometry: geos.coverGlass as never,
          targets: [surf],
          cull: "back",
          blend: "premultiplied",
          depth: { write: false, compare: "less-equal" },
          set: {
            camera: cameraUniforms,
            object: glassUniforms,
          },
          label: "draw-cover-glass",
        });

        const updateCamera = (w: number, h: number) => {
          cssWidth = Math.max(1, w);
          cssHeight = Math.max(1, h);
          const aspect = cssWidth / cssHeight;
          // Frame the square hardware generously on both desktop (16:10) and mobile (375px portrait)
          const fitDist = aspect < 0.9 ? 5.95 / aspect : 5.45;
          camRig.distance = Math.max(5.1, Math.min(12.8, fitDist));
          rigPose(camRig, camPose);
          perspective(
            { fov: CAMERA_FOV_DEG, near: 0.1, far: 30 },
            aspect,
            projMat,
          );
          viewMatrices(camPose, projMat, camMats);
          invertAffine(camMats.view, invViewMat);
          cameraUniforms.set({
            viewProj: camMats.viewProjection,
            cameraPos: [
              camPose.position[0],
              camPose.position[1],
              camPose.position[2],
              1,
            ],
            env: [isDark ? 1 : 0, knobs.exposure, knobs.glassGlint, 0],
          });
        };

        hitTestSwitch = (clientX: number, clientY: number) => {
          const rect = canvas.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
          const aspect = rect.width / rect.height;
          const tanHalf = Math.tan((CAMERA_FOV_DEG * Math.PI) / 360);

          // Camera-space ray direction
          const cx = ndcX * tanHalf * aspect;
          const cy = ndcY * tanHalf;
          const cz = -1;
          const cLen = Math.hypot(cx, cy, cz) || 1;
          const rcx = cx / cLen;
          const rcy = cy / cLen;
          const rcz = cz / cLen;

          // Transform ray direction to world space via upper 3x3 of column-major invViewMat
          const rwx =
            invViewMat[0]! * rcx + invViewMat[4]! * rcy + invViewMat[8]! * rcz;
          const rwy =
            invViewMat[1]! * rcx + invViewMat[5]! * rcy + invViewMat[9]! * rcz;
          const rwz =
            invViewMat[2]! * rcx + invViewMat[6]! * rcy + invViewMat[10]! * rcz;

          const owx = camPose.position[0]!;
          const owy = camPose.position[1]!;
          const owz = camPose.position[2]!;

          // Transform world ray into device-local space
          const olx =
            invDeviceModel[0]! * owx +
            invDeviceModel[4]! * owy +
            invDeviceModel[8]! * owz +
            invDeviceModel[12]!;
          const oly =
            invDeviceModel[1]! * owx +
            invDeviceModel[5]! * owy +
            invDeviceModel[9]! * owz +
            invDeviceModel[13]!;
          const olz =
            invDeviceModel[2]! * owx +
            invDeviceModel[6]! * owy +
            invDeviceModel[10]! * owz +
            invDeviceModel[14]!;

          const dlx =
            invDeviceModel[0]! * rwx +
            invDeviceModel[4]! * rwy +
            invDeviceModel[8]! * rwz;
          const dly =
            invDeviceModel[1]! * rwx +
            invDeviceModel[5]! * rwy +
            invDeviceModel[9]! * rwz;
          const dlz =
            invDeviceModel[2]! * rwx +
            invDeviceModel[6]! * rwy +
            invDeviceModel[10]! * rwz;

          // Only accept clicks when facing the front side of the switch
          if (dlz >= -0.02) return false;
          return rayIntersectsAabb(
            olx,
            oly,
            olz,
            dlx,
            dly,
            dlz,
            SWITCH_LOCAL_BOUNDS,
          );
        };

        renderFrame = () => {
          if (disposed || !gpu || gpu.disposed || surf.disposed) return;

          const qDevice = quatFromYXZ(
            sim.rotY + sim.hoverTiltY,
            sim.rotX + sim.hoverTiltX,
          );
          composeMatrix(
            {
              position: [0, 0.05, 0],
              quaternion: qDevice,
              scale: 1,
            },
            deviceModel,
          );
          composeMatrix({ quaternion: qDevice }, deviceNormal);
          invertAffine(deviceModel, invDeviceModel);

          // Articulated 3D switch thumb translation (slides +X, depresses -Z on press)
          composeMatrix(
            {
              position: [
                sim.thumbSlide * THUMB_TRAVEL_WORLD,
                0,
                -sim.thumbPress * 0.018,
              ],
            },
            thumbLocal,
          );
          multiplyMatrices(deviceModel, thumbLocal, thumbModel);

          cameraUniforms.set({
            env: [isDark ? 1 : 0, knobs.exposure, knobs.glassGlint, 0],
          });

          faceplateUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
            material: [knobs.roughness, 0.0, knobs.grain, 0.14],
          });
          backplateUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
            material: [
              Math.min(0.95, knobs.roughness + 0.04),
              0.0,
              Math.min(0.8, knobs.grain * 0.9),
              0.1,
            ],
          });
          backSpecUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
          });
          backRecessUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
          });
          screwUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
          });
          sidesUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
            material: [
              Math.min(0.95, knobs.roughness + 0.02),
              0.0,
              Math.min(0.8, knobs.grain * 1.05),
              0.12,
            ],
          });
          bezelUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
          });
          lcdUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
          });
          collarUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
          });
          wellFloorUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
          });
          thumbUniforms.set({
            model: thumbModel,
            normalMat: deviceNormal,
            extra: [0.85, sim.hoverBoost, 0, 0],
          });
          glassUniforms.set({
            model: deviceModel,
            normalMat: deviceNormal,
          });
          shadowUniforms.set({
            model: identity,
            params: [Math.cos(sim.rotY), 0, isDark ? 1 : 0, 0],
          });

          frame(gpu, (f) => {
            f.pass(surf, (pass) => {
              pass.draw(shadowDraw);
              for (const d of opaqueDraws) {
                pass.draw(d);
              }
              pass.draw(glassDraw);
            });
          });
        };

        syncSize = () => {
          if (disposed || surf.disposed) return;
          const rect = container.getBoundingClientRect();
          const w = Math.max(1, Math.floor(rect.width));
          const h = Math.max(1, Math.floor(rect.height));
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          surf.resize([
            Math.max(1, Math.round(w * dpr)),
            Math.max(1, Math.round(h * dpr)),
          ]);
          updateCamera(w, h);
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
    setDisplayState: (next: LcdDisplayState) => {
      const armedChanged = next.armed !== displayState.armed;
      displayState = { ...next };
      uploadLcd();
      if (armedChanged) {
        kickLoop();
      }
    },
    setKnobs: (next: FrostAlarmKnobs) => {
      const finishChanged = next.finish !== knobs.finish;
      knobs = { ...next };
      if (finishChanged) {
        uploadFinishTextures();
      } else {
        renderFrame();
      }
    },
    setAppearance: (nextDark: boolean) => {
      if (isDark === nextDark) return;
      isDark = nextDark;
      renderFrame();
    },
    setView: (view: FrostAlarmViewId) => {
      const preset = VIEW_PRESETS[view];
      sim.targetRotY = sim.rotY + shortestAngleDelta(sim.rotY, preset.rotY);
      sim.targetRotX = preset.rotX;
      sim.mode = "spring";
      kickLoop();
    },
    refreshTypography: () => {
      uploadTypographyCanvases();
    },
    dispose: () => {
      disposed = true;
      if (rafId !== 0) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
      finePointerQuery.removeEventListener("change", handleMotionChange);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("pointerenter", onPointerEnter);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("dblclick", onDoubleClick);
      gpu?.dispose();
    },
  };
}
