"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { PrototypeSlug } from "@/lib/prototypes";

function PrototypeLoadingShell() {
  return (
    <div
      className="bg-background min-h-[calc(100dvh-3.25rem)] flex-1"
      aria-busy="true"
    />
  );
}

const PROTOTYPE_COMPONENTS: Record<PrototypeSlug, ComponentType> = {
  nobody: dynamic(() => import("@/prototypes/nobody/nobody-prototype"), {
    ssr: false,
    loading: PrototypeLoadingShell,
  }),
  "mchose-g75-pro": dynamic(
    () => import("@/prototypes/mchose-g75-pro/mchose-g75-prototype"),
    { ssr: false, loading: PrototypeLoadingShell },
  ),
  "frost-alarm": dynamic(
    () => import("@/prototypes/frost-alarm/frost-alarm-prototype"),
    { ssr: false, loading: PrototypeLoadingShell },
  ),
  ocean: dynamic(() => import("@/prototypes/ocean/ocean-prototype"), {
    ssr: false,
    loading: PrototypeLoadingShell,
  }),
  "vinyl-turntable": dynamic(
    () => import("@/prototypes/vinyl-turntable/vinyl-turntable-prototype"),
    { ssr: false, loading: PrototypeLoadingShell },
  ),
  "hunters-dream": dynamic(
    () => import("@/prototypes/hunters-dream/hunters-dream-prototype"),
    { ssr: false, loading: PrototypeLoadingShell },
  ),
  "archive-folder": dynamic(
    () => import("@/prototypes/archive-folder/archive-folder-prototype"),
  ),
  "skill-hunter-book": dynamic(
    () => import("@/prototypes/skill-hunter-book/skill-hunter-book-prototype"),
    { ssr: false, loading: PrototypeLoadingShell },
  ),
  "modular-bookshelf": dynamic(
    () => import("@/prototypes/modular-bookshelf/modular-bookshelf-prototype"),
  ),
};

export function PrototypeRenderer({ slug }: { slug: PrototypeSlug }) {
  const Component = PROTOTYPE_COMPONENTS[slug];
  return <Component />;
}
