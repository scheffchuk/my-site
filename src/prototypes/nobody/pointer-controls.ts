import { intersectHeadEllipsoid, type Vec3 } from "./math";
import type { NobodySimulation } from "./simulation";
import type { NobodyKnobs } from "./types";

export interface AttachNobodyControlsOptions {
  canvas: HTMLCanvasElement;
  sim: NobodySimulation;
  getKnobs: () => NobodyKnobs;
  computeWorldRay: (
    clientX: number,
    clientY: number,
  ) => { origin: Vec3; dir: Vec3; ndcX: number; ndcY: number } | null;
  onCursorStateChange: (
    state: "orbit" | "grab-ready" | "grabbing" | "tool",
  ) => void;
}

export function attachNobodyPointerControls({
  canvas,
  sim,
  getKnobs,
  computeWorldRay,
  onCursorStateChange,
}: AttachNobodyControlsOptions): () => void {
  const activePointers = new Map<number, { x: number; y: number }>();
  let mode: "none" | "orbit" | "grab" | "tool" = "none";
  let lastX = 0;
  let lastY = 0;
  let pinchDist = 0;
  let grabStartPoint: Vec3 = [0, 0, 0];
  let grabDepth = 1.2;

  const rayPointAtDepth = (
    clientX: number,
    clientY: number,
    depth: number,
  ): Vec3 | null => {
    const ray = computeWorldRay(clientX, clientY);
    if (!ray) return null;
    return [
      ray.origin[0] + ray.dir[0] * depth,
      ray.origin[1] + ray.dir[1] * depth,
      ray.origin[2] + ray.dir[2] * depth,
    ];
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      void 0;
    }
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      sim.endFaceGrab();
      sim.setToolActive(false);
      mode = "orbit";
      onCursorStateChange("orbit");
      return;
    }

    lastX = e.clientX;
    lastY = e.clientY;
    const knobs = getKnobs();
    const ray = computeWorldRay(e.clientX, e.clientY);
    if (ray) {
      const lookDepth = Math.max(0.4, sim.distance - 0.12);
      sim.setPointerLookTarget(
        [
          ray.origin[0] + ray.dir[0] * lookDepth,
          ray.origin[1] + ray.dir[1] * lookDepth,
          ray.origin[2] + ray.dir[2] * lookDepth,
        ],
        ray.ndcX,
        ray.ndcY,
      );
    }

    if (e.button === 2 || e.button === 1) {
      mode = "orbit";
      onCursorStateChange("orbit");
      return;
    }

    if (knobs.tool !== "hand") {
      mode = "tool";
      sim.setToolActive(true);
      if (knobs.tool === "water") {
        const hit = ray ? intersectHeadEllipsoid(ray.origin, ray.dir) : null;
        sim.triggerSplashBurst(hit?.point);
      }
      onCursorStateChange("tool");
      return;
    }

    const hit = ray ? intersectHeadEllipsoid(ray.origin, ray.dir) : null;
    if (hit && hit.isFace) {
      mode = "grab";
      grabStartPoint = hit.point;
      grabDepth = hit.distance;
      sim.beginFaceGrab(hit.point);
      onCursorStateChange("grabbing");
    } else {
      mode = "orbit";
      onCursorStateChange("orbit");
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const ray = computeWorldRay(e.clientX, e.clientY);
    if (ray) {
      const lookDepth = Math.max(0.4, sim.distance - 0.12);
      sim.setPointerLookTarget(
        [
          ray.origin[0] + ray.dir[0] * lookDepth,
          ray.origin[1] + ray.dir[1] * lookDepth,
          ray.origin[2] + ray.dir[2] * lookDepth,
        ],
        ray.ndcX,
        ray.ndcY,
      );
    }

    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const nextDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchDist > 1 && nextDist > 1) {
        sim.zoomBy(pinchDist / nextDist);
      }
      pinchDist = nextDist;
      return;
    }

    if (mode === "orbit") {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      sim.orbitBy(-dx * 0.0055, dy * 0.0045);
      return;
    }

    if (mode === "grab") {
      const nextPt = rayPointAtDepth(e.clientX, e.clientY, grabDepth);
      if (nextPt) {
        sim.updateFaceGrab(
          [
            nextPt[0] - grabStartPoint[0],
            nextPt[1] - grabStartPoint[1],
            nextPt[2] - grabStartPoint[2],
          ],
          getKnobs().softTissueStiffness,
        );
      }
      return;
    }

    if (mode === "none") {
      const knobs = getKnobs();
      if (knobs.tool !== "hand") {
        onCursorStateChange("tool");
      } else {
        const hit = ray ? intersectHeadEllipsoid(ray.origin, ray.dir) : null;
        onCursorStateChange(hit && hit.isFace ? "grab-ready" : "orbit");
      }
    }
  };

  const releasePointer = (e: PointerEvent) => {
    activePointers.delete(e.pointerId);
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    if (activePointers.size === 1) {
      const remaining = activePointers.values().next().value;
      if (remaining) {
        lastX = remaining.x;
        lastY = remaining.y;
      }
      pinchDist = 0;
    }
    if (activePointers.size === 0) {
      if (mode === "grab") {
        sim.endFaceGrab();
      }
      if (mode === "tool") {
        sim.setToolActive(false);
      }
      mode = "none";
      pinchDist = 0;
      const knobs = getKnobs();
      onCursorStateChange(knobs.tool === "hand" ? "orbit" : "tool");
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0012);
    sim.zoomBy(factor);
  };

  const onDoubleClick = () => {
    sim.resetCamera();
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  const onPointerLeave = () => {
    if (mode === "none") {
      sim.setPointerLookTarget(null, 0, 0);
    }
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dblclick", onDoubleClick);
  canvas.addEventListener("contextmenu", onContextMenu);

  return () => {
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", releasePointer);
    canvas.removeEventListener("pointercancel", releasePointer);
    canvas.removeEventListener("pointerleave", onPointerLeave);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("dblclick", onDoubleClick);
    canvas.removeEventListener("contextmenu", onContextMenu);
  };
}
