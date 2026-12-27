"use client";

import { useDocumentLang } from "@/hooks/useDocumentLang";

export function LocaleHtmlLang({ lang }: { lang: string }) {
  useDocumentLang(lang);
  return null;
}
