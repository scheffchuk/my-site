"use client";

import "dialkit/styles.css";
import { DialRoot, useDialKitController } from "dialkit";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useState } from "react";
import {
  createRandomNobodyKnobs,
  DEFAULT_NOBODY_KNOBS,
  NOBODY_DIALKIT_SCHEMA,
  parseQualityMode,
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
    persist: { key: "skill-hunter:nobody-ref", storage: "localStorage" },
    onAction: (action) => {
      if (action === "randomize") {
        const next = createRandomNobodyKnobs();
        controller.setValues({
          age: next.age,
          temperature: next.temperature,
          tool: next.tool,
        });
      } else if (action === "reset") {
        controller.resetValues();
      }
    },
  });

  const raw = controller.values;
  const knobs: NobodyKnobs = {
    ...DEFAULT_NOBODY_KNOBS,
    age: raw.age,
    temperature: raw.temperature,
    tool: parseToolId(raw.tool),
    qualityMode: parseQualityMode(raw.qualityMode),
    audioEnabled: Boolean(raw.audioEnabled),
  };

  const handlePatchKnobs = useCallback(
    (patch: Partial<NobodyKnobs>) => {
      const update: Record<string, unknown> = {};
      if (patch.age !== undefined) update.age = patch.age;
      if (patch.temperature !== undefined)
        update.temperature = patch.temperature;
      if (patch.tool !== undefined) update.tool = patch.tool;
      if (patch.qualityMode !== undefined)
        update.qualityMode = patch.qualityMode;
      if (patch.audioEnabled !== undefined)
        update.audioEnabled = patch.audioEnabled;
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
