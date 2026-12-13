import type { TransitionConfig } from "dialkit";

export type FolioFinishId = "obsidian" | "accent" | "vermilion";

export interface ArchiveStampAsset {
  id: string;
  alt: string;
  src: string;
  backdropColor: string;
}

export interface FolioFinishOption {
  id: FolioFinishId;
  label: string;
}

export interface FolioKnobValues {
  motion: TransitionConfig;
  frostedBlur: number;
  coverOpacity: number;
  peekAngle: number;
  openAngle: number;
  tiltStrength: number;
  stampSpread: number;
}

export interface FolioTilt {
  rotateX: number;
  rotateY: number;
}

export interface StampTransformTarget {
  x: number;
  y: number;
  rotate: number;
}

export interface FolioTargets {
  slotX: number;
  coverRotateY: number;
  primaryStamp: StampTransformTarget;
  secondaryStamp: StampTransformTarget;
}
