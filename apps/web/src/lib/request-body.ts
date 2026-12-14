import { AppError, ErrorCode, appError, badRequestError, type Locale } from "@invoice/domain";

export const MAX_JSON_BODY_BYTES = 1024 * 1024;

function tooLarge(locale: Locale, maxBytes: number) {
  return appError(
    ErrorCode.FILE_TOO_LARGE,
    413,
    "error.document.tooLarge",
    { maxBytes },
    {},
    locale,
  );
}

async function readBodyWithLimit(
  request: Request,
  locale: Locale,
  maxBytes: number,
): Promise<string> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const parsed = Number(declared);
    if (Number.isFinite(parsed) && parsed > maxBytes) {
      throw tooLarge(locale, maxBytes);
    }
  }
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw tooLarge(locale, maxBytes);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(merged);
}

export async function readJsonObject<T>(
  request: Request,
  locale: Locale,
  maxBytes: number = MAX_JSON_BODY_BYTES,
): Promise<T> {
  let raw: string;
  try {
    raw = await readBodyWithLimit(request, locale, maxBytes);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw badRequestError("error.invalidJson", {}, {}, locale);
  }
  try {
    const value = JSON.parse(raw) as T;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("invalid body shape");
    }
    return value;
  } catch {
    throw badRequestError("error.invalidJson", {}, {}, locale);
  }
}
