"use client";

import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import {
  Droplets,
  Flashlight,
  Hand,
  RotateCcw,
  Snowflake,
  Sun,
  Thermometer,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  KEY_AGES,
  MAX_AGE,
  MAX_TEMP_C,
  MIN_AGE,
  MIN_TEMP_C,
  parseToolId,
  ROOM_TEMP_C,
} from "./data";
import type { NobodyToolId } from "./types";

interface NobodyHudProps {
  age: number;
  ageReady?: boolean;
  temperature: number;
  tool: NobodyToolId;
  audioEnabled: boolean;
  showAudioToggle: boolean;
  availableTools?: readonly NobodyToolId[];
  pendingTools?: readonly NobodyToolId[];
  isLightMode?: boolean;
  onAgeChange: (age: number) => void;
  onAgeDragChange?: (dragging: boolean) => void;
  onTemperatureChange: (temp: number) => void;
  onToolChange: (tool: NobodyToolId) => void;
  onAudioToggle: () => void;
  onEnableFullQuality?: () => void;
  onResetView: () => void;
}

const TOOL_OPTIONS: readonly {
  id: NobodyToolId;
  label: string;
  shortcut: string;
}[] = [
  { id: "hand", label: "Pull cheek", shortcut: "Esc" },
  { id: "flashlight", label: "Flashlight", shortcut: "1" },
  { id: "water", label: "Splash water", shortcut: "2" },
  { id: "dryer", label: "Hair dryer", shortcut: "3" },
];

function ToolIcon({ id }: { id: NobodyToolId }) {
  if (id === "flashlight") return <Flashlight className="h-4 w-4" />;
  if (id === "water") return <Droplets className="h-4 w-4" />;
  if (id === "dryer") return <Wind className="h-4 w-4" />;
  return <Hand className="h-4 w-4" />;
}

function toolStateClass(
  id: NobodyToolId,
  available: boolean,
  pending: boolean,
): string {
  if (!available && id !== "water") return "opacity-35";
  if (!available) return "opacity-55";
  if (pending) return "animate-pulse";
  return "";
}

function toolTooltip(
  option: (typeof TOOL_OPTIONS)[number],
  available: boolean,
  pending: boolean,
  isLightMode: boolean,
  includeShortcut: boolean,
): string {
  if (option.id === "water" && !available && isLightMode) {
    return includeShortcut
      ? "Splash water (click to switch to Full quality mode)"
      : "Splash water (switch to Full quality mode)";
  }
  if (pending) return `${option.label} (compiling shaders...)`;
  return includeShortcut
    ? `${option.label} (${option.shortcut})`
    : option.label;
}

function DesktopTemperatureRail({
  temperature,
  onTemperatureChange,
}: {
  temperature: number;
  onTemperatureChange: (temp: number) => void;
}) {
  const roundedTemp = Math.round(temperature);
  const isCold = roundedTemp <= 8;
  const isHot = roundedTemp >= 28;

  return (
    <div className="border-foreground/12 bg-background/55 pointer-events-auto absolute top-1/2 left-4 hidden -translate-y-1/2 flex-col items-center gap-2 rounded-full border px-1.5 py-2.5 backdrop-blur-md sm:flex">
      <button
        type="button"
        onClick={() => onTemperatureChange(MAX_TEMP_C)}
        aria-label="Warm room to 45°C"
        title="Hot (45°C)"
        className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
          isHot
            ? "text-accent-chrome"
            : "text-foreground/60 hover:text-foreground"
        }`}
      >
        <Sun className="h-4 w-4" />
      </button>

      <div className="flex flex-col items-center px-0.5 py-1">
        <Slider
          orientation="vertical"
          min={MIN_TEMP_C}
          max={MAX_TEMP_C}
          step={1}
          value={temperature}
          onValueChange={(next) =>
            onTemperatureChange(Array.isArray(next) ? next[0] : next)
          }
          aria-label="Room temperature"
          className="flex h-36 w-5 items-center justify-center"
        >
          <SliderControl className="relative flex h-full w-full cursor-pointer touch-none items-center justify-center">
            <SliderTrack className="bg-foreground/18 relative h-full w-1 rounded-full">
              <SliderIndicator className="bg-foreground/70 absolute right-0 bottom-0 left-0 rounded-full" />
              <SliderThumb
                aria-label="Room temperature"
                className="border-background bg-foreground focus-visible:ring-ring block h-3.5 w-3.5 rounded-full border shadow-sm transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:outline-none"
              />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </div>

      <button
        type="button"
        onClick={() => onTemperatureChange(MIN_TEMP_C)}
        aria-label="Chill room to -15°C"
        title="Cold (-15°C)"
        className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
          isCold
            ? "text-accent-chrome"
            : "text-foreground/60 hover:text-foreground"
        }`}
      >
        <Snowflake className="h-4 w-4" />
      </button>

      <button
        type="button"
        onClick={() => onTemperatureChange(ROOM_TEMP_C)}
        title="Reset to room temperature (21°C)"
        aria-label={`Room temperature ${roundedTemp}°C, click to reset to 21°C`}
        className="text-foreground/75 hover:text-foreground rounded-full px-1 py-0.5 font-mono text-[10px] tabular-nums transition-colors"
      >
        {roundedTemp}°C
      </button>
    </div>
  );
}

function DesktopToolRail({
  tool,
  audioEnabled,
  showAudioToggle,
  availableTools,
  pendingTools,
  isLightMode,
  onSelectTool,
  onAudioToggle,
  onResetView,
}: {
  tool: NobodyToolId;
  audioEnabled: boolean;
  showAudioToggle: boolean;
  availableTools?: readonly NobodyToolId[];
  pendingTools?: readonly NobodyToolId[];
  isLightMode: boolean;
  onSelectTool: (tool: NobodyToolId) => void;
  onAudioToggle: () => void;
  onResetView: () => void;
}) {
  return (
    <div className="pointer-events-auto absolute top-1/2 right-4 hidden -translate-y-1/2 flex-col items-center gap-1.5 sm:flex">
      <ToggleGroup
        value={[tool]}
        onValueChange={(next) => {
          const picked = next[0];
          onSelectTool(picked ? parseToolId(picked) : "hand");
        }}
        aria-label="Studio tools"
        className="border-foreground/12 bg-background/45 flex flex-col items-center gap-1 rounded-full border p-1 backdrop-blur-md"
      >
        {TOOL_OPTIONS.map((option) => {
          const available =
            !availableTools || availableTools.includes(option.id);
          const pending = Boolean(pendingTools?.includes(option.id));
          const tooltip = toolTooltip(
            option,
            available,
            pending,
            isLightMode,
            true,
          );
          return (
            <Toggle
              key={option.id}
              value={option.id}
              title={tooltip}
              aria-label={tooltip}
              className={`text-foreground/60 hover:text-foreground focus-visible:ring-ring aria-[pressed=true]:bg-foreground/16 aria-[pressed=true]:text-foreground inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none ${toolStateClass(option.id, available, pending)}`}
            >
              <ToolIcon id={option.id} />
            </Toggle>
          );
        })}
      </ToggleGroup>

      {showAudioToggle ? (
        <button
          type="button"
          onClick={onAudioToggle}
          title={
            audioEnabled ? "Mute procedural audio" : "Enable procedural audio"
          }
          aria-label={audioEnabled ? "Mute audio" : "Unmute audio"}
          aria-pressed={audioEnabled}
          className={`border-foreground/12 bg-background/45 focus-visible:ring-ring inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition-colors focus-visible:ring-2 focus-visible:outline-none ${
            audioEnabled
              ? "text-foreground"
              : "text-foreground/55 hover:text-foreground"
          }`}
        >
          {audioEnabled ? (
            <Volume2 className="h-3.5 w-3.5" />
          ) : (
            <VolumeX className="h-3.5 w-3.5" />
          )}
        </button>
      ) : null}

      <button
        type="button"
        onClick={onResetView}
        title="Reset view (0)"
        aria-label="Reset camera view"
        className="border-foreground/12 bg-background/45 text-foreground/55 hover:text-foreground focus-visible:ring-ring inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function MobileControls({
  temperature,
  tool,
  audioEnabled,
  showAudioToggle,
  availableTools,
  pendingTools,
  isLightMode,
  onSelectTool,
  onTemperatureChange,
  onAudioToggle,
  onResetView,
}: {
  temperature: number;
  tool: NobodyToolId;
  audioEnabled: boolean;
  showAudioToggle: boolean;
  availableTools?: readonly NobodyToolId[];
  pendingTools?: readonly NobodyToolId[];
  isLightMode: boolean;
  onSelectTool: (tool: NobodyToolId) => void;
  onTemperatureChange: (temp: number) => void;
  onAudioToggle: () => void;
  onResetView: () => void;
}) {
  const [tempOpen, setTempOpen] = useState(false);
  const roundedTemp = Math.round(temperature);
  const isTempActive = roundedTemp <= 8 || roundedTemp >= 28;

  return (
    <>
      <div className="pointer-events-auto flex items-center gap-1.5 sm:hidden">
        <ToggleGroup
          value={[tool]}
          onValueChange={(next) => {
            const picked = next[0];
            onSelectTool(picked ? parseToolId(picked) : "hand");
          }}
          aria-label="Studio tools"
          className="border-foreground/12 bg-background/55 flex items-center gap-0.5 rounded-full border p-0.5 backdrop-blur-md"
        >
          {TOOL_OPTIONS.map((option) => {
            const available =
              !availableTools || availableTools.includes(option.id);
            const pending = Boolean(pendingTools?.includes(option.id));
            const label = toolTooltip(
              option,
              available,
              pending,
              isLightMode,
              false,
            );
            return (
              <Toggle
                key={option.id}
                value={option.id}
                aria-label={label}
                className={`text-foreground/65 aria-[pressed=true]:bg-foreground/18 aria-[pressed=true]:text-foreground inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors ${toolStateClass(option.id, available, pending)}`}
              >
                <ToolIcon id={option.id} />
              </Toggle>
            );
          })}
        </ToggleGroup>

        <button
          type="button"
          onClick={() => setTempOpen((open) => !open)}
          aria-label="Toggle room temperature slider"
          aria-expanded={tempOpen}
          className={`border-foreground/12 bg-background/55 inline-flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition-colors ${
            isTempActive ? "text-accent-chrome" : "text-foreground/65"
          }`}
        >
          <Thermometer className="h-4 w-4" />
        </button>

        {showAudioToggle ? (
          <button
            type="button"
            onClick={onAudioToggle}
            aria-label={audioEnabled ? "Mute audio" : "Unmute audio"}
            aria-pressed={audioEnabled}
            className={`border-foreground/12 bg-background/55 inline-flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition-colors ${
              audioEnabled ? "text-foreground" : "text-foreground/65"
            }`}
          >
            {audioEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        ) : null}

        <button
          type="button"
          onClick={onResetView}
          aria-label="Reset camera view"
          className="border-foreground/12 bg-background/55 text-foreground/65 inline-flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      {tempOpen ? (
        <div className="border-foreground/12 bg-background/60 pointer-events-auto flex w-full max-w-[260px] items-center gap-2.5 rounded-full border px-3.5 py-2 backdrop-blur-md sm:hidden">
          <Snowflake className="text-foreground/70 h-3.5 w-3.5 shrink-0" />
          <Slider
            min={MIN_TEMP_C}
            max={MAX_TEMP_C}
            step={1}
            value={temperature}
            onValueChange={(next) =>
              onTemperatureChange(Array.isArray(next) ? next[0] : next)
            }
            aria-label="Room temperature"
            className="flex h-6 flex-1 items-center"
          >
            <SliderControl className="relative flex h-full w-full cursor-pointer touch-none items-center">
              <SliderTrack className="bg-foreground/18 relative h-1 w-full rounded-full">
                <SliderIndicator className="bg-foreground/70 absolute top-0 bottom-0 left-0 rounded-full" />
                <SliderThumb
                  aria-label="Room temperature"
                  className="border-background bg-foreground block h-4 w-4 rounded-full border shadow-sm"
                />
              </SliderTrack>
            </SliderControl>
          </Slider>
          <Sun className="text-foreground/70 h-3.5 w-3.5 shrink-0" />
          <span className="text-foreground/75 w-9 text-right font-mono text-[11px] tabular-nums">
            {roundedTemp}°C
          </span>
        </div>
      ) : null}
    </>
  );
}

function AgeSliderPill({
  age,
  ageReady,
  onAgeChange,
  onAgeDragChange,
}: {
  age: number;
  ageReady: boolean;
  onAgeChange: (age: number) => void;
  onAgeDragChange?: (dragging: boolean) => void;
}) {
  const draggingRef = useRef(false);

  const endDrag = useCallback(() => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    onAgeDragChange?.(false);
  }, [onAgeDragChange]);

  const startDrag = useCallback(() => {
    if (draggingRef.current) return;
    draggingRef.current = true;
    onAgeDragChange?.(true);
  }, [onAgeDragChange]);

  useEffect(() => {
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    window.addEventListener("blur", endDrag);
    return () => {
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
      window.removeEventListener("blur", endDrag);
      if (draggingRef.current) {
        draggingRef.current = false;
        onAgeDragChange?.(false);
      }
    };
  }, [endDrag, onAgeDragChange]);

  return (
    <div
      onPointerDown={startDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      className={`border-foreground/12 bg-background/45 pointer-events-auto flex w-full max-w-[280px] items-center gap-3 rounded-full border px-4 py-2 backdrop-blur-md transition-opacity sm:max-w-[320px] ${
        ageReady ? "" : "opacity-75"
      }`}
      title={ageReady ? "Age (8–90)" : "Loading age morphs in background..."}
    >
      <span className="text-foreground/55 text-[11px] tracking-wider uppercase">
        Age
      </span>
      <div className="relative flex flex-1 flex-col">
        <Slider
          min={MIN_AGE}
          max={MAX_AGE}
          step={1}
          value={age}
          onValueChange={(next) =>
            onAgeChange(Array.isArray(next) ? next[0] : next)
          }
          aria-label="Age"
          className="flex h-6 w-full items-center"
        >
          <SliderControl className="relative flex h-full w-full cursor-pointer touch-none items-center">
            <SliderTrack className="bg-foreground/18 relative h-1 w-full rounded-full">
              {KEY_AGES.map((anchor) => {
                const pct = ((anchor - MIN_AGE) / (MAX_AGE - MIN_AGE)) * 100;
                return (
                  <span
                    key={anchor}
                    style={{ left: `${pct}%` }}
                    className="bg-foreground/35 pointer-events-none absolute top-1/2 h-2 w-px -translate-y-1/2"
                  />
                );
              })}
              <SliderIndicator className="bg-foreground/70 absolute top-0 bottom-0 left-0 rounded-full" />
              <SliderThumb
                aria-label="Age"
                className="border-background bg-foreground focus-visible:ring-ring block h-3.5 w-3.5 rounded-full border shadow-sm transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:outline-none"
              />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </div>
      <span className="text-foreground/90 w-6 text-right font-mono text-xs tabular-nums">
        {Math.round(age)}
      </span>
    </div>
  );
}

export function NobodyHud({
  age,
  ageReady = true,
  temperature,
  tool,
  audioEnabled,
  showAudioToggle,
  availableTools,
  pendingTools,
  isLightMode = false,
  onAgeChange,
  onAgeDragChange,
  onTemperatureChange,
  onToolChange,
  onAudioToggle,
  onEnableFullQuality,
  onResetView,
}: NobodyHudProps) {
  const handleSelectTool = useCallback(
    (next: NobodyToolId) => {
      const waterUnavailable =
        next === "water" &&
        Boolean(availableTools) &&
        !availableTools?.includes("water");
      if (waterUnavailable && isLightMode && onEnableFullQuality) {
        onEnableFullQuality();
        return;
      }
      onToolChange(next);
    },
    [availableTools, isLightMode, onEnableFullQuality, onToolChange],
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <DesktopTemperatureRail
        temperature={temperature}
        onTemperatureChange={onTemperatureChange}
      />

      <DesktopToolRail
        tool={tool}
        audioEnabled={audioEnabled}
        showAudioToggle={showAudioToggle}
        availableTools={availableTools}
        pendingTools={pendingTools}
        isLightMode={isLightMode}
        onSelectTool={handleSelectTool}
        onAudioToggle={onAudioToggle}
        onResetView={onResetView}
      />

      <div className="pointer-events-none absolute right-0 bottom-3 left-0 flex flex-col items-center gap-2 px-3 pr-16 sm:bottom-5 sm:px-6 sm:pr-6">
        <MobileControls
          temperature={temperature}
          tool={tool}
          audioEnabled={audioEnabled}
          showAudioToggle={showAudioToggle}
          availableTools={availableTools}
          pendingTools={pendingTools}
          isLightMode={isLightMode}
          onSelectTool={handleSelectTool}
          onTemperatureChange={onTemperatureChange}
          onAudioToggle={onAudioToggle}
          onResetView={onResetView}
        />

        <AgeSliderPill
          age={age}
          ageReady={ageReady}
          onAgeChange={onAgeChange}
          onAgeDragChange={onAgeDragChange}
        />
      </div>
    </div>
  );
}
