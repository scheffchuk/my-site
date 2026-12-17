"use client";

import { useTranslations } from "next-intl";
import { LightboxGallery, LightboxRoot } from "@/components/ui/lightbox";
import { photos } from "@/lib/photos";
import { PhotoMasonry } from "./photo-masonry";

export function PhotoGallery({ initialIndex }: { initialIndex?: number }) {
  const t = useTranslations("Photos");

  const items = photos.map((photo) => {
    const title = t(`titles.${photo.slug}`);
    const takenAt = "takenAt" in photo ? photo.takenAt : undefined;
    return {
      id: photo.src,
      src: photo.src,
      thumb: photo.src,
      alt: title,
      caption: takenAt ? `${title} · ${takenAt}` : title,
      width: photo.width,
      height: photo.height,
    };
  });

  return (
    <LightboxRoot
      defaultOpen={initialIndex !== undefined}
      defaultValue={
        initialIndex !== undefined ? items[initialIndex]?.id : undefined
      }
      itemIds={items.map((item) => item.id)}
      scrollTriggerIntoView={[
        { type: "onChange", behavior: "instant" },
        { type: "onOpenComplete", behavior: "instant" },
      ]}
    >
      <main className="min-h-dvh">
        <PhotoMasonry />
      </main>
      <LightboxGallery
        items={items}
        ariaLabel={t("viewerAriaLabel")}
        labels={{
          close: t("lightbox.close"),
          zoomIn: t("lightbox.zoomIn"),
          zoomOut: t("lightbox.zoomOut"),
          thumbnails: t("lightbox.thumbnails"),
          fullSizeImages: t("lightbox.fullSizeImages"),
          switchToTheater: t("lightbox.switchToTheater"),
          switchToPeek: t("lightbox.switchToPeek"),
          counter: (current, total) =>
            t("lightbox.counter", { current, total }),
        }}
        portalProps={
          initialIndex !== undefined
            ? { container: null, className: "relative z-50" }
            : undefined
        }
      />
    </LightboxRoot>
  );
}
