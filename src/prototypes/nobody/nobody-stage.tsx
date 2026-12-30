"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { NobodyHud } from "./nobody-hud";
import { mountNobodyRefEngine } from "./nobody-ref-engine";
import { NobodyStaticFallback } from "./nobody-static-fallback";
import type {
  NobodyBackend,
  NobodyEngineStatus,
  NobodyKnobs,
  NobodyRendererHandle,
  NobodyToolId,
} from "./types";

const NobodyWebGLFallback = dynamic(
  () =>
    import("./nobody-webgl-fallback").then((mod) => mod.NobodyWebGLFallback),
  { ssr: false },
);

const INITIAL_ENGINE_STATUS: NobodyEngineStatus = {
  phase: "booting",
  progress: 0,
  stageLabel: "Initializing WebGPU",
  isLightMode: false,
  isCachedBoot: false,
  touchReady: false,
  ageReady: false,
  ageRange: [58, 58],
  availableTools: ["hand"],
  pendingTools: [],
};

interface NobodyStageProps {
  knobs: NobodyKnobs;
  isDark: boolean;
  onPatchKnobs: (patch: Partial<NobodyKnobs>) => void;
}

export function NobodyStage({ knobs, isDark, onPatchKnobs }: NobodyStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<NobodyRendererHandle | null>(null);
  const latestKnobsRef = useRef(knobs);
  const onPatchKnobsRef = useRef(onPatchKnobs);
  const engineStatusRef = useRef<NobodyEngineStatus>(INITIAL_ENGINE_STATUS);
  const backendRef = useRef<NobodyBackend>("webgpu");

  const [backend, setBackend] = useState<NobodyBackend>("webgpu");
  const [engineStatus, setEngineStatus] = useState<NobodyEngineStatus>(
    INITIAL_ENGINE_STATUS,
  );
  const [cursorState, setCursorState] = useState<
    "orbit" | "grab-ready" | "grabbing" | "tool"
  >("orbit");

  useEffect(() => {
    latestKnobsRef.current = knobs;
    onPatchKnobsRef.current = onPatchKnobs;
  }, [knobs, onPatchKnobs]);

  useEffect(() => {
    engineStatusRef.current = engineStatus;
    backendRef.current = backend;
  }, [engineStatus, backend]);

  const handleWebGLReady = useCallback(
    (handle: NobodyRendererHandle | null) => {
      rendererRef.current = handle;
    },
    [],
  );

  const handleWebGLUnavailable = useCallback(() => {
    setBackend("static");
  }, []);

  useEffect(() => {
    if (backend !== "webgpu") return;
    const host = hostRef.current;
    if (!host) return;

    const handle = mountNobodyRefEngine({
      host,
      initialKnobs: latestKnobsRef.current,
      onCursorStateChange: setCursorState,
      onStatusChange: setEngineStatus,
      onUnavailable: () => setBackend("webgl"),
    });
    rendererRef.current = handle;

    return () => {
      handle.dispose();
      rendererRef.current = null;
      setEngineStatus(INITIAL_ENGINE_STATUS);
    };
  }, [backend, knobs.qualityMode]);

  useEffect(() => {
    rendererRef.current?.setKnobs(knobs);
  }, [knobs]);

  useEffect(() => {
    rendererRef.current?.setAppearance(isDark);
  }, [isDark]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        target?.isContentEditable ||
        target?.matches?.('input,textarea,select,[role="slider"]')
      ) {
        return;
      }

      const currentTool = latestKnobsRef.current.tool;
      if (e.key === "1") {
        onPatchKnobsRef.current({
          tool: currentTool === "flashlight" ? "hand" : "flashlight",
        });
      } else if (e.key === "2") {
        const status = engineStatusRef.current;
        if (
          backendRef.current === "webgpu" &&
          status.isLightMode &&
          !status.availableTools.includes("water")
        ) {
          onPatchKnobsRef.current({ qualityMode: "full", tool: "water" });
        } else {
          onPatchKnobsRef.current({
            tool: currentTool === "water" ? "hand" : "water",
          });
        }
      } else if (e.key === "3") {
        onPatchKnobsRef.current({
          tool: currentTool === "dryer" ? "hand" : "dryer",
        });
      } else if (e.key === "Escape") {
        onPatchKnobsRef.current({ tool: "hand" });
      } else if (e.key === "0" || e.key === "Home") {
        rendererRef.current?.resetCamera();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleAgeChange = useCallback(
    (age: number) => onPatchKnobs({ age }),
    [onPatchKnobs],
  );

  const handleAgeDragChange = useCallback((dragging: boolean) => {
    rendererRef.current?.setAgeDragging?.(dragging);
  }, []);

  const handleTemperatureChange = useCallback(
    (temperature: number) => onPatchKnobs({ temperature }),
    [onPatchKnobs],
  );

  const handleToolChange = useCallback(
    (tool: NobodyToolId) => onPatchKnobs({ tool }),
    [onPatchKnobs],
  );

  const handleAudioToggle = useCallback(() => {
    onPatchKnobs({ audioEnabled: !latestKnobsRef.current.audioEnabled });
  }, [onPatchKnobs]);

  const handleSwitchFullQuality = useCallback(() => {
    onPatchKnobs({ qualityMode: "full", tool: "water" });
  }, [onPatchKnobs]);

  const handleResetView = useCallback(() => {
    rendererRef.current?.resetCamera();
  }, []);

  const cursorClass =
    cursorState === "grabbing"
      ? "cursor-grabbing"
      : cursorState === "grab-ready"
        ? "cursor-grab"
        : cursorState === "tool"
          ? "cursor-crosshair"
          : "cursor-grab";

  const isWebGpuReady =
    backend === "webgpu" &&
    (engineStatus.phase === "revealing" || engineStatus.phase === "ready");
  const showHud =
    backend === "webgl" || (backend === "webgpu" && isWebGpuReady);
  const showLoader = backend === "webgpu" && !isWebGpuReady;
  const progressPct = Math.round(engineStatus.progress * 100);

  return (
    <div
      data-backend={backend}
      data-gpu-ready={
        backend === "webgpu"
          ? engineStatus.phase === "ready"
            ? "true"
            : "false"
          : "true"
      }
      data-phase={backend === "webgpu" ? engineStatus.phase : backend}
      className="relative flex min-h-[calc(100dvh-3.25rem)] w-full flex-1 overflow-hidden bg-[#050506] select-none"
    >
      {backend === "webgpu" ? (
        <div ref={hostRef} className={`absolute inset-0 ${cursorClass}`} />
      ) : backend === "webgl" ? (
        <div className={`absolute inset-0 ${cursorClass}`}>
          <NobodyWebGLFallback
            knobs={knobs}
            isDark={isDark}
            onHandleReady={handleWebGLReady}
            onCursorStateChange={setCursorState}
            onUnavailable={handleWebGLUnavailable}
          />
        </div>
      ) : (
        <NobodyStaticFallback age={knobs.age} />
      )}

      {showLoader ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute right-0 bottom-7 left-0 z-10 flex flex-col items-center gap-2 px-6"
        >
          <div className="flex w-full max-w-[340px] flex-col gap-2">
            <div className="flex items-center justify-between gap-3 text-xs text-[#ece7de]/75">
              <span className="truncate">{engineStatus.stageLabel}</span>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#ece7de]/65">
                {progressPct}%
              </span>
            </div>
            <div className="h-0.5 w-full overflow-hidden rounded-full bg-[#ece7de]/18">
              <div
                className="h-full rounded-full bg-[#ece7de] transition-[width] duration-200 ease-out"
                style={{ width: `${Math.max(2, progressPct)}%` }}
              />
            </div>
            <p className="text-center text-[11px] text-[#ece7de]/45">
              {engineStatus.isCachedBoot
                ? "Warming WebGPU shaders from cache"
                : "Generating procedural anatomy on your GPU — cached after first load"}
            </p>
          </div>
        </div>
      ) : null}

      {showHud ? (
        <NobodyHud
          age={knobs.age}
          ageReady={backend !== "webgpu" || engineStatus.ageReady}
          temperature={knobs.temperature}
          tool={knobs.tool}
          audioEnabled={knobs.audioEnabled}
          showAudioToggle={backend === "webgpu"}
          availableTools={
            backend === "webgpu" ? engineStatus.availableTools : undefined
          }
          pendingTools={
            backend === "webgpu" ? engineStatus.pendingTools : undefined
          }
          isLightMode={backend === "webgpu" && engineStatus.isLightMode}
          onAgeChange={handleAgeChange}
          onAgeDragChange={handleAgeDragChange}
          onTemperatureChange={handleTemperatureChange}
          onToolChange={handleToolChange}
          onAudioToggle={handleAudioToggle}
          onEnableFullQuality={handleSwitchFullQuality}
          onResetView={handleResetView}
        />
      ) : null}
    </div>
  );
}
