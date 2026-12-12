"use client";

import { Toggle } from "@ui-sdk/react/toggle";
import { type CSSProperties, type PointerEvent, useState } from "react";
import styles from "./archive-folder.module.css";
import { FOLIO_COPY } from "./data";
import { computePointerTilt } from "./folder-motion";
import {
  STAMP_SILHOUETTE_PATH,
  STAMP_SILHOUETTE_VIEWBOX,
} from "./stamp-silhouette";
import type { ArchiveStampAsset, FolioTilt } from "./types";

interface ArchiveFolderStageProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  tiltStrength: number;
  stamps: readonly [ArchiveStampAsset, ArchiveStampAsset];
}

const NEUTRAL_TILT: FolioTilt = { rotateX: 0, rotateY: 0 };

const GLASS_SURFACE_STYLE: CSSProperties = {
  WebkitBackdropFilter: "var(--folio-backdrop)",
};

export function ArchiveFolderStage({
  isOpen,
  onOpenChange,
  tiltStrength,
  stamps,
}: ArchiveFolderStageProps) {
  const [tilt, setTilt] = useState<FolioTilt>(NEUTRAL_TILT);
  const [secondaryStamp, primaryStamp] = stamps;

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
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
      className={styles.folderSlot}
      data-open={isOpen ? "true" : undefined}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <div className={styles.folderContainer}>
        <div className={styles.folderAssembly} style={assemblyStyle}>
          <div className={styles.folderBack} aria-hidden="true" />

          <div
            className={`${styles.stamp} ${styles.stampSecondary}`}
            onClick={isOpen ? () => handlePressedChange(false) : undefined}
          >
            <svg
              className={styles.stampBase}
              viewBox={STAMP_SILHOUETTE_VIEWBOX}
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <path d={STAMP_SILHOUETTE_PATH} fill="#ffffff" />
            </svg>
            <div
              className={styles.stampFrame}
              style={{ backgroundColor: secondaryStamp.backdropColor }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={secondaryStamp.src}
                alt={secondaryStamp.alt}
                className={styles.stampImage}
              />
            </div>
          </div>

          <div
            className={`${styles.stamp} ${styles.stampPrimary}`}
            onClick={isOpen ? () => handlePressedChange(false) : undefined}
          >
            <svg
              className={styles.stampBase}
              viewBox={STAMP_SILHOUETTE_VIEWBOX}
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <path d={STAMP_SILHOUETTE_PATH} fill="#ffffff" />
            </svg>
            <div
              className={styles.stampFrame}
              style={{ backgroundColor: primaryStamp.backdropColor }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={primaryStamp.src}
                alt={primaryStamp.alt}
                className={styles.stampImage}
              />
            </div>
          </div>

          {/* Separate rotating 3D plane from backdrop-filter surface for WebKit. */}
          <div className={styles.folderFront}>
            <div
              className={styles.folderFrontSurface}
              style={GLASS_SURFACE_STYLE}
              aria-hidden="true"
            />
            <div className={styles.folderFrontContent}>
              <div className={styles.labelPrimary}>
                {FOLIO_COPY.primaryTitle}
              </div>
              <div className={styles.labelSecondary}>{FOLIO_COPY.subtitle}</div>
              <div className={styles.hairline} aria-hidden="true" />
              <div className={styles.hairline} aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>

      <Toggle
        pressed={isOpen}
        onPressedChange={handlePressedChange}
        aria-label={FOLIO_COPY.toggleAriaLabel}
        className={styles.folderHitArea}
      />
    </div>
  );
}
