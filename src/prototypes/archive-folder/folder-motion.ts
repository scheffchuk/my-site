import type { CSSProperties } from "react";
import type { FolioKnobValues, FolioTilt } from "./types";

const BASE_TILT_DIVISOR = 20;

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

export function buildFolioCssVars(knobs: FolioKnobValues): CSSProperties {
  return {
    "--folio-duration": `${knobs.duration}s`,
    "--folio-blur": `${knobs.frostedBlur}px`,
    "--folio-backdrop": `blur(${knobs.frostedBlur}px)`,
    "--folio-front-opacity": `${Math.round(knobs.coverOpacity * 100)}%`,
    "--folio-peek-angle": `${knobs.peekAngle}deg`,
    "--folio-open-angle": `${knobs.openAngle}deg`,
    "--folio-peek-rotate": `${-knobs.peekAngle}deg`,
    "--folio-open-rotate": `${-knobs.openAngle}deg`,
    "--folio-spread": String(knobs.stampSpread),
  } as CSSProperties;
}

function randomStep(min: number, max: number, step: number): number {
  const count = Math.floor((max - min) / step);
  const raw = min + Math.floor(Math.random() * (count + 1)) * step;
  return Number(raw.toFixed(2));
}

export function createRandomFolioKnobs(): FolioKnobValues {
  return {
    duration: randomStep(0.35, 1.15, 0.05),
    frostedBlur: randomStep(8, 32, 1),
    coverOpacity: randomStep(0.55, 0.88, 0.01),
    peekAngle: randomStep(15, 38, 1),
    openAngle: randomStep(45, 88, 1),
    tiltStrength: randomStep(0.4, 1.7, 0.1),
    stampSpread: randomStep(0.75, 1.2, 0.05),
  };
}
