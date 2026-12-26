import * as THREE from "three";
import { DEVICE_DIMS, FINISH_PALETTES, UNIT_SCALE, VIEW_PRESETS } from "./data";
import {
  getFrostAlarmMeshes,
  SWITCH_LOCAL_BOUNDS,
  type RawMeshData,
} from "./geometry";
import {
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
  FrostAlarmViewId,
  LcdDisplayState,
} from "./types";

const THUMB_TRAVEL_WORLD = DEVICE_DIMS.thumbPx.travel * UNIT_SCALE;
const DRAG_CLICK_THRESHOLD_PX = 6;

function rawToThreeGeometry(raw: RawMeshData): THREE.BufferGeometry {
  const count = raw.vertices.length / 12;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    const base = i * 12;
    positions[i * 3] = raw.vertices[base]!;
    positions[i * 3 + 1] = raw.vertices[base + 1]!;
    positions[i * 3 + 2] = raw.vertices[base + 2]!;
    normals[i * 3] = raw.vertices[base + 3]!;
    normals[i * 3 + 1] = raw.vertices[base + 4]!;
    normals[i * 3 + 2] = raw.vertices[base + 5]!;
    uvs[i * 2] = raw.vertices[base + 6]!;
    uvs[i * 2 + 1] = 1 - raw.vertices[base + 7]!;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(raw.indices.slice(), 1));
  return geo;
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export interface WebGLController {
  setDisplay: (next: LcdDisplayState) => void;
  setKnobs: (next: FrostAlarmKnobs) => void;
  setAppearance: (nextIsDark: boolean) => void;
  setView: (view: FrostAlarmViewId) => void;
  dispose: () => void;
}

interface MountWebGLOptions {
  container: HTMLDivElement;
  canvas: HTMLCanvasElement;
  initialDisplay: LcdDisplayState;
  initialKnobs: FrostAlarmKnobs;
  initialIsDark: boolean;
  fontFamily?: string;
  onToggleSwitch: () => void;
  onSwitchHoverChange?: (hovered: boolean) => void;
  onDraggingChange?: (dragging: boolean) => void;
  onUnavailable: () => void;
}

export function mountFrostAlarmWebGL({
  container,
  canvas,
  initialDisplay,
  initialKnobs,
  initialIsDark,
  fontFamily,
  onToggleSwitch,
  onSwitchHoverChange,
  onDraggingChange,
  onUnavailable,
}: MountWebGLOptions): WebGLController | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch {
    onUnavailable();
    return null;
  }

  let currentDisplay = { ...initialDisplay };
  let currentKnobs = { ...initialKnobs };
  let currentIsDark = initialIsDark;

  const handleContextLost = (e: Event) => {
    e.preventDefault();
    onUnavailable();
  };
  canvas.addEventListener("webglcontextlost", handleContextLost);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = currentKnobs.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);

  const keyLight = new THREE.DirectionalLight(0xfff6e6, 2.2);
  keyLight.position.set(-2.4, 3.6, 4.8);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xd2e1fa, 0.95);
  fillLight.position.set(4.2, 1.4, 3.2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xfff2e4, 1.4);
  rimLight.position.set(2.4, 3.4, -4.0);
  scene.add(rimLight);

  const hemiLight = new THREE.HemisphereLight(0xf2f0eb, 0x3a362e, 0.85);
  scene.add(hemiLight);

  const raw = getFrostAlarmMeshes();
  const geos = {
    faceplate: rawToThreeGeometry(raw.faceplate),
    chassisSides: rawToThreeGeometry(raw.chassisSides),
    backplate: rawToThreeGeometry(raw.backplate),
    backSpecPlate: rawToThreeGeometry(raw.backSpecPlate),
    backRecessFloor: rawToThreeGeometry(raw.backRecessFloor),
    backBatteryDoor: rawToThreeGeometry(raw.backBatteryDoor),
    backScrews: rawToThreeGeometry(raw.backScrews),
    bezelFrame: rawToThreeGeometry(raw.bezelFrame),
    lcdPlane: rawToThreeGeometry(raw.lcdPlane),
    coverGlass: rawToThreeGeometry(raw.coverGlass),
    switchCollar: rawToThreeGeometry(raw.switchCollar),
    switchWellFloor: rawToThreeGeometry(raw.switchWellFloor),
    switchThumb: rawToThreeGeometry(raw.switchThumb),
  };

  const makeCanvasTex = (c: HTMLCanvasElement, linear = false) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    return t;
  };

  const faceCanvas = renderFaceplateCanvas(
    undefined,
    fontFamily,
    currentKnobs.finish,
  );
  const bezelCanvas = renderBezelCanvas(undefined, fontFamily);
  const backCanvas = renderBackplateCanvas(
    undefined,
    fontFamily,
    currentKnobs.finish,
  );
  const backBumpCanvas = renderBackplateBumpCanvas(undefined, fontFamily);
  const backSpecCanvas = renderBackSpecPlateCanvas(undefined, fontFamily);
  const backSpecBumpCanvas = renderBackSpecBumpCanvas();
  const ventMeshCanvas = renderVentMeshCanvas();
  const screwCanvases = renderScrewHeadCanvases();
  const lcdCanvas = renderLcdCanvas(currentDisplay);
  const wellCanvas = renderSwitchWellCanvas(undefined, currentKnobs.finish);

  const faceTex = makeCanvasTex(faceCanvas);
  const bezelTex = makeCanvasTex(bezelCanvas);
  const backTex = makeCanvasTex(backCanvas);
  const backBumpTex = makeCanvasTex(backBumpCanvas, true);
  const backSpecTex = makeCanvasTex(backSpecCanvas);
  const backSpecBumpTex = makeCanvasTex(backSpecBumpCanvas, true);
  const ventMeshTex = makeCanvasTex(ventMeshCanvas);
  const screwTex = makeCanvasTex(screwCanvases.albedo);
  const screwBumpTex = makeCanvasTex(screwCanvases.bump, true);
  const lcdTex = makeCanvasTex(lcdCanvas);
  const wellTex = makeCanvasTex(wellCanvas);

  let disposed = false;
  document.fonts?.ready.then(() => {
    if (disposed) return;
    renderFaceplateCanvas(faceCanvas, fontFamily, currentKnobs.finish);
    renderBezelCanvas(bezelCanvas, fontFamily);
    renderBackplateCanvas(backCanvas, fontFamily, currentKnobs.finish);
    renderBackplateBumpCanvas(backBumpCanvas, fontFamily);
    renderBackSpecPlateCanvas(backSpecCanvas, fontFamily);
    faceTex.needsUpdate = true;
    bezelTex.needsUpdate = true;
    backTex.needsUpdate = true;
    backBumpTex.needsUpdate = true;
    backSpecTex.needsUpdate = true;
    renderer.render(scene, camera);
  });

  const mats = {
    face: new THREE.MeshPhysicalMaterial({
      map: faceTex,
      roughness: currentKnobs.roughness,
      metalness: 0.0,
      clearcoat: 0.14,
    }),
    sides: new THREE.MeshPhysicalMaterial({
      color: FINISH_PALETTES[currentKnobs.finish].sideHex,
      roughness: Math.min(0.95, currentKnobs.roughness + 0.02),
      metalness: 0.0,
      clearcoat: 0.12,
    }),
    back: new THREE.MeshPhysicalMaterial({
      map: backTex,
      bumpMap: backBumpTex,
      bumpScale: 0.004,
      roughness: Math.min(0.95, currentKnobs.roughness + 0.04),
      metalness: 0.0,
      clearcoat: 0.1,
    }),
    backSpec: new THREE.MeshPhysicalMaterial({
      map: backSpecTex,
      bumpMap: backSpecBumpTex,
      bumpScale: 0.003,
      roughness: 0.3,
      metalness: 0.24,
      clearcoat: 0.28,
    }),
    backRecess: new THREE.MeshStandardMaterial({
      map: ventMeshTex,
      roughness: 0.88,
      metalness: 0.0,
    }),
    screws: new THREE.MeshPhysicalMaterial({
      map: screwTex,
      bumpMap: screwBumpTex,
      bumpScale: 0.006,
      roughness: 0.26,
      metalness: 0.86,
      clearcoat: 0.18,
    }),
    bezel: new THREE.MeshPhysicalMaterial({
      map: bezelTex,
      roughness: 0.22,
      metalness: 0.04,
      clearcoat: 0.45,
    }),
    lcd: new THREE.MeshStandardMaterial({
      map: lcdTex,
      roughness: 0.54,
      metalness: 0.06,
    }),
    collar: new THREE.MeshStandardMaterial({
      color: 0x0a0a0b,
      roughness: 0.68,
    }),
    well: new THREE.MeshStandardMaterial({
      map: wellTex,
      roughness: 0.48,
    }),
    thumb: new THREE.MeshPhysicalMaterial({
      color: 0x343639,
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.24,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      depthWrite: false,
    }),
  };

  const deviceGroup = new THREE.Group();
  deviceGroup.rotation.order = "YXZ";
  deviceGroup.position.set(0, 0.05, 0);
  scene.add(deviceGroup);

  deviceGroup.add(new THREE.Mesh(geos.faceplate, mats.face));
  deviceGroup.add(new THREE.Mesh(geos.chassisSides, mats.sides));
  deviceGroup.add(new THREE.Mesh(geos.backplate, mats.back));
  deviceGroup.add(new THREE.Mesh(geos.backBatteryDoor, mats.back));
  deviceGroup.add(new THREE.Mesh(geos.backSpecPlate, mats.backSpec));
  deviceGroup.add(new THREE.Mesh(geos.backRecessFloor, mats.backRecess));
  deviceGroup.add(new THREE.Mesh(geos.backScrews, mats.screws));
  deviceGroup.add(new THREE.Mesh(geos.bezelFrame, mats.bezel));
  deviceGroup.add(new THREE.Mesh(geos.lcdPlane, mats.lcd));
  deviceGroup.add(new THREE.Mesh(geos.switchCollar, mats.collar));
  deviceGroup.add(new THREE.Mesh(geos.switchWellFloor, mats.well));
  deviceGroup.add(new THREE.Mesh(geos.coverGlass, mats.glass));

  const thumbMesh = new THREE.Mesh(geos.switchThumb, mats.thumb);
  deviceGroup.add(thumbMesh);

  const hitGeo = new THREE.BoxGeometry(
    SWITCH_LOCAL_BOUNDS.maxX - SWITCH_LOCAL_BOUNDS.minX,
    SWITCH_LOCAL_BOUNDS.maxY - SWITCH_LOCAL_BOUNDS.minY,
    SWITCH_LOCAL_BOUNDS.maxZ - SWITCH_LOCAL_BOUNDS.minZ,
  );
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.set(
    (SWITCH_LOCAL_BOUNDS.minX + SWITCH_LOCAL_BOUNDS.maxX) / 2,
    (SWITCH_LOCAL_BOUNDS.minY + SWITCH_LOCAL_BOUNDS.maxY) / 2,
    (SWITCH_LOCAL_BOUNDS.minZ + SWITCH_LOCAL_BOUNDS.maxZ) / 2,
  );
  deviceGroup.add(hitMesh);

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const reducedMotionQuery = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  let reducedMotion = reducedMotionQuery.matches;

  const sim = {
    rotY: VIEW_PRESETS.hero.rotY,
    rotX: VIEW_PRESETS.hero.rotX,
    targetRotY: VIEW_PRESETS.hero.rotY,
    targetRotX: VIEW_PRESETS.hero.rotX,
    velY: 0,
    velX: 0,
    mode: "spring" as "spring" | "drag" | "coast",
    thumbSlide: currentDisplay.armed ? 1 : 0,
    thumbVel: 0,
    pressingSwitch: false,
    hoverSwitch: false,
    lastTime: 0,
  };

  let rafId = 0;
  let isVisible = true;

  const hitTest = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(hitMesh, false).length > 0;
  };

  const renderNow = () => {
    deviceGroup.rotation.y = sim.rotY;
    deviceGroup.rotation.x = sim.rotX;
    thumbMesh.position.set(
      sim.thumbSlide * THUMB_TRAVEL_WORLD,
      0,
      sim.pressingSwitch ? -0.016 : 0,
    );
    mats.thumb.color.setHex(
      sim.hoverSwitch || sim.pressingSwitch ? 0x43464a : 0x343639,
    );
    mats.face.roughness = currentKnobs.roughness;
    mats.sides.roughness = Math.min(0.95, currentKnobs.roughness + 0.02);
    mats.back.roughness = Math.min(0.95, currentKnobs.roughness + 0.04);
    mats.glass.opacity = Math.min(0.32, 0.14 * currentKnobs.glassGlint);
    renderer.toneMappingExposure = currentKnobs.exposure;
    hemiLight.intensity = currentIsDark ? 0.65 : 0.95;
    renderer.render(scene, camera);
  };

  const tick = (now: number) => {
    rafId = 0;
    if (disposed || !isVisible) return;
    const dt =
      sim.lastTime === 0
        ? 1 / 60
        : Math.min(0.05, Math.max(0.001, (now - sim.lastTime) / 1000));
    sim.lastTime = now;
    let active = false;

    if (sim.mode === "spring") {
      const dy = sim.targetRotY - sim.rotY;
      const dx = sim.targetRotX - sim.rotX;
      sim.velY += (dy * 120 - sim.velY * 19) * dt;
      sim.velX += (dx * 120 - sim.velX * 19) * dt;
      sim.rotY += sim.velY * dt;
      sim.rotX += sim.velX * dt;
      if (
        Math.abs(dy) > 0.0005 ||
        Math.abs(dx) > 0.0005 ||
        Math.abs(sim.velY) > 0.0005 ||
        Math.abs(sim.velX) > 0.0005
      ) {
        active = true;
      }
    } else if (sim.mode === "coast") {
      const damping = Math.exp(-5.4 * dt);
      sim.rotY += sim.velY * dt;
      sim.rotX = Math.max(-0.85, Math.min(0.85, sim.rotX + sim.velX * dt));
      sim.velY *= damping;
      sim.velX *= damping;
      if (Math.abs(sim.velY) > 0.006 || Math.abs(sim.velX) > 0.006) {
        active = true;
      }
    } else {
      active = true;
    }

    const targetSlide = currentDisplay.armed ? 1 : 0;
    if (reducedMotion) {
      sim.thumbSlide = targetSlide;
      sim.thumbVel = 0;
    } else {
      let rem = dt;
      while (rem > 0) {
        const h = Math.min(rem, 1 / 240);
        sim.thumbVel +=
          ((targetSlide - sim.thumbSlide) * currentKnobs.springStiffness -
            sim.thumbVel * currentKnobs.springDamping) *
          h;
        sim.thumbSlide = Math.max(
          0,
          Math.min(1, sim.thumbSlide + sim.thumbVel * h),
        );
        rem -= h;
      }
      if (
        Math.abs(targetSlide - sim.thumbSlide) > 0.001 ||
        Math.abs(sim.thumbVel) > 0.002
      ) {
        active = true;
      } else {
        sim.thumbSlide = targetSlide;
        sim.thumbVel = 0;
      }
    }

    renderNow();
    if (active) {
      rafId = requestAnimationFrame(tick);
    } else {
      sim.lastTime = 0;
    }
  };

  const kick = () => {
    if (disposed || !isVisible || rafId !== 0) return;
    sim.lastTime = 0;
    rafId = requestAnimationFrame(tick);
  };

  const syncSize = () => {
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    const dist = Math.max(
      5.1,
      Math.min(12.8, aspect < 0.9 ? 5.95 / aspect : 5.45),
    );
    camera.position.set(0, 0.2, dist);
    camera.lookAt(0, -0.02, 0);
    camera.updateProjectionMatrix();
    renderNow();
  };

  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      isVisible = Boolean(entries[0]?.isIntersecting);
      if (isVisible) {
        renderNow();
        kick();
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(container);

  const onMotionChange = () => {
    reducedMotion = reducedMotionQuery.matches;
    kick();
  };
  reducedMotionQuery.addEventListener("change", onMotionChange);

  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastMove = 0;
  let dragged = false;
  let downOnSwitch = false;

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || pointerId !== null) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
    lastMove = performance.now();
    dragged = false;
    downOnSwitch = hitTest(e.clientX, e.clientY);
    sim.pressingSwitch = downOnSwitch;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    renderNow();
  };

  const onPointerMove = (e: PointerEvent) => {
    if (pointerId === e.pointerId) {
      if (
        !dragged &&
        Math.hypot(e.clientX - startX, e.clientY - startY) >=
          DRAG_CLICK_THRESHOLD_PX
      ) {
        dragged = true;
        sim.pressingSwitch = false;
        sim.mode = "drag";
        onDraggingChange?.(true);
      }
      if (dragged) {
        const now = performance.now();
        const dt = Math.max(0.008, (now - lastMove) / 1000);
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        sim.rotY += dx * 0.0085;
        sim.rotX = Math.max(-0.85, Math.min(0.85, sim.rotX + dy * 0.0068));
        sim.velY = sim.velY * 0.35 + ((dx * 0.0085) / dt) * 0.65;
        sim.velX = sim.velX * 0.35 + ((dy * 0.0068) / dt) * 0.65;
        lastMove = now;
      }
      lastX = e.clientX;
      lastY = e.clientY;
      kick();
    } else {
      const hit = hitTest(e.clientX, e.clientY);
      if (sim.hoverSwitch !== hit) {
        sim.hoverSwitch = hit;
        onSwitchHoverChange?.(hit);
        renderNow();
      }
    }
  };

  const finish = (e: PointerEvent, cancelled: boolean) => {
    if (pointerId !== e.pointerId) return;
    pointerId = null;
    sim.pressingSwitch = false;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    if (dragged) {
      onDraggingChange?.(false);
      sim.mode = "coast";
      kick();
    } else if (!cancelled && downOnSwitch) {
      onToggleSwitch();
      kick();
    } else {
      renderNow();
    }
  };

  const onPointerUp = (e: PointerEvent) => finish(e, false);
  const onPointerCancel = (e: PointerEvent) => finish(e, true);

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);

  syncSize();
  kick();

  return {
    setDisplay: (next) => {
      currentDisplay = { ...next };
      renderLcdCanvas(currentDisplay, lcdCanvas);
      lcdTex.needsUpdate = true;
      renderNow();
      kick();
    },
    setKnobs: (next) => {
      const finishChanged = next.finish !== currentKnobs.finish;
      currentKnobs = { ...next };
      if (finishChanged) {
        const pal = FINISH_PALETTES[currentKnobs.finish];
        renderFaceplateCanvas(faceCanvas, fontFamily, currentKnobs.finish);
        renderBackplateCanvas(backCanvas, fontFamily, currentKnobs.finish);
        renderSwitchWellCanvas(wellCanvas, currentKnobs.finish);
        mats.sides.color.set(pal.sideHex);
        faceTex.needsUpdate = true;
        backTex.needsUpdate = true;
        wellTex.needsUpdate = true;
      }
      renderNow();
    },
    setAppearance: (nextIsDark) => {
      currentIsDark = nextIsDark;
      renderNow();
    },
    setView: (v) => {
      const preset = VIEW_PRESETS[v];
      sim.targetRotY = sim.rotY + shortestAngleDelta(sim.rotY, preset.rotY);
      sim.targetRotX = preset.rotX;
      sim.mode = "spring";
      kick();
    },
    dispose: () => {
      disposed = true;
      if (rafId !== 0) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", onMotionChange);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);

      Object.values(geos).forEach((g) => g.dispose());
      hitGeo.dispose();
      hitMat.dispose();
      Object.values(mats).forEach((m) => m.dispose());
      faceTex.dispose();
      bezelTex.dispose();
      backTex.dispose();
      backBumpTex.dispose();
      backSpecTex.dispose();
      backSpecBumpTex.dispose();
      ventMeshTex.dispose();
      screwTex.dispose();
      screwBumpTex.dispose();
      lcdTex.dispose();
      wellTex.dispose();
      renderer.dispose();
    },
  };
}
