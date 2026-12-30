import { mapInternalAge } from "./data";
import { NOBODY_ENGINE_MANIFEST } from "./engine-manifest";
import { NobodyRefAudio, type RefToolAudioMessage } from "./nobody-ref-audio";
import type {
  NobodyEngineStatus,
  NobodyKnobs,
  NobodyQualityMode,
  NobodyRendererHandle,
  NobodyToolId,
} from "./types";

type RefToolId = "fener" | "su" | "fon" | "tuy";
type RefJobId =
  | "bas"
  | "goz"
  | "sac"
  | "agiz"
  | "dokunma"
  | "yas"
  | "deri"
  | "alet";

interface RefUsul {
  seviye: 0 | 1 | 2;
  neden: string;
}

type RefInputMessage =
  | { tur: "oyna"; no?: 0 | 1; x: number; y: number }
  | { tur: "cik" }
  | {
      tur: "bas";
      no?: 0 | 1;
      x: number;
      y: number;
      dokunmatik: boolean;
      kamera?: boolean;
      tus?: true;
    }
  | { tur: "surukle"; no?: 0 | 1; dx: number; dy: number }
  | { tur: "birak"; no?: 0 | 1; iptal?: boolean }
  | { tur: "yaklas"; kat: number; x: number; y: number; parmak?: boolean }
  | { tur: "ev" }
  | { tur: "gez"; x: number; y: number };

type RefWorkerOutgoing =
  | { t: "kapat" }
  | ({ t: "usul" } & RefUsul)
  | {
      t: "kur";
      hafif: boolean | null;
      usul: RefUsul;
      alet: boolean;
      tuval: OffscreenCanvas;
      hesap: MessagePort[];
      surum: string;
      en: number;
      boy: number;
      oran: number;
      elle: boolean;
      cabuk: boolean;
      genel: boolean;
      azami: number;
      sira: string;
      gizli: boolean;
      az: boolean;
      t0: number;
    }
  | { t: "g"; g: RefInputMessage }
  | { t: "pay"; pay: number }
  | { t: "yasTut"; tut: boolean }
  | { t: "boy"; en: number; boy: number }
  | { t: "oran"; oran: number }
  | { t: "gizli"; gizli: boolean }
  | { t: "yas"; yas: number }
  | { t: "nefesIste"; acik: boolean }
  | { t: "alet"; ad: RefToolId | null; hemen: boolean }
  | { t: "aletKaydir"; dx: number; dy: number }
  | { t: "aletBas"; basili: boolean }
  | { t: "isi"; C: number };

type RefWorkerIncoming =
  | { t: "kapandi" }
  | { t: "siluet" }
  | { t: "akiyor" }
  | { t: "toplan" }
  | ({ t: "usul"; hafif: boolean } & RefUsul)
  | { t: "yuklendi"; is: RefJobId }
  | { t: "sicak" }
  | { t: "hesapBitti" }
  | { t: "hazir"; sure: Record<string, number>; sicak: boolean }
  | { t: "isik" }
  | { t: "ustunde"; yuz: boolean }
  | { t: "tuttu"; el: boolean }
  | { t: "dokunulur" }
  | { t: "dokunulmaz" }
  | { t: "yasHazir" }
  | { t: "yasOlmadi" }
  | { t: "yasAralik"; alt: number; ust: number }
  | { t: "ses"; ses: { ad: string; guc: number }[] }
  | { t: "yok"; neden: string; bellek?: boolean; not?: string }
  | {
      t: "aletVar";
      ad: RefToolId[];
      bekler?: RefToolId[];
      olmadi?: RefToolId[];
    }
  | { t: "aletKuruldu"; ad: RefToolId }
  | { t: "aletHazir"; ad: RefToolId }
  | { t: "aletOlmadi"; ad: RefToolId }
  | { t: "aletCalisiyor"; acik: boolean }
  | RefToolAudioMessage;

interface NavigatorWithDeviceHints extends Navigator {
  deviceMemory?: number;
  userAgentData?: {
    brands?: { brand: string; version: string }[];
  };
  getBattery?: () => Promise<{ charging: boolean }>;
}

interface PointerEntry {
  x: number;
  y: number;
  x0: number;
  y0: number;
  time: number;
  role: "hand" | "camera" | "dual";
  no: 0 | 1;
}

const CRITICAL_JOB_ORDER: readonly RefJobId[] = [
  "bas",
  "goz",
  "agiz",
  "dokunma",
  "deri",
];

const JOB_LABELS: Record<RefJobId, string> = {
  bas: "Sculpting facial cage",
  goz: "Refracting eyes & irises",
  sac: "Growing 197k hair strands",
  agiz: "Building mouth & teeth",
  dokunma: "Solving 51k soft-body tets",
  yas: "Preparing age morphs",
  deri: "Synthesizing skin & pores",
  alet: "Compiling tools & lighting",
};

const JOB_DURATIONS: Record<RefJobId, readonly [number, number]> = {
  bas: [1.4, 0.5],
  goz: [11.5, 4.2],
  agiz: [12.0, 4.4],
  dokunma: [13.0, 4.8],
  deri: [15.0, 5.2],
  sac: [18.0, 7.0],
  yas: [22.0, 9.0],
  alet: [23.0, 9.5],
};

let lastTeardown: Promise<void> = Promise.resolve();

function chainTeardown(next: Promise<void>): void {
  const prev = lastTeardown;
  lastTeardown = Promise.all([prev, next]).then(() => {});
}

function toRefTool(tool: NobodyToolId): RefToolId | null {
  if (tool === "flashlight") return "fener";
  if (tool === "water") return "su";
  if (tool === "dryer") return "fon";
  return null;
}

function fromRefTool(tool: RefToolId): NobodyToolId | null {
  if (tool === "fener") return "flashlight";
  if (tool === "su") return "water";
  if (tool === "fon") return "dryer";
  return null;
}

function resolveQualityOverride(
  mode: NobodyQualityMode,
  isTouch: boolean,
  shortSide: number,
  deviceMemory?: number,
): boolean | null {
  if (mode === "full") return false;
  if (mode === "light") return true;
  if (isTouch && shortSide <= 900) return true;
  if (deviceMemory !== undefined && deviceMemory <= 4) return true;
  return null;
}

function selectStartupPacing(
  isTouch: boolean,
  deviceMemory: number | undefined,
  chromiumVersion: number,
  cores: number,
  onBattery: boolean,
): RefUsul {
  if (isTouch) return { seviye: 0, neden: "telefon" };
  if (
    deviceMemory !== undefined &&
    (deviceMemory < 8 || (deviceMemory === 8 && chromiumVersion >= 147))
  ) {
    return { seviye: 1, neden: "bellek" };
  }
  if (cores > 0 && cores <= 4) {
    return { seviye: 1, neden: "çekirdek" };
  }
  return onBattery
    ? { seviye: 1, neden: "pil" }
    : { seviye: 0, neden: "" };
}

class ProgressEstimator {
  private elapsed = 0;
  private value = 0;
  private done: Partial<Record<RefJobId, number>> = {};
  private expected: Record<RefJobId, number>;
  private scaleFactor: number;

  constructor(cores: number) {
    this.scaleFactor =
      cores >= 16 ? 1 : cores >= 12 ? 1.25 : cores >= 8 ? 1.45 : 2.2;
    this.expected = Object.fromEntries(
      CRITICAL_JOB_ORDER.map((id) => [id, JOB_DURATIONS[id][0] * this.scaleFactor]),
    ) as Record<RefJobId, number>;
  }

  markWarm(): void {
    this.scaleFactor = 0;
    for (const id of CRITICAL_JOB_ORDER) {
      this.expected[id] = JOB_DURATIONS[id][1];
    }
  }

  extend(multiplier: number): void {
    if (!this.scaleFactor || multiplier <= this.scaleFactor) return;
    for (const id of CRITICAL_JOB_ORDER) {
      if (id !== "bas") {
        this.expected[id] *= multiplier / this.scaleFactor;
      }
    }
    this.scaleFactor = multiplier;
  }

  complete(id: RefJobId): void {
    this.done[id] ??= Math.max(this.elapsed, 0.05);
  }

  step(dt: number): { progress: number; label: string } {
    for (let rem = Math.min(dt, 10); rem > 0; rem -= 0.25) {
      const slice = Math.min(rem, 0.25);
      this.elapsed += slice;
      const remaining = this.remainingSeconds();
      this.value = Math.min(
        0.99,
        this.value + (1 - this.value) * Math.min(1, slice / remaining),
      );
    }
    const idx = Math.min(
      CRITICAL_JOB_ORDER.length - 1,
      Math.floor(this.value * CRITICAL_JOB_ORDER.length),
    );
    const ordered = [
      ...CRITICAL_JOB_ORDER.slice(idx),
      ...CRITICAL_JOB_ORDER.slice(0, idx).reverse(),
    ];
    const active = ordered.find((id) => !(id in this.done));
    return {
      progress: this.value,
      label: active ? JOB_LABELS[active] : "Turning on studio lights",
    };
  }

  private remainingSeconds(): number {
    let actual = 3;
    let planned = 3;
    for (const id of CRITICAL_JOB_ORDER) {
      const t = this.done[id];
      if (t !== undefined) {
        actual += t;
        planned += this.expected[id];
      }
    }
    const ratio = actual / planned;
    let maxRem = 0;
    for (const id of CRITICAL_JOB_ORDER) {
      if (!(id in this.done)) {
        maxRem = Math.max(
          maxRem,
          ratio * this.expected[id] - this.elapsed,
          0.25 * this.elapsed,
        );
      }
    }
    return Math.max(maxRem, 0.6);
  }
}

export interface MountNobodyRefEngineOptions {
  host: HTMLDivElement;
  initialKnobs: NobodyKnobs;
  onCursorStateChange: (
    state: "orbit" | "grab-ready" | "grabbing" | "tool",
  ) => void;
  onStatusChange: (status: NobodyEngineStatus) => void;
  onUnavailable: () => void;
}

export function mountNobodyRefEngine({
  host,
  initialKnobs,
  onCursorStateChange,
  onStatusChange,
  onUnavailable,
}: MountNobodyRefEngineOptions): NobodyRendererHandle {
  let disposed = false;
  let unavailableSent = false;
  let sceneWorker: Worker | null = null;
  let computeWorkers: Worker[] = [];
  let spawnTimer: number | null = null;
  let resizeTimer: number | null = null;
  let progressTimer: number | null = null;
  let dprMedia: MediaQueryList | null = null;
  let dprListener: (() => void) | null = null;
  let detachInput: (() => void) | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let visibilityHandler: (() => void) | null = null;
  let canvasEl: HTMLCanvasElement | null = null;

  let currentKnobs: NobodyKnobs = { ...initialKnobs };
  let hoveringFace = false;
  let grabbingFace = false;
  let pointerPressed = false;
  let touchReady = false;
  let ageReady = false;
  let ageRange: readonly [number, number] = [58, 58];
  let isLightMode = initialKnobs.qualityMode === "light";
  let isCachedBoot = false;
  let phase: NobodyEngineStatus["phase"] = "booting";
  let progressValue = 0;
  let stageLabel = "Initializing WebGPU";
  let availableTools: NobodyToolId[] = ["hand"];
  let pendingTools: NobodyToolId[] = [];
  let failedTools = new Set<NobodyToolId>();

  const audio = new NobodyRefAudio();
  audio.setAge(initialKnobs.age);

  const emitStatus = () => {
    if (disposed) return;
    onStatusChange({
      phase,
      progress: progressValue,
      stageLabel,
      isLightMode,
      isCachedBoot,
      touchReady,
      ageReady,
      ageRange,
      availableTools,
      pendingTools,
    });
  };

  const syncCursor = () => {
    if (disposed) return;
    const activeTool =
      currentKnobs.tool !== "hand" &&
      availableTools.includes(currentKnobs.tool) &&
      !pendingTools.includes(currentKnobs.tool);
    if (grabbingFace) {
      onCursorStateChange("grabbing");
    } else if (activeTool) {
      onCursorStateChange("tool");
    } else if (hoveringFace && touchReady && !pointerPressed) {
      onCursorStateChange("grab-ready");
    } else {
      onCursorStateChange("orbit");
    }
  };

  const postToScene = (
    msg: RefWorkerOutgoing,
    transfers?: Transferable[],
  ) => {
    if (!sceneWorker || disposed) return;
    if (transfers) {
      sceneWorker.postMessage(msg, transfers);
    } else {
      sceneWorker.postMessage(msg);
    }
  };

  const stopTimers = () => {
    if (spawnTimer !== null) {
      window.clearTimeout(spawnTimer);
      spawnTimer = null;
    }
    if (resizeTimer !== null) {
      window.clearTimeout(resizeTimer);
      resizeTimer = null;
    }
    if (progressTimer !== null) {
      window.clearInterval(progressTimer);
      progressTimer = null;
    }
  };

  const teardownWorkers = (): Promise<void> => {
    stopTimers();
    const workersToStop = computeWorkers;
    computeWorkers = [];
    for (const worker of workersToStop) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    }
    const scene = sceneWorker;
    sceneWorker = null;
    if (!scene) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        scene.onmessage = null;
        scene.onerror = null;
        scene.terminate();
        resolve();
      };
      const timer = window.setTimeout(done, 120);
      scene.onerror = done;
      scene.onmessage = (ev: MessageEvent<RefWorkerIncoming>) => {
        if (ev.data?.t === "kapandi") done();
      };
      try {
        scene.postMessage({ t: "kapat" } satisfies RefWorkerOutgoing);
      } catch {
        done();
      }
    });
  };

  const cleanupDom = () => {
    detachInput?.();
    detachInput = null;
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (visibilityHandler) {
      document.removeEventListener("visibilitychange", visibilityHandler);
      visibilityHandler = null;
    }
    if (dprMedia && dprListener) {
      dprMedia.removeEventListener("change", dprListener);
      dprMedia = null;
      dprListener = null;
    }
    if (canvasEl) {
      canvasEl.remove();
      canvasEl = null;
    }
  };

  const failToFallback = () => {
    if (disposed || unavailableSent) return;
    unavailableSent = true;
    chainTeardown(teardownWorkers());
    cleanupDom();
    audio.dispose();
    onUnavailable();
  };

  const measureCanvasPixels = (): [number, number] => {
    const rect = host.getBoundingClientRect();
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(Math.max(320, rect.width) * dpr));
    const h = Math.max(1, Math.round(Math.max(240, rect.height) * dpr));
    return [w, h];
  };

  const attachCanvasInput = (canvas: HTMLCanvasElement): (() => void) => {
    const pointers = new Map<number, PointerEntry>();
    const heldArrows = new Set<string>();
    const ac = new AbortController();
    const { signal } = ac;
    let pinchDist = 0;
    let pinchMid: [number, number] = [0, 0];
    let ctrlHeld = false;
    let spaceHeld = false;
    let gestureScale = 1;

    const toNdc = (clientX: number, clientY: number): [number, number] => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      return [
        ((clientX - rect.left) / w) * 2 - 1,
        1 - ((clientY - rect.top) / h) * 2,
      ];
    };

    const rectHeight = () =>
      Math.max(1, canvas.getBoundingClientRect().height);

    const dualMetrics = (): [number, number, number] => {
      const [a, b] = [...pointers.values()].filter((p) => p.role === "dual");
      return [(a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(a.x - b.x, a.y - b.y)];
    };

    const sendInput = (g: RefInputMessage) => postToScene({ t: "g", g });

    const pendingOyna = new Map<0 | 1, [number, number]>();
    const pendingSurukle = new Map<0 | 1, [number, number]>();
    let inputRaf: number | null = null;

    const flushPendingInput = () => {
      if (inputRaf !== null) {
        window.cancelAnimationFrame(inputRaf);
        inputRaf = null;
      }
      for (const [no, [x, y]] of pendingOyna) {
        sendInput({ tur: "oyna", no, x, y });
      }
      pendingOyna.clear();
      for (const [no, [dx, dy]] of pendingSurukle) {
        if (dx || dy) sendInput({ tur: "surukle", no, dx, dy });
      }
      pendingSurukle.clear();
    };

    const scheduleInputFlush = () => {
      if (inputRaf !== null) return;
      inputRaf = window.requestAnimationFrame(flushPendingInput);
    };

    const queueOyna = (no: 0 | 1, x: number, y: number) => {
      pendingOyna.set(no, [x, y]);
      scheduleInputFlush();
    };

    const queueSurukle = (no: 0 | 1, dx: number, dy: number) => {
      const prev = pendingSurukle.get(no);
      if (prev) {
        prev[0] += dx;
        prev[1] += dy;
      } else {
        pendingSurukle.set(no, [dx, dy]);
      }
      scheduleInputFlush();
    };

    const isToolActive = () =>
      currentKnobs.tool !== "hand" &&
      availableTools.includes(currentKnobs.tool) &&
      !pendingTools.includes(currentKnobs.tool);

    const releasePointer = (e: PointerEvent, cancelled = false) => {
      const entry = pointers.get(e.pointerId);
      if (!entry) return;
      flushPendingInput();
      pointers.delete(e.pointerId);
      const otherDual =
        entry.role === "dual"
          ? [...pointers.values()].find((p) => p.role === "dual")
          : null;
      if (otherDual) {
        otherDual.role = "camera";
        otherDual.no = 0;
      } else {
        sendInput({
          tur: "birak",
          no: entry.role === "hand" ? entry.no : 0,
          iptal: cancelled,
        });
      }
      if (e.pointerType === "touch" && pointers.size === 0) {
        sendInput({ tur: "cik" });
      }
      if (pointers.size === 0) {
        pointerPressed = false;
        syncCursor();
      }
    };

    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), {
      signal,
    });
    canvas.addEventListener(
      "mousedown",
      (e) => {
        if (e.button === 1) e.preventDefault();
      },
      { signal },
    );

    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button > 2 || pointers.size > 1) return;
        const isTouch = e.pointerType === "touch";
        const isCamera = e.button > 0;
        const first = [...pointers.values()][0];
        if (first && !isTouch) return;

        const entry: PointerEntry = {
          x: e.clientX,
          y: e.clientY,
          x0: e.clientX,
          y0: e.clientY,
          time: e.timeStamp,
          role: isCamera ? "camera" : "hand",
          no: first?.no === 0 ? 1 : 0,
        };
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, entry);

        if (
          first &&
          e.timeStamp - first.time < 150 &&
          Math.hypot(first.x - first.x0, first.y - first.y0) < 10
        ) {
          flushPendingInput();
          sendInput({ tur: "birak", no: first.no, iptal: true });
          first.role = "dual";
          entry.role = "dual";
          const [mx, my, dist] = dualMetrics();
          pinchDist = dist;
          pinchMid = [mx, my];
          const [nx, ny] = toNdc(mx, my);
          sendInput({
            tur: "bas",
            no: 0,
            x: nx,
            y: ny,
            dokunmatik: true,
            kamera: true,
          });
          pointerPressed = true;
          syncCursor();
          return;
        }

        const [nx, ny] = toNdc(e.clientX, e.clientY);
        flushPendingInput();
        sendInput({
          tur: "bas",
          no: entry.no,
          x: nx,
          y: ny,
          dokunmatik: isTouch,
          kamera: isCamera,
        });
        pointerPressed = true;
        syncCursor();
      },
      { signal },
    );

    const moveEvent =
      "onpointerrawupdate" in canvas ? "pointerrawupdate" : "pointermove";
    canvas.addEventListener(
      moveEvent as "pointermove",
      (e) => {
        const entry = pointers.get(e.pointerId);
        const droppedOutside =
          Boolean(entry) && e.pointerType !== "touch" && !e.buttons;
        if (droppedOutside) {
          releasePointer(e, true);
        }
        if (!entry || droppedOutside) {
          if (e.pointerType !== "touch") {
            const [nx, ny] = toNdc(e.clientX, e.clientY);
            queueOyna(0, nx, ny);
          }
          return;
        }

        const dx = e.clientX - entry.x;
        const dy = e.clientY - entry.y;
        entry.x = e.clientX;
        entry.y = e.clientY;
        const h = rectHeight();

        if (entry.role === "dual") {
          const dualCount = [...pointers.values()].filter(
            (p) => p.role === "dual",
          ).length;
          if (dualCount < 2) return;
          const [mx, my, dist] = dualMetrics();
          const [nx, ny] = toNdc(mx, my);
          if (pinchDist > 0 && dist > 0) {
            flushPendingInput();
            sendInput({
              tur: "yaklas",
              kat: pinchDist / dist,
              x: nx,
              y: ny,
              parmak: true,
            });
          }
          queueSurukle(
            0,
            (2 * (mx - pinchMid[0])) / h,
            (-2 * (my - pinchMid[1])) / h,
          );
          pinchDist = dist;
          pinchMid = [mx, my];
          return;
        }

        const [nx, ny] = toNdc(e.clientX, e.clientY);
        queueOyna(entry.no, nx, ny);
        if (dx || dy) {
          queueSurukle(
            entry.role === "hand" ? entry.no : 0,
            (2 * dx) / h,
            (-2 * dy) / h,
          );
        }
      },
      { signal },
    );

    canvas.addEventListener("pointerup", (e) => releasePointer(e, false), {
      signal,
    });
    canvas.addEventListener("pointercancel", (e) => releasePointer(e, true), {
      signal,
    });
    canvas.addEventListener(
      "lostpointercapture",
      (e) => releasePointer(e, false),
      { signal },
    );
    canvas.addEventListener(
      "pointerleave",
      (e) => {
        if (e.pointerType !== "touch" && pointers.size === 0) {
          flushPendingInput();
          sendInput({ tur: "cik" });
        }
      },
      { signal },
    );
    document.documentElement.addEventListener(
      "pointerleave",
      () => {
        if (pointers.size === 0) {
          flushPendingInput();
          sendInput({ tur: "cik" });
        }
      },
      { signal },
    );

    canvas.addEventListener(
      "wheel",
      (e) => {
        if (ctrlHeld || e.shiftKey || e.altKey) return;
        e.preventDefault();
        const delta =
          e.deltaY *
          (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
        if (!delta) return;
        const [nx, ny] = toNdc(e.clientX, e.clientY);
        const factor = Math.exp(
          Math.max(-0.5, Math.min(0.5, delta * (e.ctrlKey ? 0.011 : 0.0022))),
        );
        flushPendingInput();
        sendInput({ tur: "yaklas", kat: factor, x: nx, y: ny });
      },
      { passive: false, signal },
    );

    const onGesture = (e: Event) => {
      e.preventDefault();
      const ge = e as MouseEvent & { scale?: number };
      if (e.type === "gesturestart") {
        gestureScale = 1;
        return;
      }
      if (
        e.type !== "gesturechange" ||
        e.target !== canvas ||
        navigator.maxTouchPoints > 0 ||
        !ge.scale ||
        ge.scale <= 0
      ) {
        return;
      }
      const [nx, ny] = toNdc(ge.clientX, ge.clientY);
      flushPendingInput();
      sendInput({
        tur: "yaklas",
        kat: gestureScale / ge.scale,
        x: nx,
        y: ny,
      });
      gestureScale = ge.scale;
    };
    for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
      document.addEventListener(type, onGesture, { passive: false, signal });
    }

    const syncArrows = () => {
      let x = 0;
      let y = 0;
      if (heldArrows.has("ArrowLeft")) x -= 1;
      if (heldArrows.has("ArrowRight")) x += 1;
      if (heldArrows.has("ArrowUp")) y += 1;
      if (heldArrows.has("ArrowDown")) y -= 1;
      sendInput({ tur: "gez", x, y });
    };

    const releaseSpace = () => {
      if (!spaceHeld) return;
      spaceHeld = false;
      postToScene({ t: "aletBas", basili: false });
    };

    const clearArrows = () => {
      if (heldArrows.size === 0) return;
      heldArrows.clear();
      syncArrows();
    };

    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Control" || e.key === "Meta") {
          ctrlHeld = true;
          return;
        }
        const target = e.target as HTMLElement | null;
        const isFormControl = Boolean(
          target?.closest('button,input,textarea,select,a,[role="slider"]'),
        );
        if (
          e.key === " " &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          isToolActive() &&
          !isFormControl
        ) {
          e.preventDefault();
          if (!spaceHeld) {
            spaceHeld = true;
            postToScene({ t: "aletBas", basili: true });
          }
        }
      },
      { signal },
    );

    window.addEventListener(
      "keyup",
      (e) => {
        if (e.key === "Control" || e.key === "Meta") ctrlHeld = false;
        if (e.key === " ") releaseSpace();
        if (heldArrows.delete(e.key)) syncArrows();
      },
      { signal },
    );

    window.addEventListener(
      "blur",
      () => {
        ctrlHeld = false;
        releaseSpace();
        clearArrows();
      },
      { signal },
    );

    canvas.addEventListener(
      "keydown",
      (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.shiftKey && isToolActive()) {
          const aimStep: Record<string, [number, number]> = {
            ArrowLeft: [-0.008, 0],
            ArrowRight: [0.008, 0],
            ArrowUp: [0, 0.008],
            ArrowDown: [0, -0.008],
          };
          const delta = aimStep[e.key];
          if (delta) {
            postToScene({ t: "aletKaydir", dx: delta[0], dy: delta[1] });
            e.preventDefault();
            return;
          }
        }
        const orbitStep: Record<string, [number, number]> = {
          ArrowLeft: [0.09, 0],
          ArrowRight: [-0.09, 0],
          ArrowUp: [0, -0.06],
          ArrowDown: [0, 0.06],
        };
        const step = orbitStep[e.key];
        if (step) {
          if (pointers.size > 0) return;
          if (!heldArrows.has(e.key)) {
            heldArrows.add(e.key);
            syncArrows();
          }
          sendInput({
            tur: "bas",
            x: 0,
            y: 0,
            dokunmatik: false,
            kamera: true,
            tus: true,
          });
          sendInput({ tur: "surukle", dx: step[0], dy: step[1] });
          window.setTimeout(() => sendInput({ tur: "birak" }), 40);
          e.preventDefault();
          return;
        }
        if (e.key === "+" || e.key === "=") {
          sendInput({ tur: "yaklas", kat: 0.8, x: 0, y: 0 });
          e.preventDefault();
        } else if (e.key === "-") {
          sendInput({ tur: "yaklas", kat: 1.25, x: 0, y: 0 });
          e.preventDefault();
        } else if (e.key === "Home" || e.key === "0") {
          sendInput({ tur: "ev" });
          e.preventDefault();
        }
      },
      { signal },
    );

    canvas.addEventListener("blur", clearArrows, { signal });

    return () => {
      if (inputRaf !== null) {
        window.cancelAnimationFrame(inputRaf);
        inputRaf = null;
      }
      pendingOyna.clear();
      pendingSurukle.clear();
      ac.abort();
      releaseSpace();
    };
  };

  const persistWorkerCache = async (workers: Worker[]) => {
    const isStopped = () => disposed || unavailableSent;
    const waitMs = (ms: number) =>
      new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    const askWorker = (worker: Worker, cmd: "yaz" | "temizle") =>
      Promise.race([
        new Promise<{ n: number; olmadi: number }>((resolve) => {
          if (isStopped()) {
            resolve({ n: 0, olmadi: 1 });
            return;
          }
          worker.onmessage = (ev) =>
            resolve(ev.data as { n: number; olmadi: number });
          try {
            worker.postMessage(cmd);
          } catch {
            resolve({ n: 0, olmadi: 1 });
          }
        }),
        waitMs(20000).then(() => ({ n: 0, olmadi: 1 })),
      ]);

    await waitMs(2500);
    if (isStopped() || workers.length === 0) return;

    const waitUntilIdle = async () => {
      while (
        !isStopped() &&
        (grabbingFace || pointerPressed || document.hidden)
      ) {
        await waitMs(400);
      }
      if (isStopped()) return;
      await new Promise<void>((resolve) => {
        if (typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(() => resolve(), { timeout: 2000 });
        } else {
          globalThis.setTimeout(resolve, 60);
        }
      });
    };

    let failed = 0;
    await waitUntilIdle();
    if (isStopped()) return;
    await askWorker(workers[0], "temizle");
    for (const worker of workers) {
      if (isStopped()) break;
      if (!failed) {
        await waitUntilIdle();
        if (isStopped()) break;
        const result = await askWorker(worker, "yaz");
        failed += result.olmadi;
      }
      worker.terminate();
    }
    computeWorkers = [];
  };

  const boot = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.gpu ||
      typeof Float16Array === "undefined" ||
      typeof HTMLCanvasElement === "undefined" ||
      typeof HTMLCanvasElement.prototype.transferControlToOffscreen !==
        "function"
    ) {
      failToFallback();
      return;
    }

    await lastTeardown;
    if (disposed || unavailableSent) return;

    const manifest = NOBODY_ENGINE_MANIFEST;

    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-label", "Nobody interactive 3D portrait");
    canvas.tabIndex = 0;
    canvas.className =
      "absolute inset-0 block h-full w-full touch-none outline-none";
    host.appendChild(canvas);
    canvasEl = canvas;

    let offscreen: OffscreenCanvas;
    try {
      offscreen = canvas.transferControlToOffscreen();
    } catch {
      failToFallback();
      return;
    }

    const nav = navigator as NavigatorWithDeviceHints;
    const isTouch = window.matchMedia("(pointer: coarse)").matches;
    const shortSide = Math.min(window.screen.width, window.screen.height);
    const isBrave = "brave" in navigator;
    const cores = isBrave ? 0 : navigator.hardwareConcurrency || 4;
    const deviceMemory = isBrave ? undefined : nav.deviceMemory;
    const chromiumVersion =
      Number(
        nav.userAgentData?.brands?.find((b) => b.brand === "Chromium")
          ?.version,
      ) || 0;

    const workerCount = Math.min(6, Math.max(2, (cores || 4) - 2));
    const channels = Array.from(
      { length: workerCount },
      () => new MessageChannel(),
    );

    const progress = new ProgressEstimator(cores || 4);
    const scene = new Worker(manifest.files.sceneWorker);
    sceneWorker = scene;

    const handleSceneError = () => {
      failToFallback();
    };
    const handleComputeError = () => {
      if (phase !== "ready") {
        failToFallback();
      }
    };
    scene.onerror = handleSceneError;

    const spawnComputeWorkers = (limit: number) => {
      while (!disposed && computeWorkers.length < Math.min(limit, channels.length)) {
        const idx = computeWorkers.length;
        const worker = new Worker(manifest.files.computeWorker);
        worker.onerror = handleComputeError;
        worker.onmessage = () => spawnComputeWorkers(channels.length);
        worker.postMessage(manifest.version, [channels[idx].port1]);
        computeWorkers.push(worker);
      }
    };
    spawnComputeWorkers(2);
    spawnTimer = window.setTimeout(() => {
      spawnTimer = null;
      spawnComputeWorkers(channels.length);
    }, 600);

    const startProgressLoop = () => {
      if (progressTimer !== null) return;
      let lastTick = performance.now();
      progressTimer = window.setInterval(() => {
        if (disposed || phase === "ready") return;
        const now = performance.now();
        const dt = Math.max(0.01, (now - lastTick) / 1000);
        lastTick = now;
        const next = progress.step(dt);
        progressValue = next.progress;
        stageLabel = next.label;
        emitStatus();
        postToScene({ t: "pay", pay: progressValue });
      }, 250);
    };

    scene.onmessage = (ev: MessageEvent<RefWorkerIncoming>) => {
      if (disposed) return;
      const msg = ev.data;
      switch (msg.t) {
        case "usul":
          isLightMode = msg.hafif;
          if (msg.seviye > 0 || msg.hafif || msg.neden === "kart") {
            progress.extend(msg.seviye >= 2 ? 2.4 : 1.7);
          }
          emitStatus();
          break;
        case "siluet":
          phase = "silhouette";
          startProgressLoop();
          emitStatus();
          break;
        case "sicak":
          isCachedBoot = true;
          progress.markWarm();
          emitStatus();
          break;
        case "yuklendi":
          progress.complete(msg.is);
          break;
        case "toplan":
          stageLabel = "Warming shaders & lighting";
          emitStatus();
          break;
        case "hesapBitti":
          void persistWorkerCache([...computeWorkers]);
          break;
        case "hazir":
          phase = "revealing";
          progressValue = 1;
          stageLabel = "Illuminating portrait";
          if (progressTimer !== null) {
            window.clearInterval(progressTimer);
            progressTimer = null;
          }
          if (currentKnobs.temperature !== 21) {
            postToScene({ t: "isi", C: currentKnobs.temperature });
          }
          if (
            currentKnobs.tool !== "hand" &&
            availableTools.includes(currentKnobs.tool) &&
            !failedTools.has(currentKnobs.tool)
          ) {
            postToScene({
              t: "alet",
              ad: toRefTool(currentKnobs.tool),
              hemen: true,
            });
          }
          emitStatus();
          break;
        case "isik":
          phase = "ready";
          progressValue = 1;
          stageLabel = "Ready";
          if (progressTimer !== null) {
            window.clearInterval(progressTimer);
            progressTimer = null;
          }
          emitStatus();
          syncCursor();
          break;
        case "dokunulur":
          touchReady = true;
          emitStatus();
          syncCursor();
          break;
        case "dokunulmaz":
          touchReady = false;
          emitStatus();
          syncCursor();
          break;
        case "yasAralik":
          ageRange = [msg.alt, msg.ust];
          emitStatus();
          break;
        case "yasHazir":
          ageReady = true;
          emitStatus();
          break;
        case "yasOlmadi":
          ageReady = false;
          emitStatus();
          break;
        case "ustunde":
          hoveringFace = msg.yuz;
          syncCursor();
          break;
        case "tuttu":
          grabbingFace = msg.el;
          audio.emitGrab(msg.el);
          syncCursor();
          break;
        case "aletVar": {
          const nextAvail: NobodyToolId[] = ["hand"];
          for (const raw of msg.ad) {
            const mapped = fromRefTool(raw);
            if (mapped) nextAvail.push(mapped);
          }
          availableTools = nextAvail;
          pendingTools = (msg.bekler ?? [])
            .map(fromRefTool)
            .filter((t): t is NobodyToolId => t !== null);
          failedTools = new Set(
            (msg.olmadi ?? [])
              .map(fromRefTool)
              .filter((t): t is NobodyToolId => t !== null),
          );
          if (
            (phase === "revealing" || phase === "ready") &&
            currentKnobs.tool !== "hand" &&
            availableTools.includes(currentKnobs.tool) &&
            !failedTools.has(currentKnobs.tool)
          ) {
            postToScene({
              t: "alet",
              ad: toRefTool(currentKnobs.tool),
              hemen: true,
            });
          }
          emitStatus();
          syncCursor();
          break;
        }
        case "aletKuruldu": {
          const mapped = fromRefTool(msg.ad);
          if (mapped) {
            pendingTools = pendingTools.filter((t) => t !== mapped);
            emitStatus();
            syncCursor();
          }
          break;
        }
        case "aletOlmadi": {
          const mapped = fromRefTool(msg.ad);
          if (mapped) {
            pendingTools = pendingTools.filter((t) => t !== mapped);
            failedTools.add(mapped);
            emitStatus();
            syncCursor();
          }
          break;
        }
        case "ses":
          for (const event of msg.ses) {
            audio.emitEvent(event.ad, event.guc);
          }
          break;
        case "aletSes":
          audio.emitToolMessage(msg);
          break;
        case "yok":
          failToFallback();
          break;
      }
    };

    const [pxW, pxH] = measureCanvasPixels();
    const initialQuality = resolveQualityOverride(
      initialKnobs.qualityMode,
      isTouch,
      shortSide,
      deviceMemory,
    );
    if (initialQuality !== null) {
      isLightMode = initialQuality;
    }

    const baseUsul = selectStartupPacing(
      isTouch,
      deviceMemory,
      chromiumVersion,
      cores,
      false,
    );
    const ports = channels.map((c) => c.port2);
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    postToScene(
      {
        t: "kur",
        hafif: initialQuality,
        usul: baseUsul,
        alet: true,
        tuval: offscreen,
        hesap: ports,
        surum: manifest.version,
        en: pxW,
        boy: pxH,
        oran: window.devicePixelRatio || 1,
        elle: false,
        cabuk: false,
        genel: false,
        azami: 0,
        sira: "",
        gizli: document.hidden,
        az: reducedMotion,
        t0: performance.timeOrigin,
      },
      [offscreen, ...ports],
    );

    if (initialKnobs.age !== 58) {
      postToScene({ t: "yas", yas: mapInternalAge(initialKnobs.age) });
    }
    if (initialKnobs.temperature !== 21) {
      postToScene({ t: "isi", C: initialKnobs.temperature });
    }
    if (initialKnobs.audioEnabled) {
      audio.setEnabled(true);
    }

    if (nav.getBattery && !/Mac|iP(hone|ad|od)/.test(navigator.userAgent)) {
      void Promise.race([
        nav
          .getBattery()
          .then((b) => !b.charging)
          .catch(() => false),
        new Promise<boolean>((resolve) =>
          window.setTimeout(() => resolve(false), 200),
        ),
      ]).then((onBattery) => {
        if (disposed) return;
        postToScene({
          t: "usul",
          ...selectStartupPacing(
            isTouch,
            deviceMemory,
            chromiumVersion,
            cores,
            onBattery,
          ),
        });
      });
    } else {
      postToScene({ t: "usul", ...baseUsul });
    }

    detachInput = attachCanvasInput(canvas);

    let lastSentW = pxW;
    let lastSentH = pxH;
    let lastSentDpr = window.devicePixelRatio || 1;
    let observedPx: [number, number] | null = null;
    let firstObserve = true;

    const sendDimensions = (nw: number, nh: number) => {
      const dpr = window.devicePixelRatio || 1;
      if (dpr !== lastSentDpr) {
        lastSentDpr = dpr;
        postToScene({ t: "oran", oran: dpr });
      }
      if (nw !== lastSentW || nh !== lastSentH) {
        lastSentW = nw;
        lastSentH = nh;
        postToScene({ t: "boy", en: nw, boy: nh });
      }
    };

    const ro = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      const dpBox = entry?.devicePixelContentBoxSize?.[0];
      if (dpBox && dpBox.inlineSize > 0 && dpBox.blockSize > 0) {
        observedPx = [
          Math.max(1, Math.round(dpBox.inlineSize)),
          Math.max(1, Math.round(dpBox.blockSize)),
        ];
      } else {
        observedPx = null;
      }
      const [w, h] = observedPx ?? measureCanvasPixels();
      if (firstObserve) {
        firstObserve = false;
        if (w === lastSentW && h === lastSentH) return;
      }
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        const [nw, nh] = observedPx ?? measureCanvasPixels();
        sendDimensions(nw, nh);
      }, 90);
    });
    try {
      ro.observe(host, { box: "device-pixel-content-box" });
    } catch {
      ro.observe(host);
    }
    resizeObserver = ro;

    const watchDpr = () => {
      const mq = window.matchMedia(
        `(resolution: ${window.devicePixelRatio || 1}dppx)`,
      );
      const onChange = () => {
        const [nw, nh] = observedPx ?? measureCanvasPixels();
        sendDimensions(nw, nh);
        watchDpr();
      };
      if (dprMedia && dprListener) {
        dprMedia.removeEventListener("change", dprListener);
      }
      dprMedia = mq;
      dprListener = onChange;
      mq.addEventListener("change", onChange, { once: true });
    };
    watchDpr();

    visibilityHandler = () => {
      postToScene({ t: "gizli", gizli: document.hidden });
      audio.setHidden(document.hidden);
    };
    document.addEventListener("visibilitychange", visibilityHandler);

    emitStatus();
  };

  void boot();

  return {
    setKnobs(next: NobodyKnobs) {
      const prev = currentKnobs;
      currentKnobs = { ...next };

      if (next.age !== prev.age) {
        postToScene({ t: "yas", yas: mapInternalAge(next.age) });
        audio.setAge(next.age);
      }
      if (next.temperature !== prev.temperature) {
        postToScene({ t: "isi", C: next.temperature });
      }
      if (next.tool !== prev.tool) {
        const refTool = toRefTool(next.tool);
        const canSelect =
          refTool === null ||
          (availableTools.includes(next.tool) && !failedTools.has(next.tool));
        postToScene({
          t: "alet",
          ad: canSelect ? refTool : null,
          hemen: true,
        });
        syncCursor();
      }
      if (next.audioEnabled !== prev.audioEnabled) {
        audio.setEnabled(next.audioEnabled);
      }
    },
    setAppearance() {},
    setAgeDragging(dragging: boolean) {
      postToScene({ t: "yasTut", tut: dragging });
    },
    resetCamera() {
      postToScene({ t: "g", g: { tur: "ev" } });
    },
    dispose() {
      disposed = true;
      chainTeardown(teardownWorkers());
      cleanupDom();
      audio.dispose();
    },
  };
}
