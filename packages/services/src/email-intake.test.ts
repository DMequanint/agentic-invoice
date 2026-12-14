import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asUUID, type Principal } from "@invoice/domain";
import { DEV_TENANT_ID, Database, LocalObjectStore } from "@invoice/infra";
import {
  authenticateEmailIntakeToken,
  createServiceContext,
  issueEmailIntakeToken,
  processEmailIntake,
  registerEmailSender,
  type ServiceContext,
} from "./index";

const tenantId = asUUID(DEV_TENANT_ID);
const admin: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000021"),
  roles: ["viewer", "reviewer", "admin"],
};
const viewer: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000022"),
  roles: ["viewer"],
};
const fixture = readFileSync(join(process.cwd(), "fixtures", "invoices", "valid-ubl.xml"));
let messageCounter = 0;

let context: ServiceContext;
let database: Database;

beforeEach(() => {
  messageCounter = 0;
  const root = join(
    tmpdir(),
    "agentic-invoice-tests",
    String(process.pid),
    `email-run-${Date.now()}-${Math.random()}`,
  );
  database = new Database(join(root, "test.db"), { synchronous: "OFF" });
  context = createServiceContext({
    db: database,
    store: new LocalObjectStore(join(root, "objects")),
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  database.close();
});

function payload(overrides: Record<string, unknown> = {}) {
  messageCounter += 1;
  return {
    messageId: `<msg-${messageCounter}@example.com>`,
    sender: "invoices@muster.example",
    subject: "Rechnung 4711",
    attachment: {
      filename: "rechnung.xml",
      mimeType: "application/xml",
      contentBase64: fixture.toString("base64"),
    },
    ...overrides,
  };
}

describe("guarded email intake", () => {
  it("issues and rotates tenant intake tokens", () => {
    const first = issueEmailIntakeToken(context, {
      principal: admin,
      correlationId: "corr-token-1",
    });
    expect(authenticateEmailIntakeToken(context, first.token)).toBe(tenantId);

    const second = issueEmailIntakeToken(context, {
      principal: admin,
      correlationId: "corr-token-2",
    });
    expect(second.rotated).toBe(true);
    expect(authenticateEmailIntakeToken(context, first.token)).toBeNull();
    expect(authenticateEmailIntakeToken(context, second.token)).toBe(tenantId);
    expect(authenticateEmailIntakeToken(context, "x".repeat(40))).toBeNull();

    expect(() =>
      issueEmailIntakeToken(context, { principal: viewer, correlationId: "corr-token-denied" }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  it("accepts mail from an allowlisted sender and deduplicates by message id", async () => {
    registerEmailSender(context, {
      principal: admin,
      pattern: "muster.example",
      correlationId: "corr-sender",
    });
    const mail = payload();
    const first = await processEmailIntake(context, {
      tenantId,
      payload: mail,
      correlationId: "corr-mail-1",
    });
    expect(first.replayed).toBe(false);
    expect(first.document.sourceType).toBe("email");
    expect(first.intake.status).toBe("accepted");
    expect(context.repos.jobs.findByDocumentId(tenantId, first.document.id)).not.toBeNull();

    const second = await processEmailIntake(context, {
      tenantId,
      payload: mail,
      correlationId: "corr-mail-2",
    });
    expect(second.replayed).toBe(true);
    expect(second.document.id).toBe(first.document.id);
    expect(context.repos.documents.list(tenantId)).toHaveLength(1);
  });

  it("rejects mail from an unverified sender and records the attempt", async () => {
    await expect(
      processEmailIntake(context, {
        tenantId,
        payload: payload({ sender: "angreifer@evil.example" }),
        correlationId: "corr-mail-unverified",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(context.repos.documents.list(tenantId)).toHaveLength(0);
    const intakes = context.repos.emailIntakes.list(tenantId);
    expect(intakes).toHaveLength(1);
    expect(intakes[0]!.status).toBe("rejected");
    expect(intakes[0]!.rejectionCode).toBe("sender_not_verified");
  });

  it("rejects oversized attachments before storing them", async () => {
    registerEmailSender(context, {
      principal: admin,
      pattern: "@muster.example",
      correlationId: "corr-sender",
    });
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1, 32).toString("base64");
    await expect(
      processEmailIntake(context, {
        tenantId,
        payload: payload({
          attachment: {
            filename: "riesig.xml",
            mimeType: "application/xml",
            contentBase64: oversized,
          },
        }),
        correlationId: "corr-mail-oversized",
      }),
    ).rejects.toThrow(expect.objectContaining({ code: "FILE_TOO_LARGE" }));
    expect(context.repos.documents.list(tenantId)).toHaveLength(0);
  });

  it("requires aligned sender authentication when configured", async () => {
    vi.stubEnv("EMAIL_REQUIRE_SENDER_AUTH", "true");
    registerEmailSender(context, {
      principal: admin,
      pattern: "@muster.example",
      correlationId: "corr-sender",
    });

    await expect(
      processEmailIntake(context, { tenantId, payload: payload(), correlationId: "corr-noauth" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(context.repos.emailIntakes.list(tenantId)[0]?.rejectionCode).toBe(
      "authentication_missing",
    );

    const spf = await processEmailIntake(context, {
      tenantId,
      payload: payload({
        authentication: { spf: { result: "pass", domain: "muster.example" } },
      }),
      correlationId: "corr-spf",
    });
    expect(spf.intake.status).toBe("accepted");

    registerEmailSender(context, {
      principal: admin,
      pattern: "@mail.muster.example",
      correlationId: "corr-sender-sub",
    });
    const dkim = await processEmailIntake(context, {
      tenantId,
      payload: payload({
        sender: "team@mail.muster.example",
        authentication: { dkim: { result: "pass", domain: "muster.example" } },
      }),
      correlationId: "corr-dkim",
    });
    expect(dkim.intake.status).toBe("accepted");
  });

  it("rejects unaligned or failed authentication results", async () => {
    vi.stubEnv("EMAIL_REQUIRE_SENDER_AUTH", "true");
    registerEmailSender(context, {
      principal: admin,
      pattern: "@muster.example",
      correlationId: "corr-sender",
    });

    await expect(
      processEmailIntake(context, {
        tenantId,
        payload: payload({
          authentication: { spf: { result: "pass", domain: "attacker.example" } },
        }),
        correlationId: "corr-unaligned",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    await expect(
      processEmailIntake(context, {
        tenantId,
        payload: payload({ authentication: { dmarc: "fail" } }),
        correlationId: "corr-dmarc-fail",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("accepts a PDF attachment with embedded structured XML", async () => {
    registerEmailSender(context, {
      principal: admin,
      pattern: "@muster.example",
      correlationId: "corr-sender",
    });
    const pdf = Buffer.concat([
      Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Length ${fixture.length} >>\nstream\n`),
      fixture,
      Buffer.from("\nendstream\nendobj\n%%EOF\n"),
    ]);
    const result = await processEmailIntake(context, {
      tenantId,
      payload: payload({
        attachment: {
          filename: "rechnung.pdf",
          mimeType: "application/pdf",
          contentBase64: pdf.toString("base64"),
        },
      }),
      correlationId: "corr-pdf",
    });
    expect(result.intake.status).toBe("accepted");
    expect(result.document.mimeType).toBe("application/pdf");
  });

  it("only lets admins manage the sender allowlist", () => {
    expect(() =>
      registerEmailSender(context, {
        principal: viewer,
        pattern: "muster.example",
        correlationId: "corr-sender-denied",
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });
});
