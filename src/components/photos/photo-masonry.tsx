"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { LightboxTrigger } from "@/components/ui/lightbox";
import { AppearanceSwitcher } from "@/components/appearance-switcher";
import { AccentSwitcher } from "@/components/accent-switcher";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Link } from "@/i18n/navigation";
import { photos } from "@/lib/photos";

export function PhotoMasonry() {
  const t = useTranslations("Photos");
  const quoteLine2 = t("quoteLine2");

  return (
    <div className="columns-1 gap-2 px-8 py-4 min-[500px]:columns-2 min-[700px]:columns-3 min-[1100px]:columns-4 sm:px-4">
      <div className="border-accent mb-2 flex h-96 break-inside-avoid flex-col justify-between rounded border px-4 pt-2 pb-5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col items-start gap-2">
            <h1 className="text-accent-chrome font-medium tracking-tight">
              {t("heading")}
            </h1>
            <Link
              href="/"
              className="text-accent-chrome-muted decoration-accent/30 hover:decoration-accent/60 focus-visible:ring-ring rounded-sm text-sm underline underline-offset-4 transition-opacity duration-150 ease-out hover:opacity-70 focus-visible:ring-2 focus-visible:outline-none active:opacity-70"
            >
              {t("takeMeHome")}
            </Link>
          </div>
          <div className="flex items-center gap-1">
            <LocaleSwitcher />
            <AppearanceSwitcher />
            <AccentSwitcher />
          </div>
        </div>
        <p className="text-accent-chrome-muted text-sm text-pretty">
          {t("quoteLine1")}
          {quoteLine2 ? (
            <>
              <br />
              {quoteLine2}
            </>
          ) : null}
        </p>
      </div>
      {photos.map((photo) => (
        <LightboxTrigger
          key={photo.slug}
          itemId={photo.src}
          className="press-feedback border-accent/20 focus-visible:ring-ring focus-visible:ring-offset-background mb-2 block w-full cursor-zoom-in break-inside-avoid overflow-hidden rounded-lg border focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          {({ imageRef }) => (
            <Image
              ref={imageRef}
              src={photo.src}
              alt={t(`titles.${photo.slug}`)}
              width={photo.width}
              height={photo.height}
              className="h-auto w-full"
              sizes="(max-width: 499px) 100vw, (max-width: 699px) 50vw, (max-width: 1099px) 33vw, 25vw"
            />
          )}
        </LightboxTrigger>
      ))}
    </div>
  );
}
