import type { Metadata } from "next";

import { localeHtmlLang, routing, type AppLocale } from "@/i18n/routing";

export const SITE_URL = "https://www.scheff.dev";

// Open Graph locale codes (language_TERRITORY) for each site locale.
const ogLocale: Record<AppLocale, string> = {
  en: "en_US",
  ja: "ja_JP",
  "zh-Hant": "zh_TW",
  yue: "zh_HK",
};

// Same URL scheme as src/app/sitemap.ts: en is unprefixed, others are /<locale>/...
function localizedUrl(locale: AppLocale, path: string) {
  const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  const suffix = path === "/" ? "" : path;
  return `${SITE_URL}${prefix}${suffix}`;
}

/**
 * Self-referencing canonical, hreflang alternates (same codes as the sitemap)
 * and Open Graph / Twitter metadata for a page. `path` is the unprefixed
 * pathname, e.g. "/" or "/skill-hunter".
 */
export function pageSeoMetadata({
  locale,
  path,
  title,
  description,
}: {
  locale: AppLocale;
  path: string;
  title: string;
  description?: string;
}): Pick<Metadata, "alternates" | "openGraph" | "twitter"> {
  const url = localizedUrl(locale, path);
  const languages: Record<string, string> = {
    ...Object.fromEntries(
      routing.locales.map((l) => [localeHtmlLang[l], localizedUrl(l, path)]),
    ),
    "x-default": localizedUrl(routing.defaultLocale, path),
  };

  return {
    alternates: { canonical: url, languages },
    openGraph: {
      type: "website",
      url,
      siteName: "Scheff Chuk",
      locale: ogLocale[locale],
      title,
      ...(description ? { description } : {}),
    },
    // Explicit card wins over the size Next would infer from an opengraph-image.
    // A page that adds one sets "summary_large_image" on its own metadata.
    twitter: {
      card: "summary",
      title,
      ...(description ? { description } : {}),
    },
  };
}
