"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import { Check, ChevronDown, Palette, Sparkles } from "lucide-react";
import { COLORWAYS, LIGHTING_EFFECTS, SWITCHES } from "./data";
import type { ColorwayId, LightingEffectId, SwitchId } from "./types";

interface SwitchMenuProps {
  switchType: SwitchId;
  onChange: (switchId: SwitchId) => void;
}

export function SwitchMenu({ switchType, onChange }: SwitchMenuProps) {
  const currentSwitch = SWITCHES[switchType];
  return (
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
          const selected = switchType === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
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
              {selected ? <Check className="size-3.5 shrink-0" /> : null}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

interface BacklightMenuProps {
  lightingEffect: LightingEffectId;
  onChange: (effect: LightingEffectId) => void;
}

export function BacklightMenu({
  lightingEffect,
  onChange,
}: BacklightMenuProps) {
  const currentEffect =
    LIGHTING_EFFECTS.find((e) => e.id === lightingEffect) ??
    LIGHTING_EFFECTS[0];
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Backlight: ${currentEffect.label}`}
        className={`press-feedback inline-flex size-11 items-center justify-center rounded-xl transition-colors sm:size-10 ${
          lightingEffect !== "off"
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
          const selected = lightingEffect === effect.id;
          return (
            <button
              key={effect.id}
              type="button"
              onClick={() => onChange(effect.id)}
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
  );
}

interface ColorwayMenuProps {
  colorway: ColorwayId;
  onChange: (colorway: ColorwayId) => void;
}

export function ColorwayMenu({ colorway, onChange }: ColorwayMenuProps) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Colorway: ${COLORWAYS[colorway].label}`}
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
          const selected = colorway === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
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
  );
}
