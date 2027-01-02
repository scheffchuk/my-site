"use client";

import { Check } from "lucide-react";
import { type CSSProperties, type ReactNode, useRef } from "react";
import { buildSmoothGradientCss, hexToP3Css } from "./data";
import styles from "./japanese-gradients.module.css";
import type { JapaneseGradient } from "./types";

interface GradientPosterProps {
  gradient: JapaneseGradient;
  prevGradient: JapaneseGradient;
  copiedHex: string | null;
  onCopyHex: (hex: string) => void;
  onSwipeStep: (delta: number) => void;
  controls: ReactNode;
}

export function GradientPoster({
  gradient,
  prevGradient,
  copiedHex,
  onCopyHex,
  onSwipeStep,
  controls,
}: GradientPosterProps) {
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const baseStyle = {
    "--jg-bg-srgb": buildSmoothGradientCss(prevGradient, false),
    "--jg-bg-p3": buildSmoothGradientCss(prevGradient, true),
  } as CSSProperties;

  const activeStyle = {
    "--jg-bg-srgb": buildSmoothGradientCss(gradient, false),
    "--jg-bg-p3": buildSmoothGradientCss(gradient, true),
  } as CSSProperties;

  const midStops = [gradient.stops[1], gradient.stops[2]] as const;

  return (
    <article
      aria-label={`${gradient.name} (${gradient.kanji}) — ${gradient.english}`}
      className={styles.poster}
      style={baseStyle}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        if (touch) {
          touchStartRef.current = { x: touch.clientX, y: touch.clientY };
        }
      }}
      onTouchEnd={(event) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        const touch = event.changedTouches[0];
        if (!start || !touch) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          onSwipeStep(dx < 0 ? 1 : -1);
        }
      }}
    >
      <div
        key={gradient.id}
        className={styles.fadeLayer}
        style={activeStyle}
        aria-hidden="true"
      />

      {midStops.map((stop, index) => (
        <div
          key={index === 0 ? "tick-upper" : "tick-lower"}
          className={`${styles.tick} ${styles.ink}`}
          data-ink={gradient.tickInks[index]}
          style={{ top: `${stop.stop}%` }}
          aria-hidden="true"
        >
          <span>{stop.stop}%</span>
          <span className={styles.tickRule} />
        </div>
      ))}

      <div className={styles.overlay}>
        <header
          className={`${styles.header} ${styles.ink}`}
          data-ink={gradient.topInk}
        >
          <div className={styles.headerRow}>
            <div>
              <h2 className={`${styles.title} ${styles.blendText}`}>
                {gradient.name}
              </h2>
              <p className={`${styles.english} ${styles.blendText}`}>
                {gradient.english}
              </p>
            </div>
            <span className={`${styles.kanji} ${styles.blendText}`} lang="ja">
              {gradient.kanji}
            </span>
          </div>
        </header>

        <div className={styles.bottomRow}>
          <div
            className={`${styles.table} ${styles.ink}`}
            data-ink={gradient.bottomInk}
          >
            <div className={`${styles.tableHeader} ${styles.blendText}`}>
              <span>sRGB / HEX</span>
              <span>STOP</span>
            </div>

            <div className={styles.stopList}>
              {gradient.stops.map((entry) => {
                const isCopied = copiedHex === entry.hex;
                return (
                  <button
                    key={`${entry.hex}-${entry.stop}`}
                    type="button"
                    onClick={() => onCopyHex(entry.hex)}
                    aria-label={`Copy ${entry.hex} (${entry.stop}%)`}
                    className={styles.stopRow}
                  >
                    <span className={styles.stopLeft}>
                      <span
                        className={styles.swatch}
                        style={
                          {
                            "--jg-swatch-srgb": entry.hex,
                            "--jg-swatch-p3": hexToP3Css(entry.hex),
                          } as CSSProperties
                        }
                        aria-hidden="true"
                      />
                      <span className={styles.blendText}>{entry.hex}</span>
                      {isCopied ? (
                        <span
                          className={`${styles.copiedTag} ${styles.blendText}`}
                        >
                          <Check
                            className="inline size-3 align-[-1px]"
                            aria-hidden="true"
                          />{" "}
                          Copied
                        </span>
                      ) : null}
                    </span>
                    <span className={styles.blendText}>{entry.stop}%</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className={`${styles.controlsSlot} ${styles.ink}`}
            data-ink={gradient.bottomInk}
          >
            {controls}
          </div>
        </div>
      </div>
    </article>
  );
}
