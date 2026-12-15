import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PhotoGallery } from "@/components/photos/photo-gallery";
import { routing } from "@/i18n/routing";
import { pageSeoMetadata } from "@/lib/seo";
import { photoBySlug, photos } from "@/lib/photos";

export function generateStaticParams() {
  return photos.map((photo) => ({ slug: photo.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/photos/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const [tMeta, tPhotos] = await Promise.all([
    getTranslations({ locale, namespace: "Metadata" }),
    getTranslations({ locale, namespace: "Photos.titles" }),
  ]);
  const photo = photoBySlug(slug);
  if (!photo) {
    return { title: tMeta("photoFallbackTitle") };
  }
  const title = tMeta("photoTitle", { title: tPhotos(photo.slug) });
  return {
    title,
    // Photo pages have no description of their own; the layout's
    // homeDescription is inherited for <meta name="description"> and Open Graph.
    ...pageSeoMetadata({ locale, path: `/photos/${photo.slug}`, title }),
  };
}

export default async function PhotoPage({
  params,
}: PageProps<"/[locale]/photos/[slug]">) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);

  const photo = photoBySlug(slug);
  if (!photo) {
    notFound();
  }

  return <PhotoGallery initialIndex={photos.indexOf(photo)} />;
}
