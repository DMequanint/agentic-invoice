import { NextResponse } from "next/server";
import {
  AppError,
  ErrorCode,
  appError,
  asUUID,
  badRequestError,
  localizeError,
  translateError,
  type Locale,
  type Principal,
  type UUID,
} from "@invoice/domain";
import { SpanStatusCode } from "@opentelemetry/api";
import { logger, newCorrelationId, withSpan } from "@invoice/infra";
import { getServiceContext, type ServiceContext } from "@invoice/services";
import { betterPrincipal } from "@/lib/auth";
import { localeFromRequest } from "@/lib/i18n";
import { FixedWindowRateLimiter, clientKey } from "@/lib/rate-limit";
import { readJsonObject } from "@/lib/request-body";
import { recordHttpRequest, routeTemplate } from "@/lib/route-metrics";

export const runtime = "nodejs";

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const rateLimitWindowMs = positiveInteger(process.env.RATE_LIMIT_WINDOW_MS, 60_000);
const anonymousLimiter = new FixedWindowRateLimiter({
  windowMs: rateLimitWindowMs,
  max: positiveInteger(process.env.RATE_LIMIT_ANON_MAX, 300),
});
const principalLimiter = new FixedWindowRateLimiter({
  windowMs: rateLimitWindowMs,
  max: positiveInteger(process.env.RATE_LIMIT_MAX, 120),
});

function enforceRateLimit(limiter: FixedWindowRateLimiter, key: string, locale: Locale): void {
  const decision = limiter.check(key);
  if (decision.allowed) return;
  throw appError(
    ErrorCode.RATE_LIMITED,
    429,
    "error.rateLimited",
    { retryAfterSeconds: decision.retryAfterSeconds },
    { retryAfterSeconds: decision.retryAfterSeconds },
    locale,
  );
}

export interface RequestContext {
  principal: Principal;
  correlationId: string;
  locale: Locale;
  services: ServiceContext;
}

export async function requestContext(request: Request): Promise<RequestContext> {
  return {
    principal: await betterPrincipal(),
    correlationId: request.headers.get("x-correlation-id") ?? newCorrelationId(),
    locale: localeFromRequest(request),
    services: getServiceContext(),
  };
}

export function pathId(value: string): UUID {
  return asUUID(value);
}

export function idempotencyKey(request: Request): string {
  const key = request.headers.get("idempotency-key");
  if (!key || key.trim() === "") {
    throw badRequestError("error.idempotencyKeyRequired", {}, {}, localeFromRequest(request));
  }
  return key;
}

export function expectedVersion(request: Request): number {
  const locale = localeFromRequest(request);
  const header = request.headers.get("if-match");
  if (!header) throw badRequestError("error.ifMatchRequired", {}, {}, locale);
  const parsed = Number(header.replace(/^W\//, "").replace(/"/g, "").trim());
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw badRequestError("error.invalidIfMatch", {}, {}, locale);
  }
  return parsed;
}

export async function jsonBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  return readJsonObject<T>(request, localeFromRequest(request));
}

function responseHeaders(correlationId: string): Record<string, string> {
  return { "x-correlation-id": correlationId, "cache-control": "no-store" };
}

export function respond(correlationId: string, data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: responseHeaders(correlationId) });
}

export function failure(
  correlationId: string,
  error: unknown,
  locale: Locale = "de",
): NextResponse {
  if (error instanceof AppError) {
    const headers = responseHeaders(correlationId);
    if (error.code === ErrorCode.RATE_LIMITED) {
      const retryAfter = Number(error.details.retryAfterSeconds);
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        headers["retry-after"] = String(Math.ceil(retryAfter));
      }
    }
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: localizeError(error, locale),
          details: error.details,
          correlationId,
        },
      },
      { status: error.status, headers },
    );
  }
  logger.error("api.unhandled_error", {
    correlationId,
    error: error instanceof Error ? error.message : String(error),
  });
  return NextResponse.json(
    {
      error: {
        code: ErrorCode.INTERNAL,
        message: translateError("error.internal", {}, locale),
        correlationId,
      },
    },
    { status: 500, headers: responseHeaders(correlationId) },
  );
}

export function route<T extends unknown[]>(
  handler: (context: RequestContext, request: Request, ...args: T) => unknown,
  status = 200,
) {
  return async (request: Request, ...args: T): Promise<NextResponse> => {
    const started = performance.now();
    const pathname = new URL(request.url).pathname;
    const method = request.method.toUpperCase();
    let context: RequestContext | undefined;
    let response: NextResponse | undefined;
    await withSpan(
      `${method} ${routeTemplate(pathname)}`,
      { "http.request.method": method, "url.path": pathname },
      async (span) => {
        try {
          enforceRateLimit(anonymousLimiter, clientKey(request), localeFromRequest(request));
          context = await requestContext(request);
          span.setAttribute("tenant.id", context.principal.tenantId);
          enforceRateLimit(
            principalLimiter,
            `${context.principal.tenantId}:${context.principal.userId}`,
            context.locale,
          );
          const result = await handler(context, request, ...args);
          response = respond(context.correlationId, result ?? null, status);
        } catch (error) {
          response = failure(context?.correlationId ?? newCorrelationId(), error, context?.locale);
        }
        span.setAttribute("http.response.status_code", response.status);
        if (response.status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
      },
    );
    recordHttpRequest(method, pathname, response!.status, performance.now() - started);
    return response!;
  };
}
