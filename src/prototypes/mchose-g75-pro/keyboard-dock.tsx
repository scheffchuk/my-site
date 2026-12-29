"use client";

import { Play, Square } from "lucide-react";
import { LookMenu, SoundSwitchMenu, ViewMenu } from "./keyboard-dock-menus";
import { TypistDialog } from "./typist-dialog";
import type {
  ColorwayId,
  KeyboardKnobs,
  KeyboardViewId,
  LightingEffectId,
  SwitchId,
} from "./types";

interface KeyboardDockProps {
  knobs: KeyboardKnobs;
  playing: boolean;
  onViewChange: (view: KeyboardViewId) => void;
  onSwitchChange: (switchId: SwitchId) => void;
  onColorwayChange: (colorway: ColorwayId) => void;
  onLightingChange: (effect: LightingEffectId) => void;
  onToggleMute: () => void;
  onToggleDemo: () => void;
  onTypeCustomText: (text: string) => void;
  onResetCamera: () => void;
}

export function KeyboardDock({
  knobs,
  playing,
  onViewChange,
  onSwitchChange,
  onColorwayChange,
  onLightingChange,
  onToggleMute,
  onToggleDemo,
  onTypeCustomText,
  onResetCamera,
}: KeyboardDockProps) {
  const isMuted = knobs.volume <= 0.005;

  return (
    <nav
      aria-label="Keyboard controls"
      className="border-border/80 bg-card/80 absolute bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-4 z-10 inline-flex items-center gap-0.5 rounded-full border p-1 shadow-[0_2px_12px_rgba(0,0,0,0.06)] backdrop-blur-xl sm:bottom-5 sm:left-1/2 sm:-translate-x-1/2 sm:gap-1 dark:shadow-[0_4px_20px_rgba(0,0,0,0.36)]"
    >
      <button
        type="button"
        onClick={onToggleDemo}
        aria-label={playing ? "Stop demo typing" : "Play demo typing"}
        title={playing ? "Stop demo" : "Play demo"}
        className="bg-foreground text-background focus-visible:ring-ring press-feedback inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none sm:h-9 sm:w-auto sm:px-3.5"
      >
        {playing ? (
          <Square className="size-3.5 fill-current" />
        ) : (
          <Play className="size-3.5 translate-x-[0.5px] fill-current" />
        )}
        <span className="hidden sm:inline">{playing ? "Stop" : "Demo"}</span>
      </button>

      <TypistDialog onTypeText={onTypeCustomText} />

      <span
        className="bg-border/80 mx-0.5 h-4 w-px shrink-0"
        aria-hidden="true"
      />

      <SoundSwitchMenu
        switchType={knobs.switchType}
        isMuted={isMuted}
        onSwitchChange={onSwitchChange}
        onToggleMute={onToggleMute}
      />

      <LookMenu
        colorway={knobs.colorway}
        lightingEffect={knobs.lightingEffect}
        onColorwayChange={onColorwayChange}
        onLightingChange={onLightingChange}
      />

      <span
        className="bg-border/80 mx-0.5 h-4 w-px shrink-0"
        aria-hidden="true"
      />

      <ViewMenu
        view={knobs.view}
        onViewChange={onViewChange}
        onResetCamera={onResetCamera}
      />
    </nav>
  );
}
