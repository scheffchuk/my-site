import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "ja", "zh-Hant", "yue"],
  defaultLocale: "en",
  localePrefix: "as-needed",
});

export type AppLocale = (typeof routing.locales)[number];

export const localeHtmlLang: Record<AppLocale, string> = {
  en: "en",
  ja: "ja",
  "zh-Hant": "zh-Hant",
  yue: "yue-Hant-HK",
};

export const localeMetadata: Record<
  AppLocale,
  { nativeName: string; shortLabel: string }
> = {
  en: { nativeName: "English", shortLabel: "EN" },
  ja: { nativeName: "日本語", shortLabel: "JA" },
  "zh-Hant": { nativeName: "繁體中文", shortLabel: "繁" },
  yue: { nativeName: "廣東話", shortLabel: "粵" },
};
