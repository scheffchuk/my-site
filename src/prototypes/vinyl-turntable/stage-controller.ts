import {
  DEFAULT_CAMERA_AZ,
  DEFAULT_CAMERA_EL,
  DEFAULT_RECORD_ID,
  DISC_RADIUS,
  LABEL_RADIUS,
  LEADIN_RADIUS,
  OMEGA_33,
  parseVinylColor,
  PIVOT_X,
  PIVOT_Y,
  PROGRAM_OUTER_RADIUS,
  RECORD_PRESETS,
  SPEED_RPM,
  TAU,
} from "./data";
import {
  ARM_REST_ANGLE,
  armAngleForRadius,
  sampleGrooveRadius,
} from "./dsp-math";
import {
  buildInitialDiscPreview,
  buildModulationMap,
  cutGrooves,
  pressRecord,
} from "./lathe-press";
import { synthesizePresetTracks, type RawStereoTrack } from "./synth-records";
import { TurntableRenderer } from "./turntable-renderer";
import type {
  CameraOrbitState,
  CutRecord,
  DeckControlId,
  ModulationMap,
  PressingCondition,
  RecordPresetId,
  SpeedPresetId,
  SynthPresetId,
  TrackMark,
  TurntableTelemetry,
  VinylDialKnobs,
} from "./types";
import { addTurntableWorkletModule } from "./worklet-engine";

export interface NowPlayingState {
  title: string;
  time: string;
  playing: boolean;
}

export interface StageCallbacks {
  onWebglError: (msg: string) => void;
  onCanvasReady: () => void;
  onPowerState: (state: "idle" | "busy" | "on") => void;
  onStatusMessage: (msg: string) => void;
  onActiveRecord: (id: RecordPresetId | "custom") => void;
  onCameraMoved: (moved: boolean) => void;
  onHudUpdate: (
    visible: boolean,
    telemetry: TurntableTelemetry | null,
    grooveView: Float32Array | null,
  ) => void;
  onNowPlaying: (next: NowPlayingState) => void;
  onSpeedChange: (speed: SpeedPresetId) => void;
}

interface ActiveDrag {
  type: "orbit" | "arm" | "platter" | "pinch" | "pitch" | "button";
  controlId?: DeckControlId;
  x?: number;
  y?: number;
  x0?: number;
  y0?: number;
  tap?: boolean;
  offset?: number;
  ang?: number;
  moved?: number;
  t0?: number;
  startPoint?: [number, number];
  d0?: number;
  z0?: number;
}

function formatTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function knobsToCondition(knobs: VinylDialKnobs): PressingCondition {
  return {
    noise: knobs.pressing.surfaceNoise,
    dust: knobs.pressing.dust,
    scratches: knobs.pressing.scratches,
    warp: knobs.pressing.warp,
    offCenter: knobs.pressing.offCenter,
    echo: 1,
  };
}

export class TurntableStageController {
  private readonly stage: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly cb: StageCallbacks;
  private readonly renderer: TurntableRenderer | null = null;
  private readonly eventsAbort = new AbortController();
  private readonly observer: IntersectionObserver | null = null;
  private readonly resizeObserver: ResizeObserver | null = null;
  private readonly motionQuery: MediaQueryList | null = null;
  private readonly onMotionChange: ((ev: MediaQueryListEvent) => void) | null =
    null;

  private worker: Worker | null = null;
  private workerDisabled = false;
  private pendingWorkerPreset: {
    id: number;
    presetId: SynthPresetId;
    cond: PressingCondition;
    seed: number;
  } | null = null;
  private audioCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private audioInitPromise: Promise<void> | null = null;
  private presetFetchAbort: AbortController | null = null;
  private cueTimerId = 0;
  private defaultPresetTimerId = 0;
  private defaultPresetStarted = false;
  private activeCueRadius = PROGRAM_OUTER_RADIUS + 0.0004;

  private knobs: VinylDialKnobs;
  private vinylRgb: [number, number, number];
  private vinylAlpha: number;
  private isDark: boolean;
  private reducedMotion = false;
  private isVisible = true;
  private disposed = false;
  private rafId = 0;
  private shadersReady = false;
  private renderDirty = true;
  private firstFrameDrawn = false;
  private loopFrameIndex = 0;
  private prevCameraMoved = false;
  private isPointerDragging = false;

  // Simulation & interaction state read inside RAF
  private tel: TurntableTelemetry | null = null;
  private tRecv = 0;
  private grooveView: Float32Array | null = null;
  private lastDown = 0;
  private hudOn = false;
  private motor = false;
  private cue = true;
  private audioReady = false;
  private powered = false;
  private started = false;
  private loaded = false;
  private pickId = 0;
  private pendingRec: CutRecord | null = null;
  private pendingPick = 0;
  private recSeq = 0;
  private activeRec: {
    tracks: TrackMark[];
    thetaLock: number;
    pick: number;
    seq: number;
    lifted: boolean;
  } | null = null;
  private activeRecordId: RecordPresetId | "custom" = DEFAULT_RECORD_ID;
  private recordLabelTitle: string;
  private catalogNo: string;
  private cam: CameraOrbitState = {
    az: DEFAULT_CAMERA_AZ,
    el: DEFAULT_CAMERA_EL,
    zoom: 0,
    zoomTarget: 0,
    resetting: false,
  };
  private tappedAt = 0;
  private pitchPercent = 0;
  private pressedControl: DeckControlId | null = null;
  private lastNowPlaying: NowPlayingState;

  constructor(
    stage: HTMLDivElement,
    canvas: HTMLCanvasElement,
    initialKnobs: VinylDialKnobs,
    initialDark: boolean,
    cb: StageCallbacks,
  ) {
    this.stage = stage;
    this.canvas = canvas;
    this.knobs = initialKnobs;
    const initialColor = parseVinylColor(initialKnobs.vinylColor);
    this.vinylRgb = initialColor.rgb;
    this.vinylAlpha = initialColor.alpha;
    this.isDark = initialDark;
    this.cb = cb;

    const defaultPreset =
      RECORD_PRESETS.find((r) => r.id === DEFAULT_RECORD_ID) ??
      RECORD_PRESETS[0]!;
    this.recordLabelTitle = defaultPreset.title;
    this.catalogNo = defaultPreset.catalogNo;
    this.lastNowPlaying = {
      title: defaultPreset.title,
      time: "",
      playing: false,
    };

    try {
      this.renderer = new TurntableRenderer(canvas, !initialDark, () =>
        this.requestRender(),
      );
    } catch (err) {
      this.cb.onWebglError(
        err instanceof Error
          ? err.message
          : "WebGL2 is required for this prototype.",
      );
      return;
    }

    this.motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.reducedMotion = this.motionQuery.matches;
    this.onMotionChange = (ev: MediaQueryListEvent) => {
      this.reducedMotion = ev.matches;
    };
    this.motionQuery.addEventListener("change", this.onMotionChange);

    // Frame-0 procedural preview disc so the deck renders instantaneously
    const preview = buildInitialDiscPreview(
      defaultPreset.tracks,
      knobsToCondition(this.knobs),
    );
    this.renderer.setRecord(preview.rec, preview.vis, defaultPreset.catalogNo);

    this.bindEvents();
    this.observer = new IntersectionObserver(
      (entries) => {
        const visible = entries[0]?.isIntersecting ?? true;
        this.isVisible = visible;
        if (visible && !this.disposed) {
          this.requestRender();
        }
      },
      { threshold: 0.01 },
    );
    this.observer.observe(this.stage);

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        this.requestRender();
      });
      this.resizeObserver.observe(this.stage);
    }

    // Compile shaders asynchronously where supported (KHR_parallel_shader_compile)
    // before presenting frame 1, then kick off background audio mastering.
    void this.renderer.compileShadersAsync().finally(() => {
      if (!this.disposed) {
        this.shadersReady = true;
        this.requestRender();
      }
    });
  }

  private ensureDefaultPresetLoading(): void {
    if (this.defaultPresetStarted || this.disposed) return;
    this.defaultPresetStarted = true;
    if (this.defaultPresetTimerId !== 0) {
      window.clearTimeout(this.defaultPresetTimerId);
      this.defaultPresetTimerId = 0;
    }
    this.selectPreset(DEFAULT_RECORD_ID);
  }

  private requestRender(): void {
    this.renderDirty = true;
    if (
      this.shadersReady &&
      this.isVisible &&
      !this.disposed &&
      this.rafId === 0
    ) {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  }

  updateProps(knobs: VinylDialKnobs, isDark: boolean): void {
    const prev = this.knobs;
    const prevDark = this.isDark;
    this.knobs = knobs;
    this.isDark = isDark;
    if (prev.vinylColor !== knobs.vinylColor) {
      const parsed = parseVinylColor(knobs.vinylColor);
      this.vinylRgb = parsed.rgb;
      this.vinylAlpha = parsed.alpha;
    }
    if (
      prev.volume !== knobs.volume ||
      prev.speed !== knobs.speed ||
      prev.cartridge.stylus !== knobs.cartridge.stylus ||
      prev.cartridge.trackingForce !== knobs.cartridge.trackingForce ||
      prev.cartridge.antiSkate !== knobs.cartridge.antiSkate ||
      prev.cartridge.mainsHum !== knobs.cartridge.mainsHum
    ) {
      this.pushAudioParams();
    }
    if (
      prevDark !== isDark ||
      prev.colorVinyl !== knobs.colorVinyl ||
      prev.vinylColor !== knobs.vinylColor ||
      prev.vinylStyle !== knobs.vinylStyle ||
      prev.deckFinish !== knobs.deckFinish ||
      prev.speed !== knobs.speed
    ) {
      this.requestRender();
    }
  }

  private postToWorklet(
    msg: Record<string, unknown>,
    transfer?: Transferable[],
  ): void {
    if (!this.workletNode) return;
    if (transfer && transfer.length > 0) {
      this.workletNode.port.postMessage(msg, transfer);
    } else {
      this.workletNode.port.postMessage(msg);
    }
  }

  private pushAudioParams(): void {
    const k = this.knobs;
    this.postToWorklet({
      t: "set",
      volume: 0.8 * k.volume,
      stylus: k.cartridge.stylus,
      vtf: k.cartridge.trackingForce,
      antiskate: k.cartridge.antiSkate,
      hum: k.cartridge.mainsHum,
    });
    this.postToWorklet({
      t: "speed",
      rpm: SPEED_RPM[k.speed] * (1 + this.pitchPercent / 100),
    });
  }

  private clearCueTimer(): void {
    if (this.cueTimerId !== 0) {
      window.clearTimeout(this.cueTimerId);
      this.cueTimerId = 0;
    }
  }

  private setMotorState(on: boolean): void {
    this.motor = on;
    if (!on) {
      this.clearCueTimer();
    }
    this.postToWorklet({ t: "motor", on });
    this.requestRender();
  }

  private cueStartPlay(): void {
    this.clearCueTimer();
    this.setMotorState(true);
    const targetRadius = this.activeCueRadius;
    this.cueTimerId = window.setTimeout(() => {
      this.cueTimerId = 0;
      if (this.disposed || !this.motor) return;
      this.postToWorklet({
        t: "cueTo",
        al: armAngleForRadius(targetRadius),
      });
    }, 320);
  }

  private tryBeginPlayback(): void {
    if (
      !this.powered ||
      !this.audioReady ||
      !this.loaded ||
      this.started ||
      !this.audioCtx ||
      this.audioCtx.state !== "running"
    ) {
      return;
    }
    this.started = true;
    this.cb.onPowerState("on");
    this.cueStartPlay();
  }

  private computeCueRadius(rec: CutRecord): number {
    const firstTrack = rec.tracks[0];
    if (firstTrack && rec.rTab.length > 1) {
      // Land ~0.35 revolutions (~0.6s) before Track 1 starts so music begins
      // promptly after needle-drop while staying safely inside the outer rim.
      const leadTheta = Math.max(0.5 * TAU, firstTrack.theta0 - 0.35 * TAU);
      const r = sampleGrooveRadius(rec.rTab, leadTheta);
      return Math.min(
        LEADIN_RADIUS - 0.0018,
        Math.max(LABEL_RADIUS + 0.005, r),
      );
    }
    return PROGRAM_OUTER_RADIUS + 0.0004;
  }

  private sendPendingRecordToWorklet(): void {
    if (!this.audioReady || !this.pendingRec) return;
    const rec = this.pendingRec;
    this.pendingRec = null;
    this.clearCueTimer();
    this.activeCueRadius = this.computeCueRadius(rec);
    this.recSeq += 1;
    this.activeRec = {
      tracks: rec.tracks,
      thetaLock: rec.thetaLock,
      pick: this.pendingPick,
      seq: this.recSeq,
      lifted: false,
    };
    this.postToWorklet({ t: "cue", up: true });
    this.postToWorklet({ t: "record", rec, seq: this.recSeq }, [
      rec.wallIn.buffer,
      rec.wallOut.buffer,
    ]);
    this.loaded = true;
    if (this.started) {
      this.cueStartPlay();
    } else {
      this.tryBeginPlayback();
    }
  }

  private applyMasteredRecord(
    rec: CutRecord,
    modMap: ModulationMap,
    id: number,
  ): void {
    if (this.disposed || id !== this.pickId) return;
    this.pendingWorkerPreset = null;
    this.renderer?.setRecord(rec, modMap, this.catalogNo);
    this.requestRender();
    this.pendingRec = rec;
    this.pendingPick = id;
    this.cb.onStatusMessage(
      rec.truncated ? 'Side length reached — trimmed to fit 12" disc.' : "",
    );
    this.sendPendingRecordToWorklet();
  }

  private handleWorkerFailure(): void {
    this.workerDisabled = true;
    this.worker?.terminate();
    this.worker = null;
    const pendingPreset = this.pendingWorkerPreset;
    this.pendingWorkerPreset = null;
    if (pendingPreset && pendingPreset.id === this.pickId) {
      this.cb.onStatusMessage("Cutting lacquer grooves…");
      this.runMasteringFallback(
        synthesizePresetTracks(pendingPreset.presetId, 48000),
        pendingPreset.cond,
        pendingPreset.seed,
        pendingPreset.id,
      );
    } else if (!this.disposed) {
      this.cb.onStatusMessage(
        "Audio mastering worker stopped — try selecting or uploading the track again.",
      );
      if (this.powered && !this.loaded) {
        this.powered = false;
        this.cb.onPowerState("idle");
      }
    }
  }

  private ensureWorker(): Worker | null {
    if (this.workerDisabled) return null;
    if (this.worker) return this.worker;
    try {
      const worker = new Worker(
        new URL("./mastering.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = (
        ev: MessageEvent<
          | { t: "status"; id: number; msg: string }
          | { t: "error"; id: number; msg: string }
          | { t: "done"; id: number; rec: CutRecord; modMap: ModulationMap }
        >,
      ) => {
        const data = ev.data;
        if (this.disposed || data.id !== this.pickId) return;
        if (data.t === "status") {
          this.cb.onStatusMessage(`${data.msg}…`);
        } else if (data.t === "error") {
          this.pendingWorkerPreset = null;
          this.cb.onStatusMessage(`Mastering error: ${data.msg}`);
          if (this.powered && !this.loaded) {
            this.powered = false;
            this.cb.onPowerState("idle");
          }
        } else if (data.t === "done") {
          this.applyMasteredRecord(data.rec, data.modMap, data.id);
        }
      };
      worker.onerror = () => {
        if (!this.disposed) this.handleWorkerFailure();
      };
      worker.onmessageerror = () => {
        if (!this.disposed) this.handleWorkerFailure();
      };
      this.worker = worker;
      return worker;
    } catch {
      this.workerDisabled = true;
      return null;
    }
  }

  private runMasteringFallback(
    tracks: RawStereoTrack[],
    cond: PressingCondition,
    seed: number,
    id: number,
    fs = 48000,
  ): void {
    window.setTimeout(() => {
      if (this.disposed || id !== this.pickId) return;
      try {
        const rec = cutGrooves(tracks, fs, { maxExtra: 160e-6 });
        pressRecord(rec, cond, seed);
        const modMap = buildModulationMap(rec);
        this.applyMasteredRecord(rec, modMap, id);
      } catch (err) {
        this.cb.onStatusMessage(
          `Mastering error: ${err instanceof Error ? err.message : String(err)}`,
        );
        if (this.powered && !this.loaded) {
          this.powered = false;
          this.cb.onPowerState("idle");
        }
      }
    }, 20);
  }

  private async decodeAudioBuffer(
    arrayBuffer: ArrayBuffer,
    targetFs?: number,
  ): Promise<{ L: Float32Array; R: Float32Array; fs: number }> {
    let decoded: AudioBuffer | null = null;
    let lastError: unknown = null;

    // Decode at 44.1 kHz by default (matches standard MP3s like the bundled track
    // without a second 250-second OfflineAudioContext resample pass; higher-rate
    // uploads decode to 44.1 kHz, which GrooveScanner handles via rec.spr).
    const decodeFs = targetFs ?? 44100;
    try {
      const offline = new OfflineAudioContext(2, 1, decodeFs);
      decoded = await offline.decodeAudioData(arrayBuffer.slice(0));
    } catch (err) {
      lastError = err;
    }

    // Fallback to live AudioContext if OfflineAudioContext is unavailable or rejected.
    if (!decoded) {
      let tempCtx: AudioContext | null = null;
      try {
        const ctx = this.audioCtx ?? (tempCtx = new AudioContext());
        decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      } catch (err) {
        lastError = err;
      } finally {
        if (tempCtx) {
          void tempCtx.close().catch(() => {});
        }
      }
    }

    if (!decoded || decoded.length === 0) {
      throw lastError instanceof Error
        ? lastError
        : new Error("Audio decode returned empty buffer");
    }

    // Only resample when a caller explicitly requires matching a prior track's sample rate.
    let finalBuffer = decoded;
    if (targetFs !== undefined && decoded.sampleRate !== targetFs) {
      try {
        const outLen = Math.max(1, Math.ceil(decoded.duration * targetFs));
        const resampler = new OfflineAudioContext(
          Math.min(2, decoded.numberOfChannels),
          outLen,
          targetFs,
        );
        const src = resampler.createBufferSource();
        src.buffer = decoded;
        src.connect(resampler.destination);
        src.start(0);
        finalBuffer = await resampler.startRendering();
      } catch {
        // Keep original sample rate if resampling fails; caller receives finalBuffer.sampleRate.
      }
    }

    const L = finalBuffer.getChannelData(0).slice();
    const R =
      finalBuffer.numberOfChannels > 1
        ? finalBuffer.getChannelData(1).slice()
        : L.slice();
    return { L, R, fs: finalBuffer.sampleRate };
  }

  selectPreset(
    presetId: RecordPresetId,
    customSeed?: number,
    fromUserGesture = false,
  ): void {
    const preset =
      RECORD_PRESETS.find((r) => r.id === presetId) ?? RECORD_PRESETS[0]!;
    this.defaultPresetStarted = true;
    if (this.defaultPresetTimerId !== 0) {
      window.clearTimeout(this.defaultPresetTimerId);
      this.defaultPresetTimerId = 0;
    }
    const myPick = ++this.pickId;
    this.presetFetchAbort?.abort();
    this.presetFetchAbort = null;
    this.pendingWorkerPreset = null;

    if (fromUserGesture) {
      if (!this.powered) {
        void this.powerOn();
      } else if (this.audioCtx && this.audioCtx.state !== "running") {
        void this.audioCtx.resume().catch(() => {});
      }
    }

    this.activeRecordId = preset.id;
    this.recordLabelTitle = preset.title;
    this.catalogNo = preset.catalogNo;
    this.cb.onActiveRecord(preset.id);
    this.emitNowPlaying({ title: preset.title, time: "", playing: false });

    const cond = knobsToCondition(this.knobs);
    const seed = customSeed ?? preset.seed;

    if (preset.audioUrl) {
      const abortController = new AbortController();
      this.presetFetchAbort = abortController;
      this.cb.onStatusMessage("Loading audio…");

      void (async () => {
        try {
          const response = await fetch(preset.audioUrl!, {
            signal: abortController.signal,
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const arrayBuffer = await response.arrayBuffer();
          if (this.disposed || myPick !== this.pickId) return;

          this.cb.onStatusMessage("Decoding audio…");
          const { L, R, fs } = await this.decodeAudioBuffer(arrayBuffer);
          if (this.disposed || myPick !== this.pickId) return;

          const tracks: RawStereoTrack[] = [
            { L, R, title: preset.tracks[0] ?? preset.title },
          ];

          const worker = this.ensureWorker();
          if (worker) {
            worker.postMessage(
              { t: "tracks", id: myPick, tracks, fs, cond, seed },
              [L.buffer, R.buffer],
            );
          } else {
            this.cb.onStatusMessage("Cutting lacquer grooves…");
            this.runMasteringFallback(tracks, cond, seed, myPick, fs);
          }
        } catch (err) {
          if (
            this.disposed ||
            abortController.signal.aborted ||
            myPick !== this.pickId
          ) {
            return;
          }
          // Fall back to a synthesized EP so the deck never gets stuck silent.
          if (!this.loaded) {
            this.cb.onStatusMessage(
              "Could not load bundled MP3 — switching to Midnight Study EP…",
            );
            this.selectPreset("midnight-study");
          } else {
            this.cb.onStatusMessage(
              `Could not load record: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
      })();
      return;
    }

    const synthPresetId = preset.id as SynthPresetId;
    const worker = this.ensureWorker();
    if (worker) {
      this.pendingWorkerPreset = {
        id: myPick,
        presetId: synthPresetId,
        cond,
        seed,
      };
      worker.postMessage({
        t: "preset",
        id: myPick,
        presetId: synthPresetId,
        fs: 48000,
        cond,
        seed,
      });
    } else {
      this.cb.onStatusMessage("Cutting lacquer grooves…");
      this.runMasteringFallback(
        synthesizePresetTracks(synthPresetId, 48000),
        cond,
        seed,
        myPick,
      );
    }
  }

  repress(): void {
    const cond = knobsToCondition(this.knobs);
    const seed = 1 + Math.floor(Math.random() * 1e6);
    const worker = this.ensureWorker();
    if (worker && this.loaded) {
      const myPick = ++this.pickId;
      this.cb.onStatusMessage("Pressing fresh copy…");
      worker.postMessage({ t: "repress", id: myPick, cond, seed });
    } else if (this.activeRecordId !== "custom") {
      this.selectPreset(this.activeRecordId, seed);
    }
  }

  async cutFiles(files: FileList | readonly File[]): Promise<void> {
    const allFiles = Array.from(files);
    if (allFiles.length === 0) return;

    const audioExt =
      /\.(mp3|wav|flac|m4a|ogg|aac|opus|webm|mp4|mpeg|mpga|aiff?)$/i;
    const audioFiles = allFiles.filter(
      (file) =>
        file.type.startsWith("audio/") ||
        audioExt.test(file.name) ||
        file.type === "" ||
        file.type === "application/octet-stream",
    );
    if (audioFiles.length === 0) {
      this.cb.onStatusMessage(
        "Unsupported file — pick an MP3, WAV, FLAC, M4A, or OGG file.",
      );
      return;
    }

    // Unlock audio synchronously while the file-picker user gesture is active.
    if (!this.powered) {
      void this.powerOn();
    } else if (this.audioCtx && this.audioCtx.state !== "running") {
      void this.audioCtx.resume().catch(() => {});
    }

    const myPick = ++this.pickId;
    this.defaultPresetStarted = true;
    if (this.defaultPresetTimerId !== 0) {
      window.clearTimeout(this.defaultPresetTimerId);
      this.defaultPresetTimerId = 0;
    }
    this.presetFetchAbort?.abort();
    this.presetFetchAbort = null;
    this.pendingWorkerPreset = null;
    this.cb.onStatusMessage("Decoding audio…");

    const decodedTracks: RawStereoTrack[] = [];
    let targetFs: number | undefined;
    for (const file of audioFiles) {
      if (this.disposed || myPick !== this.pickId) return;
      try {
        const buffer = await file.arrayBuffer();
        if (this.disposed || myPick !== this.pickId) return;
        const { L, R, fs } = await this.decodeAudioBuffer(buffer, targetFs);
        if (this.disposed || myPick !== this.pickId) return;
        if (decodedTracks.length === 0) targetFs = fs;
        decodedTracks.push({
          L,
          R,
          title: file.name.replace(/\.[^.]+$/, "") || "Custom Track",
        });
      } catch {
        // Skip undecodable file and check if any succeeded below.
      }
    }

    if (this.disposed || myPick !== this.pickId) return;
    if (decodedTracks.length === 0) {
      this.cb.onStatusMessage(
        "Could not decode that audio file. Try a standard MP3, WAV, M4A, or OGG file.",
      );
      if (this.powered && !this.loaded) {
        this.powered = false;
        this.cb.onPowerState("idle");
      }
      return;
    }

    const transfer: Transferable[] = [];
    for (const tr of decodedTracks) {
      transfer.push(tr.L.buffer, tr.R.buffer);
    }

    this.activeRecordId = "custom";
    this.recordLabelTitle = decodedTracks[0]?.title || "Custom Cut";
    this.catalogNo = "CUSTOM";
    this.cb.onActiveRecord("custom");
    this.emitNowPlaying({
      title: this.recordLabelTitle,
      time: "",
      playing: false,
    });

    const resolvedFs = targetFs ?? 44100;
    const cond = knobsToCondition(this.knobs);
    const seed = 1 + Math.floor(Math.random() * 1e6);
    const worker = this.ensureWorker();
    if (worker) {
      worker.postMessage(
        {
          t: "tracks",
          id: myPick,
          tracks: decodedTracks,
          fs: resolvedFs,
          cond,
          seed,
        },
        transfer,
      );
    } else {
      this.cb.onStatusMessage("Cutting lacquer grooves…");
      this.runMasteringFallback(decodedTracks, cond, seed, myPick, resolvedFs);
    }
  }

  private ensureAudioEngine(): Promise<void> {
    if (this.audioInitPromise) return this.audioInitPromise;
    this.audioInitPromise = (async () => {
      const ctx =
        this.audioCtx ?? new AudioContext({ latencyHint: "interactive" });
      this.audioCtx = ctx;
      ctx.onstatechange = () => {
        if (!this.disposed && ctx.state === "running") {
          this.tryBeginPlayback();
        }
      };
      await addTurntableWorkletModule(ctx);
      if (this.disposed) {
        void ctx.close().catch(() => {});
        return;
      }
      const node = new AudioWorkletNode(ctx, "vinyl-turntable", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      this.workletNode = node;
      node.onprocessorerror = () => {
        if (!this.disposed) {
          this.cb.onStatusMessage(
            "Audio engine encountered an error — click to restart.",
          );
        }
      };
      node.port.onmessage = (
        ev: MessageEvent<
          | ({ t: "tel" } & TurntableTelemetry)
          | { t: "ready"; os: number; fs: number }
        >,
      ) => {
        if (this.disposed) return;
        const msg = ev.data;
        if (msg.t === "tel") {
          const prev = this.tel;
          this.tel = msg;
          this.tRecv = performance.now();
          if (msg.view) this.grooveView = msg.view;
          const cueChanged = this.cue !== msg.cueUp;
          this.cue = msg.cueUp;
          if (
            cueChanged ||
            this.motor ||
            Math.abs(msg.wp) > 0.002 ||
            !prev ||
            Math.abs(msg.al - prev.al) > 1e-4 ||
            Math.abs(msg.zb + msg.ze - (prev.zb + prev.ze)) > 1e-5
          ) {
            this.requestRender();
          }
        } else if (msg.t === "ready") {
          this.audioReady = true;
          this.pushAudioParams();
          this.sendPendingRecordToWorklet();
          this.tryBeginPlayback();
        }
      };
      node.connect(ctx.destination);
    })().catch((err) => {
      this.audioInitPromise = null;
      if (this.audioCtx) {
        void this.audioCtx.close().catch(() => {});
      }
      this.audioCtx = null;
      this.workletNode = null;
      this.audioReady = false;
      throw err;
    });
    return this.audioInitPromise;
  }

  async powerOn(): Promise<void> {
    if (this.disposed) return;
    this.ensureDefaultPresetLoading();
    if (this.powered) {
      if (this.audioCtx && this.audioCtx.state !== "running") {
        void this.audioCtx.resume().catch(() => {});
      }
      this.tryBeginPlayback();
      return;
    }
    this.powered = true;
    this.cb.onPowerState("busy");
    try {
      // Create and resume AudioContext synchronously inside the user gesture
      // before any await so Safari/Firefox/Chrome never drop user activation.
      if (!this.audioCtx) {
        this.audioCtx = new AudioContext({ latencyHint: "interactive" });
      }
      const ctx = this.audioCtx;
      const resumePromise =
        ctx.state !== "running" ? ctx.resume() : Promise.resolve();

      await this.ensureAudioEngine();
      await Promise.race([
        resumePromise,
        new Promise<void>((resolve) => window.setTimeout(resolve, 3000)),
      ]);
      if (ctx.state !== "running") {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
        ]);
      }
      if (ctx.state !== "running") {
        throw new Error("Audio context did not resume");
      }
      this.sendPendingRecordToWorklet();
      this.tryBeginPlayback();
    } catch {
      this.powered = false;
      if (!this.disposed) {
        this.cb.onPowerState("idle");
        this.cb.onStatusMessage("Click again to start Web Audio.");
      }
    }
  }

  toggleMotor(): void {
    if (!this.powered) {
      void this.powerOn();
      return;
    }
    if (this.audioCtx && this.audioCtx.state !== "running") {
      void this.audioCtx.resume().catch(() => {});
    }
    if (!this.started) {
      this.tryBeginPlayback();
      return;
    }
    if (!this.motor) {
      const armParked =
        !this.tel || this.tel.al > armAngleForRadius(DISC_RADIUS + 0.004);
      if (armParked) {
        this.cueStartPlay();
        return;
      }
    }
    this.setMotorState(!this.motor);
  }

  toggleCue(): void {
    if (!this.powered) {
      void this.powerOn();
      return;
    }
    if (this.audioCtx && this.audioCtx.state !== "running") {
      void this.audioCtx.resume().catch(() => {});
    }
    if (!this.started) {
      this.tryBeginPlayback();
      return;
    }
    this.postToWorklet({ t: "cue", up: !this.cue });
    this.requestRender();
  }

  knockTable(): void {
    if (!this.powered) return;
    this.postToWorklet({ t: "bump", s: 1 });
  }

  resetView(): void {
    const cam = this.cam;
    cam.zoomTarget = 0;
    if (this.reducedMotion) {
      cam.az = DEFAULT_CAMERA_AZ;
      cam.el = DEFAULT_CAMERA_EL;
      cam.zoom = 0;
      cam.resetting = false;
    } else {
      cam.resetting = true;
      cam.az =
        DEFAULT_CAMERA_AZ +
        ((((cam.az - DEFAULT_CAMERA_AZ + Math.PI) % TAU) + TAU) % TAU) -
        Math.PI;
    }
    this.requestRender();
  }

  private emitNowPlaying(next: NowPlayingState): void {
    const prev = this.lastNowPlaying;
    if (
      prev.title === next.title &&
      prev.time === next.time &&
      prev.playing === next.playing
    ) {
      return;
    }
    this.lastNowPlaying = next;
    this.cb.onNowPlaying(next);
  }

  private bindEvents(): void {
    const renderer = this.renderer;
    if (!renderer) return;
    const { signal } = this.eventsAbort;
    const canvas = this.canvas;

    canvas.addEventListener(
      "webglcontextlost",
      (ev) => {
        ev.preventDefault();
        this.cb.onWebglError(
          "WebGL2 context was lost. Reload to restore the 3D deck.",
        );
      },
      { signal },
    );

    window.addEventListener(
      "keydown",
      (ev) => {
        const target = ev.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === "INPUT" ||
          tag === "SELECT" ||
          tag === "TEXTAREA" ||
          tag === "BUTTON" ||
          target?.isContentEditable ||
          target?.closest(
            '.dialkit-root, .dialkit-color-popover, .dialkit-select-dropdown, [role="button"], [role="radio"], [role="slider"], [role="combobox"], [role="option"]',
          )
        ) {
          return;
        }
        if (ev.code === "Space") {
          ev.preventDefault();
          this.toggleMotor();
        } else if (ev.key === "c" || ev.key === "C") {
          this.toggleCue();
        } else if (ev.key === "b" || ev.key === "B") {
          this.knockTable();
        } else if (ev.key === "z" || ev.key === "Z") {
          this.cam.zoomTarget = this.cam.zoomTarget > 0.5 ? 0 : 0.92;
          this.requestRender();
        } else if (ev.key === "r" || ev.key === "R") {
          this.resetView();
        }
      },
      { signal },
    );

    const touches = new Map<number, [number, number]>();
    let drag: ActiveDrag | null = null;
    let lastHoverMode: "none" | "button" | "pitch" = "none";

    const setDraggingAttr = (active: boolean) => {
      this.isPointerDragging = active;
      canvas.dataset.dragging = active ? "true" : "false";
      this.requestRender();
    };

    const updatePitchFromPointer = (clientX: number, clientY: number) => {
      const hit = renderer.pickHorizontalPlane(clientX, clientY, -0.017);
      if (!hit) return;
      const raw = ((-0.11 - hit[1]) / 0.05) * 8;
      const clamped = Math.max(-8, Math.min(8, raw));
      const snapped = Math.abs(clamped) < 0.4 ? 0 : clamped;
      this.pitchPercent = snapped;
      this.postToWorklet({
        t: "speed",
        rpm: SPEED_RPM[this.knobs.speed] * (1 + snapped / 100),
      });
      this.requestRender();
    };

    const armAngleAt = (p: [number, number]) => {
      const a = Math.atan2(p[1] - PIVOT_Y, p[0] - PIVOT_X);
      return a < 0 ? a + TAU : a;
    };
    const currentArmAngle = () => this.tel?.al ?? ARM_REST_ANGLE;

    const finishDrag = (cancelled = false) => {
      if (!drag) return;
      if (drag.type === "button") {
        const control = drag.controlId;
        this.pressedControl = null;
        if (!cancelled && control) {
          if (control === "startStop") {
            this.toggleMotor();
          } else if (control === "speed33") {
            this.cb.onSpeedChange("33");
          } else if (control === "speed45") {
            this.cb.onSpeedChange("45");
          } else if (control === "cueLever") {
            this.toggleCue();
          }
        }
      } else if (drag.type === "pitch") {
        this.pressedControl = null;
      } else if (drag.type === "arm") {
        this.postToWorklet({ t: "hand", on: false });
      } else if (drag.type === "orbit" && drag.tap) {
        this.tappedAt = performance.now();
      } else if (drag.type === "platter") {
        this.postToWorklet({ t: "platter", on: false });
        if (drag.startPoint) {
          const r = Math.hypot(drag.startPoint[0], drag.startPoint[1]);
          if (
            (drag.moved ?? 0) < 0.003 &&
            performance.now() - (drag.t0 ?? 0) < 400 &&
            r > LABEL_RADIUS + 0.002
          ) {
            this.postToWorklet({ t: "cueTo", al: armAngleForRadius(r) });
          }
        }
      }
      drag = null;
      setDraggingAttr(false);
    };

    canvas.addEventListener(
      "pointerdown",
      (ev) => {
        if (
          this.powered &&
          this.audioCtx &&
          this.audioCtx.state !== "running"
        ) {
          void this.audioCtx.resume().catch(() => {});
        }
        try {
          canvas.setPointerCapture(ev.pointerId);
        } catch {
          // Ignore synthetic pointer events
        }
        touches.set(ev.pointerId, [ev.clientX, ev.clientY]);
        if (touches.size === 2) {
          if (drag) drag.tap = false;
          finishDrag(true);
          const pts = Array.from(touches.values());
          const a = pts[0]!;
          const b = pts[1]!;
          drag = {
            type: "pinch",
            d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1,
            z0: this.cam.zoomTarget,
          };
          setDraggingAttr(true);
          return;
        }

        const primary = ev.button === 0 && !ev.shiftKey && !ev.altKey;
        const hitControl = primary
          ? renderer.pickControl(ev.clientX, ev.clientY)
          : null;

        if (hitControl === "pitch") {
          drag = { type: "pitch", controlId: "pitch" };
          this.pressedControl = "pitch";
          updatePitchFromPointer(ev.clientX, ev.clientY);
          setDraggingAttr(true);
          return;
        }
        if (hitControl) {
          drag = { type: "button", controlId: hitControl };
          this.pressedControl = hitControl;
          setDraggingAttr(true);
          return;
        }

        const pArm = renderer.pickHorizontalPlane(
          ev.clientX,
          ev.clientY,
          0.018,
        );
        const pDisc = renderer.pickHorizontalPlane(ev.clientX, ev.clientY, 0);
        const canManipulate = this.started && this.audioReady && primary;

        if (
          canManipulate &&
          pArm &&
          renderer.distanceToTonearm(pArm, currentArmAngle()) <
            (ev.pointerType === "touch" ? 0.03 : 0.012)
        ) {
          const alNow = currentArmAngle();
          drag = { type: "arm", offset: alNow - armAngleAt(pArm) };
          this.postToWorklet({ t: "hand", on: true, al: alNow });
        } else if (
          canManipulate &&
          pDisc &&
          Math.hypot(pDisc[0], pDisc[1]) < DISC_RADIUS
        ) {
          drag = {
            type: "platter",
            ang: Math.atan2(pDisc[1], pDisc[0]),
            moved: 0,
            t0: performance.now(),
            startPoint: pDisc,
          };
          this.postToWorklet({ t: "platter", on: true });
        } else {
          drag = {
            type: "orbit",
            x: ev.clientX,
            y: ev.clientY,
            x0: ev.clientX,
            y0: ev.clientY,
            tap: !this.powered && ev.button === 0,
          };
        }
        setDraggingAttr(true);
      },
      { signal },
    );

    canvas.addEventListener(
      "pointermove",
      (ev) => {
        if (touches.has(ev.pointerId)) {
          touches.set(ev.pointerId, [ev.clientX, ev.clientY]);
        }
        if (!drag) {
          if (ev.pointerType === "mouse") {
            const hovered = renderer.pickControl(ev.clientX, ev.clientY);
            const nextMode: "none" | "button" | "pitch" =
              hovered === "pitch" ? "pitch" : hovered ? "button" : "none";
            if (nextMode !== lastHoverMode) {
              lastHoverMode = nextMode;
              canvas.dataset.hoverControl = nextMode;
            }
          }
          return;
        }
        const cam = this.cam;
        if (drag.type === "pitch") {
          updatePitchFromPointer(ev.clientX, ev.clientY);
        } else if (drag.type === "button") {
          const over = renderer.pickControl(ev.clientX, ev.clientY);
          this.pressedControl =
            over === drag.controlId ? drag.controlId! : null;
        } else if (drag.type === "pinch") {
          const pts = Array.from(touches.values());
          if (pts.length >= 2) {
            const a = pts[0]!;
            const b = pts[1]!;
            const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
            cam.zoomTarget = Math.max(
              -0.8,
              Math.min(
                0.985,
                (drag.z0 ?? 0) + 0.6 * Math.log(dist / (drag.d0 ?? 1)),
              ),
            );
          }
        } else if (drag.type === "orbit") {
          cam.az -= (ev.clientX - (drag.x ?? ev.clientX)) * 0.006;
          cam.el = Math.max(
            0.02,
            Math.min(
              1.55,
              cam.el + (ev.clientY - (drag.y ?? ev.clientY)) * 0.006,
            ),
          );
          cam.resetting = false;
          drag.x = ev.clientX;
          drag.y = ev.clientY;
          if (
            Math.hypot(
              ev.clientX - (drag.x0 ?? 0),
              ev.clientY - (drag.y0 ?? 0),
            ) > 6
          ) {
            drag.tap = false;
          }
        } else if (drag.type === "arm") {
          const pArm = renderer.pickHorizontalPlane(
            ev.clientX,
            ev.clientY,
            0.018,
          );
          if (pArm) {
            this.postToWorklet({
              t: "hand",
              on: true,
              al: armAngleAt(pArm) + (drag.offset ?? 0),
            });
          }
        } else if (drag.type === "platter") {
          const pDisc = renderer.pickHorizontalPlane(ev.clientX, ev.clientY, 0);
          if (!pDisc) return;
          const a = Math.atan2(pDisc[1], pDisc[0]);
          let delta = a - (drag.ang ?? a);
          if (delta > Math.PI) delta -= TAU;
          else if (delta < -Math.PI) delta += TAU;
          drag.ang = a;
          drag.moved =
            (drag.moved ?? 0) +
            Math.abs(delta) * Math.hypot(pDisc[0], pDisc[1]);
          this.postToWorklet({ t: "platterMove", d: -delta });
        }
      },
      { signal },
    );

    canvas.addEventListener(
      "pointerup",
      (ev) => {
        touches.delete(ev.pointerId);
        finishDrag(false);
      },
      { signal },
    );
    canvas.addEventListener(
      "pointercancel",
      (ev) => {
        touches.delete(ev.pointerId);
        finishDrag(true);
      },
      { signal },
    );

    canvas.addEventListener(
      "dblclick",
      (ev) => {
        if (renderer.pickControl(ev.clientX, ev.clientY) === "pitch") {
          this.pitchPercent = 0;
          this.postToWorklet({
            t: "speed",
            rpm: SPEED_RPM[this.knobs.speed],
          });
          this.requestRender();
        }
      },
      { signal },
    );

    const onTapGesture = () => {
      if (
        !this.powered &&
        this.tappedAt > 0 &&
        performance.now() - this.tappedAt < 800
      ) {
        this.tappedAt = 0;
        void this.powerOn();
      }
    };
    canvas.addEventListener("click", onTapGesture, { signal });
    canvas.addEventListener("touchend", onTapGesture, { signal });
    canvas.addEventListener("contextmenu", (ev) => ev.preventDefault(), {
      signal,
    });
    canvas.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const step = ev.ctrlKey ? 0.01 : 0.0015;
        this.cam.zoomTarget = Math.max(
          -0.8,
          Math.min(0.985, this.cam.zoomTarget - ev.deltaY * step),
        );
        this.requestRender();
      },
      { passive: false, signal },
    );
  }

  private readonly tick = (): void => {
    this.rafId = 0;
    const renderer = this.renderer;
    if (!renderer || !this.isVisible || this.disposed) {
      return;
    }

    this.renderDirty = false;
    const cam = this.cam;
    const t = this.tel;
    const dt = t ? Math.min(0.1, (performance.now() - this.tRecv) / 1000) : 0;

    if (this.reducedMotion) {
      cam.zoom = cam.zoomTarget;
    } else {
      cam.zoom += (cam.zoomTarget - cam.zoom) * 0.12;
      if (Math.abs(cam.zoomTarget - cam.zoom) < 1e-4) {
        cam.zoom = cam.zoomTarget;
      }
    }

    if (cam.resetting) {
      cam.az += (DEFAULT_CAMERA_AZ - cam.az) * 0.12;
      cam.el += (DEFAULT_CAMERA_EL - cam.el) * 0.12;
      if (
        Math.abs(cam.az - DEFAULT_CAMERA_AZ) < 1e-3 &&
        Math.abs(cam.el - DEFAULT_CAMERA_EL) < 1e-3
      ) {
        cam.az = DEFAULT_CAMERA_AZ;
        cam.el = DEFAULT_CAMERA_EL;
        cam.resetting = false;
      }
    }

    const moved =
      Math.abs(cam.zoomTarget) > 0.01 ||
      Math.abs(cam.az - DEFAULT_CAMERA_AZ) > 0.01 ||
      Math.abs(cam.el - DEFAULT_CAMERA_EL) > 0.01;
    if (moved !== this.prevCameraMoved) {
      this.prevCameraMoved = moved;
      this.cb.onCameraMoved(moved);
    }

    const k = this.knobs;
    renderer.draw({
      thp: t ? t.thp + t.wp * dt : 0,
      al: t ? t.al : ARM_REST_ANGLE,
      zt: t ? t.zb + t.ze : 5e-3,
      ze: t ? t.ze : 0,
      xi: t ? t.xi : 0,
      cueUp: this.cue,
      zoom: cam.zoom,
      az: cam.az,
      el: cam.el,
      motor: this.motor,
      rpm: SPEED_RPM[k.speed] * (1 + this.pitchPercent / 100),
      pitchPercent: this.pitchPercent,
      isLightAppearance: !this.isDark,
      colorVinyl: k.colorVinyl,
      vinylColorRgb: this.vinylRgb,
      vinylColorAlpha: this.vinylAlpha,
      vinylStyle: k.vinylStyle,
      deckFinish: k.deckFinish,
      pressedControl: this.pressedControl,
      timeSec: performance.now() / 1000,
    });

    if (!this.firstFrameDrawn) {
      this.firstFrameDrawn = true;
      this.cb.onCanvasReady();
      // Start fetching & mastering the default record only after frame 1 paints
      // so network/decoding/worker never contend with WebGL startup.
      if (!this.defaultPresetStarted && this.defaultPresetTimerId === 0) {
        this.defaultPresetTimerId = window.setTimeout(() => {
          this.defaultPresetTimerId = 0;
          this.ensureDefaultPresetLoading();
        }, 80);
      }
    }

    this.loopFrameIndex++;
    if (this.loopFrameIndex % 3 === 0 && t) {
      const down = t.hc < 40e-6;
      const now = performance.now();
      if (down) this.lastDown = now;
      const showHud = down || (this.lastDown > 0 && now - this.lastDown < 3000);
      if (showHud !== this.hudOn || showHud) {
        this.hudOn = showHud;
        this.cb.onHudUpdate(showHud, showHud ? t : null, this.grooveView);
      }
    }

    if (this.loopFrameIndex % 6 === 0 && t) {
      const down = t.hc < 40e-6;
      const activeRec =
        this.activeRec &&
        this.activeRec.pick === this.pickId &&
        t.recSeq === this.activeRec.seq &&
        (this.activeRec.lifted ||= !down)
          ? this.activeRec
          : null;
      const track =
        activeRec && down && !Number.isNaN(t.xg)
          ? activeRec.tracks.find(
              (tr) => t.theta >= tr.theta0 && t.theta < tr.theta1,
            )
          : null;

      if (track) {
        const elapsed = formatTime((t.theta - track.theta0) / OMEGA_33);
        const total = formatTime((track.theta1 - track.theta0) / OMEGA_33);
        const spinning = (Math.abs(t.wp) * 60) / TAU > 5;
        this.emitNowPlaying({
          title: track.title,
          time: `${elapsed} / ${total}`,
          playing: spinning,
        });
      } else if (activeRec) {
        const lastTrack = activeRec.tracks[activeRec.tracks.length - 1];
        const firstTrack = activeRec.tracks[0];
        const zone = !down
          ? ""
          : Number.isNaN(t.xg)
            ? "off groove"
            : t.theta >= activeRec.thetaLock
              ? "run-out"
              : lastTrack && t.theta > lastTrack.theta1
                ? "lead-out"
                : firstTrack && t.theta < firstTrack.theta0
                  ? "lead-in"
                  : "between tracks";
        this.emitNowPlaying({
          title: this.recordLabelTitle,
          time: zone,
          playing: false,
        });
      }
    }

    const keepRunning =
      this.renderDirty ||
      this.motor ||
      this.isPointerDragging ||
      this.pressedControl !== null ||
      cam.resetting ||
      Math.abs(cam.zoomTarget - cam.zoom) > 1e-4 ||
      !renderer.isCueSettled(this.cue) ||
      this.hudOn ||
      (t !== null && Math.abs(t.wp) > 0.002);

    if (keepRunning && this.isVisible && !this.disposed) {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearCueTimer();
    if (this.defaultPresetTimerId !== 0) {
      window.clearTimeout(this.defaultPresetTimerId);
      this.defaultPresetTimerId = 0;
    }
    window.cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.observer?.disconnect();
    this.resizeObserver?.disconnect();
    this.eventsAbort.abort();
    this.presetFetchAbort?.abort();
    this.presetFetchAbort = null;
    if (this.motionQuery && this.onMotionChange) {
      this.motionQuery.removeEventListener("change", this.onMotionChange);
    }
    this.worker?.terminate();
    this.worker = null;
    this.workletNode?.disconnect();
    this.workletNode = null;
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.audioInitPromise = null;
    this.renderer?.dispose();
  }
}
