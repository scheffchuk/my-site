"use client";

import { useEffect, useRef } from "react";
import {
  mountFrostAlarmWebGL,
  type WebGLController,
} from "./frost-alarm-webgl-renderer";
import type {
  FrostAlarmKnobs,
  FrostAlarmViewId,
  LcdDisplayState,
} from "./types";

interface FrostAlarmWebGLFallbackProps {
  displayState: LcdDisplayState;
  knobs: FrostAlarmKnobs;
  isDark: boolean;
  view: FrostAlarmViewId;
  viewNonce: number;
  fontFamily?: string;
  onToggleSwitch: () => void;
  onSwitchHoverChange?: (hovered: boolean) => void;
  onDraggingChange?: (dragging: boolean) => void;
  onUnavailable: () => void;
}

export function FrostAlarmWebGLFallback({
  displayState,
  knobs,
  isDark,
  view,
  viewNonce,
  fontFamily,
  onToggleSwitch,
  onSwitchHoverChange,
  onDraggingChange,
  onUnavailable,
}: FrostAlarmWebGLFallbackProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<WebGLController | null>(null);
  const initialDisplayRef = useRef(displayState);
  const initialKnobsRef = useRef(knobs);
  const initialIsDarkRef = useRef(isDark);
  const onToggleRef = useRef(onToggleSwitch);
  const onHoverRef = useRef(onSwitchHoverChange);
  const onDragRef = useRef(onDraggingChange);
  const onUnavailableRef = useRef(onUnavailable);

  useEffect(() => {
    onToggleRef.current = onToggleSwitch;
    onHoverRef.current = onSwitchHoverChange;
    onDragRef.current = onDraggingChange;
    onUnavailableRef.current = onUnavailable;
  }, [onToggleSwitch, onSwitchHoverChange, onDraggingChange, onUnavailable]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const controller = mountFrostAlarmWebGL({
      container,
      canvas,
      initialDisplay: initialDisplayRef.current,
      initialKnobs: initialKnobsRef.current,
      initialIsDark: initialIsDarkRef.current,
      fontFamily,
      onToggleSwitch: () => onToggleRef.current(),
      onSwitchHoverChange: (hovered) => onHoverRef.current?.(hovered),
      onDraggingChange: (dragging) => onDragRef.current?.(dragging),
      onUnavailable: () => onUnavailableRef.current(),
    });
    controllerRef.current = controller;

    return () => {
      controller?.dispose();
      controllerRef.current = null;
    };
  }, [fontFamily]);

  useEffect(() => {
    controllerRef.current?.setDisplay(displayState);
  }, [displayState]);

  useEffect(() => {
    controllerRef.current?.setKnobs(knobs);
  }, [knobs]);

  useEffect(() => {
    controllerRef.current?.setAppearance(isDark);
  }, [isDark]);

  useEffect(() => {
    controllerRef.current?.setView(view);
  }, [view, viewNonce]);

  return (
    <div ref={containerRef} className="absolute inset-0 h-full w-full">
      <canvas
        ref={canvasRef}
        aria-label="3D Frost Alarm outdoor thermometer rendered with WebGL"
        className="block h-full w-full touch-none"
      />
    </div>
  );
}
