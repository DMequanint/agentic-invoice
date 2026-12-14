import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asUUID, newUUID, type Principal } from "@invoice/domain";
import { Database, LocalObjectStore } from "@invoice/infra";
import {
  createServiceContext,
  processNextJob,
  runRetentionSweep,
  submitDocument,
  type ServiceContext,
} from "./index";

const tenantId = asUUID("10000000-0000-4000-8000-000000000001");
const principal: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000001"),
  roles: ["viewer", "reviewer", "admin"],
};
const fixture = (name: string) => readFileSync(join(process.cwd(), "fixtures", "invoices", name));

let context: ServiceContext;
let database: Database;
let counter = 0;
const key = (prefix: string): string => `${prefix}-${(counter += 1)}`;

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

function resolveCases(documentId: string): void {
  database
    .prepare(
      "UPDATE cases SET status = 'resolved' WHERE invoice_id IN (SELECT id FROM invoices WHERE document_id = ?)",
    )
    .run(documentId);
}

async function upload(name: string, ageDays = 0) {
  const submitted = await submitDocument(context, {
    principal,
    filename: name,
    mimeType: "application/xml",
    data: fixture(name),
    correlationId: key("corr"),
    idempotencyKey: key("upload"),
  });
  await processNextJob(context);
  if (ageDays > 0) {
    database
      .prepare("UPDATE documents SET received_at = ? WHERE id = ?")
      .run(new Date(Date.now() - ageDays * 86_400_000).toISOString(), submitted.document.id);
  }
  return submitted.document;
}

beforeEach(() => {
  counter = 0;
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
  it("counts candidates without deleting in dry-run mode", async () => {
    context.repos.idempotency.put(tenantId, "documents", "old-key", { ok: true });
    database
      .prepare("UPDATE idempotency SET created_at = ? WHERE key = 'old-key'")
      .run(new Date(Date.now() - 60 * 86_400_000).toISOString());
    context.repos.idempotency.put(tenantId, "documents", "new-key", { ok: true });
    insertIntake("rejected", 120);
    const dryRunDocument = await upload("valid-ubl.xml", 120);
    resolveCases(dryRunDocument.id);

    const result = await runRetentionSweep(
      context,
      {
        idempotencyDays: 30,
        rejectedEmailIntakeDays: 90,
        documentDays: 90,
        auditDays: 0,
      },
      { dryRun: true },
    );

    expect(result.idempotency.candidates).toBe(1);
    expect(result.idempotency.deleted).toBe(0);
    expect(result.rejectedEmailIntakes.candidates).toBe(1);
    expect(result.documents.candidates).toBe(1);
    expect(result.documents.deleted).toBe(0);
    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM idempotency WHERE key IN ('old-key','new-key')")
        .get(),
    ).toEqual({ count: 2 });
    expect(database.prepare("SELECT COUNT(*) AS count FROM documents").get()).toEqual({
      count: 1,
    });
  });

  it("deletes only expired metadata records and records an audit event", async () => {
    context.repos.idempotency.put(tenantId, "documents", "old-key", {});
    database
      .prepare("UPDATE idempotency SET created_at = ? WHERE key = 'old-key'")
      .run(new Date(Date.now() - 60 * 86_400_000).toISOString());
    context.repos.idempotency.put(tenantId, "documents", "new-key", {});
    const oldRejected = insertIntake("rejected", 120);
    const recentRejected = insertIntake("rejected", 10);
    const oldAccepted = insertIntake("accepted", 120);

    const result = await runRetentionSweep(context, {
      idempotencyDays: 30,
      rejectedEmailIntakeDays: 90,
      documentDays: 0,
      auditDays: 0,
    });

    expect(result.idempotency.deleted).toBe(1);
    expect(result.rejectedEmailIntakes.deleted).toBe(1);
    const intakeIds = context.repos.emailIntakes.list(tenantId).map((intake) => intake.id);
    expect(intakeIds).toContain(recentRejected);
    expect(intakeIds).toContain(oldAccepted);
    expect(intakeIds).not.toContain(oldRejected);
    expect(context.repos.audit.findByTenant(tenantId, 10)[0]?.eventType).toBe("retention.swept");
  });

  it("purges expired documents and objects but keeps documents with open cases", async () => {
    const purgeable = await upload("valid-ubl.xml", 120);
    resolveCases(purgeable.id);
    const protectedDocument = await upload("amount-mismatch-ubl.xml", 120);
    expect(context.store.get(tenantId, purgeable.originalObjectId)).not.toBeNull();

    const policy = {
      idempotencyDays: 30,
      rejectedEmailIntakeDays: 90,
      documentDays: 90,
      auditDays: 0,
    };
    const result = await runRetentionSweep(context, policy);
    expect(result.documents).toMatchObject({ candidates: 1, deleted: 1, objectsDeleted: 1 });

    expect(context.repos.documents.findById(tenantId, purgeable.id)).toBeNull();
    expect(context.store.exists(tenantId, purgeable.originalObjectId)).toBe(false);
    expect(context.repos.documents.findById(tenantId, protectedDocument.id)).not.toBeNull();

    database
      .prepare(
        "UPDATE cases SET status = 'resolved' WHERE invoice_id IN (SELECT id FROM invoices WHERE document_id = ?)",
      )
      .run(protectedDocument.id);
    const second = await runRetentionSweep(context, policy);
    expect(second.documents.deleted).toBe(1);
    expect(context.repos.documents.findById(tenantId, protectedDocument.id)).toBeNull();
    expect(context.repos.cases.list(tenantId).items).toHaveLength(0);
  });

  it("purges audit events only when audit retention is enabled", async () => {
    await upload("valid-ubl.xml");
    const old = new Date(Date.now() - 400 * 86_400_000).toISOString();
    const target = database.prepare("SELECT rowid, id FROM audit_events LIMIT 1").get() as {
      rowid: number;
      id: string;
    };
    database
      .prepare("UPDATE audit_events SET timestamp = ? WHERE rowid = ?")
      .run(old, target.rowid);
    const before = database.prepare("SELECT COUNT(*) AS count FROM audit_events").get() as {
      count: number;
    };

    const kept = await runRetentionSweep(context, {
      idempotencyDays: 30,
      rejectedEmailIntakeDays: 90,
      documentDays: 0,
      auditDays: 0,
    });
    expect(kept.auditEvents.deleted).toBe(0);

    const purged = await runRetentionSweep(context, {
      idempotencyDays: 30,
      rejectedEmailIntakeDays: 90,
      documentDays: 0,
      auditDays: 365,
    });
    expect(purged.auditEvents.candidates).toBe(1);
    expect(purged.auditEvents.deleted).toBeGreaterThanOrEqual(1);
    const after = database.prepare("SELECT COUNT(*) AS count FROM audit_events").get() as {
      count: number;
    };
    expect(after.count).toBeLessThan(before.count);
    expect(
      database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE id = ?").get(target.id),
    ).toEqual({ count: 0 });
  });
});
