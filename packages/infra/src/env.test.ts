import { afterEach, describe, expect, it, vi } from "vitest";
import { assertEnvironment, validateEnvironment, type EnvIssue } from "./env";

const productionEnv: Record<string, string> = {
  NODE_ENV: "production",
  BETTER_AUTH_SECRET: "a".repeat(40),
  BETTER_AUTH_URL: "https://app.example.com",
  INVOICE_DB_PATH: "/var/lib/agentic-invoice/app.db",
  S3_BUCKET: "invoices",
  METRICS_TOKEN: "metrics-token-123456",
};

function errors(env: Record<string, string | undefined>): EnvIssue[] {
  return validateEnvironment(env).filter((issue) => issue.severity === "error");
}

function errorKeys(env: Record<string, string | undefined>): string[] {
  return errors(env).map((issue) => issue.key);
}

describe("validateEnvironment", () => {
  it("accepts a complete production configuration", () => {
    expect(errors(productionEnv)).toEqual([]);
  });

  it("requires the auth secret in production", () => {
    expect(errorKeys({ ...productionEnv, BETTER_AUTH_SECRET: undefined })).toContain(
      "BETTER_AUTH_SECRET",
    );
  });

  it("rejects short or placeholder auth secrets", () => {
    expect(errorKeys({ ...productionEnv, BETTER_AUTH_SECRET: "short" })).toContain(
      "BETTER_AUTH_SECRET",
    );
    expect(
      errorKeys({
        ...productionEnv,
        BETTER_AUTH_SECRET: "replace-with-at-least-32-random-characters",
      }),
    ).toContain("BETTER_AUTH_SECRET");
  });

  it("does not block development when the secret is missing", () => {
    expect(errorKeys({ NODE_ENV: "development" })).not.toContain("BETTER_AUTH_SECRET");
  });

  it("requires https for non-local auth URLs in production", () => {
    expect(errorKeys({ ...productionEnv, BETTER_AUTH_URL: "http://app.example.com" })).toContain(
      "BETTER_AUTH_URL",
    );
    expect(errorKeys({ ...productionEnv, BETTER_AUTH_URL: "http://localhost:3000" })).toEqual([]);
    expect(errorKeys({ ...productionEnv, BETTER_AUTH_URL: "not a url" })).toContain(
      "BETTER_AUTH_URL",
    );
  });

  it("validates trusted auth origins", () => {
    expect(errorKeys({ ...productionEnv, BETTER_AUTH_TRUSTED_ORIGINS: "not-an-origin" })).toContain(
      "BETTER_AUTH_TRUSTED_ORIGINS",
    );
    expect(
      errorKeys({
        ...productionEnv,
        BETTER_AUTH_TRUSTED_ORIGINS:
          "https://app.example.com, https://*.example.com, http://localhost:3000",
      }),
    ).toEqual([]);
  });

  it("validates auth email settings", () => {
    expect(errorKeys({ ...productionEnv, AUTH_EMAIL_WEBHOOK_URL: "not-a-url" })).toContain(
      "AUTH_EMAIL_WEBHOOK_URL",
    );
    expect(errorKeys({ ...productionEnv, AUTH_EMAIL_WEBHOOK_TOKEN: "token" })).toContain(
      "AUTH_EMAIL_WEBHOOK_TOKEN",
    );
    expect(errorKeys({ ...productionEnv, AUTH_REQUIRE_EMAIL_VERIFICATION: "yes" })).toContain(
      "AUTH_REQUIRE_EMAIL_VERIFICATION",
    );
    expect(errorKeys({ ...productionEnv, AUTH_REQUIRE_EMAIL_VERIFICATION: "true" })).toContain(
      "AUTH_EMAIL_WEBHOOK_URL",
    );
    expect(
      errorKeys({
        ...productionEnv,
        AUTH_EMAIL_WEBHOOK_URL: "https://mail.example.com/send",
        AUTH_REQUIRE_EMAIL_VERIFICATION: "true",
      }),
    ).toEqual([]);
  });

  it("validates AI provider settings", () => {
    expect(errorKeys({ ...productionEnv, AI_BASE_URL: "not-a-url", AI_MODEL: "m" })).toContain(
      "AI_BASE_URL",
    );
    expect(errorKeys({ ...productionEnv, AI_BASE_URL: "https://llm.example.com" })).toContain(
      "AI_MODEL",
    );
    expect(errorKeys({ ...productionEnv, AI_TIMEOUT_MS: "0" })).toContain("AI_TIMEOUT_MS");
    expect(
      errorKeys({
        ...productionEnv,
        AI_BASE_URL: "https://llm.example.com",
        AI_MODEL: "m",
        AI_TIMEOUT_MS: "15000",
      }),
    ).toEqual([]);
  });

  it("requires Inngest keys when Inngest is enabled outside dev mode", () => {
    const env = {
      ...productionEnv,
      INNGEST_ENABLED: "true",
      INNGEST_EVENT_KEY: undefined,
      INNGEST_SIGNING_KEY: undefined,
    };
    expect(errorKeys(env)).toEqual(
      expect.arrayContaining(["INNGEST_EVENT_KEY", "INNGEST_SIGNING_KEY"]),
    );
    expect(errorKeys({ ...env, INNGEST_DEV: "1" })).toEqual([]);
  });

  it("validates S3 settings as a group", () => {
    expect(
      errorKeys({ ...productionEnv, S3_ACCESS_KEY_ID: "key", S3_SECRET_ACCESS_KEY: undefined }),
    ).toContain("S3_ACCESS_KEY_ID");
    expect(errorKeys({ ...productionEnv, S3_ENDPOINT: "ftp://minio" })).toContain("S3_ENDPOINT");
    expect(
      errorKeys({
        ...productionEnv,
        S3_ACCESS_KEY_ID: "key",
        S3_SECRET_ACCESS_KEY: "secret",
        S3_ENDPOINT: "https://minio.example.com",
      }),
    ).toEqual([]);
  });

  it("validates supplier directory settings", () => {
    expect(
      errorKeys({ ...productionEnv, SUPPLIER_DIRECTORY_URL: "https://erp.example.com" }),
    ).toContain("SUPPLIER_DIRECTORY_TOKEN");
    expect(
      errorKeys({
        ...productionEnv,
        SUPPLIER_DIRECTORY_URL: "https://erp.example.com",
        SUPPLIER_DIRECTORY_TOKEN: "token",
        SUPPLIER_DIRECTORY_TIMEOUT_MS: "0",
      }),
    ).toContain("SUPPLIER_DIRECTORY_TIMEOUT_MS");
    expect(
      errorKeys({
        ...productionEnv,
        SUPPLIER_DIRECTORY_URL: "https://erp.example.com",
        SUPPLIER_DIRECTORY_TOKEN: "token",
        SUPPLIER_DIRECTORY_TIMEOUT_MS: "10000",
      }),
    ).toEqual([]);
  });

  it("validates rate limit settings", () => {
    expect(errorKeys({ ...productionEnv, RATE_LIMIT_MAX: "0" })).toContain("RATE_LIMIT_MAX");
    expect(errorKeys({ ...productionEnv, RATE_LIMIT_WINDOW_MS: "abc" })).toContain(
      "RATE_LIMIT_WINDOW_MS",
    );
    expect(
      errorKeys({
        ...productionEnv,
        RATE_LIMIT_WINDOW_MS: "60000",
        RATE_LIMIT_MAX: "120",
        RATE_LIMIT_ANON_MAX: "300",
      }),
    ).toEqual([]);
  });

  it("rejects weak metrics tokens", () => {
    expect(errorKeys({ ...productionEnv, METRICS_TOKEN: "short" })).toContain("METRICS_TOKEN");
  });

  it("warns about production gaps without failing", () => {
    const issues = validateEnvironment({ NODE_ENV: "production" });
    expect(issues.some((issue) => issue.key === "S3_BUCKET" && issue.severity === "warning")).toBe(
      true,
    );
    expect(
      issues.some((issue) => issue.key === "METRICS_TOKEN" && issue.severity === "warning"),
    ).toBe(true);
  });
});

describe("assertEnvironment", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("throws with failing keys but never with secret values", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const secret = "super-secret-short";
    expect(() => assertEnvironment({ NODE_ENV: "production", BETTER_AUTH_SECRET: secret })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
    try {
      assertEnvironment({ NODE_ENV: "production", BETTER_AUTH_SECRET: secret });
    } catch (error) {
      expect((error as Error).message).not.toContain(secret);
    }
  });

  it("does not throw for a valid development configuration", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => assertEnvironment({ NODE_ENV: "development" })).not.toThrow();
  });
});
