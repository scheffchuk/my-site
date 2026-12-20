"use client";

import * as Select from "@radix-ui/react-select";
import { Check } from "lucide-react";
import { hasLocale, useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { localeMetadata, routing } from "@/i18n/routing";

function getUnlocalizedPathname(): string {
  const raw = window.location.pathname;
  for (const code of routing.locales) {
    const prefix = `/${code}`;
    if (raw === prefix) return "/";
    if (raw.startsWith(`${prefix}/`)) return raw.slice(prefix.length);
  }
  return raw || "/";
}

export function LocaleSwitcher() {
  const t = useTranslations("Controls");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleChange = (nextLocale: string) => {
    if (!hasLocale(routing.locales, nextLocale) || nextLocale === locale) {
      return;
    }
    const pathname = getUnlocalizedPathname();
    startTransition(() => {
      router.replace(pathname, { locale: nextLocale });
    });
  };

  const currentMeta = localeMetadata[locale];

  return (
    <Select.Root
      value={locale}
      onValueChange={handleChange}
      disabled={isPending}
    >
      <Select.Trigger
        aria-label={t("changeLanguage")}
        className="press-feedback bg-accent text-primary-foreground hover:bg-accent/80 focus-visible:ring-ring inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-xs p-0 text-[11px] leading-none font-medium tracking-tight select-none focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
      >
        <span>{currentMeta.shortLabel}</span>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          align="end"
          sideOffset={6}
          className="border-accent/25 bg-popover text-popover-foreground z-50 min-w-32 overflow-hidden rounded-md border p-1 shadow-md"
        >
          <Select.Viewport>
            {routing.locales.map((code) => (
              <Select.Item
                key={code}
                value={code}
                className="data-[highlighted]:bg-accent/10 data-[highlighted]:text-accent-chrome relative flex cursor-pointer items-center justify-between gap-3 rounded-sm px-2 py-1.5 text-sm outline-none select-none"
              >
                <Select.ItemText>
                  {localeMetadata[code].nativeName}
                </Select.ItemText>
                <Select.ItemIndicator>
                  <Check className="text-accent size-3.5" aria-hidden />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
