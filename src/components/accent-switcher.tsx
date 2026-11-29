"use client";

import { PaintRoller } from "lucide-react";
import { useTranslations } from "next-intl";
import { cycleAccent } from "@/lib/accent";
import { Button } from "./ui/button";

export function AccentSwitcher() {
  const t = useTranslations("Controls");

  return (
    <Button
      type="button"
      onClick={cycleAccent}
      variant="accent"
      size="iconSm"
      aria-label={t("changeAccent")}
    >
      <PaintRoller aria-hidden={true} />
    </Button>
  );
}
