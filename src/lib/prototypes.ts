import { isDevelopment } from "@/env.client";
import { metadata as archiveFolderMetadata } from "@/prototypes/archive-folder/metadata";
import { metadata as frostAlarmMetadata } from "@/prototypes/frost-alarm/metadata";
import { metadata as dreamMetadata } from "@/prototypes/hunters-dream/metadata";
import { metadata as japaneseGradientsMetadata } from "@/prototypes/japanese-gradients/metadata";
import { metadata as mchoseG75ProMetadata } from "@/prototypes/mchose-g75-pro/metadata";
import { metadata as modularBookshelfMetadata } from "@/prototypes/modular-bookshelf/metadata";
import { metadata as oceanMetadata } from "@/prototypes/ocean/metadata";
import { metadata as skillHunterBookMetadata } from "@/prototypes/skill-hunter-book/metadata";
import { metadata as vinylTurntableMetadata } from "@/prototypes/vinyl-turntable/metadata";

export interface PrototypeCredit {
  name: string;
  role: string;
  url?: string;
  note?: string;
}

export interface PrototypeMetadata {
  title: string;
  description: string;
  tags: readonly string[];
  createdAt: string;
  updatedAt: string;
  private?: boolean;
  credits?: readonly PrototypeCredit[];
}

const prototypes = [
  {
    slug: "japanese-gradients",
    metadata: japaneseGradientsMetadata,
  },
  {
    slug: "mchose-g75-pro",
    metadata: mchoseG75ProMetadata,
  },
  {
    slug: "frost-alarm",
    metadata: frostAlarmMetadata,
  },
  {
    slug: "ocean",
    metadata: oceanMetadata,
  },
  {
    slug: "vinyl-turntable",
    metadata: vinylTurntableMetadata,
  },
  {
    slug: "hunters-dream",
    metadata: dreamMetadata,
  },
  {
    slug: "archive-folder",
    metadata: archiveFolderMetadata,
  },
  {
    slug: "skill-hunter-book",
    metadata: skillHunterBookMetadata,
  },
  {
    slug: "modular-bookshelf",
    metadata: modularBookshelfMetadata,
  },
] as const satisfies readonly {
  slug: string;
  metadata: PrototypeMetadata;
}[];

export type PrototypeSlug = (typeof prototypes)[number]["slug"];

const slugs = prototypes.map((prototype) => prototype.slug);
if (new Set(slugs).size !== slugs.length) {
  throw new Error("Prototype slugs must be unique");
}

export function getPublicPrototypes() {
  return prototypes
    .filter((prototype) => !prototype.metadata.private)
    .toSorted((a, b) =>
      b.metadata.createdAt.localeCompare(a.metadata.createdAt),
    );
}

export function getPrototypeBySlug(slug: string) {
  return prototypes.find((prototype) => prototype.slug === slug);
}

export function isPrototypeVisible(prototype: (typeof prototypes)[number]) {
  return !prototype.metadata.private || isDevelopment;
}
