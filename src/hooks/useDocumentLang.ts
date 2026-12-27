"use client";

import { useEffect } from "react";

export function useDocumentLang(lang: string) {
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
}
