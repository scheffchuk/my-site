import type { ComponentType } from "react";

import { metadata as archiveFolderMetadata } from "@/prototypes/archive-folder/metadata";
import { metadata as frostAlarmMetadata } from "@/prototypes/frost-alarm/metadata";
import { metadata as modularBookshelfMetadata } from "@/prototypes/modular-bookshelf/metadata";
import { metadata as oceanMetadata } from "@/prototypes/ocean/metadata";
import { metadata as skillHunterBookMetadata } from "@/prototypes/skill-hunter-book/metadata";
import { metadata as dreamMetadata } from "@/prototypes/hunters-dream/metadata";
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
    slug: "frost-alarm",
    metadata: frostAlarmMetadata,
    load: () => import("@/prototypes/frost-alarm/frost-alarm-prototype"),
  },
  {
    slug: "ocean",
    metadata: oceanMetadata,
    load: () => import("@/prototypes/ocean/ocean-prototype"),
  },
  {
    slug: "vinyl-turntable",
    metadata: vinylTurntableMetadata,
    load: () =>
      import("@/prototypes/vinyl-turntable/vinyl-turntable-prototype"),
  },
  {
    slug: "hunters-dream",
    metadata: dreamMetadata,
    load: () => import("@/prototypes/hunters-dream/hunters-dream-prototype"),
  },
  {
    slug: "archive-folder",
    metadata: archiveFolderMetadata,
    load: () => import("@/prototypes/archive-folder/archive-folder-prototype"),
  },
  {
    slug: "skill-hunter-book",
    metadata: skillHunterBookMetadata,
    load: () =>
      import("@/prototypes/skill-hunter-book/skill-hunter-book-prototype"),
  },
  {
    slug: "modular-bookshelf",
    metadata: modularBookshelfMetadata,
    load: () =>
      import("@/prototypes/modular-bookshelf/modular-bookshelf-prototype"),
  },
] as const satisfies readonly {
  slug: string;
  metadata: PrototypeMetadata;
  load: () => Promise<{ default: ComponentType }>;
}[];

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
  return !prototype.metadata.private || process.env.NODE_ENV === "development";
}
