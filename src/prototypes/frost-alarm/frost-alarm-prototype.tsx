"use client";

import "dialkit/styles.css";
import { DialRoot, useDialKitController } from "dialkit";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useState } from "react";
import {
  createRandomFrostAlarmKnobs,
  DEFAULT_FROST_ALARM_KNOBS,
  parseFinishId,
  parseUnit,
  parseViewId,
} from "./data";
import { FrostAlarmStage } from "./frost-alarm-stage";
import type { FrostAlarmKnobs, FrostAlarmViewId } from "./types";

export default function FrostAlarmPrototype() {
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
    "Frost Alarm",
    {
      finish: {
        type: "select",
        options: [
          { value: "braun-yellow", label: "Braun Yellow" },
          { value: "signal-red", label: "Signal Red" },
          { value: "atelier-white", label: "Atelier White" },
          { value: "olive-drab", label: "Olive Drab" },
          { value: "graphite", label: "Graphite" },
        ],
        default: DEFAULT_FROST_ALARM_KNOBS.finish,
      },
      view: {
        type: "select",
        options: [
          { value: "hero", label: "3/4 Hero (1)" },
          { value: "front", label: "Front (2)" },
          { value: "back", label: "Back (3)" },
        ],
        default: DEFAULT_FROST_ALARM_KNOBS.view,
      },
      thermometer: {
        _collapsed: true,
        alarmThreshold: [DEFAULT_FROST_ALARM_KNOBS.alarmThreshold, 28, 42, 0.5],
        tempOffset: [DEFAULT_FROST_ALARM_KNOBS.tempOffset, -10, 12, 0.5],
        nowColumn: [DEFAULT_FROST_ALARM_KNOBS.nowColumn, 0, 47, 1],
        unit: {
          type: "select",
          options: [
            { value: "F", label: "Fahrenheit (°F)" },
            { value: "C", label: "Celsius (°C)" },
          ],
          default: DEFAULT_FROST_ALARM_KNOBS.unit,
        },
      },
      materials: {
        _collapsed: true,
        roughness: [DEFAULT_FROST_ALARM_KNOBS.roughness, 0.15, 0.85, 0.02],
        grain: [DEFAULT_FROST_ALARM_KNOBS.grain, 0, 0.65, 0.02],
        glassGlint: [DEFAULT_FROST_ALARM_KNOBS.glassGlint, 0, 2, 0.05],
        exposure: [DEFAULT_FROST_ALARM_KNOBS.exposure, 0.7, 1.45, 0.02],
      },
      motion: {
        _collapsed: true,
        springStiffness: [
          DEFAULT_FROST_ALARM_KNOBS.springStiffness,
          160,
          720,
          10,
        ],
        springDamping: [DEFAULT_FROST_ALARM_KNOBS.springDamping, 16, 65, 1],
        sweepSpeedMs: [DEFAULT_FROST_ALARM_KNOBS.sweepSpeedMs, 25, 160, 5],
      },
      randomize: { type: "action", label: "Randomize" },
      reset: { type: "action", label: "Reset" },
    },
    {
      persist: {
        key: "skill-hunter:frost-alarm",
        storage: "localStorage",
      },
      onAction: (action) => {
        if (action === "randomize") {
          const next = createRandomFrostAlarmKnobs();
          controller.setValues({
            finish: next.finish,
            view: next.view,
            thermometer: {
              alarmThreshold: next.alarmThreshold,
              tempOffset: next.tempOffset,
              nowColumn: next.nowColumn,
              unit: next.unit,
            },
            materials: {
              roughness: next.roughness,
              grain: next.grain,
              glassGlint: next.glassGlint,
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
  const knobs: FrostAlarmKnobs = {
    finish: parseFinishId(raw.finish),
    view: parseViewId(raw.view),
    alarmThreshold: raw.thermometer.alarmThreshold,
    tempOffset: raw.thermometer.tempOffset,
    nowColumn: raw.thermometer.nowColumn,
    unit: parseUnit(raw.thermometer.unit),
    roughness: raw.materials.roughness,
    grain: raw.materials.grain,
    glassGlint: raw.materials.glassGlint,
    exposure: raw.materials.exposure,
    springStiffness: raw.motion.springStiffness,
    springDamping: raw.motion.springDamping,
    sweepSpeedMs: raw.motion.sweepSpeedMs,
  };

  const handleViewChange = useCallback(
    (view: FrostAlarmViewId) => {
      controller.setValues({ view });
    },
    [controller],
  );

  return (
    <>
      <FrostAlarmStage
        knobs={knobs}
        isDark={isDark}
        onViewChange={handleViewChange}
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
