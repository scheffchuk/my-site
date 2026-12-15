"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Button } from "./ui/button";

const APPEARANCES = ["light", "dark", "system"] as const;
const emptySubscribe = () => () => {};

function AppearanceIcon({ appearance }: { appearance: string }) {
  if (appearance === "dark") {
    return <Moon aria-hidden />;
  }
  if (appearance === "system") {
    return <Monitor aria-hidden />;
  }
  return <Sun aria-hidden />;
}

export function AppearanceSwitcher() {
  const t = useTranslations("Controls");
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  if (!mounted) {
    return (
      <Button
        type="button"
        variant="accent"
        size="iconSm"
        aria-label={t("changeAppearance")}
        disabled
      >
        <Sun aria-hidden />
      </Button>
    );
  }

  const current =
    APPEARANCES.find((appearance) => appearance === theme) ?? "system";
  const currentIndex = APPEARANCES.indexOf(current);
  const next = APPEARANCES[(currentIndex + 1) % APPEARANCES.length];

  const appearanceLabels: Record<(typeof APPEARANCES)[number], string> = {
    light: t("switchToDark"),
    dark: t("switchToSystem"),
    system: t("switchToLight"),
  };

  return (
    <Button
      type="button"
      onClick={() => setTheme(next)}
      variant="accent"
      size="iconSm"
      aria-label={appearanceLabels[current]}
    >
      <AppearanceIcon appearance={current} />
    </Button>
  );
}
