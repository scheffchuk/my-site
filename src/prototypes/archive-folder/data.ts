import {
  PRIMARY_STAMP_SVG_URI,
  SECONDARY_STAMP_SVG_URI,
} from "./stamp-artwork";
import type {
  ArchiveStampAsset,
  FolioFinishOption,
  FolioKnobValues,
} from "./types";

export const FOLIO_COPY = {
  primaryTitle: "標本帖",
  subtitle: "Field Archive",
  toggleAriaLabel: "Toggle archive folder open",
  swatchesAriaLabel: "Folder finish",
} as const;

export const DEFAULT_ARCHIVE_STAMPS: readonly [
  ArchiveStampAsset,
  ArchiveStampAsset,
] = [
  {
    id: "field-notes",
    alt: "Botanical finch archival stamp",
    src: SECONDARY_STAMP_SVG_URI,
    backdropColor: "#f5f1e6",
  },
  {
    id: "crane-wave",
    alt: "Woodblock crane over waves archival stamp",
    src: PRIMARY_STAMP_SVG_URI,
    backdropColor: "#4c93a8",
  },
];

export const FOLIO_FINISHES: readonly FolioFinishOption[] = [
  { id: "accent", label: "Accent finish" },
  { id: "vermilion", label: "Vermilion finish" },
  { id: "obsidian", label: "Obsidian finish" },
];

export const DEFAULT_FOLIO_KNOBS: FolioKnobValues = {
  duration: 0.7,
  frostedBlur: 20,
  coverOpacity: 0.75,
  peekAngle: 25,
  openAngle: 60,
  tiltStrength: 1,
  stampSpread: 1,
};
