import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppearanceSwitcher } from "@/components/appearance-switcher";
import { AccentSwitcher } from "@/components/accent-switcher";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ProjectCard } from "@/components/project-card";
import { SkillHunterEntry } from "@/components/skill-hunter/skill-hunter-entry";
import Footer from "@/components/footer";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { pageSeoMetadata } from "@/lib/seo";

const inlineLinkClassName =
  "text-accent-chrome rounded-sm underline decoration-accent/30 underline-offset-4 transition-opacity duration-150 ease-out hover:opacity-70 hover:decoration-accent/60 active:opacity-70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const title = t("siteTitle");
  const description = t("homeDescription");
  return {
    title,
    description,
    ...pageSeoMetadata({ locale, path: "/", title, description }),
  };
}

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);

  const t = await getTranslations("Home");

  return (
    <div className="flex flex-col">
      <header className="flex items-center justify-end gap-x-4 py-4">
        <div className="flex items-center gap-1">
          <LocaleSwitcher />
          <AppearanceSwitcher />
          <AccentSwitcher />
        </div>
      </header>
      <div className="flex flex-col gap-y-28">
        <div className="pt-16">
          <h1 className="text-accent-chrome font-medium tracking-tight">
            {t("name")}
          </h1>
          <p className="text-accent-chrome-muted">{t("role")}</p>
        </div>
        <div className="flex flex-col items-start gap-y-4">
          <h2 className="text-accent-chrome font-medium">
            {t("aboutHeading")}
          </h2>
          <p className="text-accent-chrome-muted text-pretty">
            {t("aboutIntro")}
          </p>
          <p className="text-accent-chrome-muted text-pretty">
            {t.rich("aboutCorner", {
              photos: (chunks) => (
                <Link href="/photos" className={inlineLinkClassName}>
                  {chunks}
                </Link>
              ),
              skillHunter: (chunks) => (
                <Link href="/skill-hunter" className={inlineLinkClassName}>
                  {chunks}
                </Link>
              ),
            })}
          </p>
          <Link
            href="/guestbook"
            className="press-feedback bg-accent hover:bg-accent/90 text-primary-foreground focus-visible:ring-ring rounded-xs px-2 py-1 font-medium focus-visible:ring-2 focus-visible:outline-none"
          >
            {t("guestbookCta")}
          </Link>
        </div>

        <SkillHunterEntry />

        <div className="flex flex-col gap-y-4">
          <h2 className="text-accent-chrome font-medium">
            {t("projectsHeading")}
          </h2>
          <div className="flex flex-col gap-y-4">
            <ProjectCard
              title={t("projects.headsalon.title")}
              description={t("projects.headsalon.description")}
              websiteUrl="https://headsalon.vercel.app/"
            />
            <ProjectCard
              title={t("projects.odycell.title")}
              description={t("projects.odycell.description")}
              websiteUrl="https://odycell.space/"
            />
            <ProjectCard
              title={t("projects.uenoBirds.title")}
              description={t("projects.uenoBirds.description")}
              websiteUrl="https://birds-in-ueno-park.vercel.app/"
            />
          </div>
        </div>

        <p className="text-accent-chrome-muted text-pretty">
          {t.rich("social", {
            github: (chunks) => (
              <a
                href="https://github.com/scheffchuk"
                target="_blank"
                rel="noopener noreferrer"
                className={inlineLinkClassName}
              >
                {chunks}
              </a>
            ),
            x: (chunks) => (
              <a
                href="https://x.com/scheffchuk"
                target="_blank"
                rel="noopener noreferrer"
                className={inlineLinkClassName}
              >
                {chunks}
              </a>
            ),
          })}
        </p>
        <Footer />
      </div>
    </div>
  );
}
