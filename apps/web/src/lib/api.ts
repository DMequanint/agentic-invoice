import { NextResponse } from "next/server";
import {
  AppError,
  ErrorCode,
  asUUID,
  badRequestError,
  localizeError,
  translateError,
  type Locale,
  type Principal,
  type UUID,
} from "@invoice/domain";
import { logger, newCorrelationId } from "@invoice/infra";
import { getServiceContext, type ServiceContext } from "@invoice/services";
import { betterPrincipal } from "@/lib/auth";
import { localeFromRequest } from "@/lib/i18n";

export const runtime = "nodejs";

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
  try {
    const value = (await request.json()) as T;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("invalid body");
    }
    return value;
  } catch {
    throw badRequestError("error.invalidJson", {}, {}, localeFromRequest(request));
  }
}

export function respond(correlationId: string, data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "x-correlation-id": correlationId } });
}

export function failure(
  correlationId: string,
  error: unknown,
  locale: Locale = "de",
): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: localizeError(error, locale),
          details: error.details,
          correlationId,
        },
      },
      { status: error.status, headers: { "x-correlation-id": correlationId } },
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
    { status: 500, headers: { "x-correlation-id": correlationId } },
  );
}

export function route<T extends unknown[]>(
  handler: (context: RequestContext, request: Request, ...args: T) => unknown,
  status = 200,
) {
  return async (request: Request, ...args: T): Promise<NextResponse> => {
    let context: RequestContext | undefined;
    try {
      context = await requestContext(request);
      const result = await handler(context, request, ...args);
      return respond(context.correlationId, result ?? null, status);
    } catch (error) {
      return failure(context?.correlationId ?? newCorrelationId(), error, context?.locale);
    }
  };
}
