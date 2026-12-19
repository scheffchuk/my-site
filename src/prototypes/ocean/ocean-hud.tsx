"use client";

import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { Clock, Moon, Sun, Sunset } from "lucide-react";
import { parseSkyMode } from "./data";
import type { OceanSkyMode } from "./types";

interface OceanHudProps {
  effectiveSkyMode: Exclude<OceanSkyMode, "auto">;
  onSkyModeChange: (mode: OceanSkyMode) => void;
}

const SKY_MODES: readonly {
  id: Exclude<OceanSkyMode, "auto" | "custom">;
  label: string;
  shortcut: string;
}[] = [
  { id: "night", label: "Night", shortcut: "N" },
  { id: "twilight", label: "Sunset", shortcut: "S" },
  { id: "live", label: "Live", shortcut: "L" },
  { id: "day", label: "Day", shortcut: "D" },
];

function SkyIcon({ id }: { id: Exclude<OceanSkyMode, "auto" | "custom"> }) {
  if (id === "night") return <Moon className="h-3.5 w-3.5" />;
  if (id === "twilight") return <Sunset className="h-3.5 w-3.5" />;
  if (id === "live") return <Clock className="h-3.5 w-3.5" />;
  return <Sun className="h-3.5 w-3.5" />;
}

export function OceanHud({ effectiveSkyMode, onSkyModeChange }: OceanHudProps) {
  const selectedSky = effectiveSkyMode === "custom" ? [] : [effectiveSkyMode];

  return (
    <div
      data-agent-native-node-id="ocean-hud"
      data-agent-native-layer-name="Ocean Sky Switcher"
      className="pointer-events-none absolute bottom-3 left-3 z-10 sm:bottom-4 sm:left-4"
    >
      <ToggleGroup
        value={selectedSky}
        onValueChange={(next) => {
          const picked = next[0];
          if (picked) onSkyModeChange(parseSkyMode(picked));
        }}
        aria-label="Sky view"
        className="border-foreground/10 bg-background/35 pointer-events-auto inline-flex items-center gap-0.5 rounded-full border p-0.5 opacity-70 backdrop-blur-md transition-opacity duration-200 focus-within:opacity-100 hover:opacity-100"
      >
        {SKY_MODES.map((option) => (
          <Toggle
            key={option.id}
            value={option.id}
            title={`${option.label} (${option.shortcut})`}
            aria-label={`${option.label} sky (${option.shortcut})`}
            className="text-foreground/55 hover:text-foreground focus-visible:ring-ring aria-[pressed=true]:bg-foreground/15 aria-[pressed=true]:text-foreground inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none sm:h-7 sm:w-7"
          >
            <SkyIcon id={option.id} />
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}
