"use client";

import { X } from "lucide-react";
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
      className="border-border/80 bg-card/80 pointer-events-auto absolute top-4 left-4 z-10 w-[calc(100%-2rem)] rounded-2xl border p-2.5 shadow-[0_2px_12px_rgba(0,0,0,0.06)] backdrop-blur-xl sm:top-5 sm:left-5 sm:max-w-64 dark:shadow-[0_4px_20px_rgba(0,0,0,0.36)]"
    >
      <div className="flex items-center justify-between gap-2 pl-1">
        <span className="text-foreground text-xs font-medium tracking-tight">
          Anatomy
        </span>
        <div className="flex items-center gap-0.5">
          {selected ? (
            <button
              type="button"
              onClick={() => onActiveLayerChange(-1)}
              className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex min-h-10 min-w-10 items-center justify-center rounded-full px-2 text-[11px] font-medium transition-colors sm:min-h-7 sm:min-w-0 sm:py-1"
            >
              All
            </button>
          ) : null}
          <button
            type="button"
            onClick={onCloseAnatomy}
            aria-label="Exit anatomy view"
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-10 items-center justify-center rounded-full transition-colors sm:size-7"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      <label className="mt-1.5 flex items-center gap-2 px-1">
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(explode * 100)}
          onChange={(e) => onExplodeChange(Number(e.target.value) / 100)}
          aria-label="Anatomy explode separation"
          className="accent-foreground h-10 flex-1 cursor-pointer sm:h-1.5"
        />
        <span className="text-muted-foreground w-8 text-right font-mono text-[11px] tabular-nums">
          {Math.round(explode * 100)}%
        </span>
      </label>

      <div className="mt-1.5 flex touch-pan-x gap-1 overflow-x-auto overscroll-x-contain pb-0.5 sm:flex-col sm:gap-0.5 sm:overflow-visible sm:pb-0">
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
              className={`press-feedback flex min-h-10 shrink-0 items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors sm:min-h-0 sm:w-full ${
                isSelected
                  ? "bg-foreground text-background font-medium"
                  : isPeeled
                    ? "hover:bg-muted text-muted-foreground/55 line-through decoration-current/40"
                    : "hover:bg-muted text-foreground"
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <span
                  className="size-2 shrink-0 rounded-full border border-black/15"
                  style={{ backgroundColor: layer.badgeColor }}
                />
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

      {selected ? (
        <div className="border-border/80 mt-2 border-t px-1 pt-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-foreground text-[11px] font-medium">
              {selected.name}
            </span>
            <span className="text-muted-foreground font-mono text-[10px] sm:hidden">
              {selected.thicknessMm}
            </span>
          </div>
          <p className="text-muted-foreground mt-0.5 text-[11px] leading-relaxed">
            {selected.spec}
          </p>
        </div>
      ) : null}
    </aside>
  );
}
