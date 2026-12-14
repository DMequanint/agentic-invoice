import type { Database } from "./database";
import { decryptField, encryptField } from "./field-encryption";
import {
  type UUID,
  type SupplierShare,
  type InvoiceDocument,
  type ProcessingStatus,
  type InvoiceRecord,
  invoiceRecordToJson,
  invoiceRecordFromJson,
  type ValidationFinding,
  findingToJson,
  findingFromJson,
  type ExceptionCase,
  type CaseStatus,
  type Priority,
  caseFromJson,
  type CaseComment,
  type ResolutionProposal,
  type Approval,
  type AuditEvent,
  type AuditEventInput,
  type ProposalKind,
  type ApprovalStatus,
  type ClarificationOutboxPayload,
  type OutboxEntry,
  type RegisteredActionName,
  type SupplierChangeApprovalRecord,
  type SupplierChangeAuditEvent,
  type SupplierChangeAuditEventInput,
  type SupplierChangeCaseRecord,
  type SupplierChangeDecision,
  type SupplierChangeFieldRecord,
  type SupplierChangePolicyRecord,
  type SupplierChangeRiskFlag,
  type SupplierChangeStatus,
  type SupplierFieldName,
  type SupplierRecord,
  type SupplierVerificationRecord,
  type TrustedSupplierContact,
  type VerificationChannel,
  type VerificationOutcome,
  type Role,
  type EmailIntakeRecord,
  type EmailSenderAllowlistEntry,
  type TenantIntakeToken,
  type Subsidiary,
  type SubsidiaryMembership,
  type SubsidiaryRole,
  type PaymentApproval,
  type PaymentApprovalDecision,
  type PaymentExport,
  type PaymentLine,
  type PaymentLineStatus,
  type PaymentProposal,
  type PaymentProposalStatus,
  type PaymentReconciliation,
  notFoundError,
  versionConflictError,
  badRequestError,
} from "@invoice/domain";

type Row = Record<string, unknown>;

const now = (): string => new Date().toISOString();

function many<T>(rows: unknown[]): T[] {
  return rows as T[];
}

function parseJson<T>(value: unknown): T {
  return JSON.parse(String(value)) as T;
}

function string(value: unknown): string {
  return String(value);
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

export class DocumentRepository {
  constructor(private readonly db: Database) {}

  insert(document: InvoiceDocument): void {
    this.db
      .prepare(
        `INSERT INTO documents (
          id, tenant_id, subsidiary_id, original_object_id, content_hash, source_type, received_at,
          detected_format, parser_version, processing_status, original_filename,
          mime_type, size_bytes, uploader_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        document.id,
        document.tenantId,
        document.subsidiaryId,
        document.originalObjectId,
        document.contentHash,
        document.sourceType,
        document.receivedAt,
        document.detectedFormat,
        document.parserVersion,
        document.processingStatus,
        document.originalFilename,
        document.mimeType,
        document.sizeBytes,
        document.uploaderId,
      );
  }

  private map(row: Row): InvoiceDocument {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      subsidiaryId: nullableString(row.subsidiary_id) as UUID | null,
      originalObjectId: string(row.original_object_id) as UUID,
      contentHash: string(row.content_hash),
      sourceType: string(row.source_type) as InvoiceDocument["sourceType"],
      receivedAt: string(row.received_at),
      detectedFormat: nullableString(row.detected_format),
      parserVersion: nullableString(row.parser_version),
      processingStatus: string(row.processing_status) as ProcessingStatus,
      originalFilename: string(row.original_filename),
      mimeType: string(row.mime_type),
      sizeBytes: Number(row.size_bytes),
      uploaderId: string(row.uploader_id) as UUID,
    };
  }

  findById(tenantId: UUID, id: UUID): InvoiceDocument | null {
    const row = this.db
      .prepare("SELECT * FROM documents WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  findByHash(tenantId: UUID, hash: string): InvoiceDocument[] {
    const rows = this.db
      .prepare("SELECT * FROM documents WHERE tenant_id = ? AND content_hash = ?")
      .all(tenantId, hash);
    return many<Row>(rows).map((row) => this.map(row));
  }

  list(tenantId: UUID, limit = 100): InvoiceDocument[] {
    const rows = this.db
      .prepare("SELECT * FROM documents WHERE tenant_id = ? ORDER BY received_at DESC LIMIT ?")
      .all(tenantId, limit);
    return many<Row>(rows).map((row) => this.map(row));
  }

  updateStatus(
    tenantId: UUID,
    id: UUID,
    status: ProcessingStatus,
    detectedFormat?: string | null,
    parserVersion?: string | null,
  ): void {
    this.db
      .prepare(
        `UPDATE documents
         SET processing_status = ?, detected_format = ?, parser_version = ?
         WHERE tenant_id = ? AND id = ?`,
      )
      .run(status, detectedFormat ?? null, parserVersion ?? null, tenantId, id);
  }
}

export class InvoiceRepository {
  constructor(private readonly db: Database) {}

  insert(tenantId: UUID, record: InvoiceRecord): void {
    this.db
      .prepare(
        "INSERT INTO invoices (id, tenant_id, document_id, payload, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        record.id,
        tenantId,
        record.documentId,
        JSON.stringify(invoiceRecordToJson(record)),
        now(),
      );
  }

  findById(tenantId: UUID, id: UUID): InvoiceRecord | null {
    const row = this.db
      .prepare("SELECT payload FROM invoices WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? invoiceRecordFromJson(parseJson((row as Row).payload)) : null;
  }

  findByDocumentId(tenantId: UUID, documentId: UUID): InvoiceRecord | null {
    const row = this.db
      .prepare("SELECT payload FROM invoices WHERE tenant_id = ? AND document_id = ?")
      .get(tenantId, documentId);
    return row ? invoiceRecordFromJson(parseJson((row as Row).payload)) : null;
  }

  list(tenantId: UUID): InvoiceRecord[] {
    const rows = this.db.prepare("SELECT payload FROM invoices WHERE tenant_id = ?").all(tenantId);
    return many<Row>(rows).map((row) => invoiceRecordFromJson(parseJson(row.payload)));
  }

  findBySupplierAndNumber(
    tenantId: UUID,
    supplierName: string,
    invoiceNumber: string,
  ): InvoiceRecord[] {
    const rows = this.db.prepare("SELECT payload FROM invoices WHERE tenant_id = ?").all(tenantId);
    return many<Row>(rows)
      .map((row) => invoiceRecordFromJson(parseJson(row.payload)))
      .filter(
        (record) =>
          record.supplier.name?.trim().toLowerCase() === supplierName.trim().toLowerCase() &&
          record.invoiceNumber?.trim() === invoiceNumber.trim(),
      );
  }
}

export class FindingRepository {
  constructor(private readonly db: Database) {}

  insertMany(findings: ValidationFinding[]): void {
    const statement = this.db.prepare(
      `INSERT INTO findings (
        id, tenant_id, invoice_id, rule_id, category, severity, status,
        message_key, message_params, evidence_refs, rule_version, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const finding of findings) {
      const json = findingToJson(finding);
      statement.run(
        finding.id,
        finding.tenantId,
        finding.invoiceId,
        finding.ruleId,
        finding.category,
        finding.severity,
        finding.status,
        finding.messageKey,
        JSON.stringify(json.messageParams),
        JSON.stringify(json.evidenceRefs),
        finding.ruleVersion,
        finding.createdAt,
      );
    }
  }

  private map(row: Row): ValidationFinding {
    return findingFromJson({
      id: string(row.id),
      invoiceId: string(row.invoice_id),
      tenantId: string(row.tenant_id),
      ruleId: string(row.rule_id),
      category: string(row.category),
      severity: string(row.severity),
      status: string(row.status),
      messageKey: string(row.message_key),
      messageParams: parseJson(row.message_params),
      evidenceRefs: parseJson(row.evidence_refs),
      ruleVersion: string(row.rule_version),
      createdAt: string(row.created_at),
    });
  }

  findByInvoiceId(tenantId: UUID, invoiceId: UUID): ValidationFinding[] {
    const rows = this.db
      .prepare("SELECT * FROM findings WHERE tenant_id = ? AND invoice_id = ? ORDER BY created_at")
      .all(tenantId, invoiceId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  findById(tenantId: UUID, id: UUID): ValidationFinding | null {
    const row = this.db
      .prepare("SELECT * FROM findings WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  updateStatus(tenantId: UUID, id: UUID, status: ValidationFinding["status"]): ValidationFinding {
    const existing = this.findById(tenantId, id);
    if (!existing) throw notFoundError("error.finding.notFound", {}, { findingId: id });
    this.db
      .prepare("UPDATE findings SET status = ? WHERE tenant_id = ? AND id = ?")
      .run(status, tenantId, id);
    return { ...existing, status };
  }
}

export class CaseRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): ExceptionCase {
    return caseFromJson({
      id: string(row.id),
      tenantId: string(row.tenant_id),
      subsidiaryId: nullableString(row.subsidiary_id),
      invoiceId: string(row.invoice_id),
      status: string(row.status),
      assigneeId: nullableString(row.assignee_id),
      priority: string(row.priority),
      createdAt: string(row.created_at),
      updatedAt: string(row.updated_at),
      version: Number(row.version),
      resolutionCode: nullableString(row.resolution_code),
      resolutionReason: nullableString(row.resolution_reason),
    });
  }

  insert(value: ExceptionCase): void {
    this.db
      .prepare(
        `INSERT INTO cases (
          id, tenant_id, subsidiary_id, invoice_id, status, assignee_id, priority,
          created_at, updated_at, version, resolution_code, resolution_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        value.id,
        value.tenantId,
        value.subsidiaryId,
        value.invoiceId,
        value.status,
        value.assigneeId,
        value.priority,
        value.createdAt,
        value.updatedAt,
        value.version,
        value.resolutionCode,
        value.resolutionReason,
      );
  }

  findById(tenantId: UUID, id: UUID): ExceptionCase | null {
    const row = this.db
      .prepare("SELECT * FROM cases WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  findByInvoiceId(tenantId: UUID, invoiceId: UUID): ExceptionCase | null {
    const row = this.db
      .prepare("SELECT * FROM cases WHERE tenant_id = ? AND invoice_id = ?")
      .get(tenantId, invoiceId);
    return row ? this.map(row as Row) : null;
  }

  countByStatus(tenantId: UUID): { total: number; byStatus: Partial<Record<CaseStatus, number>> } {
    const rows = this.db
      .prepare("SELECT status, COUNT(*) AS count FROM cases WHERE tenant_id = ? GROUP BY status")
      .all(tenantId);
    const byStatus: Partial<Record<CaseStatus, number>> = {};
    let total = 0;
    for (const entry of many<Row>(rows)) {
      const status = string(entry.status) as CaseStatus;
      const count = Number(entry.count);
      byStatus[status] = count;
      total += count;
    }
    return { total, byStatus };
  }

  list(
    tenantId: UUID,
    filters: {
      status?: CaseStatus;
      assignee?: UUID;
      subsidiaryId?: UUID;
      supplier?: string;
      cursor?: string;
      limit?: number;
    } = {},
  ): { items: ExceptionCase[]; nextCursor: string | null } {
    const limit = Math.min(Math.max(filters.limit ?? 25, 1), 100);
    const conditions = ["tenant_id = ?"];
    const params: Array<string | number | bigint | null> = [tenantId];

    if (filters.status) {
      conditions.push("status = ?");
      params.push(filters.status);
    }
    if (filters.assignee) {
      conditions.push("assignee_id = ?");
      params.push(filters.assignee);
    }
    if (filters.subsidiaryId) {
      conditions.push("subsidiary_id = ?");
      params.push(filters.subsidiaryId);
    }
    if (filters.supplier) {
      conditions.push(
        "invoice_id IN (SELECT id FROM invoices WHERE tenant_id = ? AND lower(json_extract(payload, '$.supplier.name')) LIKE ?)",
      );
      params.push(tenantId, `%${filters.supplier.toLowerCase()}%`);
    }
    if (filters.cursor) {
      const decoded = decodeCursor(filters.cursor);
      conditions.push("(created_at < ? OR (created_at = ? AND id < ?))");
      params.push(decoded.createdAt, decoded.createdAt, decoded.id);
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM cases WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(...params, limit + 1);

    const mapped = many<Row>(rows).map((row) => this.map(row));
    const hasMore = mapped.length > limit;
    const items = hasMore ? mapped.slice(0, limit) : mapped;
    const last = items.at(-1);
    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  update(
    tenantId: UUID,
    id: UUID,
    patch: {
      status?: CaseStatus;
      assigneeId?: UUID | null;
      priority?: Priority;
      resolutionCode?: string | null;
      resolutionReason?: string | null;
    },
    expectedVersion: number,
  ): ExceptionCase {
    return this.db.transaction(() =>
      this.updateWithinTransaction(tenantId, id, patch, expectedVersion),
    );
  }

  updateWithinTransaction(
    tenantId: UUID,
    id: UUID,
    patch: {
      status?: CaseStatus;
      assigneeId?: UUID | null;
      priority?: Priority;
      resolutionCode?: string | null;
      resolutionReason?: string | null;
    },
    expectedVersion: number,
  ): ExceptionCase {
    const current = this.findById(tenantId, id);
    if (!current) throw notFoundError("error.case.notFound", {}, { caseId: id });
    if (current.version !== expectedVersion) {
      throw versionConflictError(
        "error.case.versionConflict",
        {},
        {
          expectedVersion,
          actualVersion: current.version,
        },
      );
    }
    const next: ExceptionCase = {
      ...current,
      ...patch,
      version: current.version + 1,
      updatedAt: now(),
    };
    const result = this.db
      .prepare(
        `UPDATE cases SET status = ?, assignee_id = ?, priority = ?, resolution_code = ?,
         resolution_reason = ?, updated_at = ?, version = ?
         WHERE tenant_id = ? AND id = ? AND version = ?`,
      )
      .run(
        next.status,
        next.assigneeId,
        next.priority,
        next.resolutionCode,
        next.resolutionReason,
        next.updatedAt,
        next.version,
        tenantId,
        id,
        expectedVersion,
      );
    if (result.changes !== 1) {
      throw versionConflictError("error.case.versionConflict");
    }
    return next;
  }
}

function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt, id })).toString("base64url");
}

function decodeCursor(cursor: string): { createdAt: string; id: string } {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      createdAt: string;
      id: string;
    };
    if (!parsed.createdAt || !parsed.id) throw new Error("invalid");
    return parsed;
  } catch {
    throw badRequestError("error.cursor.invalid");
  }
}

export class CommentRepository {
  constructor(private readonly db: Database) {}

  insert(comment: CaseComment): void {
    this.db
      .prepare(
        "INSERT INTO comments (id, tenant_id, case_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        comment.id,
        comment.tenantId,
        comment.caseId,
        comment.authorId,
        comment.body,
        comment.createdAt,
      );
  }

  findByCaseId(tenantId: UUID, caseId: UUID): CaseComment[] {
    const rows = this.db
      .prepare("SELECT * FROM comments WHERE tenant_id = ? AND case_id = ? ORDER BY created_at")
      .all(tenantId, caseId);
    return many<Row>(rows).map((row) => ({
      id: string(row.id) as UUID,
      caseId: string(row.case_id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      authorId: string(row.author_id) as UUID,
      body: string(row.body),
      createdAt: string(row.created_at),
    }));
  }
}

export class ProposalRepository {
  constructor(private readonly db: Database) {}

  insert(proposal: ResolutionProposal): void {
    this.db
      .prepare(
        `INSERT INTO proposals (id, tenant_id, case_id, kind, payload, status, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        proposal.id,
        proposal.tenantId,
        proposal.caseId,
        proposal.kind,
        JSON.stringify(proposal.payload),
        proposal.status,
        proposal.createdBy,
        proposal.createdAt,
      );
  }

  private map(row: Row): ResolutionProposal {
    return {
      id: string(row.id) as UUID,
      caseId: string(row.case_id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      kind: string(row.kind) as ProposalKind,
      payload: parseJson(row.payload),
      status: string(row.status) as ResolutionProposal["status"],
      createdBy: row.created_by ? (string(row.created_by) as UUID) : null,
      createdAt: string(row.created_at),
    };
  }

  findById(tenantId: UUID, id: UUID): ResolutionProposal | null {
    const row = this.db
      .prepare("SELECT * FROM proposals WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  findByCaseId(tenantId: UUID, caseId: UUID): ResolutionProposal[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM proposals WHERE tenant_id = ? AND case_id = ? ORDER BY created_at DESC",
      )
      .all(tenantId, caseId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  updateStatus(tenantId: UUID, id: UUID, status: ResolutionProposal["status"]): void {
    this.db
      .prepare("UPDATE proposals SET status = ? WHERE tenant_id = ? AND id = ?")
      .run(status, tenantId, id);
  }
}

export class ApprovalRepository {
  constructor(private readonly db: Database) {}

  insert(approval: Approval): void {
    this.db
      .prepare(
        `INSERT INTO approvals (
          id, tenant_id, case_id, proposal_id, action_fingerprint, status,
          decided_by, decision, reason, created_at, expires_at, decided_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        approval.id,
        approval.tenantId,
        approval.caseId,
        approval.proposalId,
        approval.actionFingerprint,
        approval.status,
        approval.decidedBy,
        approval.decision,
        approval.reason,
        approval.createdAt,
        approval.expiresAt,
        approval.decidedAt,
      );
  }

  private map(row: Row): Approval {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      caseId: string(row.case_id) as UUID,
      proposalId: string(row.proposal_id) as UUID,
      actionFingerprint: string(row.action_fingerprint),
      status: string(row.status) as ApprovalStatus,
      decidedBy: nullableString(row.decided_by) as UUID | null,
      decision: (nullableString(row.decision) as Approval["decision"]) ?? null,
      reason: nullableString(row.reason),
      createdAt: string(row.created_at),
      expiresAt: string(row.expires_at),
      decidedAt: nullableString(row.decided_at),
    };
  }

  findById(tenantId: UUID, id: UUID): Approval | null {
    const row = this.db
      .prepare("SELECT * FROM approvals WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  findByCaseId(tenantId: UUID, caseId: UUID): Approval[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM approvals WHERE tenant_id = ? AND case_id = ? ORDER BY created_at DESC",
      )
      .all(tenantId, caseId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  findByProposalId(tenantId: UUID, proposalId: UUID): Approval | null {
    const row = this.db
      .prepare(
        "SELECT * FROM approvals WHERE tenant_id = ? AND proposal_id = ? ORDER BY created_at DESC LIMIT 1",
      )
      .get(tenantId, proposalId);
    return row ? this.map(row as Row) : null;
  }

  updateDecision(
    tenantId: UUID,
    id: UUID,
    status: ApprovalStatus,
    decision: "approved" | "rejected",
    decidedBy: UUID,
    reason: string | null,
  ): Approval {
    return this.db.transaction(() =>
      this.updateDecisionWithinTransaction(tenantId, id, status, decision, decidedBy, reason),
    );
  }

  updateDecisionWithinTransaction(
    tenantId: UUID,
    id: UUID,
    status: ApprovalStatus,
    decision: "approved" | "rejected",
    decidedBy: UUID,
    reason: string | null,
  ): Approval {
    const existing = this.findById(tenantId, id);
    if (!existing) throw notFoundError("error.approval.notFound", {}, { approvalId: id });
    if (existing.status !== "pending") {
      throw badRequestError("error.approval.alreadyDecided");
    }
    if (new Date(existing.expiresAt).getTime() < Date.now()) {
      this.db
        .prepare("UPDATE approvals SET status = 'expired' WHERE tenant_id = ? AND id = ?")
        .run(tenantId, id);
      throw badRequestError("error.approval.expired");
    }
    this.db
      .prepare(
        `UPDATE approvals SET status = ?, decision = ?, decided_by = ?, reason = ?, decided_at = ?
         WHERE tenant_id = ? AND id = ?`,
      )
      .run(status, decision, decidedBy, reason, now(), tenantId, id);
    return { ...existing, status, decision, decidedBy, reason, decidedAt: now() };
  }

  expireStale(): number {
    const result = this.db
      .prepare(
        "UPDATE approvals SET status = 'expired' WHERE status = 'pending' AND expires_at < ?",
      )
      .run(now());
    return Number(result.changes);
  }

  revoke(tenantId: UUID, id: UUID, revokedBy: UUID, reason: string): Approval {
    return this.db.transaction(() => this.revokeWithinTransaction(tenantId, id, revokedBy, reason));
  }

  revokeWithinTransaction(tenantId: UUID, id: UUID, revokedBy: UUID, reason: string): Approval {
    {
      const existing = this.findById(tenantId, id);
      if (!existing) throw notFoundError("error.approval.notFound", {}, { approvalId: id });
      if (existing.status !== "pending") {
        throw badRequestError("error.approval.notRevocable");
      }
      const decidedAt = now();
      this.db
        .prepare(
          `UPDATE approvals SET status = 'revoked', decision = 'rejected', decided_by = ?, reason = ?, decided_at = ?
           WHERE tenant_id = ? AND id = ?`,
        )
        .run(revokedBy, reason, decidedAt, tenantId, id);
      return {
        ...existing,
        status: "revoked",
        decision: "rejected",
        decidedBy: revokedBy,
        reason,
        decidedAt,
      };
    }
  }
}

export class AuditRepository {
  constructor(private readonly db: Database) {}

  insert(event: AuditEventInput): AuditEvent {
    const value: AuditEvent = {
      id: crypto.randomUUID() as UUID,
      tenantId: event.tenantId,
      actorType: event.actorType,
      actorId: event.actorId,
      eventType: event.eventType,
      caseId: event.caseId ?? null,
      timestamp: event.timestamp ?? now(),
      correlationId: event.correlationId,
      beforeRef: event.beforeRef ?? null,
      afterRef: event.afterRef ?? null,
      approvalRef: event.approvalRef ?? null,
      payload: event.payload ?? {},
    };
    this.db
      .prepare(
        `INSERT INTO audit_events (
          id, tenant_id, actor_type, actor_id, event_type, case_id, timestamp,
          correlation_id, before_ref, after_ref, approval_ref, payload
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        value.id,
        value.tenantId,
        value.actorType,
        value.actorId,
        value.eventType,
        value.caseId,
        value.timestamp,
        value.correlationId,
        value.beforeRef,
        value.afterRef,
        value.approvalRef,
        JSON.stringify(sanitizePayload(value.payload)),
      );
    return value;
  }

  findByCaseId(tenantId: UUID, caseId: UUID): AuditEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM audit_events WHERE tenant_id = ? AND case_id = ? ORDER BY timestamp")
      .all(tenantId, caseId);
    return many<Row>(rows).map((row) => ({
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      actorType: string(row.actor_type) as AuditEvent["actorType"],
      actorId: string(row.actor_id),
      eventType: string(row.event_type),
      caseId: nullableString(row.case_id) as UUID | null,
      timestamp: string(row.timestamp),
      correlationId: string(row.correlation_id),
      beforeRef: nullableString(row.before_ref),
      afterRef: nullableString(row.after_ref),
      approvalRef: nullableString(row.approval_ref) as UUID | null,
      payload: parseJson(row.payload),
    }));
  }

  findByTenant(tenantId: UUID, limit = 200): AuditEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM audit_events WHERE tenant_id = ? ORDER BY timestamp DESC LIMIT ?")
      .all(tenantId, limit);
    return many<Row>(rows).map((row) => ({
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      actorType: string(row.actor_type) as AuditEvent["actorType"],
      actorId: string(row.actor_id),
      eventType: string(row.event_type),
      caseId: nullableString(row.case_id) as UUID | null,
      timestamp: string(row.timestamp),
      correlationId: string(row.correlation_id),
      beforeRef: nullableString(row.before_ref),
      afterRef: nullableString(row.after_ref),
      approvalRef: nullableString(row.approval_ref) as UUID | null,
      payload: parseJson(row.payload),
    }));
  }
}

function sanitizePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const blocked = /iban|bic|password|secret|token|authorization/i;
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !blocked.test(key)));
}

export interface Job {
  id: UUID;
  tenantId: UUID;
  documentId: UUID;
  status: "pending" | "processing" | "completed" | "failed" | "dead_letter";
  attempts: number;
  createdAt: string;
  updatedAt: string;
  lastError: string | null;
  correlationId: string;
  idempotencyKey: string;
}

export class JobRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): Job {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      documentId: string(row.document_id) as UUID,
      status: string(row.status) as Job["status"],
      attempts: Number(row.attempts),
      createdAt: string(row.created_at),
      updatedAt: string(row.updated_at),
      lastError: nullableString(row.last_error),
      correlationId: string(row.correlation_id),
      idempotencyKey: string(row.idempotency_key),
    };
  }

  enqueue(input: {
    id: UUID;
    tenantId: UUID;
    documentId: UUID;
    correlationId: string;
    idempotencyKey: string;
  }): void {
    const timestamp = now();
    this.db
      .prepare(
        `INSERT INTO jobs (
          id, tenant_id, document_id, status, attempts, created_at, updated_at,
          last_error, correlation_id, idempotency_key
        ) VALUES (?, ?, ?, 'pending', 0, ?, ?, NULL, ?, ?)`,
      )
      .run(
        input.id,
        input.tenantId,
        input.documentId,
        timestamp,
        timestamp,
        input.correlationId,
        input.idempotencyKey,
      );
  }

  claimNext(): Job | null {
    return this.db.transaction(() => {
      const row = this.db
        .prepare("SELECT * FROM jobs WHERE status = 'pending' ORDER BY created_at, id LIMIT 1")
        .get();
      if (!row) return null;
      const job = this.map(row as Row);
      const result = this.db
        .prepare(
          "UPDATE jobs SET status = 'processing', updated_at = ? WHERE id = ? AND status = 'pending'",
        )
        .run(now(), job.id);
      return result.changes === 1 ? { ...job, status: "processing" as const } : null;
    });
  }

  claimNextById(id: UUID): Job | null {
    return this.db.transaction(() => {
      const row = this.db.prepare("SELECT * FROM jobs WHERE id = ? AND status = 'pending'").get(id);
      if (!row) return null;
      const result = this.db
        .prepare(
          "UPDATE jobs SET status = 'processing', updated_at = ? WHERE id = ? AND status = 'pending'",
        )
        .run(now(), id);
      return result.changes === 1
        ? { ...this.map(row as Row), status: "processing" as const }
        : null;
    });
  }

  complete(id: UUID): void {
    this.db
      .prepare(
        "UPDATE jobs SET status = 'completed', updated_at = ?, last_error = NULL WHERE id = ?",
      )
      .run(now(), id);
  }

  fail(id: UUID, error: string, maxAttempts = 3): "pending" | "dead_letter" {
    return this.db.transaction(() => {
      const row = this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
      if (!row) throw notFoundError("error.job.notFound", {}, { jobId: id });
      const job = this.map(row as Row);
      const attempts = job.attempts + 1;
      const status: "pending" | "dead_letter" = attempts >= maxAttempts ? "dead_letter" : "pending";
      this.db
        .prepare(
          "UPDATE jobs SET status = ?, attempts = ?, last_error = ?, updated_at = ? WHERE id = ?",
        )
        .run(status, attempts, error.slice(0, 2000), now(), id);
      return status;
    });
  }

  findByDocumentId(tenantId: UUID, documentId: UUID): Job | null {
    const row = this.db
      .prepare(
        "SELECT * FROM jobs WHERE tenant_id = ? AND document_id = ? ORDER BY created_at DESC LIMIT 1",
      )
      .get(tenantId, documentId);
    return row ? this.map(row as Row) : null;
  }

  findById(tenantId: UUID, id: UUID): Job | null {
    const row = this.db
      .prepare("SELECT * FROM jobs WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  retryDeadLetter(id: UUID): void {
    this.db
      .prepare(
        "UPDATE jobs SET status = 'pending', attempts = 0, last_error = NULL, updated_at = ? WHERE id = ?",
      )
      .run(now(), id);
  }

  listPending(): Job[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM jobs WHERE status IN ('pending', 'processing', 'dead_letter') ORDER BY created_at DESC",
      )
      .all();
    return many<Row>(rows).map((row) => this.map(row));
  }

  listOpenByTenant(tenantId: UUID): Job[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM jobs
         WHERE tenant_id = ? AND status IN ('pending', 'processing', 'dead_letter')
         ORDER BY created_at DESC`,
      )
      .all(tenantId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  countByStatus(): Record<string, number> {
    const rows = this.db
      .prepare("SELECT status, COUNT(*) AS count FROM jobs GROUP BY status")
      .all() as Array<{ status: string; count: number }>;
    return Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
  }
}

export class IdempotencyRepository {
  constructor(private readonly db: Database) {}

  get(tenantId: UUID, scope: string, key: string): unknown | null {
    const row = this.db
      .prepare("SELECT response FROM idempotency WHERE tenant_id = ? AND scope = ? AND key = ?")
      .get(tenantId, scope, key);
    return row ? parseJson((row as Row).response) : null;
  }

  put(tenantId: UUID, scope: string, key: string, response: unknown): void {
    this.db
      .prepare(
        "INSERT INTO idempotency (key, tenant_id, scope, response, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(key, tenantId, scope, JSON.stringify(response ?? null), now());
  }

  countOlderThan(cutoff: string): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS count FROM idempotency WHERE created_at < ?")
      .get(cutoff);
    return Number((row as Row).count);
  }

  deleteOlderThan(cutoff: string): UUID[] {
    const rows = this.db
      .prepare("DELETE FROM idempotency WHERE created_at < ? RETURNING tenant_id")
      .all(cutoff);
    return many<Row>(rows).map((row) => string(row.tenant_id) as UUID);
  }
}

export interface PurchaseOrder {
  id: UUID;
  tenantId: UUID;
  supplierName: string;
  poNumber: string;
  grossTotal: { currency: string; minorUnits: string };
  receivedAt: string;
}

export class PurchaseOrderRepository {
  constructor(private readonly db: Database) {}

  insert(order: PurchaseOrder): void {
    this.db
      .prepare(
        `INSERT INTO purchase_orders (id, tenant_id, supplier_name, po_number, payload, received_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        order.id,
        order.tenantId,
        order.supplierName,
        order.poNumber,
        JSON.stringify(order),
        order.receivedAt,
      );
  }

  findBySupplier(tenantId: UUID, supplierName: string): PurchaseOrder[] {
    const rows = this.db
      .prepare("SELECT payload FROM purchase_orders WHERE tenant_id = ? AND supplier_name = ?")
      .all(tenantId, supplierName);
    return many<Row>(rows).map((row) => parseJson<PurchaseOrder>(row.payload));
  }

  list(tenantId: UUID): PurchaseOrder[] {
    const rows = this.db
      .prepare("SELECT payload FROM purchase_orders WHERE tenant_id = ?")
      .all(tenantId);
    return many<Row>(rows).map((row) => parseJson<PurchaseOrder>(row.payload));
  }

  findBySupplierAndNumber(
    tenantId: UUID,
    supplierName: string,
    poNumber: string,
  ): PurchaseOrder | null {
    const row = this.db
      .prepare(
        `SELECT payload FROM purchase_orders
         WHERE tenant_id = ? AND supplier_name = ? AND po_number = ? LIMIT 1`,
      )
      .get(tenantId, supplierName, poNumber);
    return row ? parseJson<PurchaseOrder>(row.payload) : null;
  }
}

export interface SummaryRecord {
  id: UUID;
  tenantId: UUID;
  caseId: UUID;
  provider: string;
  model: string;
  promptVersion: string;
  inputRefs: string[];
  output: unknown;
  status: "ok" | "unavailable";
  createdAt: string;
}

export class SummaryRepository {
  constructor(private readonly db: Database) {}

  insert(record: SummaryRecord): void {
    this.db
      .prepare(
        `INSERT INTO summaries (
          id, tenant_id, case_id, provider, model, prompt_version,
          input_refs, output, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.id,
        record.tenantId,
        record.caseId,
        record.provider,
        record.model,
        record.promptVersion,
        JSON.stringify(record.inputRefs),
        JSON.stringify(record.output),
        record.status,
        record.createdAt,
      );
  }

  findLatestByCase(tenantId: UUID, caseId: UUID): SummaryRecord | null {
    const row = this.db
      .prepare(
        "SELECT * FROM summaries WHERE tenant_id = ? AND case_id = ? ORDER BY created_at DESC LIMIT 1",
      )
      .get(tenantId, caseId);
    if (!row) return null;
    const data = row as Row;
    return {
      id: string(data.id) as UUID,
      tenantId: string(data.tenant_id) as UUID,
      caseId: string(data.case_id) as UUID,
      provider: string(data.provider),
      model: string(data.model),
      promptVersion: string(data.prompt_version),
      inputRefs: parseJson(row.input_refs),
      output: parseJson(row.output),
      status: string(data.status) as SummaryRecord["status"],
      createdAt: string(data.created_at),
    };
  }
}

export class OutboxRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): OutboxEntry {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      caseId: string(row.case_id) as UUID,
      proposalId: string(row.proposal_id) as UUID,
      approvalId: string(row.approval_id) as UUID,
      actionName: string(row.action_name) as RegisteredActionName,
      actionFingerprint: string(row.action_fingerprint),
      payload: parseJson<ClarificationOutboxPayload>(row.payload),
      status: string(row.status) as OutboxEntry["status"],
      createdAt: string(row.created_at),
      correlationId: string(row.correlation_id),
      requesterId: string(row.requester_id) as UUID,
      approverId: string(row.approver_id) as UUID,
    };
  }

  insertIfAbsent(entry: OutboxEntry): { entry: OutboxEntry; replayed: boolean } {
    const result = this.db
      .prepare(
        `INSERT OR IGNORE INTO outbox_entries (
          id, tenant_id, case_id, proposal_id, approval_id, action_name,
          action_fingerprint, payload, status, created_at, correlation_id,
          requester_id, approver_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.id,
        entry.tenantId,
        entry.caseId,
        entry.proposalId,
        entry.approvalId,
        entry.actionName,
        entry.actionFingerprint,
        JSON.stringify(entry.payload),
        entry.status,
        entry.createdAt,
        entry.correlationId,
        entry.requesterId,
        entry.approverId,
      );
    if (result.changes === 1) return { entry, replayed: false };
    const existing = this.findByFingerprint(entry.tenantId, entry.actionFingerprint);
    if (!existing) throw notFoundError("error.outbox.notFound");
    return { entry: existing, replayed: true };
  }

  findByFingerprint(tenantId: UUID, fingerprint: string): OutboxEntry | null {
    const row = this.db
      .prepare("SELECT * FROM outbox_entries WHERE tenant_id = ? AND action_fingerprint = ?")
      .get(tenantId, fingerprint);
    return row ? this.map(row as Row) : null;
  }

  findByCaseId(tenantId: UUID, caseId: UUID): OutboxEntry[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM outbox_entries WHERE tenant_id = ? AND case_id = ? ORDER BY created_at DESC",
      )
      .all(tenantId, caseId);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class SupplierRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): SupplierRecord {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      subsidiaryId: nullableString(row.subsidiary_id) as UUID | null,
      name: string(row.name),
      contactEmail: nullableString(row.contact_email),
      contactPhone: nullableString(row.contact_phone),
      addressLine: nullableString(row.address_line),
      bankAccountIban: decryptField(nullableString(row.bank_account_iban)),
      bankAccountBic: decryptField(nullableString(row.bank_account_bic)),
      version: Number(row.version),
      createdAt: string(row.created_at),
      updatedAt: string(row.updated_at),
    };
  }

  insert(supplier: SupplierRecord): void {
    this.db
      .prepare(
        `INSERT INTO suppliers (
          id, tenant_id, subsidiary_id, name, contact_email, contact_phone, address_line,
          bank_account_iban, bank_account_bic, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        supplier.id,
        supplier.tenantId,
        supplier.subsidiaryId,
        supplier.name,
        supplier.contactEmail,
        supplier.contactPhone,
        supplier.addressLine,
        encryptField(supplier.bankAccountIban),
        encryptField(supplier.bankAccountBic),
        supplier.version,
        supplier.createdAt,
        supplier.updatedAt,
      );
  }

  findById(tenantId: UUID, id: UUID): SupplierRecord | null {
    const row = this.db
      .prepare("SELECT * FROM suppliers WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  list(tenantId: UUID): SupplierRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM suppliers WHERE tenant_id = ? ORDER BY name, id")
      .all(tenantId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  findByTenantAndName(tenantId: UUID, name: string): SupplierRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM suppliers WHERE tenant_id = ? AND lower(name) = lower(?)")
      .all(tenantId, name.trim());
    return many<Row>(rows).map((row) => this.map(row));
  }

  assignMissingSubsidiary(tenantId: UUID, subsidiaryId: UUID): number {
    const result = this.db
      .prepare(
        "UPDATE suppliers SET subsidiary_id = ? WHERE tenant_id = ? AND subsidiary_id IS NULL",
      )
      .run(subsidiaryId, tenantId);
    return Number(result.changes);
  }

  updateWithinTransaction(
    tenantId: UUID,
    id: UUID,
    patch: Partial<
      Pick<
        SupplierRecord,
        | "subsidiaryId"
        | "name"
        | "contactEmail"
        | "contactPhone"
        | "addressLine"
        | "bankAccountIban"
        | "bankAccountBic"
      >
    >,
    expectedVersion: number,
  ): SupplierRecord {
    const current = this.findById(tenantId, id);
    if (!current) throw notFoundError("error.supplier.notFound", {}, { supplierId: id });
    if (current.version !== expectedVersion) {
      throw versionConflictError(
        "error.case.versionConflict",
        {},
        { expectedVersion, actualVersion: current.version },
      );
    }
    const next: SupplierRecord = {
      ...current,
      ...patch,
      version: current.version + 1,
      updatedAt: now(),
    };
    const result = this.db
      .prepare(
        `UPDATE suppliers SET subsidiary_id = ?, name = ?, contact_email = ?, contact_phone = ?, address_line = ?,
         bank_account_iban = ?, bank_account_bic = ?, updated_at = ?, version = ?
         WHERE tenant_id = ? AND id = ? AND version = ?`,
      )
      .run(
        next.subsidiaryId,
        next.name,
        next.contactEmail,
        next.contactPhone,
        next.addressLine,
        encryptField(next.bankAccountIban),
        encryptField(next.bankAccountBic),
        next.updatedAt,
        next.version,
        tenantId,
        id,
        expectedVersion,
      );
    if (result.changes !== 1) throw versionConflictError("error.case.versionConflict");
    return next;
  }
}

export class TrustedContactRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): TrustedSupplierContact {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      supplierId: string(row.supplier_id) as UUID,
      name: string(row.name),
      channel: string(row.channel) as VerificationChannel,
      value: decryptField(string(row.value)) ?? "",
      active: Number(row.active) === 1,
      establishedAt: string(row.established_at),
      establishedBy: string(row.established_by) as UUID,
    };
  }

  insert(contact: TrustedSupplierContact): void {
    this.db
      .prepare(
        `INSERT INTO supplier_trusted_contacts (
          id, tenant_id, supplier_id, name, channel, value, active, established_at, established_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        contact.id,
        contact.tenantId,
        contact.supplierId,
        contact.name,
        contact.channel,
        encryptField(contact.value),
        contact.active ? 1 : 0,
        contact.establishedAt,
        contact.establishedBy,
      );
  }

  findById(tenantId: UUID, id: UUID): TrustedSupplierContact | null {
    const row = this.db
      .prepare("SELECT * FROM supplier_trusted_contacts WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  findBySupplier(tenantId: UUID, supplierId: UUID): TrustedSupplierContact[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM supplier_trusted_contacts WHERE tenant_id = ? AND supplier_id = ? ORDER BY established_at",
      )
      .all(tenantId, supplierId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  list(tenantId: UUID): TrustedSupplierContact[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM supplier_trusted_contacts WHERE tenant_id = ? ORDER BY established_at",
      )
      .all(tenantId);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class SupplierChangeCaseRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): SupplierChangeCaseRecord {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      supplierId: nullableString(row.supplier_id) as UUID | null,
      supplierVersion:
        row.supplier_version === null || row.supplier_version === undefined
          ? null
          : Number(row.supplier_version),
      status: string(row.status) as SupplierChangeStatus,
      requestSource: string(row.request_source) as SupplierChangeCaseRecord["requestSource"],
      requesterId: string(row.requester_id) as UUID,
      reason: string(row.reason),
      createdAt: string(row.created_at),
      updatedAt: string(row.updated_at),
      version: Number(row.version),
      changeSetHash: string(row.change_set_hash),
      riskFlags: parseJson<SupplierChangeRiskFlag[]>(row.risk_flags),
      applyStatus: string(row.apply_status) as SupplierChangeCaseRecord["applyStatus"],
      externalRef: nullableString(row.external_ref),
      appliedAt: nullableString(row.applied_at),
      escalated: Number(row.escalated) === 1,
    };
  }

  insert(value: SupplierChangeCaseRecord): void {
    this.db
      .prepare(
        `INSERT INTO supplier_change_cases (
          id, tenant_id, supplier_id, supplier_version, status, request_source,
          requester_id, reason, created_at, updated_at, version, change_set_hash,
          risk_flags, apply_status, external_ref, applied_at, escalated
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        value.id,
        value.tenantId,
        value.supplierId,
        value.supplierVersion,
        value.status,
        value.requestSource,
        value.requesterId,
        value.reason,
        value.createdAt,
        value.updatedAt,
        value.version,
        value.changeSetHash,
        JSON.stringify(value.riskFlags),
        value.applyStatus,
        value.externalRef,
        value.appliedAt,
        value.escalated ? 1 : 0,
      );
  }

  findById(tenantId: UUID, id: UUID): SupplierChangeCaseRecord | null {
    const row = this.db
      .prepare("SELECT * FROM supplier_change_cases WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  countByStatus(tenantId: UUID): {
    total: number;
    byStatus: Partial<Record<SupplierChangeStatus, number>>;
  } {
    const rows = this.db
      .prepare(
        "SELECT status, COUNT(*) AS count FROM supplier_change_cases WHERE tenant_id = ? GROUP BY status",
      )
      .all(tenantId);
    const byStatus: Partial<Record<SupplierChangeStatus, number>> = {};
    let total = 0;
    for (const entry of many<Row>(rows)) {
      const status = string(entry.status) as SupplierChangeStatus;
      const count = Number(entry.count);
      byStatus[status] = count;
      total += count;
    }
    return { total, byStatus };
  }

  list(
    tenantId: UUID,
    filters: {
      status?: SupplierChangeStatus;
      supplierId?: UUID;
      cursor?: string;
      limit?: number;
    } = {},
  ): { items: SupplierChangeCaseRecord[]; nextCursor: string | null } {
    const limit = Math.min(Math.max(filters.limit ?? 25, 1), 100);
    const conditions = ["tenant_id = ?"];
    const params: Array<string | number | null> = [tenantId];
    if (filters.status) {
      conditions.push("status = ?");
      params.push(filters.status);
    }
    if (filters.supplierId) {
      conditions.push("supplier_id = ?");
      params.push(filters.supplierId);
    }
    if (filters.cursor) {
      const decoded = decodeCursor(filters.cursor);
      conditions.push("(created_at < ? OR (created_at = ? AND id < ?))");
      params.push(decoded.createdAt, decoded.createdAt, decoded.id);
    }
    const rows = this.db
      .prepare(
        `SELECT * FROM supplier_change_cases WHERE ${conditions.join(" AND ")}
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(...params, limit + 1);
    const mapped = many<Row>(rows).map((row) => this.map(row));
    const hasMore = mapped.length > limit;
    const items = hasMore ? mapped.slice(0, limit) : mapped;
    const last = items.at(-1);
    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  updateWithinTransaction(
    tenantId: UUID,
    id: UUID,
    patch: Partial<
      Pick<
        SupplierChangeCaseRecord,
        | "status"
        | "changeSetHash"
        | "supplierVersion"
        | "riskFlags"
        | "applyStatus"
        | "externalRef"
        | "appliedAt"
        | "escalated"
      >
    >,
    expectedVersion: number,
  ): SupplierChangeCaseRecord {
    const current = this.findById(tenantId, id);
    if (!current)
      throw notFoundError("error.supplierChange.notFound", {}, { supplierChangeCaseId: id });
    if (current.version !== expectedVersion) {
      throw versionConflictError(
        "error.supplierChange.versionConflict",
        {},
        { expectedVersion, actualVersion: current.version },
      );
    }
    const next: SupplierChangeCaseRecord = {
      ...current,
      ...patch,
      version: current.version + 1,
      updatedAt: now(),
    };
    const result = this.db
      .prepare(
        `UPDATE supplier_change_cases SET status = ?, supplier_version = ?, change_set_hash = ?,
         risk_flags = ?, apply_status = ?, external_ref = ?, applied_at = ?, escalated = ?,
         updated_at = ?, version = ?
         WHERE tenant_id = ? AND id = ? AND version = ?`,
      )
      .run(
        next.status,
        next.supplierVersion,
        next.changeSetHash,
        JSON.stringify(next.riskFlags),
        next.applyStatus,
        next.externalRef,
        next.appliedAt,
        next.escalated ? 1 : 0,
        next.updatedAt,
        next.version,
        tenantId,
        id,
        expectedVersion,
      );
    if (result.changes !== 1) throw versionConflictError("error.supplierChange.versionConflict");
    return next;
  }
}

export class SupplierChangeFieldRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): SupplierChangeFieldRecord {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      caseId: string(row.case_id) as UUID,
      fieldName: string(row.field_name) as SupplierFieldName,
      currentValue: nullableString(row.current_value),
      proposedValue: string(row.proposed_value),
      sourceDocumentRef: nullableString(row.source_document_ref),
      verifiedValue: nullableString(row.verified_value),
      sensitive: Number(row.sensitive) === 1,
      createdAt: string(row.created_at),
    };
  }

  insertMany(fields: SupplierChangeFieldRecord[]): void {
    const statement = this.db.prepare(
      `INSERT INTO supplier_change_fields (
        id, tenant_id, case_id, field_name, current_value, proposed_value,
        source_document_ref, verified_value, sensitive, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const field of fields) {
      statement.run(
        field.id,
        field.tenantId,
        field.caseId,
        field.fieldName,
        field.currentValue,
        field.proposedValue,
        field.sourceDocumentRef,
        field.verifiedValue,
        field.sensitive ? 1 : 0,
        field.createdAt,
      );
    }
  }

  findByCaseId(tenantId: UUID, caseId: UUID): SupplierChangeFieldRecord[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM supplier_change_fields WHERE tenant_id = ? AND case_id = ? ORDER BY field_name",
      )
      .all(tenantId, caseId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  deleteByCaseId(tenantId: UUID, caseId: UUID): void {
    this.db
      .prepare("DELETE FROM supplier_change_fields WHERE tenant_id = ? AND case_id = ?")
      .run(tenantId, caseId);
  }

  setVerifiedValue(tenantId: UUID, caseId: UUID, verifiedValue: string): void {
    this.db
      .prepare(
        "UPDATE supplier_change_fields SET verified_value = ? WHERE tenant_id = ? AND case_id = ?",
      )
      .run(verifiedValue, tenantId, caseId);
  }
}

export class SupplierVerificationRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): SupplierVerificationRecord {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      caseId: string(row.case_id) as UUID,
      verifierId: string(row.verifier_id) as UUID,
      trustedContactRef: string(row.trusted_contact_ref) as UUID,
      channel: string(row.channel) as VerificationChannel,
      changeSetHash: string(row.change_set_hash),
      attemptedAt: string(row.attempted_at),
      outcome: string(row.outcome) as VerificationOutcome,
      evidenceRef: nullableString(row.evidence_ref),
      notesRedacted: nullableString(row.notes_redacted),
      createdAt: string(row.created_at),
    };
  }

  insert(record: SupplierVerificationRecord): void {
    this.db
      .prepare(
        `INSERT INTO supplier_verification_records (
          id, tenant_id, case_id, verifier_id, trusted_contact_ref, channel,
          change_set_hash, attempted_at, outcome, evidence_ref, notes_redacted, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.id,
        record.tenantId,
        record.caseId,
        record.verifierId,
        record.trustedContactRef,
        record.channel,
        record.changeSetHash,
        record.attemptedAt,
        record.outcome,
        record.evidenceRef,
        record.notesRedacted,
        record.createdAt,
      );
  }

  findByCaseId(tenantId: UUID, caseId: UUID): SupplierVerificationRecord[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM supplier_verification_records WHERE tenant_id = ? AND case_id = ? ORDER BY created_at",
      )
      .all(tenantId, caseId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  findLatestConfirmed(tenantId: UUID, caseId: UUID): SupplierVerificationRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM supplier_verification_records
         WHERE tenant_id = ? AND case_id = ? AND outcome = 'confirmed'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(tenantId, caseId);
    return row ? this.map(row as Row) : null;
  }

  findLatest(tenantId: UUID, caseId: UUID): SupplierVerificationRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM supplier_verification_records
         WHERE tenant_id = ? AND case_id = ?
         ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      )
      .get(tenantId, caseId);
    return row ? this.map(row as Row) : null;
  }

  countByTenant(tenantId: UUID): { total: number; confirmed: number } {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN outcome = 'confirmed' THEN 1 ELSE 0 END) AS confirmed
         FROM supplier_verification_records WHERE tenant_id = ?`,
      )
      .get(tenantId) as Row;
    return { total: Number(row.total ?? 0), confirmed: Number(row.confirmed ?? 0) };
  }
}

export class SupplierChangeApprovalRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): SupplierChangeApprovalRecord {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      caseId: string(row.case_id) as UUID,
      approverId: nullableString(row.approver_id) as UUID | null,
      changeSetHash: string(row.change_set_hash),
      status: string(row.status) as SupplierChangeApprovalRecord["status"],
      decision: nullableString(row.decision) as SupplierChangeDecision | null,
      reason: nullableString(row.reason),
      overrideVerification: Number(row.override_verification) === 1,
      createdAt: string(row.created_at),
      expiresAt: string(row.expires_at),
      decidedAt: nullableString(row.decided_at),
    };
  }

  insert(record: SupplierChangeApprovalRecord): void {
    this.db
      .prepare(
        `INSERT INTO supplier_change_approvals (
          id, tenant_id, case_id, approver_id, change_set_hash, status, decision,
          reason, override_verification, created_at, expires_at, decided_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.id,
        record.tenantId,
        record.caseId,
        record.approverId,
        record.changeSetHash,
        record.status,
        record.decision,
        record.reason,
        record.overrideVerification ? 1 : 0,
        record.createdAt,
        record.expiresAt,
        record.decidedAt,
      );
  }

  findById(tenantId: UUID, id: UUID): SupplierChangeApprovalRecord | null {
    const row = this.db
      .prepare("SELECT * FROM supplier_change_approvals WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  findByCaseId(tenantId: UUID, caseId: UUID): SupplierChangeApprovalRecord[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM supplier_change_approvals WHERE tenant_id = ? AND case_id = ? ORDER BY created_at DESC",
      )
      .all(tenantId, caseId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  findLatestDecided(tenantId: UUID, caseId: UUID): SupplierChangeApprovalRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM supplier_change_approvals
         WHERE tenant_id = ? AND case_id = ? AND status = 'decided' AND decision = 'approved'
         ORDER BY decided_at DESC LIMIT 1`,
      )
      .get(tenantId, caseId);
    return row ? this.map(row as Row) : null;
  }

  updateDecisionWithinTransaction(
    tenantId: UUID,
    id: UUID,
    decision: SupplierChangeDecision,
    approverId: UUID,
    reason: string | null,
  ): SupplierChangeApprovalRecord {
    const existing = this.findById(tenantId, id);
    if (!existing)
      throw notFoundError("error.supplierChange.approvalNotFound", {}, { approvalId: id });
    if (existing.status !== "pending") {
      throw badRequestError("error.supplierChange.approvalAlreadyDecided");
    }
    if (Date.parse(existing.expiresAt) < Date.now()) {
      this.db
        .prepare(
          "UPDATE supplier_change_approvals SET status = 'expired' WHERE tenant_id = ? AND id = ?",
        )
        .run(tenantId, id);
      throw badRequestError("error.supplierChange.approvalExpired");
    }
    const decidedAt = now();
    this.db
      .prepare(
        `UPDATE supplier_change_approvals SET status = 'decided', decision = ?, approver_id = ?,
         reason = ?, decided_at = ? WHERE tenant_id = ? AND id = ?`,
      )
      .run(decision, approverId, reason, decidedAt, tenantId, id);
    return { ...existing, status: "decided", decision, approverId, reason, decidedAt };
  }

  expirePendingForCaseWithinTransaction(tenantId: UUID, caseId: UUID): number {
    const result = this.db
      .prepare(
        "UPDATE supplier_change_approvals SET status = 'expired' WHERE tenant_id = ? AND case_id = ? AND status = 'pending'",
      )
      .run(tenantId, caseId);
    return Number(result.changes);
  }

  listDecidedByTenant(tenantId: UUID): SupplierChangeApprovalRecord[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM supplier_change_approvals WHERE tenant_id = ? AND status = 'decided' ORDER BY decided_at",
      )
      .all(tenantId);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class SupplierChangeAuditRepository {
  constructor(private readonly db: Database) {}

  insert(event: SupplierChangeAuditEventInput): SupplierChangeAuditEvent {
    const value: SupplierChangeAuditEvent = {
      id: crypto.randomUUID() as UUID,
      tenantId: event.tenantId,
      caseId: event.caseId,
      actorType: event.actorType,
      actorId: event.actorId,
      eventType: event.eventType,
      timestamp: event.timestamp ?? now(),
      correlationId: event.correlationId,
      sourceRef: event.sourceRef ?? null,
      payload: event.payload ?? {},
    };
    this.db
      .prepare(
        `INSERT INTO supplier_change_audit_events (
          id, tenant_id, case_id, actor_type, actor_id, event_type, timestamp,
          correlation_id, source_ref, payload
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        value.id,
        value.tenantId,
        value.caseId,
        value.actorType,
        value.actorId,
        value.eventType,
        value.timestamp,
        value.correlationId,
        value.sourceRef,
        JSON.stringify(sanitizePayload(value.payload)),
      );
    return value;
  }

  private map(row: Row): SupplierChangeAuditEvent {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      caseId: string(row.case_id) as UUID,
      actorType: string(row.actor_type) as SupplierChangeAuditEvent["actorType"],
      actorId: string(row.actor_id),
      eventType: string(row.event_type),
      timestamp: string(row.timestamp),
      correlationId: string(row.correlation_id),
      sourceRef: nullableString(row.source_ref),
      payload: parseJson(row.payload),
    };
  }

  findByCaseId(tenantId: UUID, caseId: UUID): SupplierChangeAuditEvent[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM supplier_change_audit_events WHERE tenant_id = ? AND case_id = ? ORDER BY timestamp, id",
      )
      .all(tenantId, caseId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  findByTenant(tenantId: UUID, limit = 500): SupplierChangeAuditEvent[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM supplier_change_audit_events WHERE tenant_id = ? ORDER BY timestamp DESC LIMIT ?",
      )
      .all(tenantId, limit);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class SupplierChangePolicyRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): SupplierChangePolicyRecord {
    return {
      tenantId: string(row.tenant_id) as UUID,
      subsidiaryId: null,
      policyVersion: string(row.policy_version),
      approverRole: string(row.approver_role) as Role,
      requireSeparateVerifier: Number(row.require_separate_verifier) === 1,
      requireSeparateApprover: Number(row.require_separate_approver) === 1,
      requireConfirmedVerification: Number(row.require_confirmed_verification) === 1,
      allowApprovalOverride: Number(row.allow_approval_override) === 1,
      approvalExpiresAfterMinutes: Number(row.approval_expires_after_minutes),
      updatedAt: string(row.updated_at),
      updatedBy: nullableString(row.updated_by) as UUID | null,
    };
  }

  findByTenant(tenantId: UUID): SupplierChangePolicyRecord | null {
    const row = this.db
      .prepare("SELECT * FROM supplier_change_policies WHERE tenant_id = ?")
      .get(tenantId);
    return row ? this.map(row as Row) : null;
  }

  upsert(record: SupplierChangePolicyRecord): void {
    const sequence = Number(record.policyVersion.split("-v").at(-1) ?? 1);
    this.db
      .prepare(
        `INSERT INTO supplier_change_policies (
          tenant_id, policy_version, policy_sequence, approver_role,
          require_separate_verifier, require_separate_approver,
          require_confirmed_verification, allow_approval_override,
          approval_expires_after_minutes, updated_at, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id) DO UPDATE SET
          policy_version = excluded.policy_version,
          policy_sequence = excluded.policy_sequence,
          approver_role = excluded.approver_role,
          require_separate_verifier = excluded.require_separate_verifier,
          require_separate_approver = excluded.require_separate_approver,
          require_confirmed_verification = excluded.require_confirmed_verification,
          allow_approval_override = excluded.allow_approval_override,
          approval_expires_after_minutes = excluded.approval_expires_after_minutes,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by`,
      )
      .run(
        record.tenantId,
        record.policyVersion,
        sequence,
        record.approverRole,
        record.requireSeparateVerifier ? 1 : 0,
        record.requireSeparateApprover ? 1 : 0,
        record.requireConfirmedVerification ? 1 : 0,
        record.allowApprovalOverride ? 1 : 0,
        record.approvalExpiresAfterMinutes,
        record.updatedAt,
        record.updatedBy,
      );
  }
}

export class EmailSenderRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): EmailSenderAllowlistEntry {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      pattern: string(row.pattern),
      createdAt: string(row.created_at),
      createdBy: string(row.created_by) as UUID,
    };
  }

  insert(entry: EmailSenderAllowlistEntry): void {
    this.db
      .prepare(
        `INSERT INTO email_sender_allowlist (id, tenant_id, pattern, created_at, created_by)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(entry.id, entry.tenantId, entry.pattern, entry.createdAt, entry.createdBy);
  }

  findByTenantAndPattern(tenantId: UUID, pattern: string): EmailSenderAllowlistEntry | null {
    const row = this.db
      .prepare("SELECT * FROM email_sender_allowlist WHERE tenant_id = ? AND pattern = ?")
      .get(tenantId, pattern);
    return row ? this.map(row as Row) : null;
  }

  list(tenantId: UUID): EmailSenderAllowlistEntry[] {
    const rows = this.db
      .prepare("SELECT * FROM email_sender_allowlist WHERE tenant_id = ? ORDER BY pattern")
      .all(tenantId);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class IntakeTokenRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): TenantIntakeToken {
    return {
      tenantId: string(row.tenant_id) as UUID,
      tokenHash: string(row.token_hash),
      createdAt: string(row.created_at),
      createdBy: string(row.created_by) as UUID,
      rotatedAt: nullableString(row.rotated_at),
    };
  }

  findByTenant(tenantId: UUID): TenantIntakeToken | null {
    const row = this.db
      .prepare("SELECT * FROM tenant_intake_tokens WHERE tenant_id = ?")
      .get(tenantId);
    return row ? this.map(row as Row) : null;
  }

  findByHash(tokenHash: string): TenantIntakeToken | null {
    const row = this.db
      .prepare("SELECT * FROM tenant_intake_tokens WHERE token_hash = ?")
      .get(tokenHash);
    return row ? this.map(row as Row) : null;
  }

  upsert(token: TenantIntakeToken): void {
    this.db
      .prepare(
        `INSERT INTO tenant_intake_tokens (tenant_id, token_hash, created_at, created_by, rotated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id) DO UPDATE SET
           token_hash = excluded.token_hash,
           rotated_at = excluded.rotated_at`,
      )
      .run(token.tenantId, token.tokenHash, token.createdAt, token.createdBy, token.rotatedAt);
  }
}

export class EmailIntakeRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): EmailIntakeRecord {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      messageId: string(row.message_id),
      sender: string(row.sender),
      subject: nullableString(row.subject),
      receivedAt: string(row.received_at),
      attachmentFilename: string(row.attachment_filename),
      attachmentHash: string(row.attachment_hash),
      documentId: nullableString(row.document_id) as UUID | null,
      status: string(row.status) as EmailIntakeRecord["status"],
      rejectionCode: nullableString(row.rejection_code),
      createdAt: string(row.created_at),
    };
  }

  insert(record: EmailIntakeRecord): void {
    this.db
      .prepare(
        `INSERT INTO email_intakes (
          id, tenant_id, message_id, sender, subject, received_at,
          attachment_filename, attachment_hash, document_id, status,
          rejection_code, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.id,
        record.tenantId,
        record.messageId,
        record.sender,
        record.subject,
        record.receivedAt,
        record.attachmentFilename,
        record.attachmentHash,
        record.documentId,
        record.status,
        record.rejectionCode,
        record.createdAt,
      );
  }

  findAcceptedByMessageId(tenantId: UUID, messageId: string): EmailIntakeRecord | null {
    const row = this.db
      .prepare(
        "SELECT * FROM email_intakes WHERE tenant_id = ? AND message_id = ? AND status = 'accepted'",
      )
      .get(tenantId, messageId);
    return row ? this.map(row as Row) : null;
  }

  list(tenantId: UUID, limit = 100): EmailIntakeRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM email_intakes WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(tenantId, limit);
    return many<Row>(rows).map((row) => this.map(row));
  }

  countRejectedOlderThan(cutoff: string): number {
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS count FROM email_intakes WHERE status = 'rejected' AND created_at < ?",
      )
      .get(cutoff);
    return Number((row as Row).count);
  }

  deleteRejectedOlderThan(cutoff: string): UUID[] {
    const rows = this.db
      .prepare(
        "DELETE FROM email_intakes WHERE status = 'rejected' AND created_at < ? RETURNING tenant_id",
      )
      .all(cutoff);
    return many<Row>(rows).map((row) => string(row.tenant_id) as UUID);
  }
}

export class SubsidiaryRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): Subsidiary {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      parentSubsidiaryId: nullableString(row.parent_subsidiary_id) as UUID | null,
      name: string(row.name),
      country: string(row.country),
      baseCurrency: string(row.base_currency),
      status: string(row.status) as Subsidiary["status"],
      createdAt: string(row.created_at),
    };
  }

  insert(value: Subsidiary): void {
    this.db
      .prepare(
        `INSERT INTO subsidiaries (
          id, tenant_id, parent_subsidiary_id, name, country, base_currency, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        value.id,
        value.tenantId,
        value.parentSubsidiaryId,
        value.name,
        value.country,
        value.baseCurrency,
        value.status,
        value.createdAt,
      );
  }

  findById(tenantId: UUID, id: UUID): Subsidiary | null {
    const row = this.db
      .prepare("SELECT * FROM subsidiaries WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  findRoot(tenantId: UUID): Subsidiary | null {
    const row = this.db
      .prepare(
        "SELECT * FROM subsidiaries WHERE tenant_id = ? AND parent_subsidiary_id IS NULL ORDER BY created_at, id LIMIT 1",
      )
      .get(tenantId);
    return row ? this.map(row as Row) : null;
  }

  list(tenantId: UUID): Subsidiary[] {
    const rows = this.db
      .prepare("SELECT * FROM subsidiaries WHERE tenant_id = ? ORDER BY created_at, id")
      .all(tenantId);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class SupplierShareRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): SupplierShare {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      supplierId: string(row.supplier_id) as UUID,
      sharedBy: string(row.shared_by) as UUID,
      sharedAt: string(row.shared_at),
    };
  }

  insert(share: SupplierShare): void {
    this.db
      .prepare(
        "INSERT INTO supplier_shares (id, tenant_id, supplier_id, shared_by, shared_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(share.id, share.tenantId, share.supplierId, share.sharedBy, share.sharedAt);
  }

  findBySupplier(tenantId: UUID, supplierId: UUID): SupplierShare | null {
    const row = this.db
      .prepare("SELECT * FROM supplier_shares WHERE tenant_id = ? AND supplier_id = ?")
      .get(tenantId, supplierId);
    return row ? this.map(row as Row) : null;
  }

  listByTenant(tenantId: UUID): SupplierShare[] {
    const rows = this.db
      .prepare("SELECT * FROM supplier_shares WHERE tenant_id = ? ORDER BY shared_at")
      .all(tenantId);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class SubsidiaryMembershipRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): SubsidiaryMembership {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      subsidiaryId: string(row.subsidiary_id) as UUID,
      userId: string(row.user_id) as UUID,
      roles: parseJson<SubsidiaryRole[]>(row.roles),
      createdAt: string(row.created_at),
    };
  }

  insert(value: SubsidiaryMembership): void {
    this.db
      .prepare(
        `INSERT INTO subsidiary_memberships (id, tenant_id, subsidiary_id, user_id, roles, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, subsidiary_id, user_id) DO UPDATE SET roles = excluded.roles`,
      )
      .run(
        value.id,
        value.tenantId,
        value.subsidiaryId,
        value.userId,
        JSON.stringify(value.roles),
        value.createdAt,
      );
  }

  findOne(tenantId: UUID, subsidiaryId: UUID, userId: UUID): SubsidiaryMembership | null {
    const row = this.db
      .prepare(
        "SELECT * FROM subsidiary_memberships WHERE tenant_id = ? AND subsidiary_id = ? AND user_id = ?",
      )
      .get(tenantId, subsidiaryId, userId);
    return row ? this.map(row as Row) : null;
  }

  findByUser(tenantId: UUID, userId: UUID): SubsidiaryMembership[] {
    const rows = this.db
      .prepare("SELECT * FROM subsidiary_memberships WHERE tenant_id = ? AND user_id = ?")
      .all(tenantId, userId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  findBySubsidiary(tenantId: UUID, subsidiaryId: UUID): SubsidiaryMembership[] {
    const rows = this.db
      .prepare("SELECT * FROM subsidiary_memberships WHERE tenant_id = ? AND subsidiary_id = ?")
      .all(tenantId, subsidiaryId);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class PaymentProposalRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): PaymentProposal {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      subsidiaryId: string(row.subsidiary_id) as UUID,
      currency: string(row.currency),
      status: string(row.status) as PaymentProposalStatus,
      contentHash: string(row.content_hash),
      createdBy: string(row.created_by) as UUID,
      createdAt: string(row.created_at),
      approvedAt: nullableString(row.approved_at),
    };
  }

  insert(value: PaymentProposal): void {
    this.db
      .prepare(
        `INSERT INTO payment_proposals (id, tenant_id, subsidiary_id, currency, status, content_hash, created_by, created_at, approved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        value.id,
        value.tenantId,
        value.subsidiaryId,
        value.currency,
        value.status,
        value.contentHash,
        value.createdBy,
        value.createdAt,
        value.approvedAt,
      );
  }

  findById(tenantId: UUID, id: UUID): PaymentProposal | null {
    const row = this.db
      .prepare("SELECT * FROM payment_proposals WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  list(tenantId: UUID, limit = 100): PaymentProposal[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM payment_proposals WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?",
      )
      .all(tenantId, limit);
    return many<Row>(rows).map((row) => this.map(row));
  }

  update(
    tenantId: UUID,
    id: UUID,
    patch: Partial<Pick<PaymentProposal, "status" | "contentHash" | "approvedAt">>,
  ): PaymentProposal {
    const current = this.findById(tenantId, id);
    if (!current) throw notFoundError("error.payment.notFound", {}, { proposalId: id });
    const next: PaymentProposal = { ...current, ...patch };
    this.db
      .prepare(
        "UPDATE payment_proposals SET status = ?, content_hash = ?, approved_at = ? WHERE tenant_id = ? AND id = ?",
      )
      .run(next.status, next.contentHash, next.approvedAt, tenantId, id);
    return next;
  }
}

export class PaymentLineRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): PaymentLine {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      proposalId: string(row.proposal_id) as UUID,
      invoiceId: string(row.invoice_id) as UUID,
      supplierId: nullableString(row.supplier_id) as UUID | null,
      beneficiaryRef: string(row.beneficiary_ref),
      amountMinorUnits: string(row.amount_minor_units),
      currency: string(row.currency),
      remittanceInformation: string(row.remittance_information),
      dueDate: nullableString(row.due_date),
      status: string(row.status) as PaymentLineStatus,
    };
  }

  insertMany(lines: PaymentLine[]): void {
    const statement = this.db.prepare(
      `INSERT INTO payment_lines (id, tenant_id, proposal_id, invoice_id, supplier_id, beneficiary_ref, amount_minor_units, currency, remittance_information, due_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const line of lines) {
      statement.run(
        line.id,
        line.tenantId,
        line.proposalId,
        line.invoiceId,
        line.supplierId,
        line.beneficiaryRef,
        line.amountMinorUnits,
        line.currency,
        line.remittanceInformation,
        line.dueDate,
        line.status,
      );
    }
  }

  findByProposal(tenantId: UUID, proposalId: UUID): PaymentLine[] {
    const rows = this.db
      .prepare("SELECT * FROM payment_lines WHERE tenant_id = ? AND proposal_id = ? ORDER BY rowid")
      .all(tenantId, proposalId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  updateStatus(tenantId: UUID, id: UUID, status: PaymentLineStatus): void {
    this.db
      .prepare("UPDATE payment_lines SET status = ? WHERE tenant_id = ? AND id = ?")
      .run(status, tenantId, id);
  }
}

export class PaymentApprovalRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): PaymentApproval {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      proposalId: string(row.proposal_id) as UUID,
      approverId: nullableString(row.approver_id) as UUID | null,
      contentHash: string(row.content_hash),
      decision: nullableString(row.decision) as PaymentApprovalDecision | null,
      reason: nullableString(row.reason),
      decidedAt: nullableString(row.decided_at),
    };
  }

  insert(value: PaymentApproval): void {
    this.db
      .prepare(
        `INSERT INTO payment_approvals (id, tenant_id, proposal_id, approver_id, content_hash, decision, reason, decided_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        value.id,
        value.tenantId,
        value.proposalId,
        value.approverId,
        value.contentHash,
        value.decision,
        value.reason,
        value.decidedAt,
      );
  }

  findById(tenantId: UUID, id: UUID): PaymentApproval | null {
    const row = this.db
      .prepare("SELECT * FROM payment_approvals WHERE tenant_id = ? AND id = ?")
      .get(tenantId, id);
    return row ? this.map(row as Row) : null;
  }

  findByProposal(tenantId: UUID, proposalId: UUID): PaymentApproval[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM payment_approvals WHERE tenant_id = ? AND proposal_id = ? ORDER BY rowid DESC",
      )
      .all(tenantId, proposalId);
    return many<Row>(rows).map((row) => this.map(row));
  }

  updateDecision(
    tenantId: UUID,
    id: UUID,
    decision: PaymentApprovalDecision,
    approverId: UUID,
    reason: string | null,
  ): PaymentApproval {
    const current = this.findById(tenantId, id);
    if (!current) throw notFoundError("error.payment.approvalNotFound", {}, { approvalId: id });
    if (current.decision !== null) throw badRequestError("error.approval.alreadyDecided");
    const decidedAt = now();
    this.db
      .prepare(
        "UPDATE payment_approvals SET approver_id = ?, decision = ?, reason = ?, decided_at = ? WHERE tenant_id = ? AND id = ?",
      )
      .run(approverId, decision, reason, decidedAt, tenantId, id);
    return { ...current, approverId, decision, reason, decidedAt };
  }
}

export class PaymentExportRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): PaymentExport {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      proposalId: string(row.proposal_id) as UUID,
      channel: string(row.channel) as PaymentExport["channel"],
      format: string(row.format),
      fileHash: string(row.file_hash),
      exportedBy: string(row.exported_by) as UUID,
      exportedAt: string(row.exported_at),
      externalRef: string(row.external_ref),
    };
  }

  insert(value: PaymentExport): void {
    this.db
      .prepare(
        `INSERT INTO payment_exports (id, tenant_id, proposal_id, channel, format, file_hash, exported_by, exported_at, external_ref)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        value.id,
        value.tenantId,
        value.proposalId,
        value.channel,
        value.format,
        value.fileHash,
        value.exportedBy,
        value.exportedAt,
        value.externalRef,
      );
  }

  findByProposal(tenantId: UUID, proposalId: UUID): PaymentExport[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM payment_exports WHERE tenant_id = ? AND proposal_id = ? ORDER BY rowid DESC",
      )
      .all(tenantId, proposalId);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class PaymentReconciliationRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): PaymentReconciliation {
    return {
      id: string(row.id) as UUID,
      tenantId: string(row.tenant_id) as UUID,
      proposalId: string(row.proposal_id) as UUID,
      source: string(row.source) as PaymentReconciliation["source"],
      matchedLines: Number(row.matched_lines),
      unmatchedLines: Number(row.unmatched_lines),
      outcome: string(row.outcome) as PaymentReconciliation["outcome"],
      importedAt: string(row.imported_at),
    };
  }

  insert(value: PaymentReconciliation): void {
    this.db
      .prepare(
        `INSERT INTO payment_reconciliations (id, tenant_id, proposal_id, source, matched_lines, unmatched_lines, outcome, imported_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        value.id,
        value.tenantId,
        value.proposalId,
        value.source,
        value.matchedLines,
        value.unmatchedLines,
        value.outcome,
        value.importedAt,
      );
  }

  findByProposal(tenantId: UUID, proposalId: UUID): PaymentReconciliation[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM payment_reconciliations WHERE tenant_id = ? AND proposal_id = ? ORDER BY rowid DESC",
      )
      .all(tenantId, proposalId);
    return many<Row>(rows).map((row) => this.map(row));
  }
}

export class SubsidiarySupplierChangePolicyRepository {
  constructor(private readonly db: Database) {}

  private map(row: Row): SupplierChangePolicyRecord {
    return {
      tenantId: string(row.tenant_id) as UUID,
      subsidiaryId: string(row.subsidiary_id) as UUID,
      policyVersion: string(row.policy_version),
      approverRole: string(row.approver_role) as Role,
      requireSeparateVerifier: Number(row.require_separate_verifier) === 1,
      requireSeparateApprover: Number(row.require_separate_approver) === 1,
      requireConfirmedVerification: Number(row.require_confirmed_verification) === 1,
      allowApprovalOverride: Number(row.allow_approval_override) === 1,
      approvalExpiresAfterMinutes: Number(row.approval_expires_after_minutes),
      updatedAt: string(row.updated_at),
      updatedBy: nullableString(row.updated_by) as UUID | null,
    };
  }

  findBySubsidiary(tenantId: UUID, subsidiaryId: UUID): SupplierChangePolicyRecord | null {
    const row = this.db
      .prepare(
        "SELECT * FROM subsidiary_supplier_change_policies WHERE tenant_id = ? AND subsidiary_id = ?",
      )
      .get(tenantId, subsidiaryId);
    return row ? this.map(row as Row) : null;
  }

  upsert(record: SupplierChangePolicyRecord & { subsidiaryId: UUID }): void {
    const sequence = Number(record.policyVersion.split("-v").at(-1) ?? 1);
    this.db
      .prepare(
        `INSERT INTO subsidiary_supplier_change_policies (
          tenant_id, subsidiary_id, policy_version, policy_sequence, approver_role,
          require_separate_verifier, require_separate_approver,
          require_confirmed_verification, allow_approval_override,
          approval_expires_after_minutes, updated_at, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, subsidiary_id) DO UPDATE SET
          policy_version = excluded.policy_version,
          policy_sequence = excluded.policy_sequence,
          approver_role = excluded.approver_role,
          require_separate_verifier = excluded.require_separate_verifier,
          require_separate_approver = excluded.require_separate_approver,
          require_confirmed_verification = excluded.require_confirmed_verification,
          allow_approval_override = excluded.allow_approval_override,
          approval_expires_after_minutes = excluded.approval_expires_after_minutes,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by`,
      )
      .run(
        record.tenantId,
        record.subsidiaryId,
        record.policyVersion,
        sequence,
        record.approverRole,
        record.requireSeparateVerifier ? 1 : 0,
        record.requireSeparateApprover ? 1 : 0,
        record.requireConfirmedVerification ? 1 : 0,
        record.allowApprovalOverride ? 1 : 0,
        record.approvalExpiresAfterMinutes,
        record.updatedAt,
        record.updatedBy,
      );
  }
}

export function createRepositories(db: Database) {
  return {
    documents: new DocumentRepository(db),
    invoices: new InvoiceRepository(db),
    findings: new FindingRepository(db),
    cases: new CaseRepository(db),
    comments: new CommentRepository(db),
    proposals: new ProposalRepository(db),
    approvals: new ApprovalRepository(db),
    audit: new AuditRepository(db),
    jobs: new JobRepository(db),
    idempotency: new IdempotencyRepository(db),
    purchaseOrders: new PurchaseOrderRepository(db),
    summaries: new SummaryRepository(db),
    outbox: new OutboxRepository(db),
    suppliers: new SupplierRepository(db),
    trustedContacts: new TrustedContactRepository(db),
    supplierChangeCases: new SupplierChangeCaseRepository(db),
    supplierChangeFields: new SupplierChangeFieldRepository(db),
    supplierVerifications: new SupplierVerificationRepository(db),
    supplierChangeApprovals: new SupplierChangeApprovalRepository(db),
    supplierChangeAudit: new SupplierChangeAuditRepository(db),
    supplierChangePolicies: new SupplierChangePolicyRepository(db),
    emailSenders: new EmailSenderRepository(db),
    intakeTokens: new IntakeTokenRepository(db),
    emailIntakes: new EmailIntakeRepository(db),
    subsidiaries: new SubsidiaryRepository(db),
    subsidiaryMemberships: new SubsidiaryMembershipRepository(db),
    supplierShares: new SupplierShareRepository(db),
    paymentProposals: new PaymentProposalRepository(db),
    paymentLines: new PaymentLineRepository(db),
    paymentApprovals: new PaymentApprovalRepository(db),
    paymentExports: new PaymentExportRepository(db),
    paymentReconciliations: new PaymentReconciliationRepository(db),
    subsidiaryPolicies: new SubsidiarySupplierChangePolicyRepository(db),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
