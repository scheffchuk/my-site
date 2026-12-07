import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AccentSwitcher } from "@/components/accent-switcher";
import { AppearanceSwitcher } from "@/components/appearance-switcher";
import Footer from "@/components/footer";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/skill-hunter">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: "Metadata" });
  return {
    title: t("skillHunterTitle"),
    description: t("skillHunterDescription"),
  };
}

export default async function SkillHunterPage({
  params,
}: PageProps<"/[locale]/skill-hunter">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);

  const t = await getTranslations("SkillHunter");

  return (
    <div className="flex flex-col">
      <header className="flex items-center justify-between gap-x-4 py-4">
        <Link
          href="/"
          className="text-accent-chrome-muted decoration-accent/30 hover:decoration-accent/60 focus-visible:ring-ring rounded-sm text-sm underline underline-offset-4 transition-opacity duration-150 ease-out hover:opacity-70 focus-visible:ring-2 focus-visible:outline-none active:opacity-70"
        >
          {t("takeMeHome")}
        </Link>
        <div className="flex items-center gap-1">
          <LocaleSwitcher />
          <AppearanceSwitcher />
          <AccentSwitcher />
        </div>
      </header>
      <div className="flex flex-col gap-y-20">
        <div className="pt-16">
          <h1 className="text-accent-chrome font-medium tracking-tight">
            {t("heading")}
          </h1>
          <p className="text-accent-chrome-muted text-sm">{t("subtitle")}</p>
          <p className="text-accent-chrome-muted mt-4 text-pretty">
            {t("intro")}
          </p>
        </div>

        <section className="flex flex-col gap-y-4">
          <h2 className="text-accent-chrome font-medium">
            {t("pagesHeading")}
          </h2>
          <div className="border-accent/25 flex flex-col gap-y-2 rounded border border-dashed px-4 py-5">
            <div className="flex items-baseline gap-x-3">
              <span className="text-accent-chrome-muted font-mono text-xs tabular-nums">
                {t("emptyPageNumber")}
              </span>
              <h3 className="text-accent-chrome font-medium">
                {t("emptyTitle")}
              </h3>
            </div>
            <p className="text-accent-chrome-muted text-sm text-pretty">
              {t("emptyDescription")}
            </p>
          </div>
        </section>

        <Footer />
      </div>
    </div>
  );
}
