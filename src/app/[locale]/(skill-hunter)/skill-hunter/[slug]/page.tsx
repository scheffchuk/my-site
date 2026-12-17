import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AccentSwitcher } from "@/components/accent-switcher";
import { AppearanceSwitcher } from "@/components/appearance-switcher";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { pageSeoMetadata, SITE_URL } from "@/lib/seo";
import {
  getPrototypeBySlug,
  getPublicPrototypes,
  isPrototypeVisible,
} from "@/lib/prototypes";

// Same suffix Next appends to opengraph-image inside a route group.
function openGraphRouteSuffix(parentPath: string) {
  let hash = 5381;
  for (let i = 0; i < parentPath.length; i++) {
    hash = ((hash << 5) + hash + parentPath.charCodeAt(i)) & 0xffffffff;
  }
  return (hash >>> 0).toString(36).slice(0, 6);
}

const huntersDreamOgSuffix = openGraphRouteSuffix(
  "/[locale]/(skill-hunter)/skill-hunter/[slug]",
);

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

  if (prototype.slug !== "hunters-dream") {
    return { title, description, ...seo };
  }

  // English uses the unprefixed public path (localePrefix: as-needed).
  const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  const image = `${SITE_URL}${prefix}/skill-hunter/${prototype.slug}/opengraph-image-${huntersDreamOgSuffix}/og`;

  return {
    title,
    description,
    ...seo,
    openGraph: {
      ...seo.openGraph,
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: prototype.metadata.title,
        },
      ],
    },
    twitter: {
      ...seo.twitter,
      card: "summary_large_image",
      images: [image],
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

  const [t, loadedModule] = await Promise.all([
    getTranslations("SkillHunter"),
    prototype.load(),
  ]);
  const PrototypeComponent = loadedModule.default;

  return (
    <div className="flex min-h-dvh flex-col">
      <header
        data-prototype-chrome=""
        className="border-border bg-background/80 sticky top-0 z-20 border-b backdrop-blur-sm"
      >
        <div className="mx-auto flex h-13 max-w-6xl items-center justify-between gap-4 px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/skill-hunter"
              className="text-accent-chrome-muted decoration-accent/30 hover:decoration-accent/60 focus-visible:ring-ring shrink-0 rounded-sm text-sm underline underline-offset-4 transition-opacity duration-150 ease-out hover:opacity-70 focus-visible:ring-2 focus-visible:outline-none active:opacity-70"
            >
              {t("backToGallery")}
            </Link>
            <span aria-hidden className="text-border select-none">
              /
            </span>
            <h1 className="text-accent-chrome truncate text-sm font-medium tracking-tight">
              {prototype.metadata.title}
            </h1>
            {prototype.metadata.private ? (
              <span className="border-accent/40 text-accent-chrome shrink-0 rounded-xs border px-1.5 py-0.5 font-mono text-[11px]">
                {t("privateDraft")}
              </span>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <LocaleSwitcher />
            <AppearanceSwitcher />
            <AccentSwitcher />
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        <PrototypeComponent />
      </main>
    </div>
  );
}
