"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@ui-sdk/react/select";
import { buildMiniSwatchCss, JAPANESE_GRADIENTS } from "./data";
import styles from "./japanese-gradients.module.css";
import type { JapaneseGradient } from "./types";

interface GradientPickerProps {
  activeGradient: JapaneseGradient;
  onSelectById: (id: string) => void;
}

export function GradientPicker({
  activeGradient,
  onSelectById,
}: GradientPickerProps) {
  return (
    <Select
      value={activeGradient.id}
      onValueChange={(next) => {
        if (typeof next === "string") {
          onSelectById(next);
        }
      }}
      presentation="auto"
    >
      <SelectTrigger
        aria-label={`Choose gradient (${activeGradient.name})`}
        className={styles.orbTrigger}
      >
        <span
          className={styles.orbFill}
          style={{ backgroundImage: buildMiniSwatchCss(activeGradient) }}
          aria-hidden="true"
        />
      </SelectTrigger>

      <SelectContent
        side="top"
        align="end"
        sideOffset={10}
        className={styles.selectContent}
      >
        {JAPANESE_GRADIENTS.map((gradient) => (
          <SelectItem
            key={gradient.id}
            value={gradient.id}
            label={gradient.name}
            className={styles.selectItem}
          >
            <span
              className={styles.itemOrb}
              style={{ backgroundImage: buildMiniSwatchCss(gradient) }}
              aria-hidden="true"
            />
            <span className={styles.itemName}>{gradient.name}</span>
            <span className={styles.itemKanji} lang="ja">
              {gradient.kanji}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
