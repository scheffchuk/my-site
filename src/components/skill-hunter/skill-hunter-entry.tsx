"use client";

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { SkillHunterBookVgpu } from "./skill-hunter-book-vgpu";

const SkillHunterBookWebGLFallback = dynamic(
  () => import("./skill-hunter-book").then((mod) => mod.SkillHunterBook),
  { ssr: false },
);

export function SkillHunterEntry() {
  const t = useTranslations("Home.skillHunterEntry");
  const router = useRouter();
  const [useWebGLFallback, setUseWebGLFallback] = useState(false);

  const handleOpen = useCallback(() => {
    router.push("/skill-hunter");
  }, [router]);

  const handleWebGpuUnavailable = useCallback(() => {
    setUseWebGLFallback(true);
  }, []);

  return (
    <section
      aria-labelledby="skill-hunter-entry-heading"
      className="flex flex-col gap-y-4"
    >
      <div className="grid grid-cols-1 items-center gap-x-8 gap-y-6 sm:grid-cols-[204px_1fr]">
        <div className="mx-auto flex flex-col items-center sm:mx-0">
          {useWebGLFallback ? (
            <SkillHunterBookWebGLFallback
              onOpen={handleOpen}
              ariaLabel={t("bookAriaLabel")}
              className="h-[268px] w-[204px]"
            />
          ) : (
            <SkillHunterBookVgpu
              onOpen={handleOpen}
              onUnavailable={handleWebGpuUnavailable}
              ariaLabel={t("bookAriaLabel")}
              className="h-[268px] w-[204px]"
            />
          )}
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
        </div>
      </div>
    </section>
  );
}
