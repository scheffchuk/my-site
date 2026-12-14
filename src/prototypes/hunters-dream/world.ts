import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { applyDreamMaterials } from "./materials";
import { base, detailManager, unpack } from "./detail";
import { lighting, updateLights } from "./surfaces";
import { effects } from "./effects";
import { atmosphere } from "./atmosphere";
import { defaults, type Settings, type Metrics } from "./graphics";
import { loadRadiance } from "./radiance";
import { frameQueue, gpuTimer } from "./gpu-timing";
import { Tour, type Report, type Shot } from "./benchmark";
const parts = ["horizon", "workshop", "garden", "foliage", "flowers"];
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
    }
    mat.dispose();
  }
  for (const map of maps) {
    map.dispose();
    map.image?.close?.();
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
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  const started = performance.now();
  renderer.info.autoReset = false;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const timer = gpuTimer(gl);
  const queue = frameQueue(gl);
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const adapter: string = gl.getParameter(
    ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER,
  );
  const scene = new T.Scene();
  scene.background = new T.Color(0xb5bdc7);
  const hinges: T.Object3D[] = [];
  const gateCenter = new T.Vector3(2.54, 35.3, 27.54);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let gateProgress = 0;
  const camera = new T.PerspectiveCamera(60, 1, 0.055, 4200);
  camera.rotation.order = "YXZ";
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const events = new AbortController();
  const { signal } = events;
  const light = lighting();
  const detail = detailManager(renderer, light, signal, request);
  const fx = effects(renderer, scene, light);
  const air = atmosphere(scene, light);
  let settings = defaults(
    matchMedia("(pointer: coarse)").matches ? "performance" : "balanced",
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
    if (stage >= 1) s.fog = Math.min(s.fog, 0.4);
    if (stage >= 2) {
      s.temporal = false;
      s.reflection = Math.min(s.reflection, 0.2);
      s.bloom = 0;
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
    keys.clear();
    stick.set(0, 0);
    pointer = null;
    const attempt = ++generation;
    const cancelled = () => signal.aborted || generation !== attempt;
    initializing = true;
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
    keys.clear();
    stick.set(0, 0);
    pointer = null;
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
  const move = new T.Vector2(),
    origin = new T.Vector2();
  const stick = new T.Vector2();
  let views: Shot[] = [];
  let ground = new Uint16Array(0);
  let flying = false,
    active = 1,
    ready = false;
  let last = 0,
    frame = 0,
    yaw = 0,
    pitch = 0,
    roll = 0,
    foot = 0;
  let previous = -Infinity,
    interacting = false;
  // Each cell holds the floor height in millimeters. Zero marks blocked ground.
  function height(x: number, z: number) {
    const i = Math.round((x + 38) * 10),
      j = Math.round((z + 60) * 10);
    return i < 0 || j < 0 || i >= 1024 || j >= 1024
      ? 0
      : ground[j * 1024 + i] / 1000;
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (tour) {
      renderer.setPixelRatio(1);
      renderer.setSize(1920, 1080, false);
      request();
      return;
    }
    camera.aspect = w / h;
    const lens = views[active]?.lens ?? 20;
    // Blender uses a 36 mm sensor. Widen the vertical framing on portrait screens.
    camera.fov = T.MathUtils.radToDeg(
      2 * Math.atan(18 / lens / Math.max(0.62, camera.aspect)),
    );
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        2,
        Math.sqrt(
          (settings.original && interacting ? 820000 : 2800000) / (w * h),
        ),
      ) * current().scale,
    );
    renderer.setSize(w, h, false);
    request();
  }
  function setView(n: number) {
    if (!views.length || tour || initializing) return;
    fx.resetHistory();
    active = (n + 4) % 4;
    const shot = views[active];
    camera.position.fromArray(shot.pos);
    camera.up.fromArray(shot.up);
    camera.lookAt(
      camera.position.clone().add(new T.Vector3().fromArray(shot.dir)),
    );
    yaw = camera.rotation.y;
    pitch = camera.rotation.x;
    roll = camera.rotation.z;
    foot = height(camera.position.x, camera.position.z);
    flying = active === 3 || !foot;
    mode(flying);
    select(active);
    resize();
  }
  function toggle() {
    if (tour || initializing) return;
    const p = camera.position;
    if (flying) {
      let best = Infinity,
        px = p.x,
        pz = p.z;
      for (let i = -16; i <= 16; i++)
        for (let j = -16; j <= 16; j++) {
          const h = height(p.x + i * 0.1, p.z + j * 0.1);
          if (h && i * i + j * j < best) {
            foot = h;
            best = i * i + j * j;
            px = p.x + i * 0.1;
            pz = p.z + j * 0.1;
          }
        }
      if (!Number.isFinite(best)) {
        setView(1);
        return;
      }
      p.set(px, foot + 1.57, pz);
    }
    flying = !flying;
    mode(flying);
    request();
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
    let low = false;
    if (tour) {
      const previousShot = tour.section;
      if (
        tour.update(
          now,
          camera,
          views,
          height,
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
      move
        .set(axis("KeyD", "KeyA"), axis("KeyS", "KeyW"))
        .add(stick)
        .clampLength(0, 1);
      const moving = keys.size > 0 || stick.lengthSq() > 0 || pointer !== null;
      if (moving) previous = now;
      low = moving || now - previous < 230;
      if (interacting !== low) {
        interacting = low;
        if (settings.original) resize();
      }
      yaw += dt * axis("ArrowLeft", "ArrowRight") * 1.5;
      pitch = T.MathUtils.clamp(
        pitch + dt * axis("ArrowUp", "ArrowDown") * 1.4,
        -1.52,
        1.52,
      );
      if (moving) roll *= Math.exp(-dt * 10);
      camera.rotation.set(pitch, yaw, roll);
      const distance =
        dt * (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 6 : 2.65);
      move.multiplyScalar(distance);
      if (flying) {
        camera.translateX(move.x);
        camera.translateZ(move.y);
        camera.position.y += distance * axis("KeyE", "KeyQ");
      } else if (move.lengthSq()) {
        move.rotateAround(origin, -yaw);
        const p = camera.position;
        const steps = Math.ceil(move.length() / 0.07);
        for (let i = 0; i < steps; i++) {
          for (const a of ["x", "z"] as const) {
            const prev = p[a];
            p[a] += (a === "x" ? move.x : move.y) / steps;
            const h = height(p.x, p.z);
            if (!h || Math.abs(h - foot) > 0.42) p[a] = prev;
            else foot = h;
          }
        }
        p.y = T.MathUtils.damp(p.y, foot + 1.57, 17, dt);
      }
    }
    // Start early enough to clear the path at running speed, from either side.
    // Once opened, the gate stays in the pose baked into the walking grid.
    if (
      gateProgress < 1 &&
      (gateProgress > 0 || camera.position.distanceTo(gateCenter) < 7)
    ) {
      gateProgress = reducedMotion.matches ? 1 : Math.min(1, gateProgress + dt);
      const swing = T.MathUtils.smoothstep(gateProgress, 0, 1);
      if (gateProgress === 1) fx.invalidate();
      for (const hinge of hinges)
        hinge.rotation.y = swing * hinge.userData.openAngle;
    }
    const animated = !s.original && s.animate && !reducedMotion.matches;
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
      fx.draw(camera, s, dt);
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
    x = 0,
    y = 0;
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (pointer !== null || tour || initializing) return;
      canvas.setPointerCapture(e.pointerId);
      pointer = e.pointerId;
      x = e.clientX;
      y = e.clientY;
      request();
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (pointer !== e.pointerId) return;
      const scale = 2.14 / canvas.clientHeight;
      yaw -= (e.clientX - x) * scale;
      pitch -= (e.clientY - y) * scale;
      x = e.clientX;
      y = e.clientY;
      request();
    },
    { signal },
  );
  canvas.addEventListener(
    "lostpointercapture",
    (e) => {
      if (pointer === e.pointerId) pointer = null;
      request();
    },
    { signal },
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || !ready) return;
      if (tour || initializing) {
        if (e.code === "Escape") finish(null);
        return;
      }
      if (e.target instanceof HTMLElement && e.target.closest("aside")) return;
      if (!e.repeat) {
        if (e.code === "KeyV")
          configure({ ...settings, original: !settings.original });
        if (/^Digit[1-4]$/.test(e.code)) setView(Number(e.code.slice(-1)) - 1);
        if (e.code === "KeyR") setView(active);
        if (e.code === "KeyF") toggle();
      }
      if (/^(Arrow|Key[WASDEQ]|Shift)/.test(e.code)) {
        e.preventDefault();
        keys.add(e.code);
        request();
      }
    },
    { signal },
  );
  window.addEventListener("keyup", (e) => keys.delete(e.code), { signal });
  window.addEventListener(
    "blur",
    () => {
      keys.clear();
      stick.set(0, 0);
      pointer = null;
    },
    { signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      last = metricsAt = 0;
      if (document.hidden) finish(null);
      else request();
    },
    { signal },
  );
  reducedMotion.addEventListener("change", request, { signal });
  const fail = () => {
    if (!signal.aborted) {
      destroy();
      failed();
    }
  };
  canvas.addEventListener("webglcontextlost", fail, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  async function load() {
    const [floor, field, tile] = await Promise.all(
      ["ground.bin", "radiance.bin", "grain.bin"].map((name) =>
        unpack(name, signal),
      ),
    );
    if (signal.aborted) return;
    ground = new Uint16Array(floor);
    const textures = loadRadiance(field, tile);
    light.radiance.value = textures.radiance;
    light.grainMap.value = textures.relief;
    // Limit simultaneous image decoding and mesh decompression on smaller GPUs.
    let loaded = 0;
    async function loadPart(part: string) {
      const r = await fetch(base + part + ".glb", { signal });
      if (!r.ok) throw Error(part);
      const buffer = await r.arrayBuffer();
      if (signal.aborted) return;
      const gltf = await loader.parseAsync(buffer, base);
      if (signal.aborted) {
        dispose(gltf.scene);
        return;
      }
      views = gltf.scene.userData.views;
      for (const node of gltf.scene.children) {
        if (typeof node.userData.openAngle === "number") hinges.push(node);
      }
      applyDreamMaterials(gltf.scene);
      scene.add(gltf.scene);
      detail.add(gltf.scene);
      loaded++;
      if (loaded < 3) progress(loaded);
      if (loaded === 3) {
        setView(1);
        ready = true;
        loadMs = performance.now() - started;
        progress(6);
      }
      request();
    }
    for (let i = 0; i < parts.length && !signal.aborted; i += 2) {
      await Promise.all(parts.slice(i, i + 2).map(loadPart));
    }
    if (signal.aborted) return;
    await detail.prepare();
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
  function destroy() {
    if (signal.aborted) return;
    events.abort();
    cancelAnimationFrame(frame);
    observer.disconnect();
    probe?.dispose();
    queue.dispose();
    timer.reset();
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
    setView,
    toggle,
    stick,
    request,
    configure,
    benchmark,
    cancel: () => finish(null),
    dispose: destroy,
  };
}
