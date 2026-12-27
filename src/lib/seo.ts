import type { Metadata } from "next";

import { localeHtmlLang, routing, type AppLocale } from "@/i18n/routing";

export const SITE_URL = "https://www.scheff.dev";

const ogLocale: Record<AppLocale, string> = {
  en: "en_US",
  ja: "ja_JP",
  "zh-Hant": "zh_TW",
  yue: "zh_HK",
};

function localizedUrl(locale: AppLocale, path: string) {
  const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  const suffix = path === "/" ? "" : path;
  return `${SITE_URL}${prefix}${suffix}`;
}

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
    twitter: {
      card: "summary",
      title,
      ...(description ? { description } : {}),
    },
  };
}
