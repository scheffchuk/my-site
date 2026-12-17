import {
  DEFAULT_CAMERA_AZ,
  DEFAULT_CAMERA_EL,
  DEFAULT_RECORD_ID,
  DISC_RADIUS,
  hexToLinearRgb,
  LABEL_RADIUS,
  LEADIN_RADIUS,
  OMEGA_33,
  PIVOT_X,
  PIVOT_Y,
  RECORD_PRESETS,
  SPEED_RPM,
  TAU,
} from "./data";
import { ARM_REST_ANGLE, armAngleForRadius } from "./dsp-math";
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
  private readonly motionQuery: MediaQueryList | null = null;
  private readonly onMotionChange: ((ev: MediaQueryListEvent) => void) | null =
    null;

  private worker: Worker | null = null;
  private audioCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private audioInitPromise: Promise<void> | null = null;
  private presetFetchAbort: AbortController | null = null;

  private knobs: VinylDialKnobs;
  private vinylRgb: [number, number, number];
  private isDark: boolean;
  private reducedMotion = false;
  private isVisible = true;
  private disposed = false;
  private rafId = 0;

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
    this.vinylRgb = hexToLinearRgb(initialKnobs.vinylColor);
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
      this.renderer = new TurntableRenderer(canvas);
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

    // Start mastering default 48 kHz record in the background
    this.selectPreset(DEFAULT_RECORD_ID);

    // Warm up AudioWorklet (stays suspended until user gesture)
    this.ensureAudioEngine().catch(() => {});

    this.bindEvents();
    this.observer = new IntersectionObserver(
      (entries) => {
        const visible = entries[0]?.isIntersecting ?? true;
        this.isVisible = visible;
        if (visible && this.rafId === 0 && !this.disposed) {
          this.startLoop();
        }
      },
      { threshold: 0.01 },
    );
    this.observer.observe(this.stage);
    this.startLoop();
  }

  updateProps(knobs: VinylDialKnobs, isDark: boolean): void {
    const prev = this.knobs;
    this.knobs = knobs;
    this.isDark = isDark;
    if (prev.vinylColor !== knobs.vinylColor) {
      this.vinylRgb = hexToLinearRgb(knobs.vinylColor);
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

  private setMotorState(on: boolean): void {
    this.motor = on;
    this.postToWorklet({ t: "motor", on });
  }

  private cueStartPlay(): void {
    this.setMotorState(true);
    window.setTimeout(() => {
      if (this.disposed) return;
      this.postToWorklet({
        t: "cueTo",
        al: armAngleForRadius(LEADIN_RADIUS - 0.0012),
      });
    }, 360);
  }

  private tryBeginPlayback(): void {
    if (!this.powered || !this.audioReady || !this.loaded || this.started) {
      return;
    }
    this.started = true;
    this.cb.onPowerState("on");
    this.cueStartPlay();
  }

  private sendPendingRecordToWorklet(): void {
    if (!this.audioReady || !this.pendingRec) return;
    const rec = this.pendingRec;
    this.pendingRec = null;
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
    this.renderer?.setRecord(rec, modMap, this.catalogNo);
    this.pendingRec = rec;
    this.pendingPick = id;
    this.cb.onStatusMessage(
      rec.truncated ? 'Side length reached — trimmed to fit 12" disc.' : "",
    );
    this.sendPendingRecordToWorklet();
  }

  private ensureWorker(): Worker | null {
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
          this.cb.onStatusMessage(`Mastering error: ${data.msg}`);
        } else if (data.t === "done") {
          this.applyMasteredRecord(data.rec, data.modMap, data.id);
        }
      };
      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  private runMasteringFallback(
    tracks: RawStereoTrack[],
    cond: PressingCondition,
    seed: number,
    id: number,
  ): void {
    window.setTimeout(() => {
      if (this.disposed || id !== this.pickId) return;
      const rec = cutGrooves(tracks, 48000, { maxExtra: 160e-6 });
      pressRecord(rec, cond, seed);
      const modMap = buildModulationMap(rec);
      this.applyMasteredRecord(rec, modMap, id);
    }, 20);
  }

  selectPreset(presetId: RecordPresetId, customSeed?: number): void {
    const preset =
      RECORD_PRESETS.find((r) => r.id === presetId) ?? RECORD_PRESETS[0]!;
    const myPick = ++this.pickId;
    this.presetFetchAbort?.abort();
    this.presetFetchAbort = null;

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
          const decoded = await new OfflineAudioContext(
            2,
            1,
            48000,
          ).decodeAudioData(arrayBuffer);
          if (this.disposed || myPick !== this.pickId) return;

          const L = decoded.getChannelData(0).slice();
          const R =
            decoded.numberOfChannels > 1
              ? decoded.getChannelData(1).slice()
              : L.slice();
          const tracks: RawStereoTrack[] = [
            { L, R, title: preset.tracks[0] ?? preset.title },
          ];

          const worker = this.ensureWorker();
          if (worker) {
            worker.postMessage(
              { t: "tracks", id: myPick, tracks, fs: 48000, cond, seed },
              [L.buffer, R.buffer],
            );
          } else {
            this.cb.onStatusMessage("Cutting lacquer grooves…");
            this.runMasteringFallback(tracks, cond, seed, myPick);
          }
        } catch (err) {
          if (
            this.disposed ||
            abortController.signal.aborted ||
            myPick !== this.pickId
          ) {
            return;
          }
          this.cb.onStatusMessage(
            `Could not load record: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      })();
      return;
    }

    const synthPresetId = preset.id as SynthPresetId;
    const worker = this.ensureWorker();
    if (worker) {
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

  async cutFiles(files: FileList): Promise<void> {
    const audioFiles = Array.from(files).filter(
      (file) =>
        file.type.startsWith("audio/") ||
        /\.(mp3|wav|flac|m4a|ogg|aiff?)$/i.test(file.name),
    );
    if (audioFiles.length === 0) return;

    this.presetFetchAbort?.abort();
    this.presetFetchAbort = null;
    this.cb.onStatusMessage("Decoding audio…");

    const decodedResults = await Promise.all(
      audioFiles.map(async (file): Promise<RawStereoTrack | null> => {
        try {
          const decoded = await new OfflineAudioContext(
            2,
            1,
            48000,
          ).decodeAudioData(await file.arrayBuffer());
          const L = decoded.getChannelData(0).slice();
          const R =
            decoded.numberOfChannels > 1
              ? decoded.getChannelData(1).slice()
              : L.slice();
          return {
            L,
            R,
            title: file.name.replace(/\.[^.]+$/, ""),
          };
        } catch {
          return null;
        }
      }),
    );

    if (this.disposed) return;
    const tracks = decodedResults.filter(
      (tr): tr is RawStereoTrack => tr !== null,
    );
    if (tracks.length === 0) {
      this.cb.onStatusMessage("Could not decode that audio file.");
      return;
    }

    const transfer: Transferable[] = [];
    for (const tr of tracks) {
      transfer.push(tr.L.buffer, tr.R.buffer);
    }

    const myPick = ++this.pickId;
    this.activeRecordId = "custom";
    this.recordLabelTitle = tracks[0]?.title || "Custom Cut";
    this.catalogNo = "CUSTOM";
    this.cb.onActiveRecord("custom");
    this.emitNowPlaying({
      title: this.recordLabelTitle,
      time: "",
      playing: false,
    });

    const cond = knobsToCondition(this.knobs);
    const seed = 1 + Math.floor(Math.random() * 1e6);
    const worker = this.ensureWorker();
    if (worker) {
      worker.postMessage(
        { t: "tracks", id: myPick, tracks, fs: 48000, cond, seed },
        transfer,
      );
    } else {
      this.runMasteringFallback(tracks, cond, seed, myPick);
    }
  }

  private ensureAudioEngine(): Promise<void> {
    if (this.audioInitPromise) return this.audioInitPromise;
    this.audioInitPromise = (async () => {
      const ctx = new AudioContext({ latencyHint: "interactive" });
      this.audioCtx = ctx;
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
      node.port.onmessage = (
        ev: MessageEvent<
          | ({ t: "tel" } & TurntableTelemetry)
          | { t: "ready"; os: number; fs: number }
        >,
      ) => {
        if (this.disposed) return;
        const msg = ev.data;
        if (msg.t === "tel") {
          this.tel = msg;
          this.tRecv = performance.now();
          if (msg.view) this.grooveView = msg.view;
          this.cue = msg.cueUp;
        } else if (msg.t === "ready") {
          this.audioReady = true;
          this.pushAudioParams();
          this.sendPendingRecordToWorklet();
          this.tryBeginPlayback();
        }
      };
      node.connect(ctx.destination);
      if (!this.powered && ctx.state === "running") {
        await ctx.suspend();
      }
    })().catch((err) => {
      this.audioInitPromise = null;
      this.audioCtx = null;
      this.workletNode = null;
      throw err;
    });
    return this.audioInitPromise;
  }

  async powerOn(): Promise<void> {
    if (this.powered || this.disposed) return;
    this.powered = true;
    this.cb.onPowerState("busy");
    try {
      if (this.audioCtx) {
        this.audioCtx.resume().catch(() => {});
      }
      await this.ensureAudioEngine();
      const ctx = this.audioCtx;
      if (ctx && ctx.state !== "running") {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 3000)),
        ]);
      }
      if (!ctx || ctx.state !== "running") {
        throw new Error("Audio context did not resume");
      }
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
    this.setMotorState(!this.motor);
  }

  toggleCue(): void {
    if (!this.powered) {
      void this.powerOn();
      return;
    }
    this.postToWorklet({ t: "cue", up: !this.cue });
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
        const tag = (ev.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
        if (ev.code === "Space") {
          ev.preventDefault();
          this.toggleMotor();
        } else if (ev.key === "c" || ev.key === "C") {
          if (this.powered) this.postToWorklet({ t: "cue", up: !this.cue });
        } else if (ev.key === "b" || ev.key === "B") {
          this.knockTable();
        } else if (ev.key === "z" || ev.key === "Z") {
          this.cam.zoomTarget = this.cam.zoomTarget > 0.5 ? 0 : 0.92;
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
      canvas.dataset.dragging = active ? "true" : "false";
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
      },
      { passive: false, signal },
    );
  }

  private startLoop(): void {
    const renderer = this.renderer;
    if (!renderer) return;

    let frameIndex = 0;
    let prevCameraMoved = false;
    let firstFrameDrawn = false;

    const tick = () => {
      if (!this.isVisible || this.disposed) {
        this.rafId = 0;
        return;
      }
      this.rafId = window.requestAnimationFrame(tick);

      const cam = this.cam;
      const t = this.tel;
      const dt = t ? Math.min(0.1, (performance.now() - this.tRecv) / 1000) : 0;

      if (this.reducedMotion) {
        cam.zoom = cam.zoomTarget;
      } else {
        cam.zoom += (cam.zoomTarget - cam.zoom) * 0.12;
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
      if (moved !== prevCameraMoved) {
        prevCameraMoved = moved;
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
        vinylStyle: k.vinylStyle,
        deckFinish: k.deckFinish,
        pressedControl: this.pressedControl,
        timeSec: performance.now() / 1000,
      });

      if (!firstFrameDrawn) {
        firstFrameDrawn = true;
        this.cb.onCanvasReady();
      }

      frameIndex++;
      if (frameIndex % 3 === 0 && t) {
        const down = t.hc < 40e-6;
        const now = performance.now();
        if (down) this.lastDown = now;
        const showHud =
          down || (this.lastDown > 0 && now - this.lastDown < 3000);
        if (showHud !== this.hudOn || showHud) {
          this.hudOn = showHud;
          this.cb.onHudUpdate(showHud, showHud ? t : null, this.grooveView);
        }
      }

      if (frameIndex % 6 === 0 && t) {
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
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.observer?.disconnect();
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
