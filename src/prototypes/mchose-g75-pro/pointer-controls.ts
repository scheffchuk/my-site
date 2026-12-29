import type { KeyboardSimulation } from "./simulation";

const DRAG_THRESHOLD_PX = 6;

type LocalRayFn = (
  clientX: number,
  clientY: number,
) => [number, number, number, number, number, number] | null;

export interface PointerControlsOptions {
  canvas: HTMLCanvasElement;
  sim: KeyboardSimulation;
  computeLocalRay: LocalRayFn;
  getCurrentView: () => "hero" | "top" | "low" | "anatomy";
  getReducedMotion: () => boolean;
  onHoverKeyChange: (hovered: boolean) => void;
  onDraggingChange: (dragging: boolean) => void;
  onLayerPick: (layerId: number) => void;
}

export function attachKeyboardPointerControls({
  canvas,
  sim,
  computeLocalRay,
  getCurrentView,
  getReducedMotion,
  onHoverKeyChange,
  onDraggingChange,
  onLayerPick,
}: PointerControlsOptions): () => void {
  const activePointers = new Map<number, { x: number; y: number }>();
  let primaryPointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastMoveTime = 0;
  let movedBeyondClick = false;
  let pressedKeyCode: string | null = null;
  let pinchDistance = 0;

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

  const getPinchSpan = (): number => {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}

    if (activePointers.size === 2) {
      if (pressedKeyCode) {
        sim.releaseKey(pressedKeyCode, performance.now(), false);
        pressedKeyCode = null;
      }
      movedBeyondClick = true;
      pinchDistance = getPinchSpan();
      sim.velYaw = 0;
      sim.velPitch = 0;
      sim.camMode = "drag";
      onDraggingChange(true);
      return;
    }

    if (activePointers.size > 2 || primaryPointerId !== null) return;

    primaryPointerId = e.pointerId;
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
  };

  const onPointerMove = (e: PointerEvent) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointers.size === 2) {
      const nextSpan = getPinchSpan();
      if (pinchDistance > 8 && nextSpan > 8) {
        const scale = pinchDistance / nextSpan;
        sim.goalDistance = Math.max(
          3.1,
          Math.min(8.8, sim.goalDistance * scale),
        );
      }
      pinchDistance = nextSpan;
      return;
    }

    if (primaryPointerId === e.pointerId) {
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (!movedBeyondClick && dist >= DRAG_THRESHOLD_PX) {
        movedBeyondClick = true;
        if (pressedKeyCode) {
          sim.releaseKey(pressedKeyCode, performance.now(), false);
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
    if (!activePointers.delete(e.pointerId)) return;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (activePointers.size === 1) {
      pinchDistance = 0;
      const [remainingId, remainingPt] = activePointers.entries().next().value!;
      primaryPointerId = remainingId;
      lastX = remainingPt.x;
      lastY = remainingPt.y;
      lastMoveTime = performance.now();
      sim.velYaw = 0;
      sim.velPitch = 0;
      sim.camMode = "drag";
      onDraggingChange(true);
      return;
    }

    if (activePointers.size < 2) {
      pinchDistance = 0;
    }

    if (primaryPointerId !== e.pointerId) {
      if (activePointers.size === 0 && movedBeyondClick) {
        onDraggingChange(false);
        sim.camMode = "coast";
      }
      return;
    }

    primaryPointerId = null;

    if (pressedKeyCode) {
      sim.releaseKey(pressedKeyCode, performance.now(), !cancelled);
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
    sim.goalDistance = Math.max(3.1, Math.min(8.8, sim.goalDistance * factor));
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
    sim.applyViewPreset(getCurrentView(), getReducedMotion());
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dblclick", onDoubleClick);

  return () => {
    activePointers.clear();
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("pointerleave", onPointerLeave);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("dblclick", onDoubleClick);
  };
}
