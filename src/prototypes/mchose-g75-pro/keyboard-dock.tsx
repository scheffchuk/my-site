"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import {
  Box,
  Check,
  ChevronDown,
  Grid3x3,
  Layers,
  Palette,
  PanelBottom,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef } from "react";
import type { KeyboardAudioEngine } from "./audio";
import { COLORWAYS, LIGHTING_EFFECTS, SWITCHES } from "./data";
import { TypistDialog } from "./typist-dialog";
import type {
  ColorwayId,
  KeyboardKnobs,
  KeyboardViewId,
  LightingEffectId,
  SwitchId,
} from "./types";

const METER_WEIGHTS = [
  3, 5, 8, 6, 13, 21, 15, 8, 14, 24, 30, 19, 10, 16, 9, 18, 24, 13, 8, 11, 6, 4,
  3,
] as const;

const VIEW_ITEMS: readonly {
  readonly id: KeyboardViewId;
  readonly label: string;
  readonly icon: typeof Box;
}[] = [
  { id: "hero", label: "3D", icon: Box },
  { id: "top", label: "Top", icon: Grid3x3 },
  { id: "low", label: "Low", icon: PanelBottom },
  { id: "anatomy", label: "Anatomy", icon: Layers },
];

interface KeyboardDockProps {
  knobs: KeyboardKnobs;
  playing: boolean;
  audio: KeyboardAudioEngine;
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
  audio,
  onViewChange,
  onSwitchChange,
  onColorwayChange,
  onLightingChange,
  onToggleMute,
  onToggleDemo,
  onTypeCustomText,
  onResetCamera,
}: KeyboardDockProps) {
  const meterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const heights = new Float32Array(METER_WEIGHTS.length);
    let rafId = 0;

    const tick = () => {
      const container = meterRef.current;
      if (container) {
        const active = audio.sampleSpectrum(heights, METER_WEIGHTS);
        const bars = container.children;
        for (let i = 0; i < bars.length; i++) {
          const el = bars[i] as HTMLElement | undefined;
          if (!el) continue;
          el.style.height = `${heights[i].toFixed(1)}px`;
          el.style.opacity = active ? "0.95" : "0.38";
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [audio]);

  const currentSwitch = SWITCHES[knobs.switchType];
  const currentEffect =
    LIGHTING_EFFECTS.find((e) => e.id === knobs.lightingEffect) ??
    LIGHTING_EFFECTS[0];
  const isMuted = knobs.volume <= 0.005;

  return (
    <footer className="pointer-events-none absolute inset-x-0 bottom-16 z-10 px-4 sm:bottom-5 sm:pr-24 sm:pl-6">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-end gap-3 md:grid-cols-[1fr_auto_1fr] md:items-center">
        <div className="pointer-events-auto flex items-center justify-between gap-3 md:block">
          <div>
            <h2 className="text-foreground text-xl font-semibold tracking-tight sm:text-2xl">
              MCHOSE G75 Pro
            </h2>
            <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span>75% · 82 keys</span>
              <span aria-hidden="true">·</span>
              <Popover>
                <PopoverTrigger className="hover:text-foreground inline-flex min-h-11 items-center gap-1.5 rounded-md py-2 font-medium transition-colors sm:min-h-0 sm:py-0.5">
                  <span
                    className="size-2.5 rounded-full border border-black/15"
                    style={{ backgroundColor: currentSwitch.swatchHex }}
                  />
                  <span>{currentSwitch.name}</span>
                  <ChevronDown className="size-3.5 opacity-70" />
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align="start"
                  sideOffset={10}
                  className="border-border bg-popover text-popover-foreground z-30 w-64 rounded-2xl border p-1.5 shadow-xl backdrop-blur-md"
                >
                  {(Object.keys(SWITCHES) as SwitchId[]).map((id) => {
                    const sw = SWITCHES[id];
                    const selected = knobs.switchType === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onSwitchChange(id)}
                        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs transition-colors sm:min-h-0 ${
                          selected
                            ? "bg-muted text-foreground font-medium"
                            : "hover:bg-muted/60 text-foreground"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span
                            className="size-3 shrink-0 rounded-full border border-black/15"
                            style={{ backgroundColor: sw.swatchHex }}
                          />
                          <span>
                            <span className="block">{sw.name}</span>
                            <span className="text-muted-foreground block text-[11px]">
                              {sw.feel}
                            </span>
                          </span>
                        </span>
                        {selected ? (
                          <Check className="size-3.5 shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <TypistDialog onTypeText={onTypeCustomText} />
            <button
              type="button"
              onClick={onToggleDemo}
              aria-label={playing ? "Stop demo typing" : "Play demo typing"}
              className="bg-foreground text-background press-feedback inline-flex h-11 items-center gap-2 rounded-full px-4 text-xs font-medium shadow-sm transition-opacity hover:opacity-90"
            >
              {playing ? (
                <Square className="size-3.5 fill-current" />
              ) : (
                <Play className="size-3.5 fill-current" />
              )}
              <span>{playing ? "Stop" : "Demo"}</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Keyboard view and visual controls"
          className="border-border bg-card/88 pointer-events-auto mx-auto flex items-center gap-0.5 rounded-2xl border p-1 shadow-sm backdrop-blur-md sm:gap-1 sm:p-1.5"
        >
          {VIEW_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = knobs.view === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                aria-label={`${label} view`}
                onClick={() => onViewChange(id)}
                className={`press-feedback inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium transition-colors sm:h-10 sm:min-w-10 sm:px-3 ${
                  active
                    ? "bg-foreground text-background shadow-xs"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}

          <span
            className="bg-border mx-0.5 h-5 w-px sm:mx-1"
            aria-hidden="true"
          />

          <Popover>
            <PopoverTrigger
              aria-label={`Backlight: ${currentEffect.label}`}
              className={`press-feedback inline-flex size-11 items-center justify-center rounded-xl transition-colors sm:size-10 ${
                knobs.lightingEffect !== "off"
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Sparkles className="size-4" />
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="center"
              sideOffset={12}
              className="border-border bg-popover text-popover-foreground z-30 w-64 rounded-2xl border p-1.5 shadow-xl backdrop-blur-md"
            >
              {LIGHTING_EFFECTS.map((effect) => {
                const selected = knobs.lightingEffect === effect.id;
                return (
                  <button
                    key={effect.id}
                    type="button"
                    onClick={() => onLightingChange(effect.id)}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors sm:min-h-0 ${
                      selected
                        ? "bg-muted text-foreground font-medium"
                        : "hover:bg-muted/60 text-foreground"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className="size-3 shrink-0 rounded-full border border-black/15"
                        style={{ background: effect.swatch }}
                      />
                      <span>{effect.label}</span>
                    </span>
                    {selected ? <Check className="size-3.5 shrink-0" /> : null}
                  </button>
                );
              })}
              <p className="text-muted-foreground px-3 pt-2 pb-1 text-[11px] leading-relaxed">
                {currentEffect.description}
              </p>
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger
              aria-label={`Colorway: ${COLORWAYS[knobs.colorway].label}`}
              className="text-muted-foreground hover:bg-muted hover:text-foreground press-feedback inline-flex size-11 items-center justify-center rounded-xl transition-colors sm:size-10"
            >
              <Palette className="size-4" />
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="center"
              sideOffset={12}
              className="border-border bg-popover text-popover-foreground z-30 w-56 rounded-2xl border p-1.5 shadow-xl backdrop-blur-md"
            >
              {(Object.keys(COLORWAYS) as ColorwayId[]).map((id) => {
                const item = COLORWAYS[id];
                const selected = knobs.colorway === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onColorwayChange(id)}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors sm:min-h-0 ${
                      selected
                        ? "bg-muted text-foreground font-medium"
                        : "hover:bg-muted/60 text-foreground"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className="size-3 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: item.swatch }}
                      />
                      <span>{item.label}</span>
                    </span>
                    {selected ? <Check className="size-3.5 shrink-0" /> : null}
                  </button>
                );
              })}
            </PopoverContent>
          </Popover>

          <button
            type="button"
            onClick={onResetCamera}
            aria-label="Reset camera view"
            className="text-muted-foreground hover:bg-muted hover:text-foreground press-feedback inline-flex size-11 items-center justify-center rounded-xl transition-colors sm:size-10"
          >
            <RotateCcw className="size-4" />
          </button>
        </nav>

        <div className="pointer-events-auto hidden items-center justify-end gap-3 md:flex">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={
              isMuted ? "Unmute keyboard audio" : "Mute keyboard audio"
            }
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-10 items-center justify-center rounded-full transition-colors"
          >
            {isMuted ? (
              <VolumeX className="size-4" />
            ) : (
              <Volume2 className="size-4" />
            )}
          </button>

          <div
            ref={meterRef}
            aria-hidden="true"
            className="hidden h-9 items-center gap-[3px] lg:flex"
          >
            {METER_WEIGHTS.map((_, i) => (
              <span
                key={i}
                className="bg-foreground block w-[2.5px] rounded-full transition-[height] duration-75"
                style={{ height: "4px", opacity: 0.38 }}
              />
            ))}
          </div>

          <TypistDialog onTypeText={onTypeCustomText} />

          <button
            type="button"
            onClick={onToggleDemo}
            aria-label={playing ? "Stop demo typing" : "Play demo typing"}
            className="bg-foreground text-background press-feedback inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-5 text-xs font-medium whitespace-nowrap shadow-sm transition-opacity hover:opacity-90"
          >
            {playing ? (
              <Square className="size-3.5 fill-current" />
            ) : (
              <Play className="size-3.5 fill-current" />
            )}
            <span>{playing ? "Stop" : "Play demo"}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
