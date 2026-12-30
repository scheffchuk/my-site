"use client";

import dynamic from "next/dynamic";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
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

const CURSOR_CLASS_BY_STATE = {
  grabbing: "cursor-grabbing",
  "grab-ready": "cursor-grab",
  tool: "cursor-crosshair",
  orbit: "cursor-grab",
} as const;

interface NobodyStageProps {
  knobs: NobodyKnobs;
  isDark: boolean;
  onPatchKnobs: (patch: Partial<NobodyKnobs>) => void;
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(
    el?.isContentEditable ||
      el?.matches?.('input,textarea,select,[role="slider"]'),
  );
}

function useNobodyHotkeys({
  latestKnobsRef,
  onPatchKnobsRef,
  engineStatusRef,
  backendRef,
  rendererRef,
}: {
  latestKnobsRef: RefObject<NobodyKnobs>;
  onPatchKnobsRef: RefObject<(patch: Partial<NobodyKnobs>) => void>;
  engineStatusRef: RefObject<NobodyEngineStatus>;
  backendRef: RefObject<NobodyBackend>;
  rendererRef: RefObject<NobodyRendererHandle | null>;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        isEditableEventTarget(e.target)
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
        const needsFullUpgrade =
          backendRef.current === "webgpu" &&
          status.isLightMode &&
          !status.availableTools.includes("water");
        onPatchKnobsRef.current(
          needsFullUpgrade
            ? { qualityMode: "full", tool: "water" }
            : { tool: currentTool === "water" ? "hand" : "water" },
        );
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
  }, [
    backendRef,
    engineStatusRef,
    latestKnobsRef,
    onPatchKnobsRef,
    rendererRef,
  ]);
}

function NobodyBootLoader({
  status,
}: {
  status: Pick<NobodyEngineStatus, "progress" | "stageLabel" | "isCachedBoot">;
}) {
  const progressPct = Math.round(status.progress * 100);
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute right-0 bottom-7 left-0 z-10 flex flex-col items-center gap-2 px-6"
    >
      <div className="flex w-full max-w-[340px] flex-col gap-2">
        <div className="flex items-center justify-between gap-3 text-xs text-[#ece7de]/75">
          <span className="truncate">{status.stageLabel}</span>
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
          {status.isCachedBoot
            ? "Warming WebGPU shaders from cache"
            : "Generating procedural anatomy on your GPU — cached after first load"}
        </p>
      </div>
    </div>
  );
}

function NobodyViewport({
  backend,
  hostRef,
  cursorClass,
  knobs,
  isDark,
  onWebGLReady,
  onCursorStateChange,
  onWebGLUnavailable,
}: {
  backend: NobodyBackend;
  hostRef: RefObject<HTMLDivElement | null>;
  cursorClass: string;
  knobs: NobodyKnobs;
  isDark: boolean;
  onWebGLReady: (handle: NobodyRendererHandle | null) => void;
  onCursorStateChange: (
    state: "orbit" | "grab-ready" | "grabbing" | "tool",
  ) => void;
  onWebGLUnavailable: () => void;
}) {
  if (backend === "webgpu") {
    return <div ref={hostRef} className={`absolute inset-0 ${cursorClass}`} />;
  }
  if (backend === "webgl") {
    return (
      <div className={`absolute inset-0 ${cursorClass}`}>
        <NobodyWebGLFallback
          knobs={knobs}
          isDark={isDark}
          onHandleReady={onWebGLReady}
          onCursorStateChange={onCursorStateChange}
          onUnavailable={onWebGLUnavailable}
        />
      </div>
    );
  }
  return <NobodyStaticFallback age={knobs.age} />;
}

function deriveStageView(backend: NobodyBackend, status: NobodyEngineStatus) {
  const isWebGpu = backend === "webgpu";
  const isWebGpuReady =
    isWebGpu && (status.phase === "revealing" || status.phase === "ready");
  return {
    isWebGpu,
    showHud: backend === "webgl" || isWebGpuReady,
    showLoader: isWebGpu && !isWebGpuReady,
    gpuReadyAttr: !isWebGpu || status.phase === "ready" ? "true" : "false",
    phaseAttr: isWebGpu ? status.phase : backend,
  };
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

  useNobodyHotkeys({
    latestKnobsRef,
    onPatchKnobsRef,
    engineStatusRef,
    backendRef,
    rendererRef,
  });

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

  const cursorClass = CURSOR_CLASS_BY_STATE[cursorState];
  const view = deriveStageView(backend, engineStatus);

  return (
    <div
      data-backend={backend}
      data-gpu-ready={view.gpuReadyAttr}
      data-phase={view.phaseAttr}
      className="relative flex min-h-[calc(100dvh-3.25rem)] w-full flex-1 overflow-hidden bg-[#050506] select-none"
    >
      <NobodyViewport
        backend={backend}
        hostRef={hostRef}
        cursorClass={cursorClass}
        knobs={knobs}
        isDark={isDark}
        onWebGLReady={handleWebGLReady}
        onCursorStateChange={setCursorState}
        onWebGLUnavailable={handleWebGLUnavailable}
      />

      {view.showLoader ? <NobodyBootLoader status={engineStatus} /> : null}

      {view.showHud ? (
        <NobodyHud
          age={knobs.age}
          ageReady={!view.isWebGpu || engineStatus.ageReady}
          temperature={knobs.temperature}
          tool={knobs.tool}
          audioEnabled={knobs.audioEnabled}
          showAudioToggle={view.isWebGpu}
          availableTools={
            view.isWebGpu ? engineStatus.availableTools : undefined
          }
          pendingTools={view.isWebGpu ? engineStatus.pendingTools : undefined}
          isLightMode={view.isWebGpu && engineStatus.isLightMode}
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
