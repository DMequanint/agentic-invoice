import { beforeEach, describe, expect, it, vi } from "vitest";
import { asUUID, forbiddenError, unauthorizedError } from "@invoice/domain";
import { betterPrincipal } from "@/lib/auth";
import { expectedVersion, idempotencyKey, route } from "./api";

vi.mock("@/lib/auth", () => ({ betterPrincipal: vi.fn() }));
vi.mock("@/lib/i18n", () => ({ localeFromRequest: () => "en" }));
vi.mock("@invoice/services", () => ({ getServiceContext: () => ({}) }));

const principal = {
  tenantId: asUUID("10000000-0000-4000-8000-000000000001"),
  userId: asUUID("20000000-0000-4000-8000-000000000001"),
  roles: ["viewer" as const, "reviewer" as const],
};

function request(path = "/api/v1/cases", init: RequestInit = {}): Request {
  return new Request(`http://localhost${path}`, init);
}

beforeEach(() => {
  vi.mocked(betterPrincipal).mockResolvedValue(principal);
});

describe("route wrapper", () => {
  it("returns the handler result with correlation and no-store headers", async () => {
    const handler = route(async () => ({ ok: true }), 201);
    const response = await handler(request());
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-correlation-id")).toMatch(/^corr_/);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("reuses the incoming correlation id", async () => {
    const handler = route(async () => null);
    const response = await handler(
      request("/api/v1/cases", { headers: { "x-correlation-id": "abc" } }),
    );
    expect(response.headers.get("x-correlation-id")).toBe("abc");
  });

  it("maps domain errors to machine-readable responses", async () => {
    const handler = route(async () => {
      throw forbiddenError("error.missingRole", { role: "admin" }, {}, "en");
    });
    const response = await handler(request());
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.message).toContain("admin");
  });

  it("returns 401 when authentication fails", async () => {
    vi.mocked(betterPrincipal).mockRejectedValueOnce(unauthorizedError("error.unauthorized"));
    const handler = route(async () => {
      throw new Error("should not run");
    });
    const response = await handler(request());
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("rate limits by principal and returns retry-after", async () => {
    const limitedPrincipal = {
      ...principal,
      userId: asUUID("20000000-0000-4000-8000-000000000099"),
    };
    vi.mocked(betterPrincipal).mockResolvedValue(limitedPrincipal);
    const handler = route(async () => ({ ok: true }));
    for (let index = 0; index < 120; index += 1) {
      expect((await handler(request())).status).toBe(200);
    }
    const blocked = await handler(request());
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    const body = (await blocked.json()) as { error: { code: string } };
    expect(body.error.code).toBe("RATE_LIMITED");
  });
});

describe("request header helpers", () => {
  it("parses If-Match versions", () => {
    expect(expectedVersion(request("/", { headers: { "if-match": 'W/"7"' } }))).toBe(7);
    expect(() => expectedVersion(request())).toThrow(/If-Match/);
    expect(() => expectedVersion(request("/", { headers: { "if-match": "0" } }))).toThrow(
      /If-Match/,
    );
  });

  it("requires an idempotency key", () => {
    expect(idempotencyKey(request("/", { headers: { "idempotency-key": "key-1" } }))).toBe("key-1");
    expect(() => idempotencyKey(request())).toThrow(/Idempotency-Key/);
  });
});
