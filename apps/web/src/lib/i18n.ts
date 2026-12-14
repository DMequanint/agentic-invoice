import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, parseLocale, type Locale } from "@invoice/domain";
import { LOCALE_COOKIE, LOCALE_HEADER } from "./locale-messages";

function cookieValue(cookieHeader: string | null, name: string): string | undefined {
  return cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function localeFromAcceptLanguage(value: string | null): Locale {
  if (!value) return DEFAULT_LOCALE;
  const candidates = value
    .split(",")
    .map((part) => {
      const [tag, quality] = part.trim().split(";q=");
      return { tag: tag ?? "", quality: quality === undefined ? 1 : Number(quality) };
    })
    .filter((candidate) => candidate.quality > 0)
    .sort((left, right) => right.quality - left.quality);
  for (const candidate of candidates) {
    const locale = parseLocale(candidate.tag);
    if (locale !== DEFAULT_LOCALE) return locale;
  }
  return DEFAULT_LOCALE;
}

export function localeFromRequest(request: Request): Locale {
  const explicit =
    request.headers.get(LOCALE_HEADER) ?? cookieValue(request.headers.get("cookie"), LOCALE_COOKIE);
  return explicit
    ? parseLocale(explicit)
    : localeFromAcceptLanguage(request.headers.get("accept-language"));
}

export async function getServerLocale(): Promise<Locale> {
  const cookieStore = await cookies();
  const explicit = cookieStore.get(LOCALE_COOKIE)?.value;
  if (explicit) return parseLocale(explicit);
  const headerStore = await headers();
  return localeFromAcceptLanguage(headerStore.get("accept-language"));
}
