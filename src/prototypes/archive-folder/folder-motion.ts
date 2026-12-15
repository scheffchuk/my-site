import type { TransitionConfig } from "dialkit";
import type { Transition } from "motion/react";
import type { CSSProperties } from "react";
import type { FolioKnobValues, FolioTargets, FolioTilt } from "./types";

const BASE_TILT_DIVISOR = 20;

export const TILT_SPRING = {
  stiffness: 260,
  damping: 26,
  mass: 0.6,
} as const;

export const SWATCH_SPRING: Transition = {
  type: "spring",
  visualDuration: 0.28,
  bounce: 0.2,
};

export const STAMP_HOVER_SPRING: Transition = {
  type: "spring",
  visualDuration: 0.25,
  bounce: 0.2,
};

export function computePointerTilt(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
  strength: number,
): FolioTilt {
  if (strength <= 0 || rect.width === 0 || rect.height === 0) {
    return { rotateX: 0, rotateY: 0 };
  }
  const offsetX = clientX - rect.left;
  const offsetY = clientY - rect.top;
  return {
    rotateX: ((offsetY - rect.height / 2) / BASE_TILT_DIVISOR) * strength,
    rotateY: ((rect.width / 2 - offsetX) / BASE_TILT_DIVISOR) * strength,
  };
}

export function toMotionTransition(
  config: TransitionConfig,
  reduceMotion: boolean,
  delay = 0,
): Transition {
  if (reduceMotion) {
    return { duration: 0.01 };
  }
  if (config.type === "easing") {
    return {
      type: "tween",
      duration: config.duration,
      ease: config.ease,
      delay,
    };
  }
  if (
    config.stiffness !== undefined ||
    config.damping !== undefined ||
    config.mass !== undefined
  ) {
    return {
      type: "spring",
      stiffness: config.stiffness,
      damping: config.damping,
      mass: config.mass,
      delay,
    };
  }
  return {
    type: "spring",
    visualDuration: config.visualDuration ?? 0.55,
    bounce: config.bounce ?? 0.18,
    delay,
  };
}

export function computeFolioTargets({
  isOpen,
  isHovered,
  scale,
  centerOnOpen,
  knobs,
}: {
  isOpen: boolean;
  isHovered: boolean;
  scale: number;
  centerOnOpen: boolean;
  knobs: Pick<FolioKnobValues, "peekAngle" | "openAngle" | "stampSpread">;
}): FolioTargets {
  const spreadScale = knobs.stampSpread * scale;

  if (isOpen) {
    return {
      slotX: centerOnOpen ? -107 * scale : 0,
      coverRotateY: -knobs.openAngle,
      primaryStamp: {
        x: 280 * spreadScale,
        y: -40 * scale,
        rotate: 2,
      },
      secondaryStamp: {
        x: 120 * spreadScale,
        y: 40 * scale,
        rotate: -2,
      },
    };
  }

  if (isHovered) {
    return {
      slotX: 0,
      coverRotateY: -knobs.peekAngle,
      primaryStamp: {
        x: 100 * spreadScale,
        y: -10 * scale,
        rotate: 6,
      },
      secondaryStamp: {
        x: 70 * spreadScale,
        y: -30 * scale,
        rotate: -3,
      },
    };
  }

  return {
    slotX: 0,
    coverRotateY: 0,
    primaryStamp: { x: 0, y: 0, rotate: 0 },
    secondaryStamp: { x: 0, y: 0, rotate: 0 },
  };
}

export function buildFolioCssVars(
  knobs: Pick<FolioKnobValues, "frostedBlur" | "coverOpacity">,
): CSSProperties {
  return {
    "--folio-blur": `${knobs.frostedBlur}px`,
    "--folio-backdrop": `blur(${knobs.frostedBlur}px)`,
    "--folio-front-opacity": `${Math.round(knobs.coverOpacity * 100)}%`,
  } as CSSProperties;
}

function randomStep(min: number, max: number, step: number): number {
  const count = Math.floor((max - min) / step);
  const raw = min + Math.floor(Math.random() * (count + 1)) * step;
  return Number(raw.toFixed(2));
}

export function createRandomFolioKnobs(): FolioKnobValues {
  return {
    motion: {
      type: "spring",
      visualDuration: randomStep(0.3, 0.85, 0.05),
      bounce: randomStep(0.05, 0.35, 0.05),
    },
    frostedBlur: randomStep(8, 32, 1),
    coverOpacity: randomStep(0.55, 0.88, 0.01),
    peekAngle: randomStep(15, 38, 1),
    openAngle: randomStep(45, 88, 1),
    tiltStrength: randomStep(0.4, 1.7, 0.1),
    stampSpread: randomStep(0.75, 1.2, 0.05),
  };
}
