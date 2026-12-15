import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PhotoGallery } from "@/components/photos/photo-gallery";
import { routing } from "@/i18n/routing";
import { pageSeoMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/photos">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const title = t("photosTitle");
  const description = t("photosDescription");
  return {
    title,
    description,
    ...pageSeoMetadata({ locale, path: "/photos", title, description }),
  };
}

export default async function PhotosPage({
  params,
}: PageProps<"/[locale]/photos">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);

  return <PhotoGallery />;
}
