"use client";

import { Button } from "@ui-sdk/react/button";
import { Power } from "lucide-react";
import {
  type DragEvent,
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
import { GrooveHud } from "./groove-hud";
import {
  buildInitialDiscPreview,
  buildModulationMap,
  cutGrooves,
  pressRecord,
} from "./lathe-press";
import { RecordShelfPopover } from "./record-shelf-popover";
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
import { VinylFallback } from "./vinyl-fallback";
import styles from "./vinyl-turntable.module.css";
import { createTurntableWorkletUrl } from "./worklet-engine";

export interface TurntableActions {
  toggleMotor: () => void;
  toggleCue: () => void;
  knockTable: () => void;
  repress: () => void;
}

interface TurntableStageProps {
  knobs: VinylDialKnobs;
  isDark: boolean;
  actionsRef: MutableRefObject<TurntableActions | null>;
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

export function TurntableStage({
  knobs,
  isDark,
  actionsRef,
  onSpeedChange,
}: TurntableStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<TurntableRenderer | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const audioInitPromiseRef = useRef<Promise<void> | null>(null);
  const presetFetchAbortRef = useRef<AbortController | null>(null);
  const reducedMotionRef = useRef(false);
  const isVisibleRef = useRef(true);

  const knobsRef = useRef(knobs);
  knobsRef.current = knobs;
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const onSpeedChangeRef = useRef(onSpeedChange);
  onSpeedChangeRef.current = onSpeedChange;

  const vinylRgb = useMemo(
    () => hexToLinearRgb(knobs.vinylColor),
    [knobs.vinylColor],
  );
  const vinylRgbRef = useRef(vinylRgb);
  vinylRgbRef.current = vinylRgb;

  const [webglError, setWebglError] = useState<string | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [hoverControl, setHoverControl] = useState<"none" | "button" | "pitch">(
    "none",
  );
  const [powerState, setPowerState] = useState<"idle" | "busy" | "on">("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [activeRecordId, setActiveRecordId] = useState<
    RecordPresetId | "custom"
  >(DEFAULT_RECORD_ID);
  const [cameraMoved, setCameraMoved] = useState(false);
  const [hudVisible, setHudVisible] = useState(false);
  const [hudTelemetry, setHudTelemetry] = useState<TurntableTelemetry | null>(
    null,
  );
  const [hudGrooveView, setHudGrooveView] = useState<Float32Array | null>(null);
  const defaultPreset =
    RECORD_PRESETS.find((r) => r.id === DEFAULT_RECORD_ID) ??
    RECORD_PRESETS[0]!;

  const [nowPlaying, setNowPlaying] = useState<{
    title: string;
    time: string;
    playing: boolean;
  }>({
    title: defaultPreset.title,
    time: "",
    playing: false,
  });

  // Mutable simulation & interaction state read inside the RAF loop
  const simRef = useRef<{
    tel: TurntableTelemetry | null;
    tRecv: number;
    grooveView: Float32Array | null;
    lastDown: number;
    hudOn: boolean;
    motor: boolean;
    cue: boolean;
    audioReady: boolean;
    powered: boolean;
    started: boolean;
    loaded: boolean;
    pickId: number;
    pendingRec: CutRecord | null;
    pendingPick: number;
    recSeq: number;
    activeRec: {
      tracks: TrackMark[];
      thetaLock: number;
      pick: number;
      seq: number;
      lifted: boolean;
    } | null;
    recordLabelTitle: string;
    catalogNo: string;
    cam: CameraOrbitState;
    tappedAt: number;
    pitchPercent: number;
    pressedControl: DeckControlId | null;
  }>({
    tel: null,
    tRecv: 0,
    grooveView: null,
    lastDown: 0,
    hudOn: false,
    motor: false,
    cue: true,
    audioReady: false,
    powered: false,
    started: false,
    loaded: false,
    pickId: 0,
    pendingRec: null,
    pendingPick: 0,
    recSeq: 0,
    activeRec: null,
    recordLabelTitle: defaultPreset.title,
    catalogNo: defaultPreset.catalogNo,
    cam: {
      az: DEFAULT_CAMERA_AZ,
      el: DEFAULT_CAMERA_EL,
      zoom: 0,
      zoomTarget: 0,
      resetting: false,
    },
    tappedAt: 0,
    pitchPercent: 0,
    pressedControl: null,
  });

  const postToWorklet = useCallback(
    (msg: Record<string, unknown>, transfer?: Transferable[]) => {
      const node = workletNodeRef.current;
      if (!node) return;
      if (transfer && transfer.length > 0) {
        node.port.postMessage(msg, transfer);
      } else {
        node.port.postMessage(msg);
      }
    },
    [],
  );

  const pushAudioParams = useCallback(() => {
    const k = knobsRef.current;
    postToWorklet({
      t: "set",
      volume: 0.8 * k.volume,
      stylus: k.cartridge.stylus,
      vtf: k.cartridge.trackingForce,
      antiskate: k.cartridge.antiSkate,
      hum: k.cartridge.mainsHum,
    });
    postToWorklet({
      t: "speed",
      rpm: SPEED_RPM[k.speed] * (1 + simRef.current.pitchPercent / 100),
    });
  }, [postToWorklet]);

  const setMotorState = useCallback(
    (on: boolean) => {
      simRef.current.motor = on;
      postToWorklet({ t: "motor", on });
    },
    [postToWorklet],
  );

  const cueStartPlay = useCallback(() => {
    setMotorState(true);
    window.setTimeout(() => {
      postToWorklet({
        t: "cueTo",
        al: armAngleForRadius(LEADIN_RADIUS - 0.0012),
      });
    }, 360);
  }, [postToWorklet, setMotorState]);

  const tryBeginPlayback = useCallback(() => {
    const s = simRef.current;
    if (!s.powered || !s.audioReady || !s.loaded || s.started) return;
    s.started = true;
    setPowerState("on");
    cueStartPlay();
  }, [cueStartPlay]);

  const sendPendingRecordToWorklet = useCallback(() => {
    const s = simRef.current;
    if (!s.audioReady || !s.pendingRec) return;
    const rec = s.pendingRec;
    s.pendingRec = null;
    s.recSeq += 1;
    s.activeRec = {
      tracks: rec.tracks,
      thetaLock: rec.thetaLock,
      pick: s.pendingPick,
      seq: s.recSeq,
      lifted: false,
    };
    postToWorklet({ t: "cue", up: true });
    postToWorklet({ t: "record", rec, seq: s.recSeq }, [
      rec.wallIn.buffer,
      rec.wallOut.buffer,
    ]);
    s.loaded = true;
    if (s.started) {
      cueStartPlay();
    } else {
      tryBeginPlayback();
    }
  }, [cueStartPlay, postToWorklet, tryBeginPlayback]);

  const applyMasteredRecord = useCallback(
    (rec: CutRecord, modMap: ModulationMap, id: number) => {
      const s = simRef.current;
      if (id !== s.pickId) return;
      rendererRef.current?.setRecord(rec, modMap, s.catalogNo);
      s.pendingRec = rec;
      s.pendingPick = id;
      setStatusMessage(
        rec.truncated ? 'Side length reached — trimmed to fit 12" disc.' : "",
      );
      sendPendingRecordToWorklet();
    },
    [sendPendingRecordToWorklet],
  );

  const ensureWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;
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
        if (data.id !== simRef.current.pickId) return;
        if (data.t === "status") {
          setStatusMessage(`${data.msg}…`);
        } else if (data.t === "error") {
          setStatusMessage(`Mastering error: ${data.msg}`);
        } else if (data.t === "done") {
          applyMasteredRecord(data.rec, data.modMap, data.id);
        }
      };
      workerRef.current = worker;
      return worker;
    } catch {
      return null;
    }
  }, [applyMasteredRecord]);

  const runMasteringFallback = useCallback(
    (
      tracks: RawStereoTrack[],
      cond: PressingCondition,
      seed: number,
      id: number,
    ) => {
      window.setTimeout(() => {
        if (id !== simRef.current.pickId) return;
        const rec = cutGrooves(tracks, 48000, { maxExtra: 160e-6 });
        pressRecord(rec, cond, seed);
        const modMap = buildModulationMap(rec);
        applyMasteredRecord(rec, modMap, id);
      }, 20);
    },
    [applyMasteredRecord],
  );

  const masterPresetRecord = useCallback(
    (presetId: RecordPresetId, customSeed?: number) => {
      const preset =
        RECORD_PRESETS.find((r) => r.id === presetId) ?? RECORD_PRESETS[0]!;
      const s = simRef.current;
      const myPick = ++s.pickId;
      presetFetchAbortRef.current?.abort();
      presetFetchAbortRef.current = null;

      s.recordLabelTitle = preset.title;
      s.catalogNo = preset.catalogNo;
      setActiveRecordId(preset.id);
      setNowPlaying({ title: preset.title, time: "", playing: false });
      const cond = knobsToCondition(knobsRef.current);
      const seed = customSeed ?? preset.seed;

      if (preset.audioUrl) {
        const abortController = new AbortController();
        presetFetchAbortRef.current = abortController;
        setStatusMessage("Loading audio…");

        void (async () => {
          try {
            const response = await fetch(preset.audioUrl!, {
              signal: abortController.signal,
            });
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}`);
            }
            const arrayBuffer = await response.arrayBuffer();
            if (myPick !== simRef.current.pickId) return;

            setStatusMessage("Decoding audio…");
            const decoded = await new OfflineAudioContext(
              2,
              1,
              48000,
            ).decodeAudioData(arrayBuffer);
            if (myPick !== simRef.current.pickId) return;

            const L = decoded.getChannelData(0).slice();
            const R =
              decoded.numberOfChannels > 1
                ? decoded.getChannelData(1).slice()
                : L.slice();
            const tracks: RawStereoTrack[] = [
              { L, R, title: preset.tracks[0] ?? preset.title },
            ];

            const worker = ensureWorker();
            if (worker) {
              worker.postMessage(
                { t: "tracks", id: myPick, tracks, fs: 48000, cond, seed },
                [L.buffer, R.buffer],
              );
            } else {
              setStatusMessage("Cutting lacquer grooves…");
              runMasteringFallback(tracks, cond, seed, myPick);
            }
          } catch (err) {
            if (
              abortController.signal.aborted ||
              myPick !== simRef.current.pickId
            ) {
              return;
            }
            setStatusMessage(
              `Could not load record: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        })();
        return;
      }

      const synthPresetId = preset.id as SynthPresetId;
      const worker = ensureWorker();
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
        setStatusMessage("Cutting lacquer grooves…");
        runMasteringFallback(
          synthesizePresetTracks(synthPresetId, 48000),
          cond,
          seed,
          myPick,
        );
      }
    },
    [ensureWorker, runMasteringFallback],
  );

  const repressCurrent = useCallback(() => {
    const s = simRef.current;
    const cond = knobsToCondition(knobsRef.current);
    const seed = 1 + Math.floor(Math.random() * 1e6);
    const worker = ensureWorker();
    if (worker && s.loaded) {
      const myPick = ++s.pickId;
      setStatusMessage("Pressing fresh copy…");
      worker.postMessage({ t: "repress", id: myPick, cond, seed });
    } else if (activeRecordId !== "custom") {
      masterPresetRecord(activeRecordId, seed);
    }
  }, [activeRecordId, ensureWorker, masterPresetRecord]);

  const cutDroppedFiles = useCallback(
    async (files: FileList) => {
      const audioFiles = Array.from(files).filter(
        (file) =>
          file.type.startsWith("audio/") ||
          /\.(mp3|wav|flac|m4a|ogg|aiff?)$/i.test(file.name),
      );
      if (audioFiles.length === 0) return;

      presetFetchAbortRef.current?.abort();
      presetFetchAbortRef.current = null;
      setStatusMessage("Decoding audio…");
      const tracks: RawStereoTrack[] = [];
      const transfer: Transferable[] = [];

      for (const file of audioFiles) {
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
          tracks.push({
            L,
            R,
            title: file.name.replace(/\.[^.]+$/, ""),
          });
          transfer.push(L.buffer, R.buffer);
        } catch {
          // Skip undecodable files
        }
      }

      if (tracks.length === 0) {
        setStatusMessage("Could not decode that audio file.");
        return;
      }

      const s = simRef.current;
      const myPick = ++s.pickId;
      s.recordLabelTitle = tracks[0]?.title || "Custom Cut";
      s.catalogNo = "CUSTOM";
      setActiveRecordId("custom");
      setNowPlaying({ title: s.recordLabelTitle, time: "", playing: false });

      const cond = knobsToCondition(knobsRef.current);
      const seed = 1 + Math.floor(Math.random() * 1e6);
      const worker = ensureWorker();
      if (worker) {
        worker.postMessage(
          { t: "tracks", id: myPick, tracks, fs: 48000, cond, seed },
          transfer,
        );
      } else {
        runMasteringFallback(tracks, cond, seed, myPick);
      }
    },
    [ensureWorker, runMasteringFallback],
  );

  const ensureAudioEngine = useCallback(() => {
    if (audioInitPromiseRef.current) return audioInitPromiseRef.current;
    audioInitPromiseRef.current = (async () => {
      const ctx = new AudioContext({ latencyHint: "interactive" });
      audioCtxRef.current = ctx;
      const workletUrl = createTurntableWorkletUrl();
      workletUrlRef.current = workletUrl;
      await ctx.audioWorklet.addModule(workletUrl);
      const node = new AudioWorkletNode(ctx, "vinyl-turntable", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      workletNodeRef.current = node;
      node.port.onmessage = (
        ev: MessageEvent<
          | ({ t: "tel" } & TurntableTelemetry)
          | { t: "ready"; os: number; fs: number }
        >,
      ) => {
        const msg = ev.data;
        if (msg.t === "tel") {
          const s = simRef.current;
          s.tel = msg;
          s.tRecv = performance.now();
          if (msg.view) s.grooveView = msg.view;
          s.cue = msg.cueUp;
        } else if (msg.t === "ready") {
          simRef.current.audioReady = true;
          pushAudioParams();
          sendPendingRecordToWorklet();
          tryBeginPlayback();
        }
      };
      node.connect(ctx.destination);
      if (!simRef.current.powered && ctx.state === "running") {
        await ctx.suspend();
      }
    })().catch((err) => {
      audioInitPromiseRef.current = null;
      audioCtxRef.current = null;
      workletNodeRef.current = null;
      throw err;
    });
    return audioInitPromiseRef.current;
  }, [pushAudioParams, sendPendingRecordToWorklet, tryBeginPlayback]);

  const handlePowerOn = useCallback(async () => {
    const s = simRef.current;
    if (s.powered) return;
    s.powered = true;
    setPowerState("busy");
    try {
      if (audioCtxRef.current) {
        audioCtxRef.current.resume().catch(() => {});
      }
      await ensureAudioEngine();
      const ctx = audioCtxRef.current;
      if (ctx && ctx.state !== "running") {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 3000)),
        ]);
      }
      if (!ctx || ctx.state !== "running") {
        throw new Error("Audio context did not resume");
      }
      tryBeginPlayback();
    } catch {
      s.powered = false;
      setPowerState("idle");
      setStatusMessage("Click again to start Web Audio.");
    }
  }, [ensureAudioEngine, tryBeginPlayback]);

  const handleResetView = useCallback(() => {
    const cam = simRef.current.cam;
    cam.zoomTarget = 0;
    if (reducedMotionRef.current) {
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
  }, []);

  // Expose imperative actions to DialKit
  useEffect(() => {
    actionsRef.current = {
      toggleMotor: () => {
        if (!simRef.current.powered) {
          void handlePowerOn();
          return;
        }
        setMotorState(!simRef.current.motor);
      },
      toggleCue: () => {
        if (!simRef.current.powered) {
          void handlePowerOn();
          return;
        }
        postToWorklet({ t: "cue", up: !simRef.current.cue });
      },
      knockTable: () => {
        if (!simRef.current.powered) return;
        postToWorklet({ t: "bump", s: 1 });
      },
      repress: () => {
        repressCurrent();
      },
    };
    return () => {
      actionsRef.current = null;
    };
  }, [actionsRef, handlePowerOn, postToWorklet, repressCurrent, setMotorState]);

  // Sync live audio knobs into AudioWorklet whenever DialKit values change
  useEffect(() => {
    pushAudioParams();
  }, [
    knobs.volume,
    knobs.speed,
    knobs.cartridge.stylus,
    knobs.cartridge.trackingForce,
    knobs.cartridge.antiSkate,
    knobs.cartridge.mainsHum,
    pushAudioParams,
  ]);

  // Initialize WebGL2 renderer, immediate preview disc, RAF loop, observers, and cleanup
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = motionQuery.matches;
    const onMotionChange = (ev: MediaQueryListEvent) => {
      reducedMotionRef.current = ev.matches;
    };
    motionQuery.addEventListener("change", onMotionChange);

    let renderer: TurntableRenderer;
    try {
      renderer = new TurntableRenderer(canvas);
      rendererRef.current = renderer;
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : "WebGL2 is required for this prototype.",
      );
      motionQuery.removeEventListener("change", onMotionChange);
      return;
    }

    // Immediate procedural disc preview so frame 0 renders grooves and label
    const initialPreset =
      RECORD_PRESETS.find((r) => r.id === DEFAULT_RECORD_ID) ??
      RECORD_PRESETS[0]!;
    const preview = buildInitialDiscPreview(
      initialPreset.tracks,
      knobsToCondition(knobsRef.current),
    );
    renderer.setRecord(preview.rec, preview.vis, initialPreset.catalogNo);

    // Start mastering the real 48 kHz record in the background
    masterPresetRecord(DEFAULT_RECORD_ID);

    // Best-effort AudioWorklet warm-up (stays suspended until user gesture)
    ensureAudioEngine().catch(() => {});

    const controller = new AbortController();
    const { signal } = controller;

    canvas.addEventListener(
      "webglcontextlost",
      (ev) => {
        ev.preventDefault();
        setWebglError(
          "WebGL2 context was lost. Reload to restore the 3D deck.",
        );
      },
      { signal },
    );

    // Keyboard shortcuts
    window.addEventListener(
      "keydown",
      (ev) => {
        const tag = (ev.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
        if (ev.code === "Space") {
          ev.preventDefault();
          if (!simRef.current.powered) {
            void handlePowerOn();
          } else {
            setMotorState(!simRef.current.motor);
          }
        } else if (ev.key === "c" || ev.key === "C") {
          if (simRef.current.powered) {
            postToWorklet({ t: "cue", up: !simRef.current.cue });
          }
        } else if (ev.key === "b" || ev.key === "B") {
          if (simRef.current.powered) {
            postToWorklet({ t: "bump", s: 1 });
          }
        } else if (ev.key === "z" || ev.key === "Z") {
          const cam = simRef.current.cam;
          cam.zoomTarget = cam.zoomTarget > 0.5 ? 0 : 0.92;
        } else if (ev.key === "r" || ev.key === "R") {
          handleResetView();
        }
      },
      { signal },
    );

    // Pointer interactions: 3D hardware controls, pitch fader, orbit, pinch, tonearm drag, platter scratch
    const touches = new Map<number, [number, number]>();
    let drag: ActiveDrag | null = null;
    let lastHoverMode: "none" | "button" | "pitch" = "none";

    const updatePitchFromPointer = (clientX: number, clientY: number) => {
      const hit = renderer.pickHorizontalPlane(clientX, clientY, -0.017);
      if (!hit) return;
      // Track spans y = -0.06 (-8%) to y = -0.16 (+8%), centered at y = -0.11 (0%)
      const raw = ((-0.11 - hit[1]) / 0.05) * 8;
      const clamped = Math.max(-8, Math.min(8, raw));
      const snapped = Math.abs(clamped) < 0.4 ? 0 : clamped;
      simRef.current.pitchPercent = snapped;
      postToWorklet({
        t: "speed",
        rpm: SPEED_RPM[knobsRef.current.speed] * (1 + snapped / 100),
      });
    };

    const armAngleAt = (p: [number, number]) => {
      const a = Math.atan2(p[1] - PIVOT_Y, p[0] - PIVOT_X);
      return a < 0 ? a + TAU : a;
    };
    const currentArmAngle = () => simRef.current.tel?.al ?? ARM_REST_ANGLE;

    const finishDrag = (cancelled = false) => {
      if (!drag) return;
      const s = simRef.current;
      if (drag.type === "button") {
        const control = drag.controlId;
        s.pressedControl = null;
        if (!cancelled && control) {
          if (control === "startStop") {
            if (!s.powered) {
              void handlePowerOn();
            } else {
              setMotorState(!s.motor);
            }
          } else if (control === "speed33") {
            onSpeedChangeRef.current("33");
          } else if (control === "speed45") {
            onSpeedChangeRef.current("45");
          } else if (control === "cueLever") {
            if (!s.powered) {
              void handlePowerOn();
            } else {
              postToWorklet({ t: "cue", up: !s.cue });
            }
          }
        }
      } else if (drag.type === "pitch") {
        s.pressedControl = null;
      } else if (drag.type === "arm") {
        postToWorklet({ t: "hand", on: false });
      } else if (drag.type === "orbit" && drag.tap) {
        s.tappedAt = performance.now();
      } else if (drag.type === "platter") {
        postToWorklet({ t: "platter", on: false });
        if (drag.startPoint) {
          const r = Math.hypot(drag.startPoint[0], drag.startPoint[1]);
          if (
            (drag.moved ?? 0) < 0.003 &&
            performance.now() - (drag.t0 ?? 0) < 400 &&
            r > LABEL_RADIUS + 0.002
          ) {
            postToWorklet({ t: "cueTo", al: armAngleForRadius(r) });
          }
        }
      }
      drag = null;
      setDragging(false);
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
            z0: simRef.current.cam.zoomTarget,
          };
          setDragging(true);
          return;
        }

        const s = simRef.current;
        const primary = ev.button === 0 && !ev.shiftKey && !ev.altKey;
        const hitControl = primary
          ? renderer.pickControl(ev.clientX, ev.clientY)
          : null;

        if (hitControl === "pitch") {
          drag = { type: "pitch", controlId: "pitch" };
          s.pressedControl = "pitch";
          updatePitchFromPointer(ev.clientX, ev.clientY);
          setDragging(true);
          return;
        }
        if (hitControl) {
          drag = { type: "button", controlId: hitControl };
          s.pressedControl = hitControl;
          setDragging(true);
          return;
        }

        const pArm = renderer.pickHorizontalPlane(
          ev.clientX,
          ev.clientY,
          0.018,
        );
        const pDisc = renderer.pickHorizontalPlane(ev.clientX, ev.clientY, 0);
        const canManipulate = s.started && s.audioReady && primary;

        if (
          canManipulate &&
          pArm &&
          renderer.distanceToTonearm(pArm, currentArmAngle()) <
            (ev.pointerType === "touch" ? 0.03 : 0.012)
        ) {
          const alNow = currentArmAngle();
          drag = { type: "arm", offset: alNow - armAngleAt(pArm) };
          postToWorklet({ t: "hand", on: true, al: alNow });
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
          postToWorklet({ t: "platter", on: true });
        } else {
          drag = {
            type: "orbit",
            x: ev.clientX,
            y: ev.clientY,
            x0: ev.clientX,
            y0: ev.clientY,
            tap: !s.powered && ev.button === 0,
          };
        }
        setDragging(true);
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
              setHoverControl(nextMode);
            }
          }
          return;
        }
        const cam = simRef.current.cam;
        if (drag.type === "pitch") {
          updatePitchFromPointer(ev.clientX, ev.clientY);
        } else if (drag.type === "button") {
          // Keep pressed visual feedback while pointer stays over the hardware control
          const over = renderer.pickControl(ev.clientX, ev.clientY);
          simRef.current.pressedControl =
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
            postToWorklet({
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
          postToWorklet({ t: "platterMove", d: -delta });
        }
      },
      { signal },
    );

    const onPointerUp = (ev: PointerEvent) => {
      touches.delete(ev.pointerId);
      finishDrag(false);
    };
    const onPointerCancel = (ev: PointerEvent) => {
      touches.delete(ev.pointerId);
      finishDrag(true);
    };
    canvas.addEventListener("pointerup", onPointerUp, { signal });
    canvas.addEventListener("pointercancel", onPointerCancel, { signal });

    // Double-click the pitch fader to snap cleanly back to 0% quartz lock
    canvas.addEventListener(
      "dblclick",
      (ev) => {
        if (renderer.pickControl(ev.clientX, ev.clientY) === "pitch") {
          simRef.current.pitchPercent = 0;
          postToWorklet({
            t: "speed",
            rpm: SPEED_RPM[knobsRef.current.speed],
          });
        }
      },
      { signal },
    );

    const onTapGesture = () => {
      const s = simRef.current;
      if (
        !s.powered &&
        s.tappedAt > 0 &&
        performance.now() - s.tappedAt < 800
      ) {
        s.tappedAt = 0;
        void handlePowerOn();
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
        const cam = simRef.current.cam;
        const step = ev.ctrlKey ? 0.01 : 0.0015;
        cam.zoomTarget = Math.max(
          -0.8,
          Math.min(0.985, cam.zoomTarget - ev.deltaY * step),
        );
      },
      { passive: false, signal },
    );

    let rafId = 0;
    let frameIndex = 0;
    let prevCameraMoved = false;
    let firstFrameDrawn = false;

    const renderFrame = () => {
      if (!isVisibleRef.current) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(renderFrame);

      const s = simRef.current;
      const cam = s.cam;
      const t = s.tel;
      const dt = t ? Math.min(0.1, (performance.now() - s.tRecv) / 1000) : 0;

      if (reducedMotionRef.current) {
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
        setCameraMoved(moved);
      }

      const currentKnobs = knobsRef.current;
      const nowSec = performance.now() / 1000;
      renderer.draw({
        thp: t ? t.thp + t.wp * dt : 0,
        al: t ? t.al : ARM_REST_ANGLE,
        zt: t ? t.zb + t.ze : 5e-3,
        ze: t ? t.ze : 0,
        xi: t ? t.xi : 0,
        cueUp: s.cue,
        zoom: cam.zoom,
        az: cam.az,
        el: cam.el,
        motor: s.motor,
        rpm: SPEED_RPM[currentKnobs.speed] * (1 + s.pitchPercent / 100),
        pitchPercent: s.pitchPercent,
        isLightAppearance: !isDarkRef.current,
        colorVinyl: currentKnobs.colorVinyl,
        vinylColorRgb: vinylRgbRef.current,
        vinylStyle: currentKnobs.vinylStyle,
        deckFinish: currentKnobs.deckFinish,
        pressedControl: s.pressedControl,
        timeSec: nowSec,
      });

      if (!firstFrameDrawn) {
        firstFrameDrawn = true;
        setCanvasReady(true);
      }

      frameIndex++;
      if (frameIndex % 3 === 0 && t) {
        const down = t.hc < 40e-6;
        const now = performance.now();
        if (down) s.lastDown = now;
        const showHud = down || (s.lastDown > 0 && now - s.lastDown < 3000);
        if (showHud !== s.hudOn) {
          s.hudOn = showHud;
          setHudVisible(showHud);
        }
        if (showHud) {
          setHudTelemetry(t);
          if (s.grooveView) setHudGrooveView(s.grooveView);
        }
      }

      if (frameIndex % 6 === 0 && t) {
        const down = t.hc < 40e-6;
        const activeRec =
          s.activeRec &&
          s.activeRec.pick === s.pickId &&
          t.recSeq === s.activeRec.seq &&
          (s.activeRec.lifted ||= !down)
            ? s.activeRec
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
          setNowPlaying((prev) =>
            prev.title === track.title &&
            prev.time === `${elapsed} / ${total}` &&
            prev.playing === spinning
              ? prev
              : {
                  title: track.title,
                  time: `${elapsed} / ${total}`,
                  playing: spinning,
                },
          );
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
          setNowPlaying((prev) =>
            prev.title === s.recordLabelTitle &&
            prev.time === zone &&
            !prev.playing
              ? prev
              : { title: s.recordLabelTitle, time: zone, playing: false },
          );
        }
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries[0]?.isIntersecting ?? true;
        isVisibleRef.current = visible;
        if (visible && rafId === 0) {
          rafId = window.requestAnimationFrame(renderFrame);
        }
      },
      { threshold: 0.01 },
    );
    observer.observe(stage);
    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      controller.abort();
      presetFetchAbortRef.current?.abort();
      presetFetchAbortRef.current = null;
      motionQuery.removeEventListener("change", onMotionChange);
      workerRef.current?.terminate();
      workerRef.current = null;
      workletNodeRef.current?.disconnect();
      workletNodeRef.current = null;
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      if (workletUrlRef.current) {
        URL.revokeObjectURL(workletUrlRef.current);
        workletUrlRef.current = null;
      }
      audioInitPromiseRef.current = null;
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [
    ensureAudioEngine,
    handlePowerOn,
    handleResetView,
    masterPresetRecord,
    postToWorklet,
    setMotorState,
  ]);

  const handleDragOver = useCallback((ev: DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
  }, []);

  const handleDrop = useCallback(
    (ev: DragEvent<HTMLDivElement>) => {
      ev.preventDefault();
      if (ev.dataTransfer.files.length > 0) {
        void cutDroppedFiles(ev.dataTransfer.files);
      }
    },
    [cutDroppedFiles],
  );

  if (webglError) {
    return (
      <VinylFallback
        colorVinyl={knobs.colorVinyl}
        vinylColor={knobs.vinylColor}
        reason={webglError}
      />
    );
  }

  return (
    <div
      ref={stageRef}
      className={styles.stage}
      data-appearance={isDark ? "dark" : "light"}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        data-ready={canvasReady ? "true" : "false"}
        data-dragging={dragging ? "true" : "false"}
        data-hover-control={hoverControl}
        aria-label="Interactive 3D vinyl record player. Drag to orbit, scroll to zoom, click deck buttons or drag the pitch fader, drag the tonearm, or spin the record to scratch."
      />
      <div className={styles.vignette} aria-hidden="true" />

      <RecordShelfPopover
        activeRecordId={activeRecordId}
        nowTitle={nowPlaying.title}
        nowTime={nowPlaying.time}
        isPlaying={nowPlaying.playing}
        cameraMoved={cameraMoved}
        onSelectPreset={(id) => masterPresetRecord(id)}
        onCutFiles={(files) => {
          void cutDroppedFiles(files);
        }}
        onResetView={handleResetView}
      />

      {powerState !== "on" ? (
        <div className={styles.powerBar}>
          <Button
            className={styles.powerButton}
            onClick={() => {
              void handlePowerOn();
            }}
          >
            {powerState === "busy" ? (
              <span className={styles.spinner} aria-hidden="true" />
            ) : (
              <Power className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {powerState === "busy" ? "Warming up…" : "Click to power on"}
            </span>
          </Button>
        </div>
      ) : null}

      <GrooveHud
        visible={hudVisible}
        telemetry={hudTelemetry}
        grooveView={hudGrooveView}
        isLight={!isDark}
      />

      {statusMessage ? (
        <div className={styles.statusToast} role="status" aria-live="polite">
          {statusMessage}
        </div>
      ) : null}
    </div>
  );
}
