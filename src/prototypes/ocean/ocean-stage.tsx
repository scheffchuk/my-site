"use client";

import dynamic from "next/dynamic";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { GeoLocation } from "./astronomy";
import { OceanHud } from "./ocean-hud";
import { OceanStaticFallback } from "./ocean-static-fallback";
import {
  mountOceanVgpu,
  type OceanVgpuController,
} from "./ocean-vgpu-renderer";
import type {
  OceanBackend,
  OceanCameraPresetId,
  OceanDebugHandle,
  OceanKnobs,
  OceanSkyMode,
} from "./types";

const OceanWebGLFallback = dynamic(
  () => import("./ocean-webgl-fallback").then((mod) => mod.OceanWebGLFallback),
  { ssr: false },
);

declare global {
  interface Window {
    __oceanPrototype?: OceanDebugHandle;
  }
}

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

interface OceanStageProps {
  knobs: OceanKnobs;
  isDark: boolean;
  location: GeoLocation;
  onCameraChange: (camera: OceanCameraPresetId) => void;
  onSkyModeChange: (mode: OceanSkyMode) => void;
}

export function OceanStage({
  knobs,
  isDark,
  location,
  onCameraChange,
  onSkyModeChange,
}: OceanStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<OceanVgpuController | null>(null);
  const initialKnobsRef = useRef(knobs);
  const initialIsDarkRef = useRef(isDark);
  const initialLocationRef = useRef(location);

  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [backend, setBackend] = useState<OceanBackend>("webgpu");
  const [userPaused, setUserPaused] = useState<boolean | null>(null);
  const paused = userPaused ?? prefersReducedMotion;

  const togglePause = useCallback(() => {
    setUserPaused((prev) => !(prev ?? prefersReducedMotion));
  }, [prefersReducedMotion]);

  const handleReady = useCallback((handle: OceanDebugHandle) => {
    window.__oceanPrototype = handle;
  }, []);

  useEffect(() => {
    if (backend !== "webgpu") return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const controller = mountOceanVgpu({
      container,
      canvas,
      initialKnobs: initialKnobsRef.current,
      initialPaused: prefersReduced,
      initialIsDark: initialIsDarkRef.current,
      initialLocation: initialLocationRef.current,
      onReady: handleReady,
      onUnavailable: () => {
        setBackend("webgl");
      },
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
      if (window.__oceanPrototype?.backend === "webgpu") {
        delete window.__oceanPrototype;
      }
    };
  }, [backend, handleReady]);

  useEffect(() => {
    controllerRef.current?.setKnobs(knobs);
  }, [knobs]);

  useEffect(() => {
    controllerRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    controllerRef.current?.setAppearance(isDark);
  }, [isDark]);

  useEffect(() => {
    controllerRef.current?.setLocation(location);
  }, [location]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "1") {
        onCameraChange("open-sea");
      } else if (key === "2") {
        onCameraChange("low-swell");
      } else if (key === "3") {
        onCameraChange("aerial");
      } else if (key === "n") {
        onSkyModeChange("night");
      } else if (key === "s") {
        onSkyModeChange("twilight");
      } else if (key === "l") {
        onSkyModeChange("live");
      } else if (key === "d") {
        onSkyModeChange("day");
      } else if (event.key === " ") {
        event.preventDefault();
        togglePause();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCameraChange, onSkyModeChange, togglePause]);

  const effectiveSkyMode: Exclude<OceanSkyMode, "auto"> =
    knobs.skyMode === "auto" ? (isDark ? "night" : "day") : knobs.skyMode;

  const knobCssVars = {
    "--ocean-speed": String(knobs.speed),
    "--ocean-chop": String(knobs.choppiness),
    "--ocean-amplitude": String(knobs.waveHeight),
    "--ocean-wind": String(knobs.windSpeed),
    "--ocean-sun-elevation": String(knobs.sunElevation),
    "--ocean-sun-azimuth": String(knobs.sunAzimuth),
    "--ocean-foam": String(knobs.foam),
    "--ocean-clouds": String(knobs.clouds),
    "--ocean-exposure": String(knobs.exposure),
  } as CSSProperties;

  return (
    <div
      ref={containerRef}
      style={knobCssVars}
      data-agent-native-node-id="ocean-stage"
      data-agent-native-layer-name="Ocean Stage"
      className="bg-background relative w-full flex-1 overflow-hidden select-none"
    >
      {backend === "webgpu" ? (
        <canvas
          ref={canvasRef}
          data-agent-native-node-id="ocean-canvas"
          data-agent-native-layer-name="Ocean WebGPU Canvas"
          aria-label="Real-time three-cascade FFT ocean rendered with vgpu"
          className="absolute inset-0 block h-full w-full"
        />
      ) : backend === "webgl" ? (
        <OceanWebGLFallback
          knobs={knobs}
          paused={paused}
          isDark={isDark}
          location={location}
          onReady={handleReady}
          onUnavailable={() => setBackend("static")}
        />
      ) : (
        <OceanStaticFallback />
      )}

      {backend !== "static" ? (
        <OceanHud
          effectiveSkyMode={effectiveSkyMode}
          onSkyModeChange={onSkyModeChange}
        />
      ) : null}
    </div>
  );
}
