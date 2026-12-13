"use client";

import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import styles from "./archive-folder.module.css";
import { FOLIO_COPY, FOLIO_FINISHES } from "./data";
import { SWATCH_SPRING } from "./folder-motion";
import type { FolioFinishId } from "./types";

interface FinishSwatchGroupProps {
  finish: FolioFinishId;
  onFinishChange: (finish: FolioFinishId) => void;
}

export function FinishSwatchGroup({
  finish,
  onFinishChange,
}: FinishSwatchGroupProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const [canHover, setCanHover] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sync = () => setCanHover(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const ringTransition = reduceMotion ? { duration: 0.01 } : SWATCH_SPRING;

  return (
    <RadioGroup
      value={finish}
      onValueChange={(next) => {
        if (next === "obsidian" || next === "accent" || next === "vermilion") {
          onFinishChange(next);
        }
      }}
      aria-label={FOLIO_COPY.swatchesAriaLabel}
      className={styles.swatchGroup}
    >
      {FOLIO_FINISHES.map((option) => {
        const isSelected = finish === option.id;
        return (
          <Radio
            key={option.id}
            value={option.id}
            aria-label={option.label}
            data-finish={option.id}
            className={styles.swatch}
            render={
              <motion.button
                whileHover={
                  canHover && !reduceMotion ? { scale: 1.1 } : undefined
                }
                whileTap={reduceMotion ? undefined : { scale: 0.94 }}
                transition={ringTransition}
              />
            }
          >
            {isSelected ? (
              <motion.span
                layoutId="archive-folder-swatch-ring"
                className={styles.swatchRing}
                transition={ringTransition}
                aria-hidden="true"
              />
            ) : null}
          </Radio>
        );
      })}
    </RadioGroup>
  );
}
