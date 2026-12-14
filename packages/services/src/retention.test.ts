import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asUUID, newUUID } from "@invoice/domain";
import { Database, LocalObjectStore } from "@invoice/infra";
import { createServiceContext, runRetentionSweep, type ServiceContext } from "./index";

const tenantId = asUUID("10000000-0000-4000-8000-000000000001");

let context: ServiceContext;
let database: Database;

function backdate(table: string, id: string, days: number): void {
  const timestamp = new Date(Date.now() - days * 86_400_000).toISOString();
  database.prepare(`UPDATE ${table} SET created_at = ? WHERE id = ?`).run(timestamp, id);
}

function insertIntake(status: "accepted" | "rejected", ageDays: number): string {
  const id = newUUID();
  context.repos.emailIntakes.insert({
    id,
    tenantId,
    messageId: `message-${id}`,
    sender: "sender@example.com",
    subject: null,
    receivedAt: new Date().toISOString(),
    attachmentFilename: "invoice.xml",
    attachmentHash: "hash",
    documentId: null,
    status,
    rejectionCode: status === "rejected" ? "sender_not_verified" : null,
    createdAt: new Date().toISOString(),
  });
  backdate("email_intakes", id, ageDays);
  return id;
}

beforeEach(() => {
  const root = join(
    tmpdir(),
    "agentic-invoice-tests",
    String(process.pid),
    `retention-${Date.now()}-${Math.random()}`,
  );
  database = new Database(join(root, "test.db"), { synchronous: "OFF" });
  context = createServiceContext({
    db: database,
    store: new LocalObjectStore(join(root, "objects")),
  });
});

afterEach(() => {
  database.close();
});

describe("retention sweep", () => {
  it("counts candidates without deleting in dry-run mode", () => {
    context.repos.idempotency.put(tenantId, "documents", "old-key", { ok: true });
    database
      .prepare("UPDATE idempotency SET created_at = ? WHERE key = 'old-key'")
      .run(new Date(Date.now() - 60 * 86_400_000).toISOString());
    context.repos.idempotency.put(tenantId, "documents", "new-key", { ok: true });
    insertIntake("rejected", 120);

    const result = runRetentionSweep(
      context,
      { idempotencyDays: 30, rejectedEmailIntakeDays: 90 },
      { dryRun: true },
    );

    expect(result.idempotency.candidates).toBe(1);
    expect(result.idempotency.deleted).toBe(0);
    expect(result.rejectedEmailIntakes.candidates).toBe(1);
    expect(result.rejectedEmailIntakes.deleted).toBe(0);
    expect(database.prepare("SELECT COUNT(*) AS count FROM idempotency").get()).toEqual({
      count: 2,
    });
    expect(context.repos.audit.findByTenant(tenantId, 10)).toHaveLength(0);
  });

  it("deletes only expired records and records an audit event", () => {
    context.repos.idempotency.put(tenantId, "documents", "old-key", {});
    database
      .prepare("UPDATE idempotency SET created_at = ? WHERE key = 'old-key'")
      .run(new Date(Date.now() - 60 * 86_400_000).toISOString());
    context.repos.idempotency.put(tenantId, "documents", "new-key", {});
    const oldRejected = insertIntake("rejected", 120);
    const recentRejected = insertIntake("rejected", 10);
    const oldAccepted = insertIntake("accepted", 120);

    const result = runRetentionSweep(context, {
      idempotencyDays: 30,
      rejectedEmailIntakeDays: 90,
    });

    expect(result.idempotency.deleted).toBe(1);
    expect(result.rejectedEmailIntakes.deleted).toBe(1);
    const intakeIds = context.repos.emailIntakes.list(tenantId).map((intake) => intake.id);
    expect(intakeIds).toContain(recentRejected);
    expect(intakeIds).toContain(oldAccepted);
    expect(intakeIds).not.toContain(oldRejected);
    expect(context.repos.audit.findByTenant(tenantId, 10)[0]?.eventType).toBe("retention.swept");
  });

  it("disables a class when its retention is zero", () => {
    insertIntake("rejected", 500);
    const result = runRetentionSweep(context, {
      idempotencyDays: 30,
      rejectedEmailIntakeDays: 0,
    });
    expect(result.cutoffs.rejectedEmailIntake).toBeNull();
    expect(result.rejectedEmailIntakes.candidates).toBe(0);
    expect(result.rejectedEmailIntakes.deleted).toBe(0);
    expect(context.repos.emailIntakes.list(tenantId)).toHaveLength(1);
  });
});
