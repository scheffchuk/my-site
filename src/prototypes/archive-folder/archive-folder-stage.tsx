"use client";

import { Toggle } from "@ui-sdk/react/toggle";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react";
import {
  type CSSProperties,
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import styles from "./archive-folder.module.css";
import { FOLIO_COPY } from "./data";
import {
  computeFolioTargets,
  computePointerTilt,
  STAMP_HOVER_SPRING,
  TILT_SPRING,
  toMotionTransition,
} from "./folder-motion";
import {
  STAMP_SILHOUETTE_PATH,
  STAMP_SILHOUETTE_VIEWBOX,
} from "./stamp-silhouette";
import type { ArchiveStampAsset, FolioKnobValues } from "./types";

interface ArchiveFolderStageProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  knobs: FolioKnobValues;
  stamps: readonly [ArchiveStampAsset, ArchiveStampAsset];
}

const BASE_FOLIO_WIDTH = 320;
const DEFAULT_FOLIO_SCALE = 0.8;

const GLASS_SURFACE_STYLE: CSSProperties = {
  WebkitBackdropFilter: "var(--folio-backdrop)",
};

function useFolioLayout(slotRef: RefObject<HTMLDivElement | null>): {
  scale: number;
  centerOnOpen: boolean;
} {
  const [scale, setScale] = useState(DEFAULT_FOLIO_SCALE);
  const [centerOnOpen, setCenterOnOpen] = useState(false);

  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 767px)");
    const syncBreakpoint = () => setCenterOnOpen(mobileQuery.matches);
    syncBreakpoint();
    mobileQuery.addEventListener("change", syncBreakpoint);

    const slot = slotRef.current;
    const syncScale = (width: number) => {
      if (width > 0) {
        setScale(width / BASE_FOLIO_WIDTH);
      }
    };

    if (slot) {
      syncScale(slot.getBoundingClientRect().width);
    }

    const observer =
      slot && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const width =
              entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
            syncScale(width);
          })
        : null;
    if (observer && slot) {
      observer.observe(slot);
    }

    return () => {
      mobileQuery.removeEventListener("change", syncBreakpoint);
      observer?.disconnect();
    };
  }, [slotRef]);

  return { scale, centerOnOpen };
}

export function ArchiveFolderStage({
  isOpen,
  onOpenChange,
  knobs,
  stamps,
}: ArchiveFolderStageProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const slotRef = useRef<HTMLDivElement>(null);
  const { scale, centerOnOpen } = useFolioLayout(slotRef);
  const [isHovered, setIsHovered] = useState(false);
  const [hoveredStamp, setHoveredStamp] = useState<
    "primary" | "secondary" | null
  >(null);
  const [secondaryStamp, primaryStamp] = stamps;

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const tiltX = useSpring(rawRotateX, TILT_SPRING);
  const tiltY = useSpring(rawRotateY, TILT_SPRING);

  useEffect(() => {
    if (isOpen || reduceMotion || knobs.tiltStrength <= 0) {
      rawRotateX.set(0);
      rawRotateY.set(0);
    }
    if (isOpen) {
      setIsHovered(false);
    } else {
      setHoveredStamp(null);
    }
  }, [isOpen, reduceMotion, knobs.tiltStrength, rawRotateX, rawRotateY]);

  const handlePointerEnter = (event: PointerEvent<HTMLDivElement>) => {
    if (isOpen || event.pointerType !== "mouse") return;
    setIsHovered(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (isOpen || event.pointerType !== "mouse" || reduceMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const next = computePointerTilt(
      event.clientX,
      event.clientY,
      rect,
      knobs.tiltStrength,
    );
    rawRotateX.set(next.rotateX);
    rawRotateY.set(next.rotateY);
  };

  const handlePointerLeave = () => {
    setIsHovered(false);
    setHoveredStamp(null);
    rawRotateX.set(0);
    rawRotateY.set(0);
  };

  const handlePressedChange = (pressed: boolean) => {
    if (pressed) {
      setIsHovered(false);
      rawRotateX.set(0);
      rawRotateY.set(0);
    } else {
      setHoveredStamp(null);
    }
    onOpenChange(pressed);
  };

  const targets = computeFolioTargets({
    isOpen,
    isHovered,
    scale,
    centerOnOpen,
    knobs,
  });

  const slotTransition = toMotionTransition(knobs.motion, reduceMotion, 0);
  const coverDelay = isOpen ? 0 : isHovered ? 0 : 0.035;
  const primaryDelay = isOpen ? 0.035 : isHovered ? 0.02 : 0;
  const secondaryDelay = isOpen ? 0.07 : isHovered ? 0.04 : 0;

  const coverTransition = toMotionTransition(
    knobs.motion,
    reduceMotion,
    coverDelay,
  );
  const primaryTransition =
    isOpen && hoveredStamp === "primary"
      ? STAMP_HOVER_SPRING
      : toMotionTransition(knobs.motion, reduceMotion, primaryDelay);
  const secondaryTransition =
    isOpen && hoveredStamp === "secondary"
      ? STAMP_HOVER_SPRING
      : toMotionTransition(knobs.motion, reduceMotion, secondaryDelay);

  const liftOffset = reduceMotion ? 0 : 6 * scale;
  const primaryAnimate = {
    x: targets.primaryStamp.x,
    y:
      targets.primaryStamp.y -
      (isOpen && hoveredStamp === "primary" ? liftOffset : 0),
    rotate: targets.primaryStamp.rotate,
    scale: isOpen && hoveredStamp === "primary" && !reduceMotion ? 1.03 : 1,
  };
  const secondaryAnimate = {
    x: targets.secondaryStamp.x,
    y:
      targets.secondaryStamp.y -
      (isOpen && hoveredStamp === "secondary" ? liftOffset : 0),
    rotate: targets.secondaryStamp.rotate,
    scale: isOpen && hoveredStamp === "secondary" && !reduceMotion ? 1.03 : 1,
  };

  return (
    <motion.div
      ref={slotRef}
      className={styles.folderSlot}
      data-open={isOpen ? "true" : undefined}
      initial={false}
      animate={{ x: targets.slotX }}
      transition={slotTransition}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <div className={styles.folderContainer}>
        <motion.div
          className={styles.folderAssembly}
          style={
            reduceMotion
              ? undefined
              : {
                  rotateX: tiltX,
                  rotateY: tiltY,
                }
          }
        >
          <div className={styles.folderBack} aria-hidden="true" />

          <motion.div
            className={styles.stamp}
            initial={false}
            animate={secondaryAnimate}
            transition={secondaryTransition}
            onPointerEnter={(event) => {
              if (isOpen && event.pointerType === "mouse") {
                setHoveredStamp("secondary");
              }
            }}
            onPointerLeave={() => {
              setHoveredStamp((current) =>
                current === "secondary" ? null : current,
              );
            }}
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
          </motion.div>

          <motion.div
            className={`${styles.stamp} ${styles.stampPrimary}`}
            initial={false}
            animate={primaryAnimate}
            transition={primaryTransition}
            onPointerEnter={(event) => {
              if (isOpen && event.pointerType === "mouse") {
                setHoveredStamp("primary");
              }
            }}
            onPointerLeave={() => {
              setHoveredStamp((current) =>
                current === "primary" ? null : current,
              );
            }}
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
          </motion.div>

          {/* Separate rotating 3D plane from backdrop-filter surface for WebKit. */}
          <motion.div
            className={styles.folderFront}
            initial={false}
            animate={{ rotateY: targets.coverRotateY }}
            transition={coverTransition}
          >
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
          </motion.div>
        </motion.div>
      </div>

      <Toggle
        pressed={isOpen}
        onPressedChange={handlePressedChange}
        aria-label={FOLIO_COPY.toggleAriaLabel}
        className={styles.folderHitArea}
      />
    </motion.div>
  );
}
