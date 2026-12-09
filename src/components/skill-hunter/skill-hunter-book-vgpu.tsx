"use client";

import { useEffect, useRef, useState } from "react";
import {
  draw,
  frame,
  init,
  sampler,
  surface,
  texture,
  uniforms,
  type Gpu,
  type Texture,
} from "vgpu";
import {
  composeMatrix,
  multiplyMatrices,
  orbitRig,
  perspective,
  rigPose,
  viewMatrices,
} from "vgpu/scene";
import { buildFrontCoverSvg } from "./book-artwork";
import { getSkillHunterBitmaps } from "./book-bitmaps";
import bookPbrShader from "./book-pbr.wgsl";
import bookShadowShader from "./book-shadow.wgsl";
import type { BookViewAngle } from "./skill-hunter-book";
import {
  createVgpuBookGeometries,
  VGPU_BOOK_DIMENSIONS,
} from "./vgpu-book-geometry";

const VIEW_TARGETS: Record<BookViewAngle, { rotY: number; rotX: number }> = {
  front: { rotY: -0.34, rotX: 0.08 },
  spine: { rotY: -Math.PI / 2, rotX: 0.03 },
  back: { rotY: -Math.PI + 0.3, rotX: 0.06 },
};

const DRAG_CLICK_THRESHOLD_PX = 6;
const FRONT_SVG_DATA_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildFrontCoverSvg())}`;

interface SkillHunterBookVgpuProps {
  view?: BookViewAngle;
  viewNonce?: number;
  onOpen?: () => void;
  onViewChange?: (face: BookViewAngle) => void;
  onUnavailable?: () => void;
  ariaLabel?: string;
  className?: string;
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function classifyFace(rotY: number): BookViewAngle {
  let a = ((rotY + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (a < -Math.PI) a += Math.PI * 2;
  if (Math.abs(a) < 0.95) return "front";
  if (a < -0.95 && a > -2.18) return "spine";
  return "back";
}

/** Intrinsic YXZ Euler -> XYZW quaternion matching Three.js bookGroup.rotation.order = "YXZ". */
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

/** Uploads a 2D HTMLCanvasElement with a full mip chain for crisp trilinear + anisotropic sampling. */
function uploadMipmappedTexture(
  gpu: Gpu,
  sourceCanvas: HTMLCanvasElement,
  format: "rgba8unorm-srgb" | "rgba8unorm",
  label: string,
): Texture {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;

  const tex = texture(gpu, {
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

export function SkillHunterBookVgpu({
  view = "front",
  viewNonce = 0,
  onOpen,
  onViewChange,
  onUnavailable,
  ariaLabel = "Skill Hunter 3D book",
  className = "",
}: SkillHunterBookVgpuProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gpuReady, setGpuReady] = useState(false);
  const [gpuFailed, setGpuFailed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const onOpenRef = useRef(onOpen);
  const onViewChangeRef = useRef(onViewChange);
  const onUnavailableRef = useRef(onUnavailable);
  onOpenRef.current = onOpen;
  onViewChangeRef.current = onViewChange;
  onUnavailableRef.current = onUnavailable;

  const markUnavailable = () => {
    setGpuFailed(true);
    onUnavailableRef.current?.();
  };

  const targetCommandRef = useRef<{
    snapToView: (face: BookViewAngle) => void;
  } | null>(null);

  useEffect(() => {
    targetCommandRef.current?.snapToView(view);
  }, [view, viewNonce]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    if (typeof navigator === "undefined" || !("gpu" in navigator)) {
      markUnavailable();
      return;
    }

    let disposed = false;
    let rafId = 0;
    let isVisible = true;
    let gpu: Gpu | null = null;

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
    };
    reducedMotionQuery.addEventListener("change", handleMotionChange);
    finePointerQuery.addEventListener("change", handleMotionChange);

    const initial = VIEW_TARGETS[view];
    const sim = {
      rotY: initial.rotY,
      rotX: initial.rotX,
      targetRotY: initial.rotY,
      targetRotX: initial.rotX,
      velY: 0,
      velX: 0,
      mode: "spring" as "spring" | "drag" | "coast",
      hovering: false,
      hoverNx: 0,
      hoverNy: 0,
      hoverTiltY: 0,
      hoverTiltX: 0,
      lift: 0,
      liftVel: 0,
      coverOpen: 0,
      coverVel: 0,
      pressed: false,
      pressScale: 1,
      pressVel: 0,
      lastTime: 0,
    };

    let renderFrame = () => {};
    let syncSize = () => {};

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
        const k = reducedMotion ? 260 : 140;
        const c = reducedMotion ? 32 : 20;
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
        const damping = Math.exp(-5.8 * dt);
        sim.rotY += sim.velY * dt;
        sim.rotX = Math.max(-0.55, Math.min(0.55, sim.rotX + sim.velX * dt));
        sim.velY *= damping;
        sim.velX *= damping;
        if (Math.abs(sim.velY) > 0.008 || Math.abs(sim.velX) > 0.008) {
          active = true;
        } else {
          sim.velY = 0;
          sim.velX = 0;
          sim.targetRotY = sim.rotY;
          sim.targetRotX = sim.rotX;
          onViewChangeRef.current?.(classifyFace(sim.rotY));
        }
      } else {
        active = true;
      }

      const desiredHoverY =
        allowHover && sim.hovering && sim.mode !== "drag"
          ? sim.hoverNx * 0.11
          : 0;
      const desiredHoverX =
        allowHover && sim.hovering && sim.mode !== "drag"
          ? sim.hoverNy * 0.08
          : 0;
      const hoverBlend = 1 - Math.exp(-12 * dt);
      sim.hoverTiltY += (desiredHoverY - sim.hoverTiltY) * hoverBlend;
      sim.hoverTiltX += (desiredHoverX - sim.hoverTiltX) * hoverBlend;
      if (
        Math.abs(desiredHoverY - sim.hoverTiltY) > 0.0004 ||
        Math.abs(desiredHoverX - sim.hoverTiltX) > 0.0004
      ) {
        active = true;
      } else {
        sim.hoverTiltY = desiredHoverY;
        sim.hoverTiltX = desiredHoverX;
      }

      const desiredLift =
        allowHover && sim.hovering && sim.mode !== "drag" ? 0.065 : 0;
      sim.liftVel += ((desiredLift - sim.lift) * 165 - sim.liftVel * 22) * dt;
      sim.lift += sim.liftVel * dt;
      if (
        Math.abs(desiredLift - sim.lift) > 0.0004 ||
        Math.abs(sim.liftVel) > 0.0004
      ) {
        active = true;
      } else {
        sim.lift = desiredLift;
        sim.liftVel = 0;
      }

      const facingFront = Math.cos(sim.rotY) > 0.55;
      const desiredCover =
        allowHover && sim.hovering && sim.mode !== "drag" && facingFront
          ? 0.115
          : 0;
      sim.coverVel +=
        ((desiredCover - sim.coverOpen) * 150 - sim.coverVel * 21) * dt;
      sim.coverOpen = Math.max(0, sim.coverOpen + sim.coverVel * dt);
      if (
        Math.abs(desiredCover - sim.coverOpen) > 0.0004 ||
        Math.abs(sim.coverVel) > 0.0004
      ) {
        active = true;
      } else {
        sim.coverOpen = desiredCover;
        sim.coverVel = 0;
      }

      const desiredScale = sim.pressed && !reducedMotion ? 0.98 : 1;
      sim.pressVel +=
        ((desiredScale - sim.pressScale) * 280 - sim.pressVel * 28) * dt;
      sim.pressScale += sim.pressVel * dt;
      if (
        Math.abs(desiredScale - sim.pressScale) > 0.0004 ||
        Math.abs(sim.pressVel) > 0.0004
      ) {
        active = true;
      } else {
        sim.pressScale = desiredScale;
        sim.pressVel = 0;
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

    targetCommandRef.current = {
      snapToView: (face: BookViewAngle) => {
        const target = VIEW_TARGETS[face];
        const deltaY = shortestAngleDelta(sim.rotY, target.rotY);
        sim.targetRotY = sim.rotY + deltaY;
        sim.targetRotX = target.rotX;
        sim.mode = "spring";
        kickLoop();
      },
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
      { threshold: 0.05 },
    );
    intersectionObserver.observe(container);

    let activePointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastMoveTime = 0;
    let movedBeyondClick = false;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || activePointerId !== null) return;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      lastMoveTime = performance.now();
      movedBeyondClick = false;
      sim.pressed = true;
      sim.velY = 0;
      sim.velX = 0;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unsupported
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
        const totalDist = Math.hypot(e.clientX - startX, e.clientY - startY);
        if (!movedBeyondClick && totalDist >= DRAG_CLICK_THRESHOLD_PX) {
          movedBeyondClick = true;
          sim.mode = "drag";
          sim.pressed = false;
          setIsDragging(true);
        }

        if (movedBeyondClick) {
          const now = performance.now();
          const dt = Math.max(0.008, (now - lastMoveTime) / 1000);
          const dx = e.clientX - lastX;
          const dy = e.clientY - lastY;
          const dRotY = dx * 0.01;
          const dRotX = dy * 0.007;

          sim.rotY += dRotY;
          sim.rotX = Math.max(-0.55, Math.min(0.55, sim.rotX + dRotX));
          sim.velY = sim.velY * 0.35 + (dRotY / dt) * 0.65;
          sim.velX = sim.velX * 0.35 + (dRotX / dt) * 0.65;
          lastMoveTime = now;
        }

        lastX = e.clientX;
        lastY = e.clientY;
        kickLoop();
      } else if (sim.hovering && allowHover) {
        kickLoop();
      }
    };

    const finishPointer = (e: PointerEvent, cancelled: boolean) => {
      if (activePointerId !== e.pointerId) return;
      activePointerId = null;
      sim.pressed = false;
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }

      if (movedBeyondClick) {
        setIsDragging(false);
        sim.mode = "coast";
        sim.velY = Math.max(-10, Math.min(10, sim.velY));
        sim.velX = Math.max(-4, Math.min(4, sim.velX));
        kickLoop();
      } else if (!cancelled) {
        kickLoop();
        onOpenRef.current?.();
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
      kickLoop();
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);
    canvas.addEventListener("pointerenter", onPointerEnter);
    canvas.addEventListener("pointerleave", onPointerLeave);

    (async () => {
      try {
        const [initializedGpu, bitmaps] = await Promise.all([
          init({ powerPreference: "high-performance", label: "skill-hunter" }),
          getSkillHunterBitmaps(),
        ]);

        if (disposed) {
          initializedGpu.dispose();
          return;
        }

        gpu = initializedGpu;
        gpu.onError(() => {
          if (!disposed) markUnavailable();
        });

        const surf = surface(gpu, canvas, {
          autoResize: false,
          alphaMode: "premultiplied",
          clearColor: [0, 0, 0, 0],
          depth: true,
          msaa: 4,
          dpr: [1, 2],
          label: "skill-hunter-surface",
        });

        const texSampler = sampler(gpu, {
          magFilter: "linear",
          minFilter: "linear",
          mipmapFilter: "linear",
          addressModeU: "clamp-to-edge",
          addressModeV: "clamp-to-edge",
          maxAnisotropy: 8,
        });

        const geos = createVgpuBookGeometries(gpu);

        // Upload mipmapped PBR textures
        const frontAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.front.albedo,
          "rgba8unorm-srgb",
          "front-albedo",
        );
        const frontBump = uploadMipmappedTexture(
          gpu,
          bitmaps.front.bump,
          "rgba8unorm",
          "front-bump",
        );
        const frontRough = uploadMipmappedTexture(
          gpu,
          bitmaps.front.roughness,
          "rgba8unorm",
          "front-rough",
        );

        const spineAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.spine.albedo,
          "rgba8unorm-srgb",
          "spine-albedo",
        );
        const spineBump = uploadMipmappedTexture(
          gpu,
          bitmaps.spine.bump,
          "rgba8unorm",
          "spine-bump",
        );
        const spineRough = uploadMipmappedTexture(
          gpu,
          bitmaps.spine.roughness,
          "rgba8unorm",
          "spine-rough",
        );

        const backAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.back.albedo,
          "rgba8unorm-srgb",
          "back-albedo",
        );
        const backBump = uploadMipmappedTexture(
          gpu,
          bitmaps.back.bump,
          "rgba8unorm",
          "back-bump",
        );
        const backRough = uploadMipmappedTexture(
          gpu,
          bitmaps.back.roughness,
          "rgba8unorm",
          "back-rough",
        );

        const pageForeAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.pageEdgeFore,
          "rgba8unorm-srgb",
          "page-fore",
        );
        const pageTopAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.pageEdgeTop,
          "rgba8unorm-srgb",
          "page-top",
        );
        const firstPageAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.firstPage,
          "rgba8unorm-srgb",
          "first-page",
        );
        const endpaperAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.endpaper,
          "rgba8unorm-srgb",
          "endpaper",
        );
        const headbandAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.headband,
          "rgba8unorm-srgb",
          "headband",
        );
        const blackClothAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.blackCloth,
          "rgba8unorm-srgb",
          "black-cloth",
        );
        const plainPaperAlbedo = uploadMipmappedTexture(
          gpu,
          bitmaps.plainPaper,
          "rgba8unorm-srgb",
          "plain-paper",
        );

        const flatBump = uploadMipmappedTexture(
          gpu,
          bitmaps.flatBump,
          "rgba8unorm",
          "flat-bump",
        );
        const flatRoughMatte = uploadMipmappedTexture(
          gpu,
          bitmaps.flatRoughMatte,
          "rgba8unorm",
          "flat-rough-matte",
        );
        const flatRoughCloth = uploadMipmappedTexture(
          gpu,
          bitmaps.flatRoughCloth,
          "rgba8unorm",
          "flat-rough-cloth",
        );

        // Matrices & shared uniforms
        const identity = new Float32Array([
          1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
        ]);
        const projMat = new Float32Array(16);
        const camMats = {
          view: new Float32Array(16),
          viewProjection: new Float32Array(16),
        };
        const camPose = {
          position: new Float32Array(3),
          quaternion: new Float32Array(4),
        };
        const camRig = orbitRig({
          target: [0, -0.02, 0],
          yaw: 0,
          pitch: 0.018,
          distance: 5.2,
        });

        const bodyModel = new Float32Array(16);
        const bodyNormal = new Float32Array(16);
        const pivotLocal = new Float32Array(16);
        const pivotRotOnly = new Float32Array(16);
        const frontModel = new Float32Array(16);
        const frontNormal = new Float32Array(16);
        const shadowModel = new Float32Array(16);

        const cameraUniforms = uniforms(gpu, {
          viewProj: identity,
          cameraPos: [0, 0.08, 5.2, 1],
        });

        // Distinct object uniform blocks per material response + pivot group
        const frontOuterUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          params: [1.65, 0.85, 0.03, 0.95],
        });
        const frontClothUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          params: [0.0, 0.9, 0.04, 0.85],
        });
        const frontEndpaperUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          params: [0.0, 0.25, 0.0, 0.35],
        });

        const backOuterUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          params: [1.65, 0.85, 0.03, 0.95],
        });
        const spineOuterUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          params: [1.35, 0.9, 0.04, 1.05],
        });
        const bodyClothUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          params: [0.0, 0.9, 0.04, 0.85],
        });
        const bodyPaperUniforms = uniforms(gpu, {
          model: identity,
          normalMat: identity,
          params: [0.0, 0.15, 0.0, 0.25],
        });

        const shadowUniforms = uniforms(gpu, {
          model: identity,
          params: [0.42, 1.0, 0.0, 0.0],
        });

        // Draw units (sharing compiled PBR pipeline automatically via vgpu's render service cache)
        const makePbrDraw = (
          geo: ReturnType<typeof createVgpuBookGeometries>[keyof ReturnType<
            typeof createVgpuBookGeometries
          >],
          objUniforms: ReturnType<typeof uniforms>,
          albedoTex: Texture,
          bumpTex: Texture,
          roughTex: Texture,
          label: string,
        ) =>
          draw(gpu!, {
            shader: bookPbrShader,
            geometry: geo as never,
            targets: [surf],
            cull: "back",
            depth: { write: true, compare: "less-equal" },
            set: {
              camera: cameraUniforms,
              object: objUniforms,
              albedoTex,
              bumpTex,
              roughTex,
              texSampler,
            },
            label,
          });

        const draws = [
          makePbrDraw(
            geos.frontOuter,
            frontOuterUniforms,
            frontAlbedo,
            frontBump,
            frontRough,
            "draw-front-outer",
          ),
          makePbrDraw(
            geos.frontInner,
            frontEndpaperUniforms,
            endpaperAlbedo,
            flatBump,
            flatRoughMatte,
            "draw-front-inner",
          ),
          makePbrDraw(
            geos.frontEdges,
            frontClothUniforms,
            blackClothAlbedo,
            flatBump,
            flatRoughCloth,
            "draw-front-edges",
          ),
          makePbrDraw(
            geos.backOuter,
            backOuterUniforms,
            backAlbedo,
            backBump,
            backRough,
            "draw-back-outer",
          ),
          makePbrDraw(
            geos.backInner,
            bodyPaperUniforms,
            endpaperAlbedo,
            flatBump,
            flatRoughMatte,
            "draw-back-inner",
          ),
          makePbrDraw(
            geos.backEdges,
            bodyClothUniforms,
            blackClothAlbedo,
            flatBump,
            flatRoughCloth,
            "draw-back-edges",
          ),
          makePbrDraw(
            geos.spineOuter,
            spineOuterUniforms,
            spineAlbedo,
            spineBump,
            spineRough,
            "draw-spine-outer",
          ),
          makePbrDraw(
            geos.spineCaps,
            bodyClothUniforms,
            blackClothAlbedo,
            flatBump,
            flatRoughCloth,
            "draw-spine-caps",
          ),
          makePbrDraw(
            geos.pageFore,
            bodyPaperUniforms,
            pageForeAlbedo,
            flatBump,
            flatRoughMatte,
            "draw-page-fore",
          ),
          makePbrDraw(
            geos.pageTopBottom,
            bodyPaperUniforms,
            pageTopAlbedo,
            flatBump,
            flatRoughMatte,
            "draw-page-top",
          ),
          makePbrDraw(
            geos.pageFirst,
            bodyPaperUniforms,
            firstPageAlbedo,
            flatBump,
            flatRoughMatte,
            "draw-page-first",
          ),
          makePbrDraw(
            geos.pageRest,
            bodyPaperUniforms,
            plainPaperAlbedo,
            flatBump,
            flatRoughMatte,
            "draw-page-rest",
          ),
          makePbrDraw(
            geos.headbands,
            bodyPaperUniforms,
            headbandAlbedo,
            flatBump,
            flatRoughMatte,
            "draw-headbands",
          ),
        ];

        const shadowDraw = draw(gpu, {
          shader: bookShadowShader,
          geometry: geos.shadow,
          targets: [surf],
          cull: "none",
          blend: "premultiplied",
          depth: { write: false, compare: "less-equal" },
          set: {
            camera: cameraUniforms,
            shadow: shadowUniforms,
          },
          label: "draw-contact-shadow",
        });

        const { width, height, thickness, boardThickness } =
          VGPU_BOOK_DIMENSIONS;

        const updateCamera = (cssW: number, cssH: number) => {
          const aspect = cssW / cssH;
          const fitDist = aspect < 0.82 ? 4.35 / aspect : 5.05;
          camRig.distance = Math.max(4.85, Math.min(6.1, fitDist));
          rigPose(camRig, camPose);
          perspective({ fov: 31, near: 0.1, far: 20 }, aspect, projMat);
          viewMatrices(camPose, projMat, camMats);
          cameraUniforms.set({
            viewProj: camMats.viewProjection,
            cameraPos: [
              camPose.position[0],
              camPose.position[1],
              camPose.position[2],
              1,
            ],
          });
        };

        renderFrame = () => {
          if (disposed || !gpu || gpu.disposed || surf.disposed) return;

          const qBook = quatFromYXZ(
            sim.rotY + sim.hoverTiltY,
            sim.rotX + sim.hoverTiltX,
          );
          composeMatrix(
            {
              position: [0, sim.lift, 0],
              quaternion: qBook,
              scale: sim.pressScale,
            },
            bodyModel,
          );
          // Uniform scale -> rotation-only matrix is exact normal matrix
          composeMatrix({ quaternion: qBook }, bodyNormal);

          // Articulated front cover pivot on right spine (+X)
          const qCover = quatFromYXZ(sim.coverOpen, 0);
          composeMatrix(
            {
              position: [width / 2, 0, thickness / 2 - boardThickness / 2],
              quaternion: qCover,
            },
            pivotLocal,
          );
          multiplyMatrices(bodyModel, pivotLocal, frontModel);

          composeMatrix({ quaternion: qCover }, pivotRotOnly);
          multiplyMatrices(bodyNormal, pivotRotOnly, frontNormal);

          frontOuterUniforms.set({ model: frontModel, normalMat: frontNormal });
          frontClothUniforms.set({ model: frontModel, normalMat: frontNormal });
          frontEndpaperUniforms.set({
            model: frontModel,
            normalMat: frontNormal,
          });

          backOuterUniforms.set({ model: bodyModel, normalMat: bodyNormal });
          spineOuterUniforms.set({ model: bodyModel, normalMat: bodyNormal });
          bodyClothUniforms.set({ model: bodyModel, normalMat: bodyNormal });
          bodyPaperUniforms.set({ model: bodyModel, normalMat: bodyNormal });

          const liftRatio = Math.max(0, Math.min(1, sim.lift / 0.08));
          const shadowScale = 1 + liftRatio * 0.07;
          composeMatrix(
            {
              position: [0, -height / 2 - 0.24, 0],
              scale: [shadowScale, 1, shadowScale],
            },
            shadowModel,
          );
          shadowUniforms.set({
            model: shadowModel,
            params: [0.36 - liftRatio * 0.08, 1.0, 0.0, 0.0],
          });

          frame(gpu, (f) => {
            f.pass(surf, (pass) => {
              pass.draw(shadowDraw);
              for (const d of draws) {
                pass.draw(d);
              }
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
        setGpuReady(true);
        kickLoop();
      } catch {
        if (!disposed) {
          markUnavailable();
        }
      }
    })();

    return () => {
      disposed = true;
      targetCommandRef.current = null;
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
      gpu?.dispose();
    };
    // Initial view is read once on mount; subsequent view changes animate via targetCommandRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpen?.();
    }
  };

  return (
    <div
      ref={containerRef}
      role="link"
      tabIndex={0}
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={`focus-visible:ring-ring relative rounded-sm select-none focus-visible:ring-2 focus-visible:outline-none ${
        isDragging ? "cursor-grabbing" : "cursor-pointer"
      } ${className}`}
    >
      <div
        aria-hidden={gpuReady && !gpuFailed}
        onClick={() => {
          if (gpuFailed) onOpen?.();
        }}
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 ease-out ${
          gpuFailed ? "pointer-events-auto" : "pointer-events-none"
        } ${gpuReady && !gpuFailed ? "opacity-0" : "opacity-100"}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={FRONT_SVG_DATA_URI}
          alt=""
          className="h-[82%] w-auto rounded-[2px] shadow-xl"
          draggable={false}
        />
      </div>

      {!gpuFailed && (
        <canvas
          ref={canvasRef}
          className={`block h-full w-full touch-pan-y transition-opacity duration-200 ease-out ${
            gpuReady ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
