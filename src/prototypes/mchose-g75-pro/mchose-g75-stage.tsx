"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnatomyPanel } from "./anatomy-panel";
import { KeyboardAudioEngine } from "./audio";
import { KEY_BY_CODE } from "./data";
import { KeyboardDock } from "./keyboard-dock";
import { KeyboardStaticFallback } from "./mchose-g75-static-fallback";
import { mountKeyboardVgpu } from "./mchose-g75-vgpu";
import type {
  ColorwayId,
  KeyboardBackend,
  KeyboardKnobs,
  KeyboardRendererHandle,
  KeyboardViewId,
  LightingEffectId,
  SwitchId,
} from "./types";
import { usePhysicalKeyboardInput } from "./use-keyboard-input";

const KeyboardWebGLFallback = dynamic(
  () =>
    import("./mchose-g75-webgl-fallback").then(
      (mod) => mod.KeyboardWebGLFallback,
    ),
  { ssr: false },
);

interface KeyboardStageProps {
  knobs: KeyboardKnobs;
  isDark: boolean;
  onPatchKnobs: (patch: Partial<KeyboardKnobs>) => void;
}

export function KeyboardStage({
  knobs,
  isDark,
  onPatchKnobs,
}: KeyboardStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<KeyboardRendererHandle | null>(null);
  const initialKnobsRef = useRef(knobs);
  const initialIsDarkRef = useRef(isDark);
  const prevVolumeRef = useRef(knobs.volume > 0 ? knobs.volume : 0.74);

  const audio = useMemo(() => new KeyboardAudioEngine(), []);
  useEffect(() => () => audio.dispose(), [audio]);

  useEffect(() => {
    audio.setConfig({
      switchType: knobs.switchType,
      volume: knobs.volume,
      thock: knobs.thock,
      pitch: knobs.pitch,
    });
    if (knobs.volume > 0.01) {
      prevVolumeRef.current = knobs.volume;
    }
  }, [audio, knobs.pitch, knobs.switchType, knobs.thock, knobs.volume]);

  const [backend, setBackend] = useState<KeyboardBackend>("webgpu");
  const [gpuReady, setGpuReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hoveringKey, setHoveringKey] = useState(false);
  const [dragging, setDragging] = useState(false);

  const onPatchKnobsRef = useRef(onPatchKnobs);
  useEffect(() => {
    onPatchKnobsRef.current = onPatchKnobs;
  }, [onPatchKnobs]);

  const activeLayerRef = useRef(knobs.activeLayer);
  useEffect(() => {
    activeLayerRef.current = knobs.activeLayer;
  }, [knobs.activeLayer]);

  const handleLayerPick = useCallback((layerId: number) => {
    const next = activeLayerRef.current === layerId ? -1 : layerId;
    onPatchKnobsRef.current({ activeLayer: next });
  }, []);

  const handleWebGLReady = useCallback(
    (handle: KeyboardRendererHandle | null) => {
      rendererRef.current = handle;
    },
    [],
  );

  const handleWebGLUnavailable = useCallback(() => {
    setBackend("static");
  }, []);

  useEffect(() => {
    if (backend !== "webgpu") return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const handle = mountKeyboardVgpu({
      container,
      canvas,
      initialKnobs: initialKnobsRef.current,
      initialIsDark: initialIsDarkRef.current,
      audio,
      onPlayingChange: setPlaying,
      onHoverKeyChange: setHoveringKey,
      onDraggingChange: setDragging,
      onLayerPick: handleLayerPick,
      onReady: () => setGpuReady(true),
      onUnavailable: () => setBackend("webgl"),
    });
    rendererRef.current = handle;

    return () => {
      handle.dispose();
      rendererRef.current = null;
    };
  }, [audio, backend, handleLayerPick]);

  useEffect(() => {
    rendererRef.current?.setKnobs(knobs);
  }, [knobs]);

  useEffect(() => {
    rendererRef.current?.setAppearance(isDark);
  }, [isDark]);

  const prevViewRef = useRef(knobs.view);
  useEffect(() => {
    if (prevViewRef.current !== knobs.view) {
      prevViewRef.current = knobs.view;
      rendererRef.current?.setView(knobs.view);
    }
  }, [knobs.view]);

  usePhysicalKeyboardInput(rendererRef);

  const handleViewChange = useCallback(
    (nextView: KeyboardViewId) => {
      onPatchKnobs({
        view: nextView,
        explode: nextView === "anatomy" ? 1 : 0,
        activeLayer: nextView === "anatomy" ? knobs.activeLayer : -1,
      });
    },
    [knobs.activeLayer, onPatchKnobs],
  );

  const handleSwitchChange = useCallback(
    (switchType: SwitchId) => {
      audio.setConfig({
        switchType,
        volume: knobs.volume,
        thock: knobs.thock,
        pitch: knobs.pitch,
      });
      onPatchKnobs({ switchType });
      rendererRef.current?.pressKey("KeyJ", true);
      window.setTimeout(() => rendererRef.current?.releaseKey("KeyJ"), 110);
    },
    [audio, knobs.pitch, knobs.thock, knobs.volume, onPatchKnobs],
  );

  const handleColorwayChange = useCallback(
    (colorway: ColorwayId) => onPatchKnobs({ colorway }),
    [onPatchKnobs],
  );

  const handleLightingChange = useCallback(
    (lightingEffect: LightingEffectId) => onPatchKnobs({ lightingEffect }),
    [onPatchKnobs],
  );

  const handleToggleMute = useCallback(() => {
    onPatchKnobs({
      volume: knobs.volume > 0.005 ? 0 : prevVolumeRef.current,
    });
  }, [knobs.volume, onPatchKnobs]);

  const ensureAudible = useCallback(() => {
    if (knobs.volume > 0.005) return;
    const restored = prevVolumeRef.current;
    audio.setConfig({
      switchType: knobs.switchType,
      volume: restored,
      thock: knobs.thock,
      pitch: knobs.pitch,
    });
    onPatchKnobs({ volume: restored });
  }, [
    audio,
    knobs.pitch,
    knobs.switchType,
    knobs.thock,
    knobs.volume,
    onPatchKnobs,
  ]);

  const handleToggleDemo = useCallback(() => {
    if (playing) {
      rendererRef.current?.stopDemo();
      return;
    }
    ensureAudible();
    rendererRef.current?.startDemo();
  }, [ensureAudible, playing]);

  const handleTypeCustomText = useCallback(
    (text: string) => {
      ensureAudible();
      rendererRef.current?.startDemo(text);
    },
    [ensureAudible],
  );

  const handleResetCamera = useCallback(() => {
    rendererRef.current?.resetCamera();
  }, []);

  const cursorClass = dragging
    ? "cursor-grabbing"
    : hoveringKey
      ? "cursor-pointer"
      : "cursor-grab";

  const showAnatomyPanel = knobs.view === "anatomy" || knobs.explode > 0.12;

  return (
    <div
      ref={containerRef}
      className="bg-background relative flex min-h-[calc(100dvh-3.25rem)] w-full flex-1 items-center justify-center overflow-hidden select-none"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(66%_60%_at_50%_44%,hsl(var(--muted)/0.7)_0%,transparent_76%)]"
      />

      {backend === "webgpu" ? (
        <canvas
          ref={canvasRef}
          aria-label="MCHOSE G75 Pro interactive 3D mechanical keyboard. Type on your keyboard or click any key."
          className={`absolute inset-0 block h-full w-full touch-none transition-opacity duration-200 ease-out ${cursorClass} ${
            gpuReady ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : backend === "webgl" ? (
        <div className={`absolute inset-0 ${cursorClass}`}>
          <KeyboardWebGLFallback
            knobs={knobs}
            isDark={isDark}
            audio={audio}
            onHandleReady={handleWebGLReady}
            onPlayingChange={setPlaying}
            onHoverKeyChange={setHoveringKey}
            onDraggingChange={setDragging}
            onLayerPick={handleLayerPick}
            onUnavailable={handleWebGLUnavailable}
          />
        </div>
      ) : (
        <KeyboardStaticFallback
          colorway={knobs.colorway}
          view={knobs.view}
          activeLayer={knobs.activeLayer}
          onKeyDown={(code) => {
            const key = KEY_BY_CODE.get(code);
            if (key) audio.playKey(key, false);
          }}
          onKeyUp={(code) => {
            const key = KEY_BY_CODE.get(code);
            if (key) audio.playKey(key, true);
          }}
          onLayerSelect={(layerId) => onPatchKnobs({ activeLayer: layerId })}
        />
      )}

      <AnatomyPanel
        visible={showAnatomyPanel}
        explode={knobs.explode}
        activeLayer={knobs.activeLayer}
        onExplodeChange={(explode) =>
          onPatchKnobs({
            explode,
            view:
              explode > 0.12
                ? "anatomy"
                : knobs.view === "anatomy"
                  ? "hero"
                  : knobs.view,
          })
        }
        onActiveLayerChange={(activeLayer) => onPatchKnobs({ activeLayer })}
        onCloseAnatomy={() => handleViewChange("hero")}
      />

      <KeyboardDock
        knobs={knobs}
        playing={playing}
        audio={audio}
        onViewChange={handleViewChange}
        onSwitchChange={handleSwitchChange}
        onColorwayChange={handleColorwayChange}
        onLightingChange={handleLightingChange}
        onToggleMute={handleToggleMute}
        onToggleDemo={handleToggleDemo}
        onTypeCustomText={handleTypeCustomText}
        onResetCamera={handleResetCamera}
      />
    </div>
  );
}
