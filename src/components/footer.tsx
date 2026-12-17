import { useTranslations } from "next-intl";

const CURRENT_YEAR = new Date().getFullYear();

const Footer = () => {
  const t = useTranslations("Footer");

  return (
    <footer className="text-accent-chrome-muted py-6 text-sm">
      <div className="">
        <div className="col-start-2 grid grid-cols-[auto_1fr_auto] items-center gap-x-4">
          <span>{t("copyright", { year: CURRENT_YEAR })}</span>
          <p className="whitespace-nowrap">{t("tagline")}</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
