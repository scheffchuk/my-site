"use client";

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import type { BookViewAngle } from "./skill-hunter-book";
import { SkillHunterBookVgpu } from "./skill-hunter-book-vgpu";

const SkillHunterBookWebGLFallback = dynamic(
  () => import("./skill-hunter-book").then((mod) => mod.SkillHunterBook),
  { ssr: false },
);

const VIEW_ANGLES: BookViewAngle[] = ["front", "spine", "back"];

export function SkillHunterEntry() {
  const t = useTranslations("Home.skillHunterEntry");
  const router = useRouter();
  const [view, setView] = useState<BookViewAngle>("front");
  const [viewNonce, setViewNonce] = useState(0);
  const [useWebGLFallback, setUseWebGLFallback] = useState(false);

  const handleOpen = useCallback(() => {
    router.push("/skill-hunter");
  }, [router]);

  const handleWebGpuUnavailable = useCallback(() => {
    setUseWebGLFallback(true);
  }, []);

  const handleSelectView = (next: BookViewAngle) => {
    setView(next);
    setViewNonce((n) => n + 1);
  };

  return (
    <section
      aria-labelledby="skill-hunter-entry-heading"
      className="flex flex-col gap-y-4"
    >
      <div className="grid grid-cols-1 items-center gap-x-8 gap-y-6 sm:grid-cols-[204px_1fr]">
        <div className="mx-auto flex flex-col items-center gap-y-2 sm:mx-0">
          {useWebGLFallback ? (
            <SkillHunterBookWebGLFallback
              view={view}
              viewNonce={viewNonce}
              onOpen={handleOpen}
              onViewChange={setView}
              ariaLabel={t("bookAriaLabel")}
              className="h-[268px] w-[204px]"
            />
          ) : (
            <SkillHunterBookVgpu
              view={view}
              viewNonce={viewNonce}
              onOpen={handleOpen}
              onViewChange={setView}
              onUnavailable={handleWebGpuUnavailable}
              ariaLabel={t("bookAriaLabel")}
              className="h-[268px] w-[204px]"
            />
          )}

          <div
            role="group"
            aria-label={t("inspectLabel")}
            className="flex items-center gap-x-1 text-xs"
          >
            {VIEW_ANGLES.map((angle) => {
              const active = view === angle;
              return (
                <button
                  key={angle}
                  type="button"
                  onClick={() => handleSelectView(angle)}
                  aria-pressed={active}
                  className={`press-feedback focus-visible:ring-ring rounded-xs px-1.5 py-0.5 transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none ${
                    active
                      ? "bg-accent/12 text-accent-chrome font-medium"
                      : "text-accent-chrome-muted hover:text-accent-chrome"
                  }`}
                >
                  {t(`views.${angle}`)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col items-start gap-y-3">
          <div>
            <h2
              id="skill-hunter-entry-heading"
              className="text-accent-chrome font-medium"
            >
              {t("heading")}
            </h2>
            <p className="text-accent-chrome-muted text-sm">{t("subtitle")}</p>
          </div>

          <p className="text-accent-chrome-muted text-pretty">
            {t("description")}
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
            <Link
              href="/skill-hunter"
              className="press-feedback text-accent-chrome focus-visible:ring-ring inline-flex items-center gap-x-1 rounded-sm font-medium transition-opacity duration-150 ease-out hover:opacity-70 focus-visible:ring-2 focus-visible:outline-none active:opacity-70"
            >
              <span className="decoration-accent/30 hover:decoration-accent/60 underline underline-offset-4">
                {t("cta")}
              </span>
              <span aria-hidden="true">→</span>
            </Link>
            <span className="text-accent-chrome-muted text-xs opacity-75">
              {t("hint")}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
