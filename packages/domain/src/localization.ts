export const SUPPORTED_LOCALES = ["de", "en", "fr"] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export type Locale = SupportedLocale | (string & {});

export const DEFAULT_LOCALE: SupportedLocale = "de";

export const LOCALE_TAGS: Readonly<Record<SupportedLocale, string>> = Object.freeze({
  de: "de-DE",
  en: "en-GB",
  fr: "fr-FR",
});

export type MessageParams = Record<string, string | number>;
export type MessageCatalog<Key extends string = string> = Readonly<Record<Key, string>>;
export type LocalizedCatalog<Key extends string = string> = Readonly<
  Record<SupportedLocale, MessageCatalog<Key>>
>;
export type Translator<Key extends string = string> = (key: Key, params?: MessageParams) => string;

export function isSupportedLocale(value: string): value is SupportedLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function parseLocale(value?: string | null): Locale {
  if (!value) return DEFAULT_LOCALE;
  const normalized = value.trim().toLowerCase().replace("_", "-");
  const base = normalized.split("-")[0] ?? DEFAULT_LOCALE;
  return isSupportedLocale(base) ? base : DEFAULT_LOCALE;
}

export function localeTag(locale: Locale): string {
  const parsed = parseLocale(locale);
  return isSupportedLocale(parsed) ? LOCALE_TAGS[parsed] : parsed;
}

export function interpolate(template: string, params: MessageParams = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    params[key] === undefined ? match : String(params[key]),
  );
}

export function defineCatalogs<Key extends string>(
  catalogs: Record<SupportedLocale, MessageCatalog<Key>>,
): LocalizedCatalog<Key> {
  return Object.freeze(catalogs);
}

export function createTranslator<Key extends string>(
  catalogs: LocalizedCatalog<Key>,
  locale: Locale = DEFAULT_LOCALE,
): Translator<Key> {
  const selected = parseLocale(locale);
  const catalog = isSupportedLocale(selected) ? catalogs[selected] : catalogs[DEFAULT_LOCALE];
  return (key, params) => interpolate(catalog[key] ?? String(key), params);
}
