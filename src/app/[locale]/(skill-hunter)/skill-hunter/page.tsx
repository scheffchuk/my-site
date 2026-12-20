import { existsSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AccentSwitcher } from "@/components/accent-switcher";
import { AppearanceSwitcher } from "@/components/appearance-switcher";
import Footer from "@/components/footer";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { pageSeoMetadata } from "@/lib/seo";
import { getPublicPrototypes } from "@/lib/prototypes";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/skill-hunter">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const title = t("skillHunterTitle");
  const description = t("skillHunterDescription");
  return {
    title,
    description,
    ...pageSeoMetadata({ locale, path: "/skill-hunter", title, description }),
  };
}

function getPreviewImages(slug: string) {
  const dir = path.join(process.cwd(), "public", "prototypes", slug);
  const light = existsSync(path.join(dir, "light.png"))
    ? `/prototypes/${slug}/light.png`
    : null;
  const dark = existsSync(path.join(dir, "dark.png"))
    ? `/prototypes/${slug}/dark.png`
    : null;
  return { light, dark };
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
  const publicPrototypes = getPublicPrototypes();

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-6">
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

      <main className="flex flex-1 flex-col gap-y-12 pt-12 pb-16">
        <div className="max-w-2xl">
          <h1 className="text-accent-chrome font-medium tracking-tight">
            {t("heading")}
          </h1>
          <p className="text-accent-chrome-muted text-sm">{t("subtitle")}</p>
          <p className="text-accent-chrome-muted mt-4 text-pretty">
            {t("intro")}
          </p>
        </div>

        <section
          aria-labelledby="skill-hunter-pages-heading"
          className="flex flex-col gap-y-4"
        >
          <h2
            id="skill-hunter-pages-heading"
            className="text-accent-chrome font-medium"
          >
            {t("pagesHeading")}
          </h2>

          {publicPrototypes.length === 0 ? (
            <div className="border-accent/25 flex max-w-2xl flex-col gap-y-2 rounded border border-dashed px-4 py-5">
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
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {publicPrototypes.map((prototype, index) => {
                const preview = getPreviewImages(prototype.slug);
                const aboveFold = index < 3;
                const imageClassName =
                  "h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100";

                return (
                  <Link
                    key={prototype.slug}
                    href={`/skill-hunter/${prototype.slug}`}
                    className="group border-accent/20 bg-card hover:border-accent/50 focus-visible:ring-ring press-feedback flex flex-col overflow-hidden rounded-lg border transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
                  >
                    <div className="bg-muted/40 border-accent/20 relative aspect-16/10 w-full overflow-hidden border-b">
                      {preview.light && preview.dark ? (
                        <>
                          <Image
                            src={preview.light}
                            alt={prototype.metadata.title}
                            width={1280}
                            height={800}
                            loading={aboveFold ? "eager" : "lazy"}
                            decoding={aboveFold ? "sync" : "async"}
                            sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                            className={`${imageClassName} dark:hidden`}
                          />
                          <Image
                            src={preview.dark}
                            alt={prototype.metadata.title}
                            width={1280}
                            height={800}
                            loading={aboveFold ? "eager" : "lazy"}
                            decoding={aboveFold ? "sync" : "async"}
                            sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                            className={`${imageClassName} hidden dark:block`}
                          />
                        </>
                      ) : preview.light || preview.dark ? (
                        <Image
                          src={preview.light ?? preview.dark ?? ""}
                          alt={prototype.metadata.title}
                          width={1280}
                          height={800}
                          loading={aboveFold ? "eager" : "lazy"}
                          decoding={aboveFold ? "sync" : "async"}
                          sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                          className={imageClassName}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center p-4">
                          <span className="border-accent/25 text-accent-chrome-muted rounded border border-dashed px-3 py-1.5 font-mono text-xs">
                            {t("noPreview")}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col gap-2.5 p-4">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-accent-chrome truncate font-medium tracking-tight">
                          {prototype.metadata.title}
                        </h3>
                        <time
                          dateTime={prototype.metadata.createdAt}
                          className="text-accent-chrome-muted shrink-0 font-mono text-xs tabular-nums"
                        >
                          {prototype.metadata.createdAt}
                        </time>
                      </div>

                      <p className="text-accent-chrome-muted line-clamp-1 text-sm">
                        {prototype.metadata.description}
                      </p>

                      {prototype.metadata.tags.length > 0 ? (
                        <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                          {prototype.metadata.tags.map((tag) => (
                            <span
                              key={tag}
                              className="border-accent/25 text-accent-chrome-muted rounded-xs border px-1.5 py-0.5 font-mono text-[11px]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
