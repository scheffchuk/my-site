"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { buildFrontCoverSvg } from "./book-artwork";
import { createSkillHunterTextures } from "./book-textures";
import {
  createSkillHunterBookRig,
  createStudioEnvironment,
  type SkillHunterBookRig,
} from "./skill-hunter-book-mesh";

export type BookViewAngle = "front" | "spine" | "back";

const VIEW_TARGETS: Record<BookViewAngle, { rotY: number; rotX: number }> = {
  // Iconic 3/4 view showing front cover + right-side black spine with 極
  front: { rotY: -0.34, rotX: 0.08 },
  // Straight-on view of the spine
  spine: { rotY: -Math.PI / 2, rotX: 0.03 },
  // Poised 3/4 view of the back cover showing Chrollo's inverted cross + spine on left
  back: { rotY: -Math.PI + 0.3, rotX: 0.06 },
};

const DRAG_CLICK_THRESHOLD_PX = 6;
const FRONT_SVG_DATA_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildFrontCoverSvg())}`;

interface SkillHunterBookProps {
  /** Controlled target face angle ("front" | "spine" | "back"). */
  view?: BookViewAngle;
  /** Incrementing token to force re-animating to the current view after a manual drag. */
  viewNonce?: number;
  /** Called when the user clicks (not drags) the 3D book. */
  onOpen?: () => void;
  /** Called when the user finishes a manual drag, reporting the nearest face. */
  onViewChange?: (face: BookViewAngle) => void;
  /** Accessible label for the interactive 3D canvas button. */
  ariaLabel?: string;
  className?: string;
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function classifyFace(rotY: number): BookViewAngle {
  // Normalize angle to (-PI, PI]
  let a = ((rotY + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (a < -Math.PI) a += Math.PI * 2;
  // Front faces viewer around 0, spine (+X) faces viewer around -PI/2, back faces viewer around ±PI
  if (Math.abs(a) < 0.95) return "front";
  if (a < -0.95 && a > -2.18) return "spine";
  return "back";
}

function mountWebGLBook(
  container: HTMLDivElement,
  canvas: HTMLCanvasElement,
  view: BookViewAngle,
  callbacks: {
    setWebglReady: (ready: boolean) => void;
    setWebglFailed: (failed: boolean) => void;
    setIsDragging: (dragging: boolean) => void;
    onOpenRef: React.RefObject<(() => void) | undefined>;
    onViewChangeRef: React.RefObject<((face: BookViewAngle) => void) | undefined>;
    targetCommandRef: React.MutableRefObject<{
      snapToView: (face: BookViewAngle) => void;
    } | null>;
  },
) {
  const {
    setWebglReady,
    setWebglFailed,
    setIsDragging,
    onOpenRef,
    onViewChangeRef,
    targetCommandRef,
  } = callbacks;

    let disposed = false;
    let rafId = 0;
    let isVisible = true;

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

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return () => {
        reducedMotionQuery.removeEventListener("change", handleMotionChange);
        finePointerQuery.removeEventListener("change", handleMotionChange);
      };
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const envTex = createStudioEnvironment(renderer);
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 20);
    camera.position.set(0, 0.08, 6.25);
    camera.lookAt(0, -0.02, 0);

    // Subtle balanced studio lights complementing the PMREM softbox IBL
    const ambientLight = new THREE.AmbientLight("#f5ecec", 0.58);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight("#fffaf2", 1.6);
    keyLight.position.set(-2.8, 3.8, 4.6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight("#dbe6fa", 0.85);
    fillLight.position.set(4.2, 1.6, 3.0);
    scene.add(fillLight);

    // Gallery rim lights so the matte black binding edges separate cleanly on dark backgrounds
    const rimLight = new THREE.DirectionalLight("#f7ece8", 1.35);
    rimLight.position.set(2.4, 3.2, -4.2);
    scene.add(rimLight);

    const leftRimLight = new THREE.DirectionalLight("#e6edf8", 0.72);
    leftRimLight.position.set(-3.6, 1.4, -3.2);
    scene.add(leftRimLight);

    // Simulation state (mutated outside React for 60/120fps zero-re-render performance)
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

    let rig: SkillHunterBookRig | null = null;
    let disposeTextures: (() => void) | null = null;

    const renderFrame = () => {
      if (disposed || !rig) return;
      rig.bookGroup.rotation.order = "YXZ";
      rig.bookGroup.rotation.y = sim.rotY + sim.hoverTiltY;
      rig.bookGroup.rotation.x = sim.rotX + sim.hoverTiltX;
      rig.bookGroup.position.y = sim.lift;
      rig.bookGroup.scale.setScalar(sim.pressScale);
      rig.frontCoverPivot.rotation.y = sim.coverOpen;

      renderer.render(scene, camera);
    };

    const tick = (now: number) => {
      rafId = 0;
      if (disposed || !isVisible || !rig) return;

      const dt =
        sim.lastTime === 0
          ? 1 / 60
          : Math.min(0.05, Math.max(0.001, (now - sim.lastTime) / 1000));
      sim.lastTime = now;

      let active = false;

      if (sim.mode === "spring") {
        // Spring-damped orientation toward target angle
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
        // Free angular momentum coasting after pointer release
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
        // Active dragging keeps loop running smoothly
        active = true;
      }

      // Hover cursor-tracking tilt (fine pointers only, disabled under reduced-motion)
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

      // Gentle hover lift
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

      // Subtle cover crack-open peek on hover when viewing the front cover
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

      // Tactile press scale feedback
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
      if (disposed || !isVisible || !rig || rafId !== 0) return;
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

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Fit the 2.5u tall book with crisp framing regardless of narrow vs wide aspect
      const fitDist = w / h < 0.82 ? 4.35 / (w / h) : 5.05;
      camera.position.z = Math.max(4.85, Math.min(6.1, fitDist));
      camera.updateProjectionMatrix();
      renderFrame();
    };

    const resizeObserver = new ResizeObserver(syncSize);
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

    // Pointer drag & click interaction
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
        // Ignore if capture is unsupported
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
          // Low-pass filtered angular velocity for smooth momentum coasting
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
        // Clamp runaway flick velocity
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

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);
    canvas.addEventListener("pointerenter", onPointerEnter);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("webglcontextlost", onContextLost);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    createSkillHunterTextures(maxAnisotropy)
      .then((textures) => {
        if (disposed) {
          textures.dispose();
          return;
        }
        disposeTextures = textures.dispose;
        rig = createSkillHunterBookRig(textures);
        scene.add(rig.root);
        syncSize();
        renderFrame();
        setWebglReady(true);
      })
      .catch(() => {
        if (!disposed) {
          setWebglFailed(true);
        }
      });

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
      canvas.removeEventListener("webglcontextlost", onContextLost);
      rig?.dispose();
      disposeTextures?.();
      envTex.dispose();
      renderer.dispose();
    };
}

export function SkillHunterBook({
  view = "front",
  viewNonce = 0,
  onOpen,
  onViewChange,
  ariaLabel = "Skill Hunter 3D book",
  className = "",
}: SkillHunterBookProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webglReady, setWebglReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const onOpenRef = useRef(onOpen);
  const onViewChangeRef = useRef(onViewChange);
  const targetCommandRef = useRef<{
    snapToView: (face: BookViewAngle) => void;
  } | null>(null);

  useEffect(() => {
    onOpenRef.current = onOpen;
    onViewChangeRef.current = onViewChange;
  }, [onOpen, onViewChange]);

  useEffect(() => {
    targetCommandRef.current?.snapToView(view);
  }, [view, viewNonce]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    return mountWebGLBook(container, canvas, view, {
      setWebglReady,
      setWebglFailed,
      setIsDragging,
      onOpenRef,
      onViewChangeRef,
      targetCommandRef,
    });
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
      onClick={() => {
        if (webglFailed) onOpen?.();
      }}
      onKeyDown={handleKeyDown}
      className={`focus-visible:ring-ring relative rounded-sm select-none focus-visible:ring-2 focus-visible:outline-none ${
        isDragging ? "cursor-grabbing" : "cursor-pointer"
      } ${className}`}
    >
      {/* Crisp vector cover fallback shown during hydration or if WebGL is unavailable */}
      <div
        aria-hidden={webglReady && !webglFailed}
        className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-200 ease-out ${
          webglReady && !webglFailed ? "opacity-0" : "opacity-100"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={FRONT_SVG_DATA_URI}
          alt=""
          className="h-[82%] w-auto rounded-[2px]"
          draggable={false}
        />
      </div>

      {!webglFailed && (
        <canvas
          ref={canvasRef}
          className={`block h-full w-full touch-pan-y transition-opacity duration-200 ease-out ${
            webglReady ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
