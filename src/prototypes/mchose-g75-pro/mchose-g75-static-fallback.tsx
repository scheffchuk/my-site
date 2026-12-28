"use client";

import { useState } from "react";
import {
  ANATOMY_LAYERS,
  COLORWAYS,
  getKeyCapHex,
  getKeyLegendHex,
  KEYS_82,
} from "./data";
import type { ColorwayId, KeyboardViewId } from "./types";

interface KeyboardStaticFallbackProps {
  colorway: ColorwayId;
  view: KeyboardViewId;
  activeLayer: number;
  onKeyDown: (code: string) => void;
  onKeyUp: (code: string) => void;
  onLayerSelect: (layerId: number) => void;
}

export function KeyboardStaticFallback({
  colorway,
  view,
  activeLayer,
  onKeyDown,
  onKeyUp,
  onLayerSelect,
}: KeyboardStaticFallbackProps) {
  const palette = COLORWAYS[colorway];
  const [pressedCode, setPressedCode] = useState<string | null>(null);

  if (view === "anatomy") {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 py-12">
        {ANATOMY_LAYERS.map((layer) => {
          const selected = activeLayer === layer.id;
          return (
            <button
              key={layer.id}
              type="button"
              onClick={() => onLayerSelect(selected ? -1 : layer.id)}
              className={`border-border bg-card/85 flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-left transition-colors ${
                selected ? "ring-foreground ring-2" : "hover:bg-muted/60"
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className="size-3 shrink-0 rounded-full border border-black/15"
                  style={{ backgroundColor: layer.badgeColor }}
                />
                <div>
                  <div className="text-foreground text-sm font-medium">
                    {layer.name}
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {layer.spec}
                  </div>
                </div>
              </div>
              <span className="text-muted-foreground shrink-0 font-mono text-xs">
                {layer.thicknessMm}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-4xl items-center justify-center px-4 py-8">
      <svg
        viewBox="-8 -8 828 338"
        className="w-full drop-shadow-xl"
        role="img"
        aria-label="MCHOSE G75 Pro 82-key interactive fallback keyboard"
      >
        <rect
          x="0"
          y="0"
          width="812"
          height="322"
          rx="16"
          fill={palette.caseTop}
          stroke={palette.caseBottom}
          strokeWidth="4"
        />
        {KEYS_82.map((key) => {
          const x = 14 + key.xU * 48;
          const y = 14 + key.yU * 48;
          const w = key.widthU * 48 - 4;
          const h = 44;
          const isPressed = pressedCode === key.code;
          return (
            <g
              key={key.code}
              className="cursor-pointer"
              transform={isPressed ? "translate(0 2)" : undefined}
              onPointerDown={() => {
                setPressedCode(key.code);
                onKeyDown(key.code);
              }}
              onPointerUp={() => {
                setPressedCode(null);
                onKeyUp(key.code);
              }}
              onPointerLeave={() => {
                if (pressedCode === key.code) {
                  setPressedCode(null);
                  onKeyUp(key.code);
                }
              }}
            >
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx="6"
                fill={getKeyCapHex(key, palette)}
                stroke="rgba(0,0,0,0.14)"
                strokeWidth="1"
              />
              <text
                x={x + w * 0.5}
                y={y + h * 0.56}
                textAnchor="middle"
                fill={getKeyLegendHex(key, palette)}
                fontSize={key.label.length > 2 ? 9.5 : 12}
                fontWeight="600"
                fontFamily="system-ui, sans-serif"
              >
                {key.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
