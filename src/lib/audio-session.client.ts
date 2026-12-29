type AudioSessionType =
  | "auto"
  | "playback"
  | "transient"
  | "transient-solo"
  | "ambient"
  | "play-and-record";

interface AudioSessionLike {
  type: AudioSessionType;
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: AudioSessionLike;
}

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

export interface PlaybackAudioHooks {
  isAudible?: () => boolean;
  onResume?: (ctx: AudioContext) => void;
}

interface TrackedContext {
  audible: boolean;
  primed: boolean;
  hooks: PlaybackAudioHooks;
}

const BRIDGE_IDLE_PAUSE_MS = 30_000;
const BRIDGE_TOUCH_THROTTLE_MS = 5_000;

const trackedContexts = new Map<AudioContext, TrackedContext>();
let previousSessionType: AudioSessionType | null = null;
let silentBridgeEl: HTMLAudioElement | null = null;
let bridgeIdleTimer: number | null = null;
let lastBridgeTouchMs = 0;
let listenersAttached = false;

function getAudioSession(): AudioSessionLike | null {
  if (typeof navigator === "undefined") return null;
  const session = (navigator as NavigatorWithAudioSession).audioSession;
  return session && typeof session === "object" ? session : null;
}

function isAppleMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

function createSilentWavDataUrl(): string {
  const sampleRate = 8000;
  const numSamples = 4000;
  const bytes = new Uint8Array(44 + numSamples);
  const view = new DataView(bytes.buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + numSamples, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeAscii(36, "data");
  view.setUint32(40, numSamples, true);
  bytes.fill(0x80, 44);

  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function pruneClosedContexts(): void {
  for (const ctx of trackedContexts.keys()) {
    if (ctx.state === "closed") {
      trackedContexts.delete(ctx);
    }
  }
}

function isEntryAudible(entry: TrackedContext): boolean {
  if (!entry.audible) return false;
  return entry.hooks.isAudible ? entry.hooks.isAudible() : true;
}

function hasAnyAudibleContext(): boolean {
  pruneClosedContexts();
  for (const entry of trackedContexts.values()) {
    if (isEntryAudible(entry)) return true;
  }
  return false;
}

function ensureSilentBridge(): HTMLAudioElement | null {
  if (typeof document === "undefined") return null;
  if (silentBridgeEl) return silentBridgeEl;

  const el = document.createElement("audio");
  el.src = createSilentWavDataUrl();
  el.loop = true;
  el.preload = "auto";
  el.setAttribute("playsinline", "");
  el.setAttribute("webkit-playsinline", "");
  el.setAttribute("x-webkit-airplay", "deny");
  if ("disableRemotePlayback" in el) {
    el.disableRemotePlayback = true;
  }

  silentBridgeEl = el;
  return el;
}

function pauseSilentBridge(): void {
  if (typeof window !== "undefined" && bridgeIdleTimer !== null) {
    window.clearTimeout(bridgeIdleTimer);
    bridgeIdleTimer = null;
  }
  if (silentBridgeEl && !silentBridgeEl.paused) {
    try {
      silentBridgeEl.pause();
    } catch {}
  }
}

function refreshBridgeIdleTimer(force = false): void {
  if (typeof window === "undefined") return;
  const now = performance.now();
  if (
    !force &&
    bridgeIdleTimer !== null &&
    now - lastBridgeTouchMs < BRIDGE_TOUCH_THROTTLE_MS
  ) {
    return;
  }
  lastBridgeTouchMs = now;
  if (bridgeIdleTimer !== null) {
    window.clearTimeout(bridgeIdleTimer);
  }
  bridgeIdleTimer = window.setTimeout(() => {
    bridgeIdleTimer = null;
    pauseSilentBridge();
  }, BRIDGE_IDLE_PAUSE_MS);
}

function startSilentBridge(): void {
  if (
    typeof document !== "undefined" &&
    document.visibilityState === "hidden"
  ) {
    return;
  }
  const el = ensureSilentBridge();
  if (!el) return;
  if (el.paused) {
    el.play().catch(() => {});
  }
  refreshBridgeIdleTimer(true);
}

function configurePlaybackSession(fromUserGesture: boolean): void {
  const session = getAudioSession();
  if (session) {
    try {
      if (previousSessionType === null) {
        previousSessionType = session.type;
      }
      session.type = "playback";
      if (session.type === "playback") {
        return;
      }
    } catch {}
  }

  if (fromUserGesture && isAppleMobileDevice()) {
    startSilentBridge();
  }
}

function releasePlaybackSessionIfIdle(): void {
  if (hasAnyAudibleContext()) return;
  pauseSilentBridge();
  const session = getAudioSession();
  if (session && previousSessionType !== null) {
    try {
      session.type = previousSessionType;
    } catch {}
  }
}

function primeContext(ctx: AudioContext, entry?: TrackedContext): void {
  if (entry?.primed || ctx.state === "closed") return;
  try {
    const silent = ctx.createBuffer(1, 1, Math.max(8000, ctx.sampleRate));
    const src = ctx.createBufferSource();
    src.buffer = silent;
    src.connect(ctx.destination);
    src.start(0);
    if (entry) entry.primed = true;
  } catch {}
}

function resumeContext(ctx: AudioContext, entry?: TrackedContext): void {
  if (ctx.state === "closed") return;
  if (ctx.state !== "running") {
    ctx
      .resume()
      .then(() => {
        if (ctx.state === "running") {
          entry?.hooks.onResume?.(ctx);
        }
      })
      .catch(() => {});
  }
}

const onUserGesture = (): void => {
  pruneClosedContexts();
  if (!hasAnyAudibleContext()) return;
  configurePlaybackSession(true);
  for (const [ctx, entry] of trackedContexts) {
    if (!isEntryAudible(entry)) continue;
    resumeContext(ctx, entry);
    primeContext(ctx, entry);
  }
};

const onVisibilityChange = (): void => {
  pruneClosedContexts();
  if (document.visibilityState === "hidden") {
    pauseSilentBridge();
    return;
  }
  if (!hasAnyAudibleContext()) return;
  configurePlaybackSession(false);
  for (const [ctx, entry] of trackedContexts) {
    if (!isEntryAudible(entry)) continue;
    resumeContext(ctx, entry);
  }
};

const onPageShow = (): void => {
  pruneClosedContexts();
  if (!hasAnyAudibleContext()) return;
  configurePlaybackSession(false);
  for (const [ctx, entry] of trackedContexts) {
    if (!isEntryAudible(entry)) continue;
    resumeContext(ctx, entry);
  }
};

const GESTURE_OPTS: AddEventListenerOptions = { capture: true, passive: true };

function ensureLifecycleListeners(): void {
  if (listenersAttached || typeof window === "undefined") return;
  listenersAttached = true;
  window.addEventListener("pointerdown", onUserGesture, GESTURE_OPTS);
  window.addEventListener("touchend", onUserGesture, GESTURE_OPTS);
  window.addEventListener("click", onUserGesture, GESTURE_OPTS);
  window.addEventListener("keydown", onUserGesture, GESTURE_OPTS);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pageshow", onPageShow);
}

function detachLifecycleListenersIfEmpty(): void {
  if (!listenersAttached || trackedContexts.size > 0) return;
  if (typeof window === "undefined") return;
  listenersAttached = false;
  window.removeEventListener("pointerdown", onUserGesture, GESTURE_OPTS);
  window.removeEventListener("touchend", onUserGesture, GESTURE_OPTS);
  window.removeEventListener("click", onUserGesture, GESTURE_OPTS);
  window.removeEventListener("keydown", onUserGesture, GESTURE_OPTS);
  document.removeEventListener("visibilitychange", onVisibilityChange);
  window.removeEventListener("pageshow", onPageShow);
  if (silentBridgeEl) {
    pauseSilentBridge();
    silentBridgeEl.removeAttribute("src");
    silentBridgeEl.load();
    silentBridgeEl = null;
  }
}

export function createPlaybackAudioContext(
  options?: AudioContextOptions,
  hooks: PlaybackAudioHooks = {},
): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtor =
    window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
  if (!AudioCtor) return null;

  const initiallyAudible = hooks.isAudible ? hooks.isAudible() : true;
  if (initiallyAudible) {
    configurePlaybackSession(true);
  }

  let ctx: AudioContext;
  try {
    ctx = options ? new AudioCtor(options) : new AudioCtor();
  } catch {
    return null;
  }

  const entry: TrackedContext = {
    audible: initiallyAudible,
    primed: false,
    hooks,
  };
  trackedContexts.set(ctx, entry);
  ensureLifecycleListeners();

  if (initiallyAudible) {
    resumeContext(ctx, entry);
    primeContext(ctx, entry);
  }

  return ctx;
}

export function unlockPlaybackAudio(
  ctx: AudioContext | null,
  fromUserGesture = true,
): void {
  if (!ctx || ctx.state === "closed") return;
  const entry = trackedContexts.get(ctx);
  if (entry && !isEntryAudible(entry)) return;
  configurePlaybackSession(fromUserGesture);
  resumeContext(ctx, entry);
  primeContext(ctx, entry);
  if (silentBridgeEl && !silentBridgeEl.paused) {
    refreshBridgeIdleTimer();
  }
}

export function touchPlaybackAudio(): void {
  if (silentBridgeEl && !silentBridgeEl.paused) {
    refreshBridgeIdleTimer();
  }
}

export function setPlaybackAudioAudible(
  ctx: AudioContext | null,
  audible: boolean,
): void {
  if (!ctx) return;
  const entry = trackedContexts.get(ctx);
  if (!entry) return;
  entry.audible = audible;
  if (audible) {
    configurePlaybackSession(false);
  } else {
    releasePlaybackSessionIfIdle();
  }
}

export function closePlaybackAudioContext(ctx: AudioContext | null): void {
  if (!ctx) return;
  trackedContexts.delete(ctx);
  releasePlaybackSessionIfIdle();
  detachLifecycleListenersIfEmpty();
  if (ctx.state !== "closed") {
    void ctx.close().catch(() => {});
  }
}
