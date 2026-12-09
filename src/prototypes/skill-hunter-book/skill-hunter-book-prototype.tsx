"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { BookViewAngle } from "@/components/skill-hunter/skill-hunter-book";
import { SkillHunterBookVgpu } from "@/components/skill-hunter/skill-hunter-book-vgpu";
import { Button } from "@/components/ui/button";

const SkillHunterBookWebGLFallback = dynamic(
  () =>
    import("@/components/skill-hunter/skill-hunter-book").then(
      (mod) => mod.SkillHunterBook,
    ),
  { ssr: false },
);

const VIEWS: readonly { id: BookViewAngle; label: string }[] = [
  { id: "front", label: "Front" },
  { id: "spine", label: "Spine" },
  { id: "back", label: "Back" },
];

export default function SkillHunterBookPrototype() {
  const [useWebGLFallback, setUseWebGLFallback] = useState(false);
  const [view, setView] = useState<BookViewAngle>("front");
  const [viewNonce, setViewNonce] = useState(0);

  const selectView = (nextView: BookViewAngle) => {
    setView(nextView);
    setViewNonce((nonce) => nonce + 1);
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-10">
      <div className="flex items-center justify-center">
        {useWebGLFallback ? (
          <SkillHunterBookWebGLFallback
            view={view}
            viewNonce={viewNonce}
            onViewChange={setView}
            ariaLabel="Interactive 3D Skill Hunter book"
            className="h-[340px] w-[260px] sm:h-[420px] sm:w-[320px]"
          />
        ) : (
          <SkillHunterBookVgpu
            view={view}
            viewNonce={viewNonce}
            onViewChange={setView}
            onUnavailable={() => setUseWebGLFallback(true)}
            ariaLabel="Interactive 3D Skill Hunter book"
            className="h-[340px] w-[260px] sm:h-[420px] sm:w-[320px]"
          />
        )}
      </div>

      <div className="flex flex-col items-center gap-3">
        <div
          role="group"
          aria-label="Book angle"
          className="border-border bg-card inline-flex items-center gap-1 rounded-md border p-1"
        >
          {VIEWS.map((option) => {
            const active = view === option.id;
            return (
              <Button
                key={option.id}
                type="button"
                size="sm"
                variant={active ? "accent" : "ghost"}
                aria-pressed={active}
                onClick={() => selectView(option.id)}
                className={
                  active
                    ? "rounded-sm px-3"
                    : "text-accent-chrome-muted hover:text-accent-chrome rounded-sm px-3 hover:bg-transparent"
                }
              >
                {option.label}
              </Button>
            );
          })}
        </div>

        <p className="text-accent-chrome-muted font-mono text-xs">
          Drag to rotate ·{" "}
          {useWebGLFallback ? "WebGL (Three.js)" : "WebGPU (vgpu)"}
        </p>
      </div>
    </div>
  );
}
