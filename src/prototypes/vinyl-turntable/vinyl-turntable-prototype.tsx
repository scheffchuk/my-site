"use client";

import "dialkit/styles.css";
import { DialRoot, useDialKitController } from "dialkit";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { createRandomVinylKnobs, DEFAULT_VINYL_KNOBS } from "./data";
import { TurntableStage, type TurntableActions } from "./turntable-stage";
import type {
  DeckFinishId,
  SpeedPresetId,
  StylusProfileId,
  VinylDialKnobs,
  VinylPressingStyle,
} from "./types";

function parseDeckFinish(value: string): DeckFinishId {
  return value === "silver" ||
    value === "sand" ||
    value === "cosmic-orange" ||
    value === "anodized-silver"
    ? value
    : "obsidian";
}

function parseSpeed(value: string): SpeedPresetId {
  return value === "45" || value === "78" ? value : "33";
}

function parseStylus(value: string): StylusProfileId {
  return value === "conical" || value === "microline" ? value : "elliptical";
}

function parseVinylStyle(value: string): VinylPressingStyle {
  return value === "solid" || value === "smoked" || value === "splatter"
    ? value
    : "translucent";
}

export default function VinylTurntablePrototype() {
  const { resolvedTheme } = useTheme();
  const [isDark, setIsDark] = useState(true);
  const actionsRef = useRef<TurntableActions | null>(null);
  const suppressAutoColorRef = useRef(false);
  const prevColorStateRef = useRef<{
    colorVinyl: boolean;
    vinylColor: string;
    vinylStyle: string;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [resolvedTheme]);

  const controller = useDialKitController(
    "Vinyl Turntable",
    {
      colorVinyl: DEFAULT_VINYL_KNOBS.colorVinyl,
      vinylColor: {
        type: "color",
        default: DEFAULT_VINYL_KNOBS.vinylColor,
        allowGradient: false,
      },
      vinylStyle: {
        type: "select",
        options: [
          { value: "translucent", label: "Translucent" },
          { value: "solid", label: "Solid PVC" },
          { value: "smoked", label: "Smoked Marble" },
          { value: "splatter", label: "Splatter Wax" },
        ],
        default: DEFAULT_VINYL_KNOBS.vinylStyle,
      },
      deckFinish: {
        type: "select",
        options: [
          { value: "obsidian", label: "Obsidian" },
          { value: "silver", label: "Brushed Silver" },
          { value: "sand", label: "Warm Stone" },
          { value: "cosmic-orange", label: "Cosmic Orange" },
          { value: "anodized-silver", label: "Anodized Silver" },
        ],
        default: DEFAULT_VINYL_KNOBS.deckFinish,
      },
      speed: {
        type: "select",
        options: [
          { value: "33", label: "33⅓ RPM" },
          { value: "45", label: "45 RPM" },
          { value: "78", label: "78 RPM" },
        ],
        default: DEFAULT_VINYL_KNOBS.speed,
      },
      volume: [DEFAULT_VINYL_KNOBS.volume, 0, 1, 0.01],
      cartridge: {
        _collapsed: true,
        stylus: {
          type: "select",
          options: [
            { value: "elliptical", label: "Elliptical 0.3×0.7" },
            { value: "conical", label: "Conical 0.7 mil" },
            { value: "microline", label: "Micro-line" },
          ],
          default: DEFAULT_VINYL_KNOBS.cartridge.stylus,
        },
        trackingForce: [
          DEFAULT_VINYL_KNOBS.cartridge.trackingForce,
          0.2,
          4,
          0.05,
        ],
        antiSkate: [DEFAULT_VINYL_KNOBS.cartridge.antiSkate, 0, 4, 0.05],
        mainsHum: [DEFAULT_VINYL_KNOBS.cartridge.mainsHum, 0, 3, 0.05],
      },
      pressing: {
        _collapsed: true,
        surfaceNoise: [DEFAULT_VINYL_KNOBS.pressing.surfaceNoise, 0, 4, 0.05],
        dust: [DEFAULT_VINYL_KNOBS.pressing.dust, 0, 3, 0.05],
        scratches: [DEFAULT_VINYL_KNOBS.pressing.scratches, 0, 2, 0.05],
        warp: [DEFAULT_VINYL_KNOBS.pressing.warp, 0, 2, 0.05],
        offCenter: [DEFAULT_VINYL_KNOBS.pressing.offCenter, 0, 1.5, 0.05],
      },
      toggleMotor: { type: "action", label: "Start / Stop" },
      toggleCue: { type: "action", label: "Cue Up / Down" },
      knockTable: { type: "action", label: "Knock Table" },
      repress: { type: "action", label: "Press Again" },
      randomize: { type: "action", label: "Randomize" },
      reset: { type: "action", label: "Reset" },
    },
    {
      persist: {
        key: "skill-hunter:vinyl-turntable:knobs",
        storage: "localStorage",
      },
      onAction: (action) => {
        if (action === "toggleMotor") {
          actionsRef.current?.toggleMotor();
        } else if (action === "toggleCue") {
          actionsRef.current?.toggleCue();
        } else if (action === "knockTable") {
          actionsRef.current?.knockTable();
        } else if (action === "repress") {
          actionsRef.current?.repress();
        } else if (action === "randomize") {
          suppressAutoColorRef.current = true;
          controller.setValues(createRandomVinylKnobs());
        } else if (action === "reset") {
          suppressAutoColorRef.current = true;
          controller.resetValues();
        }
      },
    },
  );

  const raw = controller.values;

  useEffect(() => {
    const live = controller.getValues();
    if (
      live.colorVinyl !== raw.colorVinyl ||
      live.vinylColor !== raw.vinylColor ||
      live.vinylStyle !== raw.vinylStyle
    ) {
      return;
    }

    const prev = prevColorStateRef.current;
    const next = {
      colorVinyl: raw.colorVinyl,
      vinylColor: raw.vinylColor,
      vinylStyle: raw.vinylStyle,
    };
    prevColorStateRef.current = next;

    if (prev === null) {
      return;
    }

    if (suppressAutoColorRef.current) {
      suppressAutoColorRef.current = false;
      return;
    }

    const colorOrStyleEdited =
      next.vinylColor !== prev.vinylColor ||
      next.vinylStyle !== prev.vinylStyle;
    const activeEl = document.activeElement as HTMLElement | null;
    const isPanelToolAction = Boolean(activeEl?.closest(".dialkit-tool"));

    if (
      colorOrStyleEdited &&
      !prev.colorVinyl &&
      !next.colorVinyl &&
      !isPanelToolAction
    ) {
      controller.setValue("colorVinyl", true);
    }
  }, [controller, raw.colorVinyl, raw.vinylColor, raw.vinylStyle]);

  const knobs: VinylDialKnobs = {
    colorVinyl: raw.colorVinyl,
    vinylColor: raw.vinylColor,
    vinylStyle: parseVinylStyle(raw.vinylStyle),
    deckFinish: parseDeckFinish(raw.deckFinish),
    speed: parseSpeed(raw.speed),
    volume: raw.volume,
    cartridge: {
      stylus: parseStylus(raw.cartridge.stylus),
      trackingForce: raw.cartridge.trackingForce,
      antiSkate: raw.cartridge.antiSkate,
      mainsHum: raw.cartridge.mainsHum,
    },
    pressing: {
      surfaceNoise: raw.pressing.surfaceNoise,
      dust: raw.pressing.dust,
      scratches: raw.pressing.scratches,
      warp: raw.pressing.warp,
      offCenter: raw.pressing.offCenter,
    },
  };

  return (
    <>
      <TurntableStage
        knobs={knobs}
        isDark={isDark}
        actionsRef={actionsRef}
        onSpeedChange={(speed) => controller.setValues({ speed })}
      />
      <DialRoot
        productionEnabled
        position="bottom-right"
        defaultOpen={false}
        theme={isDark ? "dark" : "light"}
      />
    </>
  );
}
