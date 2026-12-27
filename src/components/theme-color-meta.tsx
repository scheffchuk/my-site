"use client";

import { useTheme } from "next-themes";
import { useThemeColorMeta } from "@/hooks/useThemeColorMeta";

export function ThemeColorMeta() {
  const { resolvedTheme } = useTheme();
  useThemeColorMeta(resolvedTheme);
  return null;
}
