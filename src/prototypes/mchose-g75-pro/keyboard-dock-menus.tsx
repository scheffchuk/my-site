"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import {
  Box,
  Check,
  Grid3x3,
  Layers,
  Palette,
  PanelBottom,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useState } from "react";
import { COLORWAYS, LIGHTING_EFFECTS, SWITCHES } from "./data";
import type {
  ColorwayId,
  KeyboardViewId,
  LightingEffectId,
  SwitchId,
} from "./types";

const POPOVER_SURFACE =
  "border-border/80 bg-popover/92 text-popover-foreground z-30 origin-(--transform-origin) rounded-2xl border p-1.5 shadow-xl backdrop-blur-xl transition-[opacity,scale] duration-150 ease-out focus:outline-none data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none";

const ICON_SWATCH_DOT =
  "pointer-events-none absolute -right-1 -bottom-1 size-2 rounded-full border border-black/15";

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

interface SoundSwitchMenuProps {
  switchType: SwitchId;
  isMuted: boolean;
  onSwitchChange: (switchId: SwitchId) => void;
  onToggleMute: () => void;
}

export function SoundSwitchMenu({
  switchType,
  isMuted,
  onSwitchChange,
  onToggleMute,
}: SoundSwitchMenuProps) {
  const currentSwitch = SWITCHES[switchType];
  const shortLabel = currentSwitch.name.replace(/\s+V2$/, "");

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Switch and audio: ${currentSwitch.name}${isMuted ? " (muted)" : ""}`}
        title={`${currentSwitch.name}${isMuted ? " (Muted)" : ""}`}
        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring press-feedback relative inline-flex size-11 items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none sm:h-9 sm:w-auto sm:px-3"
      >
        <span className="relative inline-flex items-center justify-center">
          {isMuted ? (
            <VolumeX className="size-4 opacity-70" />
          ) : (
            <>
              <Volume2 className="size-4 sm:hidden" />
              <span
                aria-hidden="true"
                className={`${ICON_SWATCH_DOT} sm:static sm:size-2.5`}
                style={{ backgroundColor: currentSwitch.swatchHex }}
              />
            </>
          )}
        </span>
        <span
          className={`hidden max-w-28 truncate sm:inline ${
            isMuted ? "text-muted-foreground" : "text-foreground"
          }`}
        >
          {shortLabel}
        </span>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        sideOffset={10}
        initialFocus="content"
        className={`${POPOVER_SURFACE} w-60`}
      >
        <div className="text-muted-foreground px-2.5 pt-1 pb-1.5 text-[11px] font-medium">
          Switch
        </div>
        {(Object.keys(SWITCHES) as SwitchId[]).map((id) => {
          const sw = SWITCHES[id];
          const selected = switchType === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSwitchChange(id)}
              className={`press-feedback flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors sm:min-h-0 ${
                selected
                  ? "bg-muted text-foreground font-medium"
                  : "hover:bg-muted/60 text-foreground"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span
                  className="size-2.5 shrink-0 rounded-full border border-black/15"
                  style={{ backgroundColor: sw.swatchHex }}
                />
                <span>
                  <span className="block">{sw.name}</span>
                  <span className="text-muted-foreground block text-[11px]">
                    {sw.feel}
                  </span>
                </span>
              </span>
              {selected ? <Check className="size-3.5 shrink-0" /> : null}
            </button>
          );
        })}

        <div className="bg-border/80 my-1.5 h-px" aria-hidden="true" />

        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={isMuted}
          className="hover:bg-muted/60 text-foreground press-feedback flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors sm:min-h-0"
        >
          <span className="flex items-center gap-2.5">
            {isMuted ? (
              <VolumeX className="text-muted-foreground size-3.5 shrink-0" />
            ) : (
              <Volume2 className="text-muted-foreground size-3.5 shrink-0" />
            )}
            <span>Sound</span>
          </span>
          <span className="text-muted-foreground text-[11px]">
            {isMuted ? "Muted" : "On"}
          </span>
        </button>
      </PopoverContent>
    </Popover>
  );
}

interface LookMenuProps {
  colorway: ColorwayId;
  lightingEffect: LightingEffectId;
  onColorwayChange: (colorway: ColorwayId) => void;
  onLightingChange: (effect: LightingEffectId) => void;
}

export function LookMenu({
  colorway,
  lightingEffect,
  onColorwayChange,
  onLightingChange,
}: LookMenuProps) {
  const currentColorway = COLORWAYS[colorway];

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Appearance: ${currentColorway.label}`}
        title={`Colorway & Backlight (${currentColorway.label})`}
        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring press-feedback relative inline-flex size-11 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none sm:size-9"
      >
        <span className="relative inline-flex items-center justify-center">
          <Palette className="size-4" />
          <span
            aria-hidden="true"
            className={ICON_SWATCH_DOT}
            style={{ backgroundColor: currentColorway.swatch }}
          />
        </span>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        sideOffset={10}
        initialFocus="content"
        className={`${POPOVER_SURFACE} w-72 sm:w-64`}
      >
        <div className="flex items-center justify-between px-2.5 pt-1 pb-2">
          <span className="text-muted-foreground text-[11px] font-medium">
            Colorway
          </span>
          <span className="text-foreground text-[11px] font-medium">
            {currentColorway.label}
          </span>
        </div>

        <div className="grid grid-cols-6 justify-items-center gap-0.5 px-0.5 pb-1">
          {(Object.keys(COLORWAYS) as ColorwayId[]).map((id) => {
            const item = COLORWAYS[id];
            const selected = colorway === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={item.label}
                aria-pressed={selected}
                title={item.label}
                onClick={() => onColorwayChange(id)}
                className="press-feedback focus-visible:ring-ring hover:bg-muted/60 flex size-11 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none sm:size-9"
              >
                <span
                  className={`size-5 rounded-full border border-black/15 transition-shadow ${
                    selected
                      ? "ring-foreground ring-offset-popover ring-2 ring-offset-2"
                      : ""
                  }`}
                  style={{ backgroundColor: item.swatch }}
                />
              </button>
            );
          })}
        </div>

        <div className="bg-border/80 my-1.5 h-px" aria-hidden="true" />

        <div className="text-muted-foreground px-2.5 pt-0.5 pb-1 text-[11px] font-medium">
          Backlight
        </div>
        {LIGHTING_EFFECTS.map((effect) => {
          const selected = lightingEffect === effect.id;
          return (
            <button
              key={effect.id}
              type="button"
              onClick={() => onLightingChange(effect.id)}
              className={`press-feedback flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors sm:min-h-0 ${
                selected
                  ? "bg-muted text-foreground font-medium"
                  : "hover:bg-muted/60 text-foreground"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span
                  className="size-2.5 shrink-0 rounded-full border border-black/15"
                  style={{ background: effect.swatch }}
                />
                <span>{effect.label}</span>
              </span>
              {selected ? <Check className="size-3.5 shrink-0" /> : null}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

interface ViewMenuProps {
  view: KeyboardViewId;
  onViewChange: (view: KeyboardViewId) => void;
  onResetCamera: () => void;
}

export function ViewMenu({ view, onViewChange, onResetCamera }: ViewMenuProps) {
  const [open, setOpen] = useState(false);
  const activeItem =
    VIEW_ITEMS.find((item) => item.id === view) ?? VIEW_ITEMS[0];
  const ActiveIcon = activeItem.icon;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`View: ${activeItem.label}`}
        title={`View (${activeItem.label})`}
        className={`focus-visible:ring-ring press-feedback inline-flex size-11 items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none sm:h-9 sm:w-auto sm:px-3 ${
          view === "anatomy"
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
        }`}
      >
        <ActiveIcon className="size-4 shrink-0" />
        <span className="text-foreground hidden sm:inline">
          {activeItem.label}
        </span>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={10}
        initialFocus="content"
        className={`${POPOVER_SURFACE} w-48`}
      >
        {VIEW_ITEMS.map(({ id, label, icon: Icon }) => {
          const selected = view === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onViewChange(id);
                setOpen(false);
              }}
              className={`press-feedback flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors sm:min-h-0 ${
                selected
                  ? "bg-muted text-foreground font-medium"
                  : "hover:bg-muted/60 text-foreground"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="text-muted-foreground size-3.5 shrink-0" />
                <span>{label}</span>
              </span>
              {selected ? <Check className="size-3.5 shrink-0" /> : null}
            </button>
          );
        })}

        <div className="bg-border/80 my-1.5 h-px" aria-hidden="true" />

        <button
          type="button"
          onClick={() => {
            onResetCamera();
            setOpen(false);
          }}
          className="hover:bg-muted/60 text-muted-foreground hover:text-foreground press-feedback flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors sm:min-h-0"
        >
          <RotateCcw className="size-3.5 shrink-0" />
          <span>Reset camera</span>
        </button>
      </PopoverContent>
    </Popover>
  );
}
