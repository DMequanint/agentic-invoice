"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Locale, Translator } from "@invoice/domain";
import { uiTranslator, type UIKey } from "@/lib/locale-messages";

interface LocaleContextValue {
  locale: Locale;
  t: Translator<UIKey>;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: uiTranslator(locale) }), [locale]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) throw new Error("LocaleProvider is missing");
  return context;
}
