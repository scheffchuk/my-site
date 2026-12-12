"use client";

import { Toggle } from "@ui-sdk/react/toggle";
import { type PointerEvent, useState } from "react";
import styles from "./archive-folder.module.css";
import { FOLIO_COPY } from "./data";
import { computePointerTilt } from "./folder-motion";
import type { ArchiveStampAsset, FolioTilt } from "./types";

interface ArchiveFolderStageProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  tiltStrength: number;
  stamps: readonly [ArchiveStampAsset, ArchiveStampAsset];
}

const NEUTRAL_TILT: FolioTilt = { rotateX: 0, rotateY: 0 };

export function ArchiveFolderStage({
  isOpen,
  onOpenChange,
  tiltStrength,
  stamps,
}: ArchiveFolderStageProps) {
  const [tilt, setTilt] = useState<FolioTilt>(NEUTRAL_TILT);
  const [secondaryStamp, primaryStamp] = stamps;

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (isOpen || event.pointerType !== "mouse") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTilt(
      computePointerTilt(event.clientX, event.clientY, rect, tiltStrength),
    );
  };

  const handlePointerLeave = () => {
    if (!isOpen) setTilt(NEUTRAL_TILT);
  };

  const handlePressedChange = (pressed: boolean) => {
    if (pressed) setTilt(NEUTRAL_TILT);
    onOpenChange(pressed);
  };

  const hasTilt = tilt.rotateX !== 0 || tilt.rotateY !== 0;
  const assemblyStyle =
    !isOpen && hasTilt
      ? {
          transform: `rotateX(${tilt.rotateX.toFixed(2)}deg) rotateY(${tilt.rotateY.toFixed(2)}deg)`,
        }
      : undefined;

  return (
    <div
      className={styles.viewportScaler}
      data-open={isOpen ? "true" : "false"}
    >
      <Toggle
        pressed={isOpen}
        onPressedChange={handlePressedChange}
        aria-label={FOLIO_COPY.toggleAriaLabel}
        className={styles.folderTrigger}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <span className={styles.folderAssembly} style={assemblyStyle}>
          <span className={styles.folderBack} aria-hidden="true" />

          <span className={`${styles.stamp} ${styles.stampSecondary}`}>
            <span className={styles.stampBase} aria-hidden="true" />
            <span
              className={styles.stampFrame}
              style={{ backgroundColor: secondaryStamp.backdropColor }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={secondaryStamp.src}
                alt={secondaryStamp.alt}
                className={styles.stampImage}
              />
            </span>
          </span>

          <span className={`${styles.stamp} ${styles.stampPrimary}`}>
            <span className={styles.stampBase} aria-hidden="true" />
            <span
              className={styles.stampFrame}
              style={{ backgroundColor: primaryStamp.backdropColor }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={primaryStamp.src}
                alt={primaryStamp.alt}
                className={styles.stampImage}
              />
            </span>
          </span>

          <span className={styles.folderFront}>
            <span className={styles.labelPrimary}>
              {FOLIO_COPY.primaryTitle}
            </span>
            <span className={styles.labelSecondary}>{FOLIO_COPY.subtitle}</span>
            <span className={styles.hairline} aria-hidden="true" />
            <span className={styles.hairline} aria-hidden="true" />
          </span>
        </span>
      </Toggle>
    </div>
  );
}
