"use client";

import "dialkit/styles.css";
import { DialRoot, useDialKitController } from "dialkit";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ANATOMY_LAYERS,
  createRandomKeyboardKnobs,
  DEFAULT_KEYBOARD_KNOBS,
  parseColorwayId,
  parseLightingEffectId,
  parseSwitchId,
  parseViewId,
} from "./data";
import { KeyboardStage } from "./mchose-g75-stage";
import type { KeyboardKnobs } from "./types";

export default function MchoseG75ProPrototype() {
  const { resolvedTheme } = useTheme();
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [resolvedTheme]);

  const controller = useDialKitController(
    "MCHOSE G75 Pro",
    {
      colorway: {
        type: "select",
        options: [
          { value: "black-green", label: "Black Green" },
          { value: "glacier-blue", label: "Glacier Blue" },
          { value: "white-yellow", label: "White Yellow" },
          { value: "white-pink", label: "White Pink" },
          { value: "black-pink", label: "Black Pink" },
          { value: "matcha-cream", label: "Matcha Cream" },
        ],
        default: DEFAULT_KEYBOARD_KNOBS.colorway,
      },
      switchType: {
        type: "select",
        options: [
          { value: "matcha-latte-v2", label: "Matcha Latte V2" },
          { value: "cabbage-tofu-v2", label: "Cabbage Tofu V2" },
        ],
        default: DEFAULT_KEYBOARD_KNOBS.switchType,
      },
      view: {
        type: "select",
        options: [
          { value: "hero", label: "3D Hero" },
          { value: "top", label: "Top-Down" },
          { value: "low", label: "Low Angle" },
          { value: "anatomy", label: "Anatomy Explode" },
        ],
        default: DEFAULT_KEYBOARD_KNOBS.view,
      },
      anatomy: {
        _collapsed: true,
        explode: [DEFAULT_KEYBOARD_KNOBS.explode, 0, 1, 0.02],
        layerSpacing: [DEFAULT_KEYBOARD_KNOBS.layerSpacing, 0.6, 1.5, 0.05],
        activeLayer: [
          DEFAULT_KEYBOARD_KNOBS.activeLayer,
          -1,
          ANATOMY_LAYERS.length - 1,
          1,
        ],
      },
      lighting: {
        _collapsed: true,
        effect: {
          type: "select",
          options: [
            { value: "rainbow-wave", label: "Rainbow Wave" },
            { value: "keystroke-ripple", label: "Keystroke Ripple" },
            { value: "matcha-breathe", label: "Matcha Breathe" },
            { value: "glacier-frost", label: "Glacier Frost" },
            { value: "reactive-glow", label: "Reactive Glow" },
            { value: "heatmap", label: "Typing Heatmap" },
            { value: "off", label: "Off" },
          ],
          default: DEFAULT_KEYBOARD_KNOBS.lightingEffect,
        },
        intensity: [DEFAULT_KEYBOARD_KNOBS.lightingIntensity, 0, 1.5, 0.05],
        speed: [DEFAULT_KEYBOARD_KNOBS.lightingSpeed, 0.2, 2.5, 0.05],
      },
      acoustics: {
        _collapsed: true,
        volume: [DEFAULT_KEYBOARD_KNOBS.volume, 0, 1, 0.02],
        thock: [DEFAULT_KEYBOARD_KNOBS.thock, 0, 1, 0.02],
        pitch: [DEFAULT_KEYBOARD_KNOBS.pitch, 0.8, 1.25, 0.01],
      },
      materials: {
        _collapsed: true,
        roughness: [DEFAULT_KEYBOARD_KNOBS.roughness, 0.18, 0.82, 0.02],
        grain: [DEFAULT_KEYBOARD_KNOBS.grain, 0, 0.55, 0.02],
        exposure: [DEFAULT_KEYBOARD_KNOBS.exposure, 0.75, 1.4, 0.02],
      },
      randomize: { type: "action", label: "Randomize" },
      reset: { type: "action", label: "Reset" },
    },
    {
      persist: {
        key: "skill-hunter:mchose-g75-pro",
        storage: "localStorage",
      },
      onAction: (action) => {
        if (action === "randomize") {
          const next = createRandomKeyboardKnobs();
          controller.setValues({
            colorway: next.colorway,
            switchType: next.switchType,
            view: next.view,
            anatomy: {
              explode: next.explode,
              layerSpacing: next.layerSpacing,
              activeLayer: -1,
            },
            lighting: {
              effect: next.lightingEffect,
              intensity: next.lightingIntensity,
              speed: next.lightingSpeed,
            },
            acoustics: {
              thock: next.thock,
              pitch: next.pitch,
            },
          });
        } else if (action === "reset") {
          controller.resetValues();
        }
      },
    },
  );

  const raw = controller.values;
  const parsedView = parseViewId(raw.view);
  const prevRawViewRef = useRef(parsedView);

  useEffect(() => {
    if (prevRawViewRef.current === parsedView) return;
    prevRawViewRef.current = parsedView;
    const desiredExplode = parsedView === "anatomy" ? 1 : 0;
    const needsSync =
      (parsedView === "anatomy" && raw.anatomy.explode < 0.05) ||
      (parsedView !== "anatomy" && raw.anatomy.explode > 0.05);
    if (needsSync) {
      controller.setValues({
        anatomy: {
          explode: desiredExplode,
          activeLayer: parsedView === "anatomy" ? raw.anatomy.activeLayer : -1,
        },
      });
    }
  }, [controller, parsedView, raw.anatomy.activeLayer, raw.anatomy.explode]);

  const knobs: KeyboardKnobs = {
    colorway: parseColorwayId(raw.colorway),
    switchType: parseSwitchId(raw.switchType),
    view: parsedView,
    explode: raw.anatomy.explode,
    layerSpacing: raw.anatomy.layerSpacing,
    activeLayer: Math.round(raw.anatomy.activeLayer),
    lightingEffect: parseLightingEffectId(raw.lighting.effect),
    lightingIntensity: raw.lighting.intensity,
    lightingSpeed: raw.lighting.speed,
    volume: raw.acoustics.volume,
    thock: raw.acoustics.thock,
    pitch: raw.acoustics.pitch,
    roughness: raw.materials.roughness,
    grain: raw.materials.grain,
    exposure: raw.materials.exposure,
  };

  const handlePatchKnobs = useCallback(
    (patch: Partial<KeyboardKnobs>) => {
      if (patch.view !== undefined) {
        prevRawViewRef.current = patch.view;
      }
      controller.setValues({
        ...(patch.colorway !== undefined ? { colorway: patch.colorway } : {}),
        ...(patch.switchType !== undefined
          ? { switchType: patch.switchType }
          : {}),
        ...(patch.view !== undefined ? { view: patch.view } : {}),
        ...(patch.explode !== undefined ||
        patch.layerSpacing !== undefined ||
        patch.activeLayer !== undefined
          ? {
              anatomy: {
                ...(patch.explode !== undefined
                  ? { explode: patch.explode }
                  : {}),
                ...(patch.layerSpacing !== undefined
                  ? { layerSpacing: patch.layerSpacing }
                  : {}),
                ...(patch.activeLayer !== undefined
                  ? { activeLayer: patch.activeLayer }
                  : {}),
              },
            }
          : {}),
        ...(patch.lightingEffect !== undefined ||
        patch.lightingIntensity !== undefined ||
        patch.lightingSpeed !== undefined
          ? {
              lighting: {
                ...(patch.lightingEffect !== undefined
                  ? { effect: patch.lightingEffect }
                  : {}),
                ...(patch.lightingIntensity !== undefined
                  ? { intensity: patch.lightingIntensity }
                  : {}),
                ...(patch.lightingSpeed !== undefined
                  ? { speed: patch.lightingSpeed }
                  : {}),
              },
            }
          : {}),
        ...(patch.volume !== undefined ||
        patch.thock !== undefined ||
        patch.pitch !== undefined
          ? {
              acoustics: {
                ...(patch.volume !== undefined ? { volume: patch.volume } : {}),
                ...(patch.thock !== undefined ? { thock: patch.thock } : {}),
                ...(patch.pitch !== undefined ? { pitch: patch.pitch } : {}),
              },
            }
          : {}),
      });
    },
    [controller],
  );

  return (
    <>
      <KeyboardStage
        knobs={knobs}
        isDark={isDark}
        onPatchKnobs={handlePatchKnobs}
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
