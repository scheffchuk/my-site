"use client";

import "dialkit/styles.css";
import { DialRoot, useDialKitController } from "dialkit";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useState } from "react";
import {
  createRandomNobodyKnobs,
  DEFAULT_NOBODY_KNOBS,
  MAX_AGE,
  MAX_TEMP_C,
  MIN_AGE,
  MIN_TEMP_C,
  parseDisplayMode,
  parseToolId,
} from "./data";
import { NobodyStage } from "./nobody-stage";
import type { NobodyKnobs } from "./types";

export default function NobodyPrototype() {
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
    "Nobody",
    {
      age: [DEFAULT_NOBODY_KNOBS.age, MIN_AGE, MAX_AGE, 1],
      temperature: [
        DEFAULT_NOBODY_KNOBS.temperature,
        MIN_TEMP_C,
        MAX_TEMP_C,
        1,
      ],
      tool: {
        type: "select",
        options: [
          { value: "hand", label: "Hand (Pull cheek)" },
          { value: "flashlight", label: "Flashlight (1)" },
          { value: "water", label: "Splash water (2)" },
          { value: "dryer", label: "Hair dryer (3)" },
        ],
        default: DEFAULT_NOBODY_KNOBS.tool,
      },
      displayMode: {
        type: "select",
        options: [
          { value: "portrait", label: "Studio Portrait" },
          { value: "clay", label: "Clay Sculpture" },
          { value: "albedo", label: "Skin Albedo" },
          { value: "wireframe", label: "Mesh Wireframe" },
        ],
        default: DEFAULT_NOBODY_KNOBS.displayMode,
      },
      skin: {
        _collapsed: true,
        melanin: [DEFAULT_NOBODY_KNOBS.melanin, 0.4, 2.2, 0.02],
        bloodFlush: [DEFAULT_NOBODY_KNOBS.bloodFlush, 0.4, 2.0, 0.02],
        sssStrength: [DEFAULT_NOBODY_KNOBS.sssStrength, 0, 1.8, 0.05],
        poreDetail: [DEFAULT_NOBODY_KNOBS.poreDetail, 0, 2.0, 0.05],
        wetness: [DEFAULT_NOBODY_KNOBS.wetness, 0, 1.0, 0.02],
      },
      lighting: {
        _collapsed: true,
        keyIntensity: [DEFAULT_NOBODY_KNOBS.keyIntensity, 0.2, 2.0, 0.05],
        fillIntensity: [DEFAULT_NOBODY_KNOBS.fillIntensity, 0, 1.0, 0.02],
        rimIntensity: [DEFAULT_NOBODY_KNOBS.rimIntensity, 0, 1.5, 0.02],
        exposure: [DEFAULT_NOBODY_KNOBS.exposure, 0.7, 1.6, 0.02],
      },
      behavior: {
        _collapsed: true,
        gazeTracking: DEFAULT_NOBODY_KNOBS.gazeTracking,
        softTissueStiffness: [
          DEFAULT_NOBODY_KNOBS.softTissueStiffness,
          0.4,
          2.0,
          0.05,
        ],
      },
      randomize: { type: "action", label: "Randomize" },
      reset: { type: "action", label: "Reset" },
    },
    {
      persist: {
        key: "skill-hunter:nobody",
        storage: "localStorage",
      },
      onAction: (action) => {
        if (action === "randomize") {
          const next = createRandomNobodyKnobs();
          controller.setValues({
            age: next.age,
            temperature: next.temperature,
            tool: next.tool,
            displayMode: next.displayMode,
            skin: {
              melanin: next.melanin,
              bloodFlush: next.bloodFlush,
              sssStrength: next.sssStrength,
              poreDetail: next.poreDetail,
              wetness: next.wetness,
            },
            lighting: {
              keyIntensity: next.keyIntensity,
              fillIntensity: next.fillIntensity,
              rimIntensity: next.rimIntensity,
              exposure: next.exposure,
            },
          });
        } else if (action === "reset") {
          controller.resetValues();
        }
      },
    },
  );

  const raw = controller.values;
  const knobs: NobodyKnobs = {
    age: raw.age,
    temperature: raw.temperature,
    tool: parseToolId(raw.tool),
    displayMode: parseDisplayMode(raw.displayMode),
    melanin: raw.skin.melanin,
    bloodFlush: raw.skin.bloodFlush,
    sssStrength: raw.skin.sssStrength,
    poreDetail: raw.skin.poreDetail,
    wetness: raw.skin.wetness,
    keyIntensity: raw.lighting.keyIntensity,
    fillIntensity: raw.lighting.fillIntensity,
    rimIntensity: raw.lighting.rimIntensity,
    exposure: raw.lighting.exposure,
    gazeTracking: raw.behavior.gazeTracking,
    softTissueStiffness: raw.behavior.softTissueStiffness,
  };

  const handlePatchKnobs = useCallback(
    (patch: Partial<NobodyKnobs>) => {
      const update: Record<string, unknown> = {};
      if (patch.age !== undefined) update.age = patch.age;
      if (patch.temperature !== undefined)
        update.temperature = patch.temperature;
      if (patch.tool !== undefined) update.tool = patch.tool;
      if (patch.displayMode !== undefined)
        update.displayMode = patch.displayMode;
      if (Object.keys(update).length > 0) {
        controller.setValues(update);
      }
    },
    [controller],
  );

  return (
    <>
      <NobodyStage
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
