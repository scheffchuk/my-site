import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AccentSwitcher } from "@/components/accent-switcher";
import { AppearanceSwitcher } from "@/components/appearance-switcher";
import { LocaleSwitcher } from "@/components/locale-switcher";
import {
  PrototypeInfoProvider,
  PrototypeInfoTrigger,
} from "@/components/skill-hunter/prototype-info-modal";
import { PrototypeMdx } from "@/components/skill-hunter/prototype-mdx";
import { PrototypeRenderer } from "@/components/skill-hunter/prototype-renderer";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { getPrototypeHowItWorks } from "@/lib/prototype-docs";
import { pageSeoMetadata, SITE_URL } from "@/lib/seo";
import {
  getPrototypeBySlug,
  getPublicPrototypes,
  isPrototypeVisible,
} from "@/lib/prototypes";

const PROTOTYPE_COVER_WIDTH = 1280;
const PROTOTYPE_COVER_HEIGHT = 800;

export function generateStaticParams() {
  return getPublicPrototypes().map((prototype) => ({
    slug: prototype.slug,
  }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/skill-hunter/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const t = await getTranslations({ locale, namespace: "Metadata" });
  const prototype = getPrototypeBySlug(slug);

  if (!prototype || prototype.metadata.private) {
    // Not indexable: no canonical or alternates.
    return {
      title: prototype
        ? t("prototypeTitle", { title: prototype.metadata.title })
        : t("skillHunterTitle"),
      robots: { index: false, follow: false },
    };
  }

  const title = t("prototypeTitle", { title: prototype.metadata.title });
  const description = prototype.metadata.description;
  const seo = pageSeoMetadata({
    locale,
    path: `/skill-hunter/${prototype.slug}`,
    title,
    description,
  });

  const image = {
    url: `${SITE_URL}/prototypes/${prototype.slug}/light.png?v=${encodeURIComponent(prototype.metadata.updatedAt)}`,
    width: PROTOTYPE_COVER_WIDTH,
    height: PROTOTYPE_COVER_HEIGHT,
    alt: prototype.metadata.title,
  };

  return {
    title,
    description,
    ...seo,
    openGraph: {
      ...seo.openGraph,
      images: [image],
    },
    twitter: {
      ...seo.twitter,
      card: "summary_large_image",
      images: [image.url],
    },
  };
}

export default async function PrototypePage({
  params,
}: PageProps<"/[locale]/skill-hunter/[slug]">) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);

  const prototype = getPrototypeBySlug(slug);
  if (!prototype || !isPrototypeVisible(prototype)) {
    notFound();
  }

  const [t, howItWorksSource] = await Promise.all([
    getTranslations("SkillHunter"),
    getPrototypeHowItWorks(prototype.slug),
  ]);

  return (
    <div className="flex min-h-dvh flex-col">
      <PrototypeInfoProvider
        title={prototype.metadata.title}
        description={prototype.metadata.description}
        tags={prototype.metadata.tags}
        createdAt={prototype.metadata.createdAt}
        updatedAt={prototype.metadata.updatedAt}
        credits={prototype.metadata.credits}
        howItWorks={
          howItWorksSource ? <PrototypeMdx source={howItWorksSource} /> : null
        }
        labels={{
          trigger: t("infoModal.trigger"),
          openModal: t("infoModal.openModal"),
          close: t("infoModal.close"),
          creditsHeading: t("infoModal.creditsHeading"),
          createdLabel: t("infoModal.createdLabel"),
          updatedLabel: t("infoModal.updatedLabel"),
          noHowItWorks: t("infoModal.noHowItWorks"),
        }}
      >
        <header
          data-prototype-chrome=""
          className="border-accent/20 bg-background/80 sticky top-0 z-20 border-b backdrop-blur-sm"
        >
          <div className="mx-auto flex h-13 max-w-6xl items-center justify-between gap-4 px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <Link
                href="/skill-hunter"
                className="group focus-visible:ring-ring -mx-1 inline-grid min-w-0 items-center overflow-hidden rounded-sm px-1 py-1 focus-visible:ring-2 focus-visible:outline-none"
              >
                <h1 className="text-accent-chrome col-start-1 row-start-1 truncate text-sm leading-snug font-medium tracking-tight transition-[translate,opacity] duration-200 ease-out group-hover:-translate-y-full group-hover:opacity-0 group-focus-visible:-translate-y-full group-focus-visible:opacity-0 motion-reduce:transition-opacity motion-reduce:group-hover:translate-y-0 motion-reduce:group-focus-visible:translate-y-0">
                  {prototype.metadata.title}
                </h1>
                <span
                  aria-hidden
                  className="text-accent-chrome-muted col-start-1 row-start-1 inline-flex translate-y-full items-center gap-1.5 truncate text-sm leading-snug font-medium tracking-tight opacity-0 transition-[translate,opacity] duration-200 ease-out group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-opacity"
                >
                  <ArrowLeft className="size-3.5 shrink-0" />
                  <span className="truncate">{t("backToGallery")}</span>
                </span>
                <span className="sr-only"> — {t("backToGallery")}</span>
              </Link>
              {prototype.metadata.private ? (
                <span className="border-accent/40 text-accent-chrome shrink-0 rounded-xs border px-1.5 py-0.5 font-mono text-[11px]">
                  {t("privateDraft")}
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <PrototypeInfoTrigger />
              <div className="flex items-center gap-1">
                <LocaleSwitcher />
                <AppearanceSwitcher />
                <AccentSwitcher />
              </div>
            </div>
          </div>
        </header>

        <main className="flex flex-1 flex-col">
          <PrototypeRenderer slug={prototype.slug} />
        </main>
      </PrototypeInfoProvider>
    </div>
  );
}
