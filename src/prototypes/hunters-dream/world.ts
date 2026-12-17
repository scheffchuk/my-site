import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { applyDreamMaterials } from "./materials";
import { cachedFetch, versionedUrl } from "./cache";
import { base, detailManager, unpack } from "./detail";
import { closeTextureImage, lighting, updateLights } from "./surfaces";
import { effects } from "./effects";
import { atmosphere } from "./atmosphere";
import {
  defaults,
  detectDefaultPreset,
  drawingPixelRatio,
  profiles,
  type ProfilePreset,
  type Settings,
  type Metrics,
} from "./graphics";
import { buildGroundMistMap, loadRadiance } from "./radiance";
import { frameQueue, gpuTimer } from "./gpu-timing";
import { Tour, type Report, type Shot } from "./benchmark";
import { Ground, Walker, trailheads, walkingFov } from "./walking";
import { walkingBody } from "./body";
import { createDreamAudio } from "./audio";
import { createAmbience, gatePosition, doorPosition } from "./ambience";
import {
  createGamepadTracker,
  pickPrimaryGamepad,
  readBrowserGamepads,
  type GamepadSample,
} from "./gamepad";
import { createScore } from "./music";
import { createDoll, dollPosition, type DollState } from "./doll";
const parts = ["horizon", "workshop", "garden", "foliage", "flowers"];
export function controlCode(e: KeyboardEvent) {
  if (e.code) return e.code;
  if (/^[a-z]$/i.test(e.key)) return "Key" + e.key.toUpperCase();
  if (/^[1-4]$/.test(e.key)) return "Digit" + e.key;
  return e.key === "Shift" ? "ShiftLeft" : e.key;
}
function dispose(root: T.Object3D) {
  const maps = new Set<T.Texture>();
  const mats = new Set<T.Material>();
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    obj.geometry.dispose();
    mats.add(obj.material);
  });
  for (const mat of mats) {
    if (mat instanceof T.ShaderMaterial) {
      for (const u of Object.values(mat.uniforms))
        if (u.value instanceof T.Texture) maps.add(u.value);
    } else if (mat instanceof T.MeshStandardMaterial) {
      if (mat.map) maps.add(mat.map);
      if (mat.normalMap) maps.add(mat.normalMap);
      if (mat.roughnessMap) maps.add(mat.roughnessMap);
      if (mat.metalnessMap) maps.add(mat.metalnessMap);
    }
    mat.dispose();
  }
  for (const map of maps) {
    map.dispose();
    closeTextureImage(map.image);
  }
}
export function makeWorld(
  canvas: HTMLCanvasElement,
  progress: (n: number) => void,
  mode: (fly: boolean) => void,
  select: (n: number) => void,
  failed: () => void,
  measure: (stats: Metrics) => void,
  gpuUnavailable: () => void,
  complete: (report: Report | null) => void,
  change: (settings: Settings) => void,
  showDialogue: (state: DollState) => void,
  onGamepad?: (sample: GamepadSample) => boolean | void,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
  });
  const started = performance.now();
  renderer.info.autoReset = false;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const parallelCompile = !!gl.getExtension("KHR_parallel_shader_compile");
  const timer = gpuTimer(gl);
  const queue = frameQueue(gl);
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const adapter: string = gl.getParameter(
    ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER,
  );
  const scene = new T.Scene();
  scene.background = new T.Color(0xb5bdc7);
  const hinges: T.Object3D[] = [];
  const gateCenter = new T.Vector3(...gatePosition);
  const workshopDoor = new T.Vector3(...doorPosition);
  const listenerForward = new T.Vector3();
  const listenerUp = new T.Vector3();
  const viewTarget = new T.Vector3();
  const viewDir = new T.Vector3();
  function freezeStatic(root: T.Object3D) {
    root.updateMatrixWorld(true);
    const dynamic = new Set<T.Object3D>();
    for (const h of hinges) {
      let cur: T.Object3D | null = h;
      while (cur) {
        dynamic.add(cur);
        cur = cur.parent;
      }
    }
    root.traverse((obj) => {
      if (!dynamic.has(obj)) obj.matrixAutoUpdate = false;
    });
  }
  let interiorLoaded = false;
  let interiorPromise: Promise<void> | null = null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let gateProgress = 0;
  const camera = new T.PerspectiveCamera(60, 1, 0.055, 4200);
  camera.rotation.order = "YXZ";
  camera.layers.enable(2);
  let body: ReturnType<typeof walkingBody> | undefined;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const events = new AbortController();
  const { signal } = events;
  const ground = new Ground();
  const walker = new Walker(ground);
  const doll = createDoll(async (file) => {
    const response = await cachedFetch(base + file, signal);
    if (!response.ok) throw new Error(file);
    return response.arrayBuffer();
  }, showDialogue);
  const sound = createDreamAudio(
    () => unpack("footsteps-v2.bin", signal),
    createScore(base, gatePosition, versionedUrl),
    createAmbience(async () => {
      const response = await cachedFetch(base + "ambience-v1.mp3", signal);
      if (!response.ok) throw new Error("Ambience unavailable");
      return response.arrayBuffer();
    }),
    doll,
  );
  walker.onStep = sound.step;
  let bodyMotion = true;
  const light = lighting();
  const detail = detailManager(renderer, light, signal, request);
  const fx = effects(renderer, scene, light, detail.setOffscreenCasters);
  const air = atmosphere(scene, light);
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  let settings = defaults(
    detectDefaultPreset({
      adapter,
      coarsePointer: matchMedia("(pointer: coarse)").matches,
      maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0,
      hdr: renderer.extensions.has("EXT_color_buffer_float"),
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      saveData: nav.connection?.saveData,
    }),
  );
  change(settings);
  let tour: Tour | null = null,
    loadMs = 0,
    elapsed = 0,
    metricsAt = 0,
    frameCount = 0,
    stage = 0,
    sustained = 0,
    adjust = 0;
  let saved: {
    position: T.Vector3;
    rotation: T.Euler;
    up: T.Vector3;
    gate: number;
  } | null = null;
  function configure(update: Settings) {
    if (tour || initializing) return;
    metricsAt = 0;
    settings = update;
    stage = 0;
    adjust = 0;
    sustained = 0;
    change(settings);
    detail.invalidate();
    fx.invalidate(true);
    resize();
  }
  function current() {
    if (!stage || tour || settings.original) return settings;
    const s = { ...settings };
    if (stage >= 1) {
      s.fog = Math.min(s.fog, 0.4);
      s.ao = Math.min(s.ao, 0.35);
    }
    if (stage >= 2) {
      s.temporal = false;
      s.reflection = Math.min(s.reflection, 0.2);
      s.bloom = 0;
      s.ao = 0;
    }
    if (stage >= 3) s.shadows = 0;
    if (stage >= 4) s.foliage = Math.min(10, s.foliage);
    if (stage >= 5) s.scale *= 0.8;
    return s;
  }
  let probe: Awaited<ReturnType<typeof import("./webgpu").makeProbe>> | null =
    null;
  let generation = 0,
    initializing = false,
    probeDraw = { calls: 0, triangles: 0 };
  async function benchmark(gpu = false) {
    if (!ready || tour || initializing || document.hidden) return;
    doll.leave();
    pauseControls();
    const attempt = ++generation;
    const cancelled = () => signal.aborted || generation !== attempt;
    initializing = true;
    await ensureInterior();
    if (cancelled()) return;
    if (!gpu && settings.detail && !settings.original) {
      await detail.warmup(cancelled);
      if (cancelled()) return;
    }
    if (gpu) {
      try {
        const { makeProbe } = await import("./webgpu");
        if (cancelled()) return;
        const test = await makeProbe(canvas);
        if (cancelled()) {
          test.dispose();
          return;
        }
        probe = test;
      } catch (e) {
        if (!cancelled()) {
          initializing = false;
          console.warn("WebGPU unavailable", e);
          complete(null);
          gpuUnavailable();
        }
        return;
      }
    }
    initializing = false;
    saved = {
      position: camera.position.clone(),
      rotation: camera.rotation.clone(),
      up: camera.up.clone(),
      gate: gateProgress,
    };
    pauseControls();
    gateProgress = 0;
    for (const h of hinges) h.rotation.y = 0;
    tour = new Tour();
    // Discard an error from a previous setting before measuring this one.
    if (!probe) gl.getError();
    last = 0;
    metricsAt = 0;
    stage = 0;
    frameCount = 0;
    detail.invalidate();
    fx.invalidate();
    resize();
  }
  function finish(report: Report | null) {
    if (initializing) {
      generation++;
      initializing = false;
      complete(null);
      return;
    }
    if (!tour || !saved) return;
    probe?.dispose();
    probe = null;
    camera.coordinateSystem = T.WebGLCoordinateSystem;
    camera.position.copy(saved.position);
    camera.rotation.copy(saved.rotation);
    camera.up.copy(saved.up);
    gateProgress = saved.gate;
    for (const h of hinges)
      h.rotation.y =
        T.MathUtils.smoothstep(gateProgress, 0, 1) * h.userData.openAngle;
    saved = null;
    tour = null;
    last = 0;
    frameCount = 0;
    metricsAt = 0;
    timer.reset();
    complete(report);
    detail.invalidate();
    fx.invalidate();
    resize();
  }
  const keys = new Set<string>();
  const move = new T.Vector2();
  const stick = new T.Vector2();
  const pad = createGamepadTracker();
  let padConnected = pickPrimaryGamepad(readBrowserGamepads()) !== null;
  let padWatch = 0;
  let padPolledAt = -1;
  let padState: GamepadSample = pad.poll([]);
  let views: Shot[] = [];
  const qaEnabled =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("qa");
  const qaEntry =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("entry");
  let entered = qaEnabled && !qaEntry;
  let flying = false,
    active = 1,
    ready = false;
  let last = 0,
    frame = 0,
    yaw = 0,
    pitch = 0,
    roll = 0;
  let previous = -Infinity,
    interacting = false;

  function sampleGamepad(now: number): GamepadSample {
    if (padPolledAt === now) return padState;
    padPolledAt = now;
    const raw = padConnected ? pad.poll() : pad.poll([]);
    if (!raw.connected) padConnected = false;
    const consumed = Boolean(raw.connected && onGamepad?.(raw));
    if (raw.active && entered && !consumed) sound.unlock();
    if (
      !consumed &&
      raw.connected &&
      ready &&
      entered &&
      !tour &&
      !initializing
    ) {
      if (raw.confirm) interact();
      if (raw.cancel) doll.cancel();
      if (raw.toggleFly) toggle();
      const count = Math.max(views.length, 4);
      if (raw.prevView) setView((active + count - 1) % count);
      if (raw.nextView) setView((active + 1) % count);
      if (raw.resetView) setView(active);
    }
    padState = consumed
      ? {
          ...raw,
          moveX: 0,
          moveY: 0,
          lookX: 0,
          lookY: 0,
          vertical: 0,
          sprint: false,
        }
      : raw;
    return padState;
  }
  function watchPad(now: number) {
    padWatch = 0;
    if (signal.aborted || !padConnected || document.hidden) return;
    if (!frame) {
      const sample = sampleGamepad(now);
      if (sample.active && entered && ready) request();
    }
    if (padConnected && !document.hidden)
      padWatch = requestAnimationFrame(watchPad);
  }
  function startPadWatch() {
    if (padConnected && !padWatch && !document.hidden && !signal.aborted)
      padWatch = requestAnimationFrame(watchPad);
  }

  function setBodyMotion(enabled: boolean) {
    bodyMotion = enabled;
    request();
  }

  function pauseControls() {
    keys.clear();
    stick.set(0, 0);
    pad.reset();
    pointer = null;
    movePointer = null;
    walker.stop();
    sound.resetMovement();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    canvas.removeAttribute("data-moving");
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (tour) {
      renderer.setDrawingBufferSize(1920, 1080, 1);
      request();
      return;
    }
    camera.aspect = w / h;
    const lens = views[active]?.lens ?? 20;
    // Blender uses a 36 mm sensor. Widen the vertical framing on portrait screens.
    camera.fov = flying
      ? T.MathUtils.radToDeg(
          2 * Math.atan(18 / lens / Math.max(0.62, camera.aspect)),
        )
      : walkingFov(camera.aspect);
    camera.updateProjectionMatrix();
    const s = current();
    const taau =
      !s.original &&
      s.pass === "beauty" &&
      fx.canUpscale &&
      s.temporal &&
      s.animate &&
      !reducedMotion.matches;
    renderer.setDrawingBufferSize(
      w,
      h,
      drawingPixelRatio(s, w, h, devicePixelRatio, interacting, taau),
    );
    request();
  }
  function setView(n: number) {
    if (!views.length || tour || initializing) return;
    doll.leave();
    fx.resetHistory();
    sound.resetMovement();
    active = (n + 4) % 4;
    if (active === 0) void ensureInterior();
    const start = trailheads[active];
    flying = !start || !walker.place(start.x, start.z, start.yaw, start.pitch);
    if (flying) {
      const shot = views[active];
      camera.position.fromArray(shot.pos);
      camera.up.fromArray(shot.up);
      camera.lookAt(
        viewTarget.copy(camera.position).add(viewDir.fromArray(shot.dir)),
      );
      yaw = camera.rotation.y;
      pitch = camera.rotation.x;
      roll = camera.rotation.z;
    } else {
      camera.up.set(0, 1, 0);
      yaw = start.yaw;
      pitch = start.pitch;
      roll = 0;
      walker.update(camera, 0, move.set(0, 0), yaw, pitch, false, false, false);
    }
    mode(flying);
    select(active);
    resize();
  }

  function toggle() {
    if (!ready || tour || initializing) return;
    doll.leave();
    const p = camera.position;
    if (flying) {
      if (!walker.place(p.x, p.z, yaw, pitch)) {
        setView(1);
        return;
      }
      camera.up.set(0, 1, 0);
    } else {
      walker.stop();
    }
    roll = 0;
    sound.resetMovement();
    flying = !flying;
    fx.resetHistory();
    mode(flying);
    resize();
  }
  function request() {
    if (!frame && ready && !signal.aborted && !document.hidden)
      frame = requestAnimationFrame(draw);
  }
  const axis = (plus: string, minus: string) =>
    Number(keys.has(plus)) - Number(keys.has(minus));
  function draw(now: number) {
    frame = 0;
    // Let the next draw account for the entire interval, including missed
    // refreshes, both during a benchmark and while exploring normally.
    if (!probe && queue.full()) {
      request();
      return;
    }
    const dt = last
      ? Math.min(0.12, Math.max(0.001, (now - last) / 1000))
      : 1 / 60;
    last = now;
    elapsed += dt;
    const s = probe
      ? {
          ...defaults(),
          detail: false,
          animate: false,
          temporal: false,
          adaptive: false,
          bloom: 0,
        }
      : current();
    const animated = !s.original && s.animate && !reducedMotion.matches;
    const motion = bodyMotion && !reducedMotion.matches;
    let low = false;
    if (tour) {
      const previousShot = tour.section;
      if (
        tour.update(
          now,
          camera,
          views,
          (x, z) => ground.height(x, z),
          probe ? probeDraw : renderer.info.render,
        )
      ) {
        finish(
          timer.attach(
            tour.report(
              probe?.label ?? adapter,
              probe ? "WebGPU TSL preview" : "WebGL2",
              s,
              gl.drawingBufferWidth,
              gl.drawingBufferHeight,
              loadMs,
              probe || s.original || !s.detail ? 0 : detail.stats().detail,
              probe || s.original
                ? undefined
                : { ...detail.resources(s.detail), ...fx.features },
              probe ? undefined : gl.getError(),
            ),
          ),
        );
        return;
      }
      if (tour.section !== previousShot) fx.resetHistory();
    } else {
      const gp = sampleGamepad(now);
      move
        .set(axis("KeyD", "KeyA") + gp.moveX, axis("KeyS", "KeyW") + gp.moveY)
        .add(stick)
        .clampLength(0, 1);
      const turning = axis("ArrowLeft", "ArrowRight") - gp.lookX * 1.55;
      const looking = axis("ArrowUp", "ArrowDown") - gp.lookY * 1.3;
      const vertical = axis("KeyE", "KeyQ") + gp.vertical;
      const moving =
        move.lengthSq() > 0 ||
        Math.abs(turning) > 0.001 ||
        Math.abs(looking) > 0.001 ||
        pointer !== null ||
        movePointer !== null ||
        (flying && Math.abs(vertical) > 0.001) ||
        (!flying && walker.speed > 0.001);
      if (moving) previous = now;
      low = now - previous < 650;
      if (interacting !== low) {
        interacting = low;
        if (settings.original) resize();
      }
      canvas.toggleAttribute("data-moving", move.lengthSq() > 0);
      yaw += dt * turning * 1.5;
      pitch = T.MathUtils.clamp(pitch + dt * looking * 1.4, -1.52, 1.52);
      const sprint =
        keys.has("ShiftLeft") ||
        keys.has("ShiftRight") ||
        stick.lengthSq() > 1.05 ||
        gp.sprint;
      if (flying) {
        if (moving) roll *= Math.exp(-dt * 10);
        camera.rotation.set(pitch, yaw, roll);
        const distance = dt * (sprint ? 6 : 2.65);
        camera.translateX(move.x * distance);
        camera.translateZ(move.y * distance);
        camera.position.y += distance * vertical;
      } else {
        const walking = walker.speed > 0;
        walker.update(camera, dt, move, yaw, pitch, sprint, motion, animated);
        if (walking && walker.speed === 0 && move.lengthSq() === 0)
          sound.settle();
      }
    }
    // Start early enough to clear the path at running speed, from either side.
    // Once opened, the gate stays in the pose baked into the walking grid.
    if (
      gateProgress < 1 &&
      (gateProgress > 0 || camera.position.distanceTo(gateCenter) < 7)
    ) {
      if (gateProgress === 0 && !tour) sound.gate();
      gateProgress = reducedMotion.matches ? 1 : Math.min(1, gateProgress + dt);
      const swing = T.MathUtils.smoothstep(gateProgress, 0, 1);
      if (gateProgress === 1) fx.invalidate();
      for (const hinge of hinges)
        hinge.rotation.y = swing * hinge.userData.openAngle;
    }
    const camPos = camera.position;
    if (
      ready &&
      !interiorLoaded &&
      !interiorPromise &&
      camPos.distanceTo(workshopDoor) < 18
    ) {
      void ensureInterior();
    }
    const insideRoom =
      Math.abs(camPos.x - 1.3) < 4.45 &&
      camPos.z < -8.7 &&
      camPos.z > -28 &&
      camPos.y > 43 &&
      camPos.y < 51;
    camera.getWorldDirection(listenerForward);
    listenerUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    sound.update(insideRoom, ready && entered && !tour && !document.hidden, {
      x: camPos.x,
      y: camPos.y,
      z: camPos.z,
      fx: listenerForward.x,
      fy: listenerForward.y,
      fz: listenerForward.z,
      ux: listenerUp.x,
      uy: listenerUp.y,
      uz: listenerUp.z,
    });
    if (
      ready &&
      entered &&
      !tour &&
      !initializing &&
      !flying &&
      !document.hidden
    )
      doll.update(camera);
    if (body) {
      if (tour || flying || s.original || s.pass !== "beauty")
        body.root.visible = false;
      else body.pose(walker, camera);
    }
    updateLights(light, s, elapsed, animated);
    detail.update(camera, s, now, !!tour || initializing);
    air.update(s);
    if (probe) {
      air.update({ ...s, original: true });
      try {
        probeDraw = probe.draw(scene, camera);
      } catch (e) {
        console.warn("WebGPU tour stopped", e);
        finish(null);
        gpuUnavailable();
        return;
      }
    } else {
      if (tour) timer.start(tour.sampling ? tour.section : "");
      fx.draw(camera, s, dt, !tour && !flying ? walker : null, motion);
      timer.end();
      queue.submit();
    }
    if (!metricsAt) {
      metricsAt = now;
      frameCount = 0;
      if (!animated && !tour)
        measure({
          ...detail.stats(),
          fps: 0,
          ms: 0,
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          width: gl.drawingBufferWidth,
          height: gl.drawingBufferHeight,
          adapter,
          stage,
          section: "",
        });
    } else frameCount++;
    if (now - metricsAt >= 600) {
      const ms = (now - metricsAt) / Math.max(1, frameCount),
        stats = detail.stats();
      measure({
        ...stats,
        fps: 1000 / ms,
        ms,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        adapter,
        stage,
        section: tour?.section ?? "",
      });
      if (
        !tour &&
        !initializing &&
        !s.original &&
        s.adaptive &&
        !stats.loading &&
        now - adjust > 1600
      ) {
        sustained =
          ms > 19
            ? Math.max(sustained, 0) + 1
            : ms < 17.1
              ? Math.min(sustained, 0) - 1
              : 0;
        if ((sustained >= 3 && stage < 5) || (sustained <= -12 && stage > 0)) {
          stage += sustained > 0 ? 1 : -1;
          sustained = 0;
          adjust = now;
          resize();
        }
      }
      metricsAt = now;
      frameCount = 0;
    }
    if (tour || animated || low || (gateProgress > 0 && gateProgress < 1))
      request();
    else {
      last = 0;
      metricsAt = 0;
    }
  }
  let pointer: number | null = null,
    movePointer: number | null = null,
    moveOriginX = 0,
    moveOriginY = 0,
    x = 0,
    y = 0,
    drag = 0;
  function updateTouchMove(clientX: number, clientY: number) {
    let dx = clientX - moveOriginX,
      dy = clientY - moveOriginY;
    let distance = Math.hypot(dx, dy);
    const maxRadius = 84;
    if (distance > maxRadius) {
      const pull = (distance - maxRadius) / distance;
      moveOriginX += dx * pull;
      moveOriginY += dy * pull;
      dx = clientX - moveOriginX;
      dy = clientY - moveOriginY;
      distance = maxRadius;
    }
    const speed =
      distance > 68 ? 1.1 : Math.min(1, Math.max(0, (distance - 6) / 38));
    if (speed > 0) stick.set(dx, dy).setLength(speed);
    else stick.set(0, 0);
    request();
  }
  function releasePointer(id: number) {
    if (movePointer === id) {
      movePointer = null;
      stick.set(0, 0);
      request();
    }
    if (pointer === id) {
      pointer = null;
      request();
    }
  }
  function look(dx: number, dy: number, scale: number) {
    yaw -= dx * scale;
    pitch = T.MathUtils.clamp(pitch - dy * scale, -1.52, 1.52);
    previous = performance.now();
    request();
  }
  // A phone user can start walking on the stick without touching the canvas.
  // Some mobile browsers first grant audio playback on touch release.
  const stageElement = canvas.parentElement ?? canvas;
  function interact() {
    if (
      !ready ||
      tour ||
      initializing ||
      flying ||
      document.hidden ||
      stageElement.querySelector("aside")
    )
      return;
    sound.unlock();
    doll.interact();
    request();
  }
  function unlockOnGesture(event: Event) {
    if (!ready || tour || initializing) return;
    if (
      event.target instanceof Element &&
      event.target.closest("a,button,aside")
    )
      return;
    sound.unlock();
  }
  stageElement.addEventListener("pointerdown", unlockOnGesture, { signal });
  stageElement.addEventListener("touchend", unlockOnGesture, { signal });
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (document.pointerLockElement === canvas && e.button === 0) {
        interact();
        return;
      }
      if (
        !ready ||
        !entered ||
        tour ||
        initializing ||
        e.button !== 0 ||
        document.pointerLockElement
      )
        return;
      if (e.pointerType === "touch") {
        const rect = canvas.getBoundingClientRect();
        const inLeftZone = e.clientX - rect.left < rect.width * 0.48;
        if (movePointer === null && (inLeftZone || pointer !== null)) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {}
          movePointer = e.pointerId;
          moveOriginX = e.clientX;
          moveOriginY = e.clientY;
          stick.set(0, 0);
          request();
          return;
        }
        if (pointer !== null) return;
      } else if (pointer !== null) {
        return;
      }
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
      pointer = e.pointerId;
      x = e.clientX;
      y = e.clientY;
      drag = 0;
      request();
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (movePointer === e.pointerId) {
        updateTouchMove(e.clientX, e.clientY);
        return;
      }
      if (pointer !== e.pointerId) return;
      const dx = e.clientX - x,
        dy = e.clientY - y;
      drag += Math.hypot(dx, dy);
      look(
        dx,
        dy,
        e.pointerType === "touch"
          ? 1.95 / Math.min(canvas.clientWidth, canvas.clientHeight)
          : 2.14 / canvas.clientHeight,
      );
      x = e.clientX;
      y = e.clientY;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerup",
    async (e) => {
      if (movePointer === e.pointerId) {
        releasePointer(e.pointerId);
        return;
      }
      if (pointer !== e.pointerId) return;
      pointer = null;
      if (e.pointerType !== "mouse" || drag > 5 || !canvas.requestPointerLock)
        return;
      try {
        await canvas.requestPointerLock();
      } catch {
        // Some embedded browsers and an immediate re-lock after Escape allow drag only.
      }
    },
    { signal },
  );
  canvas.addEventListener("pointercancel", (e) => releasePointer(e.pointerId), {
    signal,
  });
  canvas.addEventListener(
    "lostpointercapture",
    (e) => releasePointer(e.pointerId),
    { signal },
  );
  document.addEventListener(
    "pointerlockchange",
    () => {
      const locked = document.pointerLockElement === canvas;
      if (!locked && canvas.hasAttribute("data-locked")) {
        pauseControls();
        doll.cancel();
      }
      canvas.toggleAttribute("data-locked", locked);
      request();
    },
    { signal },
  );
  document.addEventListener(
    "mousemove",
    (e) => {
      if (document.pointerLockElement === canvas && !tour && !initializing)
        look(e.movementX, e.movementY, 0.0022);
    },
    { signal },
  );
  window.addEventListener(
    "keydown",
    (e) => {
      const code = controlCode(e);
      if (e.ctrlKey || e.altKey || e.metaKey || !ready || !entered) return;
      if (tour || initializing) {
        if (code === "Escape") finish(null);
        return;
      }
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("aside, dialog, [role=dialog]")
      )
        return;
      if (!e.repeat) {
        if (code === "KeyX" || (code === "KeyE" && !flying)) {
          interact();
          return;
        }
        if (code === "Escape") doll.cancel();
        sound.unlock();
        if (code === "KeyV")
          configure({ ...settings, original: !settings.original });
        if (/^Digit[1-4]$/.test(code)) setView(Number(code.slice(-1)) - 1);
        if (code === "KeyR") setView(active);
        if (code === "KeyF") toggle();
      }
      if (/^(Arrow|Key[WASDEQ]|Shift)/.test(code)) {
        e.preventDefault();
        keys.add(code);
        request();
      }
    },
    { signal },
  );
  window.addEventListener("keyup", (e) => keys.delete(controlCode(e)), {
    signal,
  });
  window.addEventListener("blur", pauseControls, { signal });
  window.addEventListener(
    "gamepadconnected",
    () => {
      padConnected = true;
      startPadWatch();
    },
    { signal },
  );
  window.addEventListener(
    "gamepaddisconnected",
    () => {
      padConnected = pickPrimaryGamepad(readBrowserGamepads()) !== null;
      if (!padConnected) {
        pad.reset();
        padState = pad.poll([]);
        onGamepad?.(padState);
        cancelAnimationFrame(padWatch);
        padWatch = 0;
      }
    },
    { signal },
  );
  startPadWatch();
  document.addEventListener(
    "visibilitychange",
    () => {
      last = metricsAt = 0;
      if (document.hidden) {
        cancelAnimationFrame(padWatch);
        padWatch = 0;
        pauseControls();
        doll.leave();
        sound.update(false, false);
        finish(null);
      } else {
        startPadWatch();
        request();
      }
    },
    { signal },
  );
  reducedMotion.addEventListener("change", resize, { signal });
  const fail = () => {
    if (!signal.aborted) {
      destroy();
      failed();
    }
  };
  canvas.addEventListener("webglcontextlost", fail, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  async function loadBody() {
    const response = await cachedFetch(base + "bodycam/boot.glb", signal);
    if (!response.ok) return;
    const model = await loader.parseAsync(await response.arrayBuffer(), base);
    const boot = model.scene.children[0];
    if (
      !(boot instanceof T.Mesh) ||
      !(boot.material instanceof T.MeshStandardMaterial)
    ) {
      dispose(model.scene);
      return;
    }
    const outfit = walkingBody(boot, light);
    if (signal.aborted) return outfit.dispose();
    try {
      fx.warmBody(outfit.root);
    } catch (error) {
      outfit.dispose();
      throw error;
    }
    body = outfit;
    detail.trackTextures(outfit.maps);
    scene.add(outfit.root);
    request();
  }
  function ensureInterior() {
    if (interiorLoaded) return Promise.resolve();
    if (interiorPromise) return interiorPromise;
    detail.setStreamingPaused(true);
    interiorPromise = (async () => {
      try {
        const r = await cachedFetch(base + "workshop-interior.glb", signal);
        if (!r.ok) {
          interiorLoaded = true;
          return;
        }
        const buffer = await r.arrayBuffer();
        if (signal.aborted) return;
        const gltf = await loader.parseAsync(buffer, base);
        if (signal.aborted) {
          dispose(gltf.scene);
          return;
        }
        applyDreamMaterials(gltf.scene);
        scene.add(gltf.scene);
        detail.add(gltf.scene);
        freezeStatic(gltf.scene);
        if (parallelCompile) {
          await fx.compileSurfaces(gltf.scene, camera).catch(() => {});
          if (signal.aborted) return;
        }
        interiorLoaded = true;
        detail.invalidate();
        fx.invalidate(true);
        metricsAt = 0;
        request();
      } catch (error) {
        if (!signal.aborted) {
          console.warn("Workshop interior load failed", error);
        }
        interiorPromise = null;
      } finally {
        detail.setStreamingPaused(false);
      }
    })();
    return interiorPromise;
  }
  async function load() {
    // Track core asset downloads (0 -> 3.0), parse/attach (3.0 -> 5.4), and
    // shader compilation (5.4 -> 6.0) on a single monotonic 0..6 scale so the
    // entry bar progresses smoothly all the way to 100% before revealing YES/NO.
    const coreBytes: Record<string, number> = {
      "ground.bin": 938_554,
      "radiance.bin": 3_195_344,
      "grain.bin": 977_609,
      horizon: 2_483_652,
      workshop: 13_974_964,
      garden: 15_354_260,
    };
    const parseWeights: Record<string, number> = {
      horizon: 0.5,
      workshop: 0.8,
      garden: 0.8,
    };
    const loadedBytes: Record<string, number> = {};
    const totalBytes: Record<string, number> = { ...coreBytes };
    let parseScore = 0;
    let lastReported = 0;
    const emitProgress = (force = false) => {
      if (signal.aborted || ready) return;
      let got = 0;
      let total = 0;
      for (const key of Object.keys(coreBytes)) {
        const expected = totalBytes[key];
        got += Math.min(expected, loadedBytes[key] ?? 0);
        total += expected;
      }
      const dlScore = total > 0 ? (got / total) * 3.0 : 0;
      const next = Math.min(5.95, Math.max(lastReported, dlScore + parseScore));
      if (force || next - lastReported >= 0.04) {
        lastReported = next;
        progress(next);
      }
    };
    async function readWithProgress(
      response: Response,
      key: string,
    ): Promise<ArrayBuffer> {
      const headerLen = Number(response.headers.get("content-length") || 0);
      if (headerLen > 0) totalBytes[key] = headerLen;
      const reader = response.body?.getReader();
      if (!reader) {
        const buf = await response.arrayBuffer();
        loadedBytes[key] = totalBytes[key];
        emitProgress(true);
        return buf;
      }
      const chunks: Uint8Array[] = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        loadedBytes[key] = received;
        if (received > totalBytes[key]) totalBytes[key] = received;
        emitProgress();
      }
      loadedBytes[key] = totalBytes[key];
      emitProgress(true);
      const out = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return out.buffer;
    }

    // Overlap critical binary lookups with the three core GLBs so the browser
    // fills the HTTP/2 pipe immediately instead of waiting on a serial waterfall.
    const binsPromise = Promise.all(
      ["ground.bin", "radiance.bin", "grain.bin"].map((name) =>
        unpack(name, signal).then((buf) => {
          loadedBytes[name] = totalBytes[name];
          emitProgress(true);
          return buf;
        }),
      ),
    );
    const coreParts = parts.slice(0, 3); // horizon, workshop, garden
    const lateParts = parts.slice(3); // foliage, flowers

    async function fetchPart(part: string) {
      const instFile =
        part === "flowers" || part === "foliage"
          ? `${part}-instances.bin`
          : null;
      const [r, instData] = await Promise.all([
        cachedFetch(base + part + ".glb", signal),
        instFile
          ? unpack(instFile, signal).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (!r.ok) throw Error(part);
      const buffer =
        part in coreBytes
          ? await readWithProgress(r, part)
          : await r.arrayBuffer();
      return { part, buffer, instData };
    }

    // The viewer can close before this stage is reached. Handle rejection
    // immediately, then surface any failure when a live scene needs the part.
    const prefetchPart = (part: string) =>
      fetchPart(part).catch((error: unknown) => ({ error }));
    const coreFetches = coreParts.map(prefetchPart);

    const [floor, field, tile] = await binsPromise;
    if (signal.aborted) return;
    ground.heights = new Uint16Array(floor);
    fx.setGroundMist(buildGroundMistMap(ground.heights));
    // Leave room for two bodies even when walking directly into the Doll.
    ground.block(dollPosition, 0.68);
    const textures = loadRadiance(field, tile);
    light.radiance.value = textures.radiance;
    light.grainMap.value = textures.relief;
    parseScore += 0.3;
    emitProgress(true);

    // Limit simultaneous image decoding and mesh decompression to 2 workers on smaller GPUs.
    let loaded = 0;
    // Queue each part as it arrives so shader compilation overlaps GLB decoding.
    const compiling: Promise<unknown>[] = [];
    async function attachPart(fetched: ReturnType<typeof prefetchPart>) {
      const result = await fetched;
      if (signal.aborted) return;
      if ("error" in result) throw result.error;
      const { part, buffer, instData } = result;
      const gltf = await loader.parseAsync(buffer, base);
      if (signal.aborted) {
        dispose(gltf.scene);
        return;
      }
      if (gltf.scene.userData.views?.length) views = gltf.scene.userData.views;
      for (const node of gltf.scene.children) {
        if (typeof node.userData.openAngle === "number") hinges.push(node);
      }
      applyDreamMaterials(gltf.scene);
      scene.add(gltf.scene);
      detail.add(gltf.scene, instData);
      freezeStatic(gltf.scene);
      loaded++;
      if (parallelCompile && loaded <= coreParts.length) {
        compiling.push(fx.compileSurfaces(gltf.scene, camera).catch(() => {}));
      }
      if (part in parseWeights) {
        parseScore += parseWeights[part];
        emitProgress(true);
      }
      if (loaded === coreParts.length) {
        setView(1);
        await Promise.all(compiling);
        if (signal.aborted) return;
        ready = true;
        loadMs = performance.now() - started;
        progress(6);
        // Defer non-blocking walking metadata & outfit mesh until after entry unlocks.
        void unpack("surface.bin", signal)
          .then((data) => {
            if (!signal.aborted && data.byteLength === ground.heights.length)
              ground.surfaces = new Uint8Array(data);
          })
          .catch(() => {});
        void loadBody().catch((error) => {
          if (!signal.aborted)
            console.warn("Walking outfit unavailable", error);
        });
      }
      request();
    }

    // Parse core GLBs up to 2 concurrently while all 3 download in parallel.
    await Promise.all([attachPart(coreFetches[0]), attachPart(coreFetches[1])]);
    if (signal.aborted) return;
    // Start downloading late foliage/flowers and detail metadata while garden attaches.
    const lateFetches = lateParts.map(prefetchPart);
    const preparePromise = detail.prepare();
    await attachPart(coreFetches[2]);
    if (signal.aborted) return;
    await Promise.all(lateFetches.map((f) => attachPart(f)));
    if (signal.aborted) return;
    await preparePromise;
    if (signal.aborted) return;
    detail.invalidate();
    fx.invalidate(true);
    metricsAt = 0;
    request();
  }
  load().catch((error) => {
    if (!signal.aborted) {
      console.error(error);
      fail();
    }
  });
  const qaApi = qaEnabled
    ? {
        setPose(
          pos: [number, number, number],
          target: [number, number, number],
          fov = 56,
        ) {
          if (tour || initializing) return;
          doll.leave();
          flying = true;
          walker.stop();
          sound.resetMovement();
          fx.resetHistory();
          camera.position.set(pos[0], pos[1], pos[2]);
          camera.up.set(0, 1, 0);
          camera.lookAt(target[0], target[1], target[2]);
          camera.fov = fov;
          camera.updateProjectionMatrix();
          yaw = camera.rotation.y;
          pitch = camera.rotation.x;
          roll = camera.rotation.z;
          if (camera.position.distanceTo(workshopDoor) < 22)
            void ensureInterior();
          mode(true);
          detail.invalidate();
          request();
        },
        setView,
        ensureInterior,
        configure(patch: Partial<Settings>) {
          const base =
            patch.preset && patch.preset in profiles
              ? {
                  ...defaults(patch.preset as ProfilePreset),
                  sky: settings.sky,
                }
              : settings;
          configure({ ...base, ...patch });
        },
        status() {
          const st = detail.stats();
          const rs = fx.renderSize();
          return {
            ready,
            interiorLoaded,
            preset: settings.preset,
            detail: st.detail,
            loading: st.loading,
            stage,
            calls: renderer.info.render.calls,
            triangles: renderer.info.render.triangles,
            width: gl.drawingBufferWidth,
            height: gl.drawingBufferHeight,
            renderWidth: rs.width,
            renderHeight: rs.height,
            upscaled: fx.features.upscaled,
            pos: camera.position.toArray(),
          };
        },
      }
    : null;
  if (qaApi)
    (window as Window & { __dreamQA?: typeof qaApi }).__dreamQA = qaApi;
  function destroy() {
    if (qaApi)
      delete (window as Window & { __dreamQA?: typeof qaApi }).__dreamQA;
    if (signal.aborted) return;
    pauseControls();
    events.abort();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(padWatch);
    observer.disconnect();
    probe?.dispose();
    queue.dispose();
    timer.reset();
    sound.dispose();
    body?.dispose();
    air.dispose();
    fx.dispose();
    light.radiance.value?.dispose();
    light.grainMap.value?.dispose();
    detail.dispose();
    dispose(scene);
    scene.clear();
    renderer.dispose();
  }
  return {
    enter(lockPointer = false) {
      entered = true;
      sound.unlock();
      if (
        lockPointer &&
        !matchMedia("(pointer: coarse)").matches &&
        typeof canvas.requestPointerLock === "function"
      ) {
        try {
          const pending = canvas.requestPointerLock() as unknown;
          if (pending instanceof Promise) pending.catch(() => {});
        } catch {
          // Embedded browsers or denied gestures fall back to drag-to-look.
        }
      }
      request();
    },
    setView,
    toggle,
    interact,
    cancelDialogue: doll.cancel,
    stick,
    setBodyMotion,
    setSound: sound.setEnabled,
    request,
    configure,
    benchmark,
    cancel: () => finish(null),
    dispose: destroy,
  };
}
