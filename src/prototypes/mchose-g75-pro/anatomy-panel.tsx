"use client";

import { Layers, X } from "lucide-react";
import { ANATOMY_LAYERS } from "./data";

interface AnatomyPanelProps {
  visible: boolean;
  explode: number;
  activeLayer: number;
  onExplodeChange: (value: number) => void;
  onActiveLayerChange: (layerId: number) => void;
  onCloseAnatomy: () => void;
}

export function AnatomyPanel({
  visible,
  explode,
  activeLayer,
  onExplodeChange,
  onActiveLayerChange,
  onCloseAnatomy,
}: AnatomyPanelProps) {
  if (!visible) return null;

  const selected =
    activeLayer >= 0 ? (ANATOMY_LAYERS[activeLayer] ?? null) : null;

  return (
    <aside
      aria-label="Keyboard anatomy layers"
      className="pointer-events-auto absolute top-4 left-4 z-10 flex w-[calc(100%-2rem)] max-w-xs flex-col gap-2 sm:top-5 sm:left-5"
    >
      <div className="border-border bg-card/88 rounded-2xl border p-3 shadow-sm backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="text-muted-foreground size-4 shrink-0" />
            <span className="text-foreground text-xs font-semibold tracking-tight">
              G75 Pro Anatomy
            </span>
            <span className="text-muted-foreground font-mono text-[11px]">
              9 layers
            </span>
          </div>
          <div className="flex items-center gap-1">
            {selected ? (
              <button
                type="button"
                onClick={() => onActiveLayerChange(-1)}
                className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-[11px] font-medium transition-colors sm:min-h-7 sm:min-w-0 sm:py-1"
              >
                All
              </button>
            ) : null}
            <button
              type="button"
              onClick={onCloseAnatomy}
              aria-label="Exit anatomy view"
              className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-11 items-center justify-center rounded-md transition-colors sm:size-7"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>

        <label className="mt-2.5 flex items-center gap-2.5">
          <span className="text-muted-foreground text-[11px] font-medium">
            Explode
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(explode * 100)}
            onChange={(e) => onExplodeChange(Number(e.target.value) / 100)}
            aria-label="Anatomy explode separation"
            className="accent-foreground h-11 flex-1 cursor-pointer sm:h-1.5"
          />
          <span className="text-muted-foreground w-8 text-right font-mono text-[11px] tabular-nums">
            {Math.round(explode * 100)}%
          </span>
        </label>

        <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1 sm:flex-col sm:gap-1 sm:overflow-visible sm:pb-0">
          {ANATOMY_LAYERS.map((layer) => {
            const isSelected = activeLayer === layer.id;
            const isPeeled =
              activeLayer >= 0 && explode > 0.05 && layer.id < activeLayer;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => onActiveLayerChange(isSelected ? -1 : layer.id)}
                aria-pressed={isSelected}
                className={`press-feedback flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors sm:min-h-0 sm:w-full sm:py-1.5 ${
                  isSelected
                    ? "bg-foreground text-background font-medium"
                    : isPeeled
                      ? "hover:bg-muted text-muted-foreground/60 line-through decoration-current/40"
                      : "hover:bg-muted text-foreground"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <span
                    className="size-2.5 shrink-0 rounded-full border border-black/20"
                    style={{ backgroundColor: layer.badgeColor }}
                  />
                  <span className="font-mono text-[10px] opacity-65">
                    0{layer.id + 1}
                  </span>
                  <span className="truncate">{layer.shortName}</span>
                </span>
                <span
                  className={`hidden shrink-0 font-mono text-[10px] sm:inline ${
                    isSelected ? "text-background/75" : "text-muted-foreground"
                  }`}
                >
                  {layer.thicknessMm}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {selected ? (
        <div className="border-border bg-card/92 rounded-xl border px-3 py-2.5 shadow-sm backdrop-blur-md">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-foreground text-xs font-semibold">
              {selected.name}
            </span>
            <span className="text-muted-foreground font-mono text-[11px]">
              {selected.thicknessMm}
            </span>
          </div>
          <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
            {selected.spec}
          </p>
        </div>
      ) : null}
    </aside>
  );
}
