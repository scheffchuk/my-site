"use client";

import { Button } from "@ui-sdk/react/button";
import { Power } from "lucide-react";
import {
  type DragEvent,
  type MutableRefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { DEFAULT_RECORD_ID, RECORD_PRESETS } from "./data";
import { GrooveHud } from "./groove-hud";
import { RecordShelfPopover } from "./record-shelf-popover";
import {
  type NowPlayingState,
  TurntableStageController,
} from "./stage-controller";
import type {
  RecordPresetId,
  SpeedPresetId,
  TurntableTelemetry,
  VinylDialKnobs,
} from "./types";
import { VinylFallback } from "./vinyl-fallback";
import styles from "./vinyl-turntable.module.css";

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

const DEFAULT_PRESET =
  RECORD_PRESETS.find((r) => r.id === DEFAULT_RECORD_ID) ?? RECORD_PRESETS[0]!;

export function TurntableStage({
  knobs,
  isDark,
  actionsRef,
  onSpeedChange,
}: TurntableStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<TurntableStageController | null>(null);
  const latestKnobsRef = useRef(knobs);
  const latestDarkRef = useRef(isDark);
  const onSpeedChangeRef = useRef(onSpeedChange);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const [powerState, setPowerState] = useState<"idle" | "busy" | "on">("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [activeRecordId, setActiveRecordId] = useState<
    RecordPresetId | "custom"
  >(DEFAULT_RECORD_ID);
  const [cameraMoved, setCameraMoved] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);
  const [hudVisible, setHudVisible] = useState(false);
  const [hudTelemetry, setHudTelemetry] = useState<TurntableTelemetry | null>(
    null,
  );
  const [hudGrooveView, setHudGrooveView] = useState<Float32Array | null>(null);
  const [nowPlaying, setNowPlaying] = useState<NowPlayingState>({
    title: DEFAULT_PRESET.title,
    time: "",
    playing: false,
  });

  useEffect(() => {
    onSpeedChangeRef.current = onSpeedChange;
  }, [onSpeedChange]);

  useEffect(() => {
    latestKnobsRef.current = knobs;
    latestDarkRef.current = isDark;
    controllerRef.current?.updateProps(knobs, isDark);
  }, [knobs, isDark]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    let cancelled = false;
    let controller: TurntableStageController | null = null;

    // Yield one animation frame so the route shell and controls paint before WebGL init
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      controller = new TurntableStageController(
        stage,
        canvas,
        latestKnobsRef.current,
        latestDarkRef.current,
        {
          onWebglError: setWebglError,
          onCanvasReady: () => setCanvasReady(true),
          onPowerState: setPowerState,
          onStatusMessage: setStatusMessage,
          onActiveRecord: setActiveRecordId,
          onCameraMoved: setCameraMoved,
          onHudUpdate: (visible, telemetry, grooveView) => {
            setHudVisible(visible);
            if (visible) {
              setHudTelemetry(telemetry);
              if (grooveView) setHudGrooveView(grooveView);
            }
          },
          onNowPlaying: setNowPlaying,
          onSpeedChange: (speed) => onSpeedChangeRef.current(speed),
        },
      );
      controllerRef.current = controller;

      actionsRef.current = {
        toggleMotor: () => controller?.toggleMotor(),
        toggleCue: () => controller?.toggleCue(),
        knockTable: () => controller?.knockTable(),
        repress: () => controller?.repress(),
      };
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      actionsRef.current = null;
      controllerRef.current = null;
      controller?.dispose();
    };
  }, [actionsRef]);

  const handleDragEnter = useCallback((ev: DragEvent<HTMLDivElement>) => {
    if (!ev.dataTransfer.types.includes("Files")) return;
    ev.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  }, []);

  const handleDragOver = useCallback((ev: DragEvent<HTMLDivElement>) => {
    if (!ev.dataTransfer.types.includes("Files")) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "copy";
  }, []);

  const handleDragLeave = useCallback((ev: DragEvent<HTMLDivElement>) => {
    if (!ev.dataTransfer.types.includes("Files")) return;
    ev.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback((ev: DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    const files = Array.from(ev.dataTransfer.files);
    if (files.length > 0) {
      void controllerRef.current?.cutFiles(files);
    }
  }, []);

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
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        data-ready={canvasReady ? "true" : "false"}
        data-dragging="false"
        data-hover-control="none"
        aria-label="Interactive 3D vinyl record player. Drag to orbit, scroll to zoom, click deck buttons or drag the pitch fader, drag the tonearm, or spin the record to scratch."
      />
      <div className={styles.vignette} aria-hidden="true" />

      {dragActive ? (
        <div className={styles.dropOverlay} aria-hidden="true">
          <div className={styles.dropCard}>Drop audio file to cut vinyl</div>
        </div>
      ) : null}

      <RecordShelfPopover
        activeRecordId={activeRecordId}
        nowTitle={nowPlaying.title}
        nowTime={nowPlaying.time}
        isPlaying={nowPlaying.playing}
        cameraMoved={cameraMoved}
        onSelectPreset={(id) =>
          controllerRef.current?.selectPreset(id, undefined, true)
        }
        onCutFiles={(files) => {
          void controllerRef.current?.cutFiles(files);
        }}
        onResetView={() => controllerRef.current?.resetView()}
      />

      {powerState !== "on" ? (
        <div className={styles.powerBar}>
          <Button
            className={styles.powerButton}
            onClick={() => {
              void controllerRef.current?.powerOn();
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
