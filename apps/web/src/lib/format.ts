import { DEFAULT_LOCALE, currencyExponent, localeTag, type Locale } from "@invoice/domain";
import { formatUiMessage } from "./locale-messages";

export function formatMoney(
  minorUnits: string,
  currency: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const exponent = currencyExponent(currency);
  const value = Number(BigInt(minorUnits)) / 10 ** exponent;
  return new Intl.NumberFormat(localeTag(locale), { style: "currency", currency }).format(value);
}

export function formatDate(
  value: string | null | undefined,
  locale: Locale = DEFAULT_LOCALE,
): string {
  if (!value) return formatUiMessage("common.notAvailable", {}, locale);
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeTag(locale), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatDateTime(
  value: string | null | undefined,
  locale: Locale = DEFAULT_LOCALE,
): string {
  if (!value) return formatUiMessage("common.notAvailable", {}, locale);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeTag(locale), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatAge(value: string, locale: Locale = DEFAULT_LOCALE): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return formatUiMessage("age.justNow", {}, locale);
  if (minutes < 60) return formatUiMessage("age.minutes", { count: minutes }, locale);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return formatUiMessage("age.hours", { count: hours }, locale);
  const days = Math.floor(hours / 24);
  return formatUiMessage(days === 1 ? "age.day" : "age.days", { count: days }, locale);
}
