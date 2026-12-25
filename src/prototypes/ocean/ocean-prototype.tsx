"use client";

import "dialkit/styles.css";
import { DialRoot, useDialKitController } from "dialkit";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GeoLocation } from "./astronomy";
import {
  createRandomOceanKnobs,
  DEFAULT_OCEAN_KNOBS,
  parseCameraPreset,
  parseSkyMode,
} from "./data";
import {
  DEFAULT_LOCATION,
  inferTimezoneLocation,
  loadSavedLocation,
  saveLocation,
} from "./location";
import { OceanStage } from "./ocean-stage";
import type { OceanCameraPresetId, OceanKnobs, OceanSkyMode } from "./types";

export default function OceanPrototype() {
  const { resolvedTheme } = useTheme();
  const [isDark, setIsDark] = useState(true);
  const [locationLabelOverride, setLocationLabelOverride] = useState<
    string | null
  >(null);
  const locateRef = useRef<() => void>(() => {});

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [resolvedTheme]);

  const controller = useDialKitController(
    "Open Ocean",
    {
      skyMode: {
        type: "select",
        options: [
          { value: "auto", label: "Auto (Theme)" },
          { value: "night", label: "Cloudless Night (N)" },
          { value: "twilight", label: "Sunset (S)" },
          { value: "live", label: "Live Sky (L)" },
          { value: "custom", label: "Custom Hour" },
          { value: "day", label: "Golden Day (D)" },
        ],
        default: DEFAULT_OCEAN_KNOBS.skyMode,
      },
      camera: {
        type: "select",
        options: [
          { value: "open-sea", label: "Open Sea (1)" },
          { value: "low-swell", label: "Low Swell (2)" },
          { value: "aerial", label: "Aerial (3)" },
        ],
        default: DEFAULT_OCEAN_KNOBS.camera,
      },
      celestial: {
        _collapsed: true,
        localHour: [DEFAULT_OCEAN_KNOBS.localHour, 0, 24, 0.25],
        headingOffset: [DEFAULT_OCEAN_KNOBS.headingOffset, -180, 180, 1],
        starBrightness: [DEFAULT_OCEAN_KNOBS.starBrightness, 0.2, 2.5, 0.05],
        latitude: [DEFAULT_LOCATION.latitude, -80, 80, 0.1],
        longitude: [DEFAULT_LOCATION.longitude, -180, 180, 0.1],
      },
      waves: {
        _collapsed: true,
        speed: [DEFAULT_OCEAN_KNOBS.speed, 0, 2.5, 0.05],
        choppiness: [DEFAULT_OCEAN_KNOBS.choppiness, 0.2, 2.0, 0.05],
        waveHeight: [DEFAULT_OCEAN_KNOBS.waveHeight, 0.3, 1.8, 0.05],
        windSpeed: [DEFAULT_OCEAN_KNOBS.windSpeed, 0.5, 1.6, 0.05],
      },
      lighting: {
        _collapsed: true,
        foam: [DEFAULT_OCEAN_KNOBS.foam, 0, 2.0, 0.05],
        clouds: [DEFAULT_OCEAN_KNOBS.clouds, 0, 1.0, 0.05],
        exposure: [DEFAULT_OCEAN_KNOBS.exposure, 0.6, 1.8, 0.05],
        sunElevation: [DEFAULT_OCEAN_KNOBS.sunElevation, 2, 45, 0.5],
        sunAzimuth: [DEFAULT_OCEAN_KNOBS.sunAzimuth, -60, 60, 1],
      },
      locate: { type: "action", label: "Use My Location" },
      randomize: { type: "action", label: "Randomize" },
      reset: { type: "action", label: "Reset" },
    },
    {
      persist: {
        key: "skill-hunter:ocean:knobs",
        storage: "localStorage",
      },
      onAction: (action) => {
        if (action === "locate") {
          locateRef.current();
        } else if (action === "randomize") {
          const next = createRandomOceanKnobs();
          controller.setValues({
            skyMode: next.skyMode,
            camera: next.camera,
            celestial: {
              localHour: next.localHour,
              headingOffset: next.headingOffset,
              starBrightness: next.starBrightness,
            },
            waves: {
              speed: next.speed,
              choppiness: next.choppiness,
              waveHeight: next.waveHeight,
              windSpeed: next.windSpeed,
            },
            lighting: {
              foam: next.foam,
              clouds: next.clouds,
              exposure: next.exposure,
              sunElevation: next.sunElevation,
              sunAzimuth: next.sunAzimuth,
            },
          });
        } else if (action === "reset") {
          controller.resetValues();
          const tzLoc = inferTimezoneLocation();
          setLocationLabelOverride(tzLoc.label ?? null);
          controller.setValues({
            celestial: {
              latitude: tzLoc.latitude,
              longitude: tzLoc.longitude,
            },
          });
        }
      },
    },
  );

  // Initialize location from saved GPS or IANA timezone approximation on mount
  useEffect(() => {
    const resolved = loadSavedLocation() ?? inferTimezoneLocation();
    controller.setValues({
      celestial: {
        latitude: Math.round(resolved.latitude * 10) / 10,
        longitude: Math.round(resolved.longitude * 10) / 10,
      },
    });
    // Only run once on mount to seed initial approximate/saved coordinates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLocate = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: GeoLocation = {
          latitude: Math.round(pos.coords.latitude * 100) / 100,
          longitude: Math.round(pos.coords.longitude * 100) / 100,
          label: "My Location",
        };
        saveLocation(next);
        setLocationLabelOverride(next.label ?? null);
        controller.setValues({
          celestial: {
            latitude: Math.round(next.latitude * 10) / 10,
            longitude: Math.round(next.longitude * 10) / 10,
          },
        });
      },
      () => {},
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600_000 },
    );
  }, [controller]);

  useEffect(() => {
    locateRef.current = handleLocate;
  }, [handleLocate]);

  const raw = controller.values;
  const knobs: OceanKnobs = {
    skyMode: parseSkyMode(raw.skyMode),
    localHour: raw.celestial.localHour,
    headingOffset: raw.celestial.headingOffset,
    starBrightness: raw.celestial.starBrightness,
    camera: parseCameraPreset(raw.camera),
    speed: raw.waves.speed,
    choppiness: raw.waves.choppiness,
    waveHeight: raw.waves.waveHeight,
    windSpeed: raw.waves.windSpeed,
    foam: raw.lighting.foam,
    clouds: raw.lighting.clouds,
    exposure: raw.lighting.exposure,
    sunElevation: raw.lighting.sunElevation,
    sunAzimuth: raw.lighting.sunAzimuth,
  };

  const location: GeoLocation = {
    latitude: raw.celestial.latitude,
    longitude: raw.celestial.longitude,
    label: locationLabelOverride ?? undefined,
  };

  const handleCameraChange = useCallback(
    (camera: OceanCameraPresetId) => {
      controller.setValues({ camera });
    },
    [controller],
  );

  const handleSkyModeChange = useCallback(
    (skyMode: OceanSkyMode) => {
      controller.setValues({ skyMode });
    },
    [controller],
  );

  return (
    <>
      <OceanStage
        knobs={knobs}
        isDark={isDark}
        location={location}
        onCameraChange={handleCameraChange}
        onSkyModeChange={handleSkyModeChange}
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
