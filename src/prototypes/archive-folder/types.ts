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
  duration: number;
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
