import type { MetadataRoute } from "next";

import { localeHtmlLang, routing } from "@/i18n/routing";
import { photos } from "@/lib/photos";
import { getPublicPrototypes } from "@/lib/prototypes";

const siteUrl = "https://www.scheff.dev";

const paths = [
  "/",
  "/photos",
  "/guestbook",
  "/skill-hunter",
  ...getPublicPrototypes().map(
    (prototype) => `/skill-hunter/${prototype.slug}`,
  ),
  ...photos.map((photo) => `/photos/${photo.slug}`),
];

function localizedUrl(locale: string, path: string) {
  const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  const suffix = path === "/" ? "" : path;
  return `${siteUrl}${prefix}${suffix}`;
}

export default function sitemap(): MetadataRoute.Sitemap {
  return paths.flatMap((path) => {
    const languages: Record<string, string> = {
      ...Object.fromEntries(
        routing.locales.map((locale) => [
          localeHtmlLang[locale],
          localizedUrl(locale, path),
        ]),
      ),
      "x-default": localizedUrl(routing.defaultLocale, path),
    };

    return routing.locales.map((locale) => ({
      url: localizedUrl(locale, path),
      alternates: { languages },
    }));
  });
}
