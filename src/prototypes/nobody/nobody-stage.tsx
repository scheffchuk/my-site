"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { NobodyHud } from "./nobody-hud";
import { NobodyStaticFallback } from "./nobody-static-fallback";
import { mountNobodyVgpu } from "./nobody-vgpu";
import type {
  NobodyBackend,
  NobodyKnobs,
  NobodyRendererHandle,
  NobodyToolId,
} from "./types";

const NobodyWebGLFallback = dynamic(
  () =>
    import("./nobody-webgl-fallback").then((mod) => mod.NobodyWebGLFallback),
  { ssr: false },
);

interface NobodyStageProps {
  knobs: NobodyKnobs;
  isDark: boolean;
  onPatchKnobs: (patch: Partial<NobodyKnobs>) => void;
}

export function NobodyStage({ knobs, isDark, onPatchKnobs }: NobodyStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<NobodyRendererHandle | null>(null);
  const initialKnobsRef = useRef(knobs);
  const initialIsDarkRef = useRef(isDark);
  const onPatchKnobsRef = useRef(onPatchKnobs);
  const toolRef = useRef(knobs.tool);

  useEffect(() => {
    onPatchKnobsRef.current = onPatchKnobs;
  }, [onPatchKnobs]);

  useEffect(() => {
    toolRef.current = knobs.tool;
  }, [knobs.tool]);

  const [backend, setBackend] = useState<NobodyBackend>("webgpu");
  const [gpuReady, setGpuReady] = useState(false);
  const [cursorState, setCursorState] = useState<
    "orbit" | "grab-ready" | "grabbing" | "tool"
  >("orbit");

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
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const handle = mountNobodyVgpu({
      container,
      canvas,
      initialKnobs: initialKnobsRef.current,
      initialIsDark: initialIsDarkRef.current,
      onCursorStateChange: setCursorState,
      onReady: () => setGpuReady(true),
      onUnavailable: () => setBackend("webgl"),
    });
    rendererRef.current = handle;

    return () => {
      handle.dispose();
      rendererRef.current = null;
    };
  }, [backend]);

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

      if (e.key === "1") {
        onPatchKnobsRef.current({
          tool: toolRef.current === "flashlight" ? "hand" : "flashlight",
        });
      } else if (e.key === "2") {
        onPatchKnobsRef.current({
          tool: toolRef.current === "water" ? "hand" : "water",
        });
      } else if (e.key === "3") {
        onPatchKnobsRef.current({
          tool: toolRef.current === "dryer" ? "hand" : "dryer",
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

  const handleTemperatureChange = useCallback(
    (temperature: number) => onPatchKnobs({ temperature }),
    [onPatchKnobs],
  );

  const handleToolChange = useCallback(
    (tool: NobodyToolId) => onPatchKnobs({ tool }),
    [onPatchKnobs],
  );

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

  return (
    <div
      ref={containerRef}
      data-backend={backend}
      data-gpu-ready={gpuReady ? "true" : "false"}
      className="bg-background relative flex min-h-[calc(100dvh-3.25rem)] w-full flex-1 overflow-hidden select-none"
    >
      {backend === "webgpu" ? (
        <canvas
          ref={canvasRef}
          aria-label="Nobody interactive 3D portrait"
          className={`absolute inset-0 block h-full w-full touch-none transition-opacity duration-300 ${cursorClass} ${
            gpuReady ? "opacity-100" : "opacity-0"
          }`}
        />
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

      {backend !== "static" ? (
        <NobodyHud
          age={knobs.age}
          temperature={knobs.temperature}
          tool={knobs.tool}
          onAgeChange={handleAgeChange}
          onTemperatureChange={handleTemperatureChange}
          onToolChange={handleToolChange}
          onResetView={handleResetView}
        />
      ) : null}
    </div>
  );
}
