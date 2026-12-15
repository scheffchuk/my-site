"use client";

import { Toggle } from "@ui-sdk/react/toggle";
import {
  m,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type Transition,
} from "motion/react";
import {
  type CSSProperties,
  type KeyboardEvent,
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
const DEFAULT_FOLIO_SCALE = 0.7;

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

function FolioStamp({
  stamp,
  primary,
  isOpen,
  hovered,
  reduceMotion,
  liftOffset,
  target,
  transition,
  onHoverChange,
  onClose,
}: {
  stamp: ArchiveStampAsset;
  primary?: boolean;
  isOpen: boolean;
  hovered: boolean;
  reduceMotion: boolean;
  liftOffset: number;
  target: { x: number; y: number; rotate: number };
  transition: Transition;
  onHoverChange: (active: boolean) => void;
  onClose: () => void;
}) {
  const lifted = isOpen && hovered;
  const animate = {
    x: target.x,
    y: target.y - (lifted ? liftOffset : 0),
    rotate: target.rotate,
    scale: lifted && !reduceMotion ? 1.03 : 1,
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isOpen) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <m.div
      className={
        primary ? `${styles.stamp} ${styles.stampPrimary}` : styles.stamp
      }
      role={isOpen ? "button" : undefined}
      tabIndex={isOpen ? 0 : undefined}
      aria-label={isOpen ? FOLIO_COPY.toggleAriaLabel : undefined}
      initial={false}
      animate={animate}
      transition={lifted ? STAMP_HOVER_SPRING : transition}
      onPointerEnter={(event) => {
        if (isOpen && event.pointerType === "mouse") onHoverChange(true);
      }}
      onPointerLeave={() => onHoverChange(false)}
      onClick={isOpen ? onClose : undefined}
      onKeyDown={handleKeyDown}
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
        style={{ backgroundColor: stamp.backdropColor }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={stamp.src} alt={stamp.alt} className={styles.stampImage} />
      </div>
    </m.div>
  );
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
  }, [isOpen, reduceMotion, knobs.tiltStrength, rawRotateX, rawRotateY]);

  const effectiveHovered = !isOpen && isHovered;
  const effectiveHoveredStamp = isOpen ? hoveredStamp : null;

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
    isHovered: effectiveHovered,
    scale,
    centerOnOpen,
    knobs,
  });

  const slotTransition = toMotionTransition(knobs.motion, reduceMotion, 0);
  const coverDelay = isOpen || effectiveHovered ? 0 : 0.035;
  const primaryDelay = isOpen ? 0.035 : effectiveHovered ? 0.02 : 0;
  const secondaryDelay = isOpen ? 0.07 : effectiveHovered ? 0.04 : 0;
  const liftOffset = reduceMotion ? 0 : 6 * scale;

  return (
    <m.div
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
        <m.div
          className={styles.folderAssembly}
          style={
            reduceMotion ? undefined : { rotateX: tiltX, rotateY: tiltY }
          }
        >
          <div className={styles.folderBack} aria-hidden="true" />

          <FolioStamp
            stamp={secondaryStamp}
            isOpen={isOpen}
            hovered={effectiveHoveredStamp === "secondary"}
            reduceMotion={reduceMotion}
            liftOffset={liftOffset}
            target={targets.secondaryStamp}
            transition={toMotionTransition(
              knobs.motion,
              reduceMotion,
              secondaryDelay,
            )}
            onHoverChange={(active) =>
              setHoveredStamp((current) =>
                active ? "secondary" : current === "secondary" ? null : current,
              )
            }
            onClose={() => handlePressedChange(false)}
          />

          <FolioStamp
            stamp={primaryStamp}
            primary
            isOpen={isOpen}
            hovered={effectiveHoveredStamp === "primary"}
            reduceMotion={reduceMotion}
            liftOffset={liftOffset}
            target={targets.primaryStamp}
            transition={toMotionTransition(
              knobs.motion,
              reduceMotion,
              primaryDelay,
            )}
            onHoverChange={(active) =>
              setHoveredStamp((current) =>
                active ? "primary" : current === "primary" ? null : current,
              )
            }
            onClose={() => handlePressedChange(false)}
          />

          {/* Separate rotating 3D plane from backdrop-filter surface for WebKit. */}
          <m.div
            className={styles.folderFront}
            initial={false}
            animate={{ rotateY: targets.coverRotateY }}
            transition={toMotionTransition(
              knobs.motion,
              reduceMotion,
              coverDelay,
            )}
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
          </m.div>
        </m.div>
      </div>

      <Toggle
        pressed={isOpen}
        onPressedChange={handlePressedChange}
        aria-label={FOLIO_COPY.toggleAriaLabel}
        className={styles.folderHitArea}
      />
    </m.div>
  );
}
