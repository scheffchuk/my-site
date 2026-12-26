"use client";

import dynamic from "next/dynamic";
import { Michroma } from "next/font/google";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { playSwitchClick } from "./audio";
import {
  BEAT_INTERVAL_MS,
  LAST_FRAME,
  formatFrostAlarmAriaLabel,
} from "./data";
import { FrostAlarmStaticFallback } from "./frost-alarm-static-fallback";
import { mountFrostAlarmVgpu } from "./frost-alarm-vgpu";
import type {
  FrostAlarmBackend,
  FrostAlarmKnobs,
  FrostAlarmRendererHandle,
  FrostAlarmViewId,
  LcdDisplayState,
} from "./types";

const michroma = Michroma({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const FrostAlarmWebGLFallback = dynamic(
  () =>
    import("./frost-alarm-webgl-fallback").then(
      (mod) => mod.FrostAlarmWebGLFallback,
    ),
  { ssr: false },
);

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

interface FrostAlarmStageProps {
  knobs: FrostAlarmKnobs;
  isDark: boolean;
  onViewChange: (view: FrostAlarmViewId) => void;
}

export function FrostAlarmStage({
  knobs,
  isDark,
  onViewChange,
}: FrostAlarmStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<FrostAlarmRendererHandle | null>(null);
  const initialIsDarkRef = useRef(isDark);
  const initialKnobsRef = useRef(knobs);

  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [backend, setBackend] = useState<FrostAlarmBackend>("webgpu");
  const [gpuReady, setGpuReady] = useState(false);
  const [armed, setArmed] = useState(false);
  const [frame, setFrame] = useState(LAST_FRAME);
  const [beat, setBeat] = useState(true);
  const [viewNonce, setViewNonce] = useState(0);
  const [hoveringSwitch, setHoveringSwitch] = useState(false);
  const [dragging, setDragging] = useState(false);

  const initialDisplayRef = useRef<LcdDisplayState>({
    armed: false,
    frame: LAST_FRAME,
    beat: true,
    alarmThreshold: knobs.alarmThreshold,
    tempOffset: knobs.tempOffset,
    nowColumn: knobs.nowColumn,
    unit: knobs.unit,
  });

  const armedRef = useRef(armed);
  useEffect(() => {
    armedRef.current = armed;
  }, [armed]);

  const setAlarmArmed = useCallback(
    (next: boolean) => {
      armedRef.current = next;
      setArmed(next);
      setFrame(prefersReducedMotion ? LAST_FRAME : 0);
      playSwitchClick(next);
    },
    [prefersReducedMotion],
  );

  const toggleAlarm = useCallback(() => {
    setAlarmArmed(!armedRef.current);
  }, [setAlarmArmed]);

  const toggleAlarmRef = useRef(toggleAlarm);
  useEffect(() => {
    toggleAlarmRef.current = toggleAlarm;
  }, [toggleAlarm]);

  const selectView = useCallback(
    (nextView: FrostAlarmViewId) => {
      onViewChange(nextView);
      setViewNonce((n) => n + 1);
      rendererRef.current?.setView(nextView);
    },
    [onViewChange],
  );

  // Sync camera preset changes initiated from DialKit
  const prevViewRef = useRef(knobs.view);
  useEffect(() => {
    if (prevViewRef.current !== knobs.view) {
      prevViewRef.current = knobs.view;
      rendererRef.current?.setView(knobs.view);
    }
  }, [knobs.view]);

  // 13-frame LCD arming sweep (configurable ms per step)
  useEffect(() => {
    if (frame >= LAST_FRAME) return;
    const id = window.setTimeout(
      () => setFrame((f) => f + 1),
      knobs.sweepSpeedMs,
    );
    return () => window.clearTimeout(id);
  }, [frame, knobs.sweepSpeedMs]);

  // 500ms NOW-column LCD heartbeat pulse (steady when reduced motion is preferred)
  useEffect(() => {
    if (prefersReducedMotion) return;
    const id = window.setInterval(() => setBeat((b) => !b), BEAT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [prefersReducedMotion]);

  // Mount WebGPU (vgpu) renderer
  useEffect(() => {
    if (backend !== "webgpu") return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const handle = mountFrostAlarmVgpu({
      container,
      canvas,
      initialDisplay: initialDisplayRef.current,
      initialKnobs: initialKnobsRef.current,
      initialIsDark: initialIsDarkRef.current,
      fontFamily: michroma.style.fontFamily,
      onToggleSwitch: () => toggleAlarmRef.current(),
      onSwitchHoverChange: setHoveringSwitch,
      onDraggingChange: setDragging,
      onReady: () => setGpuReady(true),
      onUnavailable: () => setBackend("webgl"),
    });
    rendererRef.current = handle;

    let cancelled = false;
    document.fonts
      ?.load(`400 32px ${michroma.style.fontFamily}`)
      .then(() => {
        if (!cancelled) {
          handle.refreshTypography();
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      handle.dispose();
      rendererRef.current = null;
    };
  }, [backend]);

  // Push LCD state updates to active vgpu renderer
  const effectiveBeat = prefersReducedMotion ? true : beat;
  useEffect(() => {
    rendererRef.current?.setDisplayState({
      armed,
      frame,
      beat: effectiveBeat,
      alarmThreshold: knobs.alarmThreshold,
      tempOffset: knobs.tempOffset,
      nowColumn: knobs.nowColumn,
      unit: knobs.unit,
    });
  }, [
    armed,
    frame,
    effectiveBeat,
    knobs.alarmThreshold,
    knobs.tempOffset,
    knobs.nowColumn,
    knobs.unit,
  ]);

  // Push material, finish, and motion knobs to active vgpu renderer
  useEffect(() => {
    rendererRef.current?.setKnobs(knobs);
  }, [knobs]);

  // Sync site Appearance (light/dark) into vgpu studio lighting
  useEffect(() => {
    rendererRef.current?.setAppearance(isDark);
  }, [isDark]);

  // Keyboard shortcuts (Space toggles alarm, 1/2/3 switch views, R resets)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.tagName === "BUTTON" ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (event.key === " ") {
        event.preventDefault();
        toggleAlarmRef.current();
      } else if (key === "1" || key === "r") {
        selectView("hero");
      } else if (key === "2") {
        selectView("front");
      } else if (key === "3") {
        selectView("back");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectView]);

  const displayState: LcdDisplayState = {
    armed,
    frame,
    beat: effectiveBeat,
    alarmThreshold: knobs.alarmThreshold,
    tempOffset: knobs.tempOffset,
    nowColumn: knobs.nowColumn,
    unit: knobs.unit,
  };

  const cursorClass = dragging
    ? "cursor-grabbing"
    : hoveringSwitch
      ? "cursor-pointer"
      : "cursor-grab";

  return (
    <div
      ref={containerRef}
      className="bg-background relative flex w-full flex-1 items-center justify-center overflow-hidden select-none"
    >
      {/* Hidden font preloader ensures Michroma woff2 downloads for 2D canvas textures */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute opacity-0 ${michroma.className}`}
      >
        OUTDOOR FROST ALARM 6PM
      </span>

      {/* Subtle studio backdrop vignette adapting to light/dark site tokens */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(62%_58%_at_50%_46%,hsl(var(--muted)/0.65)_0%,transparent_75%)]"
      />

      {backend === "webgpu" ? (
        <canvas
          ref={canvasRef}
          aria-label={formatFrostAlarmAriaLabel(displayState)}
          className={`absolute inset-0 block h-full w-full touch-none transition-opacity duration-200 ease-out ${cursorClass} ${
            gpuReady ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : backend === "webgl" ? (
        <div className={`absolute inset-0 ${cursorClass}`}>
          <FrostAlarmWebGLFallback
            displayState={displayState}
            knobs={knobs}
            isDark={isDark}
            view={knobs.view}
            viewNonce={viewNonce}
            fontFamily={michroma.style.fontFamily}
            onToggleSwitch={toggleAlarm}
            onSwitchHoverChange={setHoveringSwitch}
            onDraggingChange={setDragging}
            onUnavailable={() => setBackend("static")}
          />
        </div>
      ) : (
        <FrostAlarmStaticFallback
          displayState={displayState}
          finish={knobs.finish}
          fontClassName={michroma.className}
          onCheckedChange={setAlarmArmed}
        />
      )}

      {backend !== "static" ? (
        <>
          <Switch
            aria-label="Frost alarm"
            checked={armed}
            onCheckedChange={setAlarmArmed}
            className="focus-visible:border-border focus-visible:bg-card focus-visible:text-foreground focus-visible:ring-ring sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:bottom-4 focus-visible:left-4 focus-visible:z-20 focus-visible:rounded-full focus-visible:border focus-visible:px-3 focus-visible:py-2 focus-visible:text-xs focus-visible:ring-2"
          >
            <SwitchThumb className="sr-only" />
            Frost alarm: {armed ? "On" : "Off"}
          </Switch>
          <span className="sr-only" aria-live="polite">
            {formatFrostAlarmAriaLabel(displayState)}
          </span>
        </>
      ) : null}
    </div>
  );
}
