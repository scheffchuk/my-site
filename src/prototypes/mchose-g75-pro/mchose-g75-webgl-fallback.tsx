"use client";

import { useEffect, useRef } from "react";
import type { KeyboardAudioEngine } from "./audio";
import { mountKeyboardWebGL } from "./mchose-g75-webgl-renderer";
import type { KeyboardKnobs, KeyboardRendererHandle } from "./types";

interface KeyboardWebGLFallbackProps {
  knobs: KeyboardKnobs;
  isDark: boolean;
  audio: KeyboardAudioEngine;
  onHandleReady: (handle: KeyboardRendererHandle | null) => void;
  onPlayingChange: (playing: boolean) => void;
  onHoverKeyChange: (hovered: boolean) => void;
  onDraggingChange: (dragging: boolean) => void;
  onLayerPick: (layerId: number) => void;
  onUnavailable: () => void;
}

export function KeyboardWebGLFallback({
  knobs,
  isDark,
  audio,
  onHandleReady,
  onPlayingChange,
  onHoverKeyChange,
  onDraggingChange,
  onLayerPick,
  onUnavailable,
}: KeyboardWebGLFallbackProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<KeyboardRendererHandle | null>(null);
  const initialKnobsRef = useRef(knobs);
  const initialIsDarkRef = useRef(isDark);

  const callbacksRef = useRef({
    onHandleReady,
    onPlayingChange,
    onHoverKeyChange,
    onDraggingChange,
    onLayerPick,
    onUnavailable,
  });

  useEffect(() => {
    callbacksRef.current = {
      onHandleReady,
      onPlayingChange,
      onHoverKeyChange,
      onDraggingChange,
      onLayerPick,
      onUnavailable,
    };
  }, [
    onDraggingChange,
    onHandleReady,
    onHoverKeyChange,
    onLayerPick,
    onPlayingChange,
    onUnavailable,
  ]);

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

    const handle = mountKeyboardWebGL({
      container,
      canvas,
      initialKnobs: initialKnobsRef.current,
      initialIsDark: initialIsDarkRef.current,
      audio,
      onPlayingChange: (p) => callbacksRef.current.onPlayingChange(p),
      onHoverKeyChange: (h) => callbacksRef.current.onHoverKeyChange(h),
      onDraggingChange: (d) => callbacksRef.current.onDraggingChange(d),
      onLayerPick: (l) => callbacksRef.current.onLayerPick(l),
      onUnavailable: () => callbacksRef.current.onUnavailable(),
    });
    handleRef.current = handle;
    callbacksRef.current.onHandleReady(handle);

    return () => {
      handle?.dispose();
      handleRef.current = null;
      callbacksRef.current.onHandleReady(null);
    };
  }, [audio]);

  return (
    <div ref={containerRef} className="absolute inset-0">
      <canvas
        ref={canvasRef}
        aria-label="MCHOSE G75 Pro interactive 3D mechanical keyboard"
        className="block h-full w-full touch-none"
      />
    </div>
  );
}
