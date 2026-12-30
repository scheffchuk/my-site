"use client";

import "dialkit/styles.css";
import { DialRoot, useDialKitController } from "dialkit";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useState } from "react";
import {
  createRandomNobodyKnobs,
  NOBODY_DIALKIT_SCHEMA,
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

  const controller = useDialKitController("Nobody", NOBODY_DIALKIT_SCHEMA, {
    persist: { key: "skill-hunter:nobody", storage: "localStorage" },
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
          behavior: {
            gazeTracking: next.gazeTracking,
            softTissueStiffness: next.softTissueStiffness,
          },
        });
      } else if (action === "reset") {
        controller.resetValues();
      }
    },
  });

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
