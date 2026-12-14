"use client";

import { SUPPORTED_LOCALES, parseLocale } from "@invoice/domain";
import { useLocale } from "@/components/locale-provider";
import { LOCALE_COOKIE, type UIKey } from "@/lib/locale-messages";

export function LocaleSwitcher() {
  const { locale, t } = useLocale();
  const current = parseLocale(locale);

  function onChange(next: string) {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    window.location.reload();
  }

  return (
    <label className="locale-switcher">
      <span className="small muted">{t("locale.label")}</span>
      <select value={current} onChange={(event) => onChange(event.target.value)}>
        {SUPPORTED_LOCALES.map((supported) => (
          <option key={supported} value={supported}>
            {t(`locale.${supported}` as UIKey)}
          </option>
        ))}
      </select>
    </label>
  );
}
