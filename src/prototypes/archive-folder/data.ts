import type { SpringConfig } from "dialkit";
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
    id: "autumn-ginkgo",
    alt: "Minimalist Japanese washi postage stamp with golden ginkgo leaves and autumn kanji",
    src: "/prototypes/archive-folder/stamp-autumn-ginkgo.jpg",
    backdropColor: "#f2ecde",
  },
  {
    id: "tokyo-bay",
    alt: "Mid-century Japanese woodblock postage stamp of Mount Fuji, lighthouse, and Tokyo Bay waves",
    src: "/prototypes/archive-folder/stamp-tokyo-bay.jpg",
    backdropColor: "#2e7690",
  },
];

export const FOLIO_FINISHES: readonly FolioFinishOption[] = [
  { id: "accent", label: "Accent finish" },
  { id: "vermilion", label: "Vermilion finish" },
  { id: "obsidian", label: "Obsidian finish" },
];

export const DEFAULT_FOLIO_SPRING: SpringConfig = {
  type: "spring",
  visualDuration: 0.55,
  bounce: 0.18,
};

export const DEFAULT_FOLIO_KNOBS: FolioKnobValues = {
  motion: DEFAULT_FOLIO_SPRING,
  frostedBlur: 20,
  coverOpacity: 0.75,
  peekAngle: 25,
  openAngle: 60,
  tiltStrength: 1,
  stampSpread: 1,
};
