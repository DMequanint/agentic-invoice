import { logger } from "./logger";

export type EnvSeverity = "error" | "warning";

export interface EnvIssue {
  key: string;
  severity: EnvSeverity;
  message: string;
}

const PLACEHOLDER_SECRETS = new Set([
  "replace-with-at-least-32-random-characters",
  "local-development-secret-change-me-0123456789",
  "changeme",
  "secret",
]);

function present(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== "";
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isLoopback(url: URL): boolean {
  return ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
}

function isValidOriginPattern(value: string): boolean {
  const candidate = value.replace("://*.", "://wildcard.");
  try {
    const url = new URL(candidate);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

function positiveInteger(value: string | undefined): boolean {
  if (!present(value)) return false;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0;
}

export function validateEnvironment(env: Record<string, string | undefined>): EnvIssue[] {
  const production = env.NODE_ENV === "production";
  const issues: EnvIssue[] = [];
  const error = (key: string, message: string) => issues.push({ key, severity: "error", message });
  const warning = (key: string, message: string) =>
    issues.push({ key, severity: "warning", message });

  const secret = env.BETTER_AUTH_SECRET;
  if (!present(secret)) {
    if (production) error("BETTER_AUTH_SECRET", "is required in production");
    else warning("BETTER_AUTH_SECRET", "not set; a development fallback secret is used");
  } else {
    if (secret.length < 32) error("BETTER_AUTH_SECRET", "must be at least 32 characters");
    if (PLACEHOLDER_SECRETS.has(secret.trim())) {
      error("BETTER_AUTH_SECRET", "must not be the example placeholder value");
    }
  }

  const authUrl = env.BETTER_AUTH_URL;
  if (!present(authUrl)) {
    if (production) error("BETTER_AUTH_URL", "is required in production");
  } else if (!isValidUrl(authUrl)) {
    error("BETTER_AUTH_URL", "must be a valid http(s) URL");
  } else if (
    production &&
    new URL(authUrl).protocol !== "https:" &&
    !isLoopback(new URL(authUrl))
  ) {
    error("BETTER_AUTH_URL", "must use https outside localhost in production");
  }

  if (present(env.BETTER_AUTH_TRUSTED_ORIGINS)) {
    const origins = env.BETTER_AUTH_TRUSTED_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
    if (origins.some((origin) => !isValidOriginPattern(origin))) {
      error("BETTER_AUTH_TRUSTED_ORIGINS", "entries must be http(s) origins");
    }
  }

  for (const key of ["AUTH_REQUIRE_EMAIL_VERIFICATION", "EMAIL_REQUIRE_SENDER_AUTH"]) {
    if (present(env[key]) && !["true", "false"].includes(env[key])) {
      error(key, 'must be "true" or "false"');
    }
  }
  if (present(env.AUTH_EMAIL_WEBHOOK_URL)) {
    if (!isValidUrl(env.AUTH_EMAIL_WEBHOOK_URL)) {
      error("AUTH_EMAIL_WEBHOOK_URL", "must be a valid http(s) URL");
    }
  } else if (production) {
    if (env.AUTH_REQUIRE_EMAIL_VERIFICATION === "true") {
      error("AUTH_EMAIL_WEBHOOK_URL", "is required when AUTH_REQUIRE_EMAIL_VERIFICATION=true");
    } else {
      warning("AUTH_EMAIL_WEBHOOK_URL", "not set; verification and reset emails are disabled");
    }
  }
  if (present(env.AUTH_EMAIL_WEBHOOK_TOKEN) && !present(env.AUTH_EMAIL_WEBHOOK_URL)) {
    error("AUTH_EMAIL_WEBHOOK_TOKEN", "requires AUTH_EMAIL_WEBHOOK_URL");
  }

  if (present(env.AI_BASE_URL)) {
    if (!isValidUrl(env.AI_BASE_URL)) error("AI_BASE_URL", "must be a valid http(s) URL");
    if (!present(env.AI_MODEL)) error("AI_MODEL", "is required when AI_BASE_URL is set");
  }
  if (present(env.AI_TIMEOUT_MS) && !positiveInteger(env.AI_TIMEOUT_MS)) {
    error("AI_TIMEOUT_MS", "must be a positive integer");
  }

  if (present(env.OTEL_EXPORTER_OTLP_ENDPOINT) && !isValidUrl(env.OTEL_EXPORTER_OTLP_ENDPOINT)) {
    error("OTEL_EXPORTER_OTLP_ENDPOINT", "must be a valid http(s) URL");
  }

  if (env.INNGEST_ENABLED === "true") {
    const devMode = env.INNGEST_DEV === "1";
    for (const key of ["INNGEST_EVENT_KEY", "INNGEST_SIGNING_KEY"]) {
      if (!present(env[key])) {
        if (production && !devMode) error(key, "is required when INNGEST_ENABLED=true");
        else if (!devMode) warning(key, "is missing while INNGEST_ENABLED=true");
      }
    }
  }

  const s3Keys = ["S3_BUCKET", "S3_ENDPOINT", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
  const s3Configured = s3Keys.some((key) => present(env[key]));
  if (s3Configured) {
    if (!present(env.S3_BUCKET)) error("S3_BUCKET", "is required when any S3 setting is present");
    if (present(env.S3_ENDPOINT) && !isValidUrl(env.S3_ENDPOINT)) {
      error("S3_ENDPOINT", "must be a valid http(s) URL");
    }
    const hasAccessKey = present(env.S3_ACCESS_KEY_ID);
    const hasSecretKey = present(env.S3_SECRET_ACCESS_KEY);
    if (hasAccessKey !== hasSecretKey) {
      error("S3_ACCESS_KEY_ID", "and S3_SECRET_ACCESS_KEY must be set together");
    }
    if (present(env.S3_FORCE_PATH_STYLE) && !["true", "false"].includes(env.S3_FORCE_PATH_STYLE)) {
      error("S3_FORCE_PATH_STYLE", 'must be "true" or "false"');
    }
  }

  if (present(env.SUPPLIER_DIRECTORY_URL)) {
    if (!isValidUrl(env.SUPPLIER_DIRECTORY_URL)) {
      error("SUPPLIER_DIRECTORY_URL", "must be a valid http(s) URL");
    }
    if (!present(env.SUPPLIER_DIRECTORY_TOKEN)) {
      error("SUPPLIER_DIRECTORY_TOKEN", "is required when SUPPLIER_DIRECTORY_URL is set");
    }
  }
  if (
    present(env.SUPPLIER_DIRECTORY_TIMEOUT_MS) &&
    !positiveInteger(env.SUPPLIER_DIRECTORY_TIMEOUT_MS)
  ) {
    error("SUPPLIER_DIRECTORY_TIMEOUT_MS", "must be a positive integer");
  }

  for (const key of ["FIELD_ENCRYPTION_KEY", "FIELD_ENCRYPTION_KEYS"]) {
    if (key === "FIELD_ENCRYPTION_KEY" && !present(env[key])) continue;
    const entries = present(env[key]) ? (env[key] as string).split(",") : [];
    const invalid =
      key === "FIELD_ENCRYPTION_KEY"
        ? Buffer.from(env[key] as string, "base64").length !== 32
        : entries.some((entry) => Buffer.from(entry.trim(), "base64").length !== 32);
    if (invalid) error(key, "must contain 32 base64-encoded bytes per key");
  }

  if (present(env.METRICS_TOKEN) && env.METRICS_TOKEN.length < 16) {
    error("METRICS_TOKEN", "must be at least 16 characters");
  }

  for (const key of [
    "RATE_LIMIT_WINDOW_MS",
    "RATE_LIMIT_MAX",
    "RATE_LIMIT_ANON_MAX",
    "WORKER_METRICS_PORT",
  ]) {
    if (present(env[key]) && !positiveInteger(env[key])) {
      error(key, "must be a positive integer");
    }
  }

  for (const key of [
    "RETENTION_IDEMPOTENCY_DAYS",
    "RETENTION_REJECTED_EMAIL_DAYS",
    "RETENTION_DOCUMENT_DAYS",
    "RETENTION_AUDIT_DAYS",
  ]) {
    const value = env[key];
    if (value === undefined || value.trim() === "") continue;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) {
      error(key, "must be a non-negative integer");
    }
  }

  if (production) {
    if (!present(env.INVOICE_DB_PATH)) {
      warning("INVOICE_DB_PATH", "not set; using the default local database path");
    }
    if (!present(env.S3_BUCKET)) {
      warning("S3_BUCKET", "not set; using local filesystem object storage");
    }
    if (!present(env.METRICS_TOKEN)) {
      warning("METRICS_TOKEN", "not set; the /api/metrics endpoint is disabled");
    }
    if (!present(env.FIELD_ENCRYPTION_KEY) && !present(env.FIELD_ENCRYPTION_KEYS)) {
      warning("FIELD_ENCRYPTION_KEY", "not set; sensitive supplier fields are stored unencrypted");
    }
  }

  return issues;
}

export function assertEnvironment(env: Record<string, string | undefined> = process.env): void {
  const issues = validateEnvironment(env);
  for (const issue of issues) {
    const context = { key: issue.key, reason: issue.message };
    if (issue.severity === "error") logger.error("env.invalid", context);
    else logger.warn("env.warning", context);
  }
  const errors = issues.filter((issue) => issue.severity === "error");
  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration: ${errors.map((issue) => issue.key).join(", ")}`,
    );
  }
}
