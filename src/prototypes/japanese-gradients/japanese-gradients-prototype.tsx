"use client";

import { Button } from "@ui-sdk/react/button";
import { Check, Copy } from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { buildCopyCss, JAPANESE_GRADIENTS } from "./data";
import { GradientPicker } from "./gradient-picker";
import { GradientPoster } from "./gradient-poster";
import styles from "./japanese-gradients.module.css";

export default function JapaneseGradientsPrototype() {
  const [indices, setIndices] = useState({ active: 0, prev: 0 });
  const [copiedCss, setCopiedCss] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const copyTimerRef = useRef<number | null>(null);

  const activeGradient = JAPANESE_GRADIENTS[indices.active];
  const prevGradient = JAPANESE_GRADIENTS[indices.prev];

  const selectIndex = useCallback((nextIndex: number) => {
    setIndices((current) =>
      current.active === nextIndex
        ? current
        : { active: nextIndex, prev: current.active },
    );
  }, []);

  const selectById = useCallback(
    (nextId: string) => {
      const nextIndex = JAPANESE_GRADIENTS.findIndex(
        (item) => item.id === nextId,
      );
      if (nextIndex !== -1) {
        selectIndex(nextIndex);
      }
    },
    [selectIndex],
  );

  const stepIndex = useCallback((delta: number) => {
    const total = JAPANESE_GRADIENTS.length;
    setIndices((current) => ({
      active: (((current.active + delta) % total) + total) % total,
      prev: current.active,
    }));
  }, []);

  const scheduleCopyClear = useCallback(() => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedCss(false);
      setCopiedHex(null);
    }, 1500);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const copyCss = useCallback(() => {
    void navigator.clipboard
      ?.writeText(buildCopyCss(activeGradient))
      .catch(() => {});
    setCopiedHex(null);
    setCopiedCss(true);
    setAnnouncement(`Copied ${activeGradient.name} CSS gradient`);
    scheduleCopyClear();
  }, [activeGradient, scheduleCopyClear]);

  const copyHex = useCallback(
    (hex: string) => {
      void navigator.clipboard?.writeText(hex).catch(() => {});
      setCopiedCss(false);
      setCopiedHex(hex);
      setAnnouncement(`Copied ${hex}`);
      scheduleCopyClear();
    },
    [scheduleCopyClear],
  );

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.defaultPrevented
    ) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (
      target?.tagName === "INPUT" ||
      target?.tagName === "TEXTAREA" ||
      target?.tagName === "SELECT" ||
      target?.isContentEditable
    ) {
      return;
    }
    if (target?.closest('[data-slot="select-content"]')) {
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      stepIndex(event.key === "ArrowRight" ? 1 : -1);
      return;
    }
    if (/^[0-9]$/.test(event.key)) {
      const digit = Number(event.key);
      const next = digit === 0 ? 9 : digit - 1;
      event.preventDefault();
      selectIndex(next);
      return;
    }
    if (event.key.toLowerCase() === "c") {
      event.preventDefault();
      copyCss();
    }
  });

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const controls = (
    <div className={styles.controlBar}>
      <GradientPicker
        activeGradient={activeGradient}
        onSelectById={selectById}
      />

      <Button
        aria-label="Copy CSS gradient"
        onClick={copyCss}
        className={styles.iconButton}
      >
        {copiedCss ? (
          <Check className="size-3.5" aria-hidden="true" />
        ) : (
          <Copy className="size-3.5" aria-hidden="true" />
        )}
      </Button>
    </div>
  );

  return (
    <div className={styles.stage}>
      <GradientPoster
        gradient={activeGradient}
        prevGradient={prevGradient}
        copiedHex={copiedHex}
        onCopyHex={copyHex}
        onSwipeStep={stepIndex}
        controls={controls}
      />

      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
