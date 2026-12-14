import { AUDIT_EVENT_TYPES, asUUID, type UUID } from "@invoice/domain";
import { logger } from "@invoice/infra";
import type { ServiceContext } from "./context";

export interface RetentionPolicy {
  idempotencyDays: number;
  rejectedEmailIntakeDays: number;
  documentDays: number;
  auditDays: number;
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  idempotencyDays: 30,
  rejectedEmailIntakeDays: 90,
  documentDays: 0,
  auditDays: 0,
};

function days(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export function retentionPolicyFromEnv(
  env: Record<string, string | undefined> = process.env,
): RetentionPolicy {
  return {
    idempotencyDays: days(env.RETENTION_IDEMPOTENCY_DAYS, DEFAULT_RETENTION_POLICY.idempotencyDays),
    rejectedEmailIntakeDays: days(
      env.RETENTION_REJECTED_EMAIL_DAYS,
      DEFAULT_RETENTION_POLICY.rejectedEmailIntakeDays,
    ),
    documentDays: days(env.RETENTION_DOCUMENT_DAYS, DEFAULT_RETENTION_POLICY.documentDays),
    auditDays: days(env.RETENTION_AUDIT_DAYS, DEFAULT_RETENTION_POLICY.auditDays),
  };
}

export interface RetentionSweepResult {
  dryRun: boolean;
  generatedAt: string;
  policy: RetentionPolicy;
  cutoffs: {
    idempotency: string | null;
    rejectedEmailIntake: string | null;
    documents: string | null;
    audit: string | null;
  };
  idempotency: { candidates: number; deleted: number };
  rejectedEmailIntakes: { candidates: number; deleted: number };
  documents: {
    candidates: number;
    deleted: number;
    objectsDeleted: number;
    objectFailures: number;
  };
  auditEvents: { candidates: number; deleted: number };
}

interface PurgeableDocument {
  id: string;
  tenantId: string;
  objectId: string;
}

function cutoff(daysToKeep: number): string | null {
  if (daysToKeep <= 0) return null;
  return new Date(Date.now() - daysToKeep * 86_400_000).toISOString();
}

function purgableDocuments(context: ServiceContext, before: string): PurgeableDocument[] {
  const rows = context.db
    .prepare(
      `SELECT d.id AS id, d.tenant_id AS tenant_id, d.original_object_id AS object_id
       FROM documents d
       WHERE d.received_at < ?
         AND NOT EXISTS (
           SELECT 1 FROM cases c JOIN invoices i ON i.id = c.invoice_id
           WHERE i.document_id = d.id AND c.status NOT IN ('resolved', 'rejected')
         )
         AND NOT EXISTS (
           SELECT 1 FROM jobs j
           WHERE j.document_id = d.id AND j.status IN ('pending', 'processing')
         )
         AND NOT EXISTS (
           SELECT 1 FROM payment_lines pl JOIN invoices i ON i.id = pl.invoice_id
           WHERE i.document_id = d.id
         )
       ORDER BY d.received_at`,
    )
    .all(before) as Array<{ id: string; tenant_id: string; object_id: string }>;
  return rows.map((row) => ({
    id: row.id,
    tenantId: row.tenant_id,
    objectId: row.object_id,
  }));
}

const CASE_SCOPED_TABLES = [
  "outbox_entries",
  "approvals",
  "proposals",
  "comments",
  "summaries",
] as const;

function purgeDocument(context: ServiceContext, documentId: string): void {
  for (const table of CASE_SCOPED_TABLES) {
    context.db
      .prepare(
        `DELETE FROM ${table} WHERE case_id IN (
           SELECT c.id FROM cases c JOIN invoices i ON i.id = c.invoice_id
           WHERE i.document_id = ?
         )`,
      )
      .run(documentId);
  }
  context.db
    .prepare(
      "DELETE FROM cases WHERE invoice_id IN (SELECT id FROM invoices WHERE document_id = ?)",
    )
    .run(documentId);
  context.db
    .prepare(
      "DELETE FROM findings WHERE invoice_id IN (SELECT id FROM invoices WHERE document_id = ?)",
    )
    .run(documentId);
  context.db.prepare("DELETE FROM invoices WHERE document_id = ?").run(documentId);
  context.db.prepare("DELETE FROM jobs WHERE document_id = ?").run(documentId);
  context.db.prepare("DELETE FROM email_intakes WHERE document_id = ?").run(documentId);
  context.db.prepare("DELETE FROM documents WHERE id = ?").run(documentId);
}

function countAuditBefore(context: ServiceContext, before: string): number {
  const count = (table: string): number =>
    Number(
      (
        context.db
          .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE timestamp < ?`)
          .get(before) as { count: number }
      ).count,
    );
  return count("audit_events") + count("supplier_change_audit_events");
}

function deleteAuditBefore(context: ServiceContext, before: string): number {
  let deleted = 0;
  for (const table of ["audit_events", "supplier_change_audit_events"]) {
    const result = context.db.prepare(`DELETE FROM ${table} WHERE timestamp < ?`).run(before);
    deleted += Number(result.changes);
  }
  return deleted;
}

export async function runRetentionSweep(
  context: ServiceContext,
  policy: RetentionPolicy = DEFAULT_RETENTION_POLICY,
  options: { dryRun?: boolean; correlationId?: string } = {},
): Promise<RetentionSweepResult> {
  const dryRun = options.dryRun ?? false;
  const idempotencyCutoff = cutoff(policy.idempotencyDays);
  const emailCutoff = cutoff(policy.rejectedEmailIntakeDays);
  const documentCutoff = cutoff(policy.documentDays);
  const auditCutoff = cutoff(policy.auditDays);

  const idempotencyCandidates =
    idempotencyCutoff === null ? 0 : context.repos.idempotency.countOlderThan(idempotencyCutoff);
  const emailCandidates =
    emailCutoff === null ? 0 : context.repos.emailIntakes.countRejectedOlderThan(emailCutoff);
  const purgeable = documentCutoff === null ? [] : purgableDocuments(context, documentCutoff);
  const auditCandidates = auditCutoff === null ? 0 : countAuditBefore(context, auditCutoff);

  let idempotencyDeleted = 0;
  let emailDeleted = 0;
  let documentsDeleted = 0;
  let auditDeleted = 0;

  if (!dryRun) {
    const affectedTenants = new Set<UUID>();
    context.db.transaction(() => {
      if (idempotencyCutoff !== null) {
        const tenants = context.repos.idempotency.deleteOlderThan(idempotencyCutoff);
        idempotencyDeleted = tenants.length;
        for (const tenant of tenants) affectedTenants.add(tenant);
      }
      if (emailCutoff !== null) {
        const tenants = context.repos.emailIntakes.deleteRejectedOlderThan(emailCutoff);
        emailDeleted = tenants.length;
        for (const tenant of tenants) affectedTenants.add(tenant);
      }
      for (const document of purgeable) {
        purgeDocument(context, document.id);
        affectedTenants.add(asUUID(document.tenantId));
      }
      documentsDeleted = purgeable.length;
      for (const tenantId of affectedTenants) {
        context.repos.audit.insert({
          tenantId,
          actorType: "service",
          actorId: "retention-sweep",
          eventType: AUDIT_EVENT_TYPES.RETENTION_SWEPT,
          caseId: null,
          correlationId: options.correlationId ?? "retention-sweep",
          payload: {
            idempotencyDeleted,
            rejectedEmailIntakesDeleted: emailDeleted,
            documentsDeleted,
            auditDays: policy.auditDays,
            idempotencyDays: policy.idempotencyDays,
            rejectedEmailIntakeDays: policy.rejectedEmailIntakeDays,
            documentDays: policy.documentDays,
          },
        });
      }
      if (auditCutoff !== null) auditDeleted = deleteAuditBefore(context, auditCutoff);
    });
  }

  let objectsDeleted = 0;
  let objectFailures = 0;
  if (!dryRun) {
    for (const document of purgeable) {
      try {
        await context.store.delete(asUUID(document.tenantId), asUUID(document.objectId));
        objectsDeleted += 1;
      } catch (error) {
        objectFailures += 1;
        logger.error("retention.object_delete_failed", {
          tenantId: document.tenantId,
          objectId: document.objectId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  const result: RetentionSweepResult = {
    dryRun,
    generatedAt: new Date().toISOString(),
    policy,
    cutoffs: {
      idempotency: idempotencyCutoff,
      rejectedEmailIntake: emailCutoff,
      documents: documentCutoff,
      audit: auditCutoff,
    },
    idempotency: { candidates: idempotencyCandidates, deleted: idempotencyDeleted },
    rejectedEmailIntakes: { candidates: emailCandidates, deleted: emailDeleted },
    documents: {
      candidates: purgeable.length,
      deleted: documentsDeleted,
      objectsDeleted,
      objectFailures,
    },
    auditEvents: { candidates: auditCandidates, deleted: auditDeleted },
  };
  logger.info("retention.swept", { ...result, correlationId: options.correlationId });
  return result;
}
