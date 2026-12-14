import type { Metadata } from "next";
import Link from "next/link";
import { parseLocale } from "@invoice/domain";
import { AuthControls } from "@/components/auth-controls";
import { LocaleProvider } from "@/components/locale-provider";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { getServerLocale } from "@/lib/i18n";
import { uiTranslator } from "@/lib/locale-messages";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = uiTranslator(locale);
  return { title: t("metadata.title"), description: t("metadata.description") };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getServerLocale();
  const t = uiTranslator(locale);
  return (
    <html lang={parseLocale(locale)}>
      <body>
        <LocaleProvider locale={locale}>
          <a className="skip-link" href="#main-content">
            {t("nav.skipToContent")}
          </a>
          <header className="site-header">
            <strong>Agentic Invoice</strong>
            <nav>
              <Link href="/cases">{t("nav.cases")}</Link>
              <Link href="/supplier-changes">{t("nav.supplierChanges")}</Link>
              <Link href="/payments">{t("nav.payments")}</Link>
              <Link href="/upload">{t("nav.upload")}</Link>
              <Link href="/betrieb">{t("nav.operations")}</Link>
            </nav>
            <div className="auth-controls">
              <AuthControls />
              <LocaleSwitcher />
            </div>
          </header>
          <main id="main-content">{children}</main>
        </LocaleProvider>
      </body>
    </html>
  );
}
