"use client";

import { useEffect, useRef } from "react";
import { mountNobodyWebGL } from "./nobody-webgl-renderer";
import type { NobodyKnobs, NobodyRendererHandle } from "./types";

interface NobodyWebGLFallbackProps {
  knobs: NobodyKnobs;
  isDark: boolean;
  onHandleReady: (handle: NobodyRendererHandle | null) => void;
  onCursorStateChange: (
    state: "orbit" | "grab-ready" | "grabbing" | "tool",
  ) => void;
  onUnavailable: () => void;
}

export function NobodyWebGLFallback({
  knobs,
  isDark,
  onHandleReady,
  onCursorStateChange,
  onUnavailable,
}: NobodyWebGLFallbackProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<NobodyRendererHandle | null>(null);
  const initialKnobsRef = useRef(knobs);
  const initialIsDarkRef = useRef(isDark);

  const callbacksRef = useRef({
    onHandleReady,
    onCursorStateChange,
    onUnavailable,
  });

  useEffect(() => {
    callbacksRef.current = {
      onHandleReady,
      onCursorStateChange,
      onUnavailable,
    };
  }, [onCursorStateChange, onHandleReady, onUnavailable]);

  useEffect(() => {
    handleRef.current?.setKnobs(knobs);
  }, [knobs]);

  useEffect(() => {
    handleRef.current?.setAppearance(isDark);
  }, [isDark]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const handle = mountNobodyWebGL({
      container,
      canvas,
      initialKnobs: initialKnobsRef.current,
      initialIsDark: initialIsDarkRef.current,
      onCursorStateChange: (state) =>
        callbacksRef.current.onCursorStateChange(state),
      onUnavailable: () => callbacksRef.current.onUnavailable(),
    });
    handleRef.current = handle;
    callbacksRef.current.onHandleReady(handle);

    return () => {
      handle.dispose();
      handleRef.current = null;
      callbacksRef.current.onHandleReady(null);
    };
  }, []);

  return (
    <div ref={containerRef} className="absolute inset-0">
      <canvas
        ref={canvasRef}
        aria-label="Nobody interactive 3D procedural portrait"
        className="block h-full w-full touch-none"
      />
    </div>
  );
}
