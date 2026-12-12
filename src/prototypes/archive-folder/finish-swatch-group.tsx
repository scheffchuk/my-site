"use client";

import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import styles from "./archive-folder.module.css";
import { FOLIO_COPY, FOLIO_FINISHES } from "./data";
import type { FolioFinishId } from "./types";

interface FinishSwatchGroupProps {
  finish: FolioFinishId;
  onFinishChange: (finish: FolioFinishId) => void;
}

export function FinishSwatchGroup({
  finish,
  onFinishChange,
}: FinishSwatchGroupProps) {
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
      {FOLIO_FINISHES.map((option) => (
        <Radio
          key={option.id}
          value={option.id}
          aria-label={option.label}
          data-finish={option.id}
          className={styles.swatch}
        />
      ))}
    </RadioGroup>
  );
}
