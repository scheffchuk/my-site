import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { GuestbookBoard } from "@/components/guestbook/guestbook-board";
import { routing } from "@/i18n/routing";
import { pageSeoMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/guestbook">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const title = t("guestbookTitle");
  const description = t("guestbookDescription");
  return {
    title,
    description,
    ...pageSeoMetadata({ locale, path: "/guestbook", title, description }),
  };
}

export default async function GuestbookPage({
  params,
}: PageProps<"/[locale]/guestbook">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);

  return (
    <div className="h-full p-2">
      <GuestbookBoard />
    </div>
  );
}
