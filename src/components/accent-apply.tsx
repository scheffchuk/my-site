"use client";

import { useAccentSync } from "@/hooks/useAccentSync";

export function AccentApply() {
  useAccentSync();
  return null;
}
