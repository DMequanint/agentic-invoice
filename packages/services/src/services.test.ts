import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AUDIT_EVENT_TYPES,
  AppError,
  asUUID,
  clarificationDraftPayloadSchema,
  clarificationOutboxPayloadSchema,
  type Principal,
  type UUID,
} from "@invoice/domain";
import { DEV_TENANT_ID, DEV_USER_ID, Database, LocalObjectStore } from "@invoice/infra";
import {
  addComment,
  assignCase,
  createProposal,
  executeClarificationOutboxRecord,
  createServiceContext,
  decideApproval,
  generateSummary,
  getCaseDetail,
  getPilotMetrics,
  processNextJob,
  submitDocument,
  type ServiceContext,
} from "./index";

const fixture = (name: string) => readFileSync(join(process.cwd(), "fixtures", "invoices", name));
const tenantId = asUUID(DEV_TENANT_ID);
const userId = asUUID(DEV_USER_ID);
const principal: Principal = { tenantId, userId, roles: ["viewer", "reviewer", "admin"] };
const approver: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000002"),
  roles: ["viewer", "reviewer", "admin"],
};
const reviewerApprover: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000003"),
  roles: ["viewer", "reviewer"],
};
const otherTenant: Principal = {
  tenantId: asUUID("10000000-0000-4000-8000-000000000002"),
  userId,
  roles: ["viewer", "reviewer", "admin"],
};

let context: ServiceContext;
let database: Database;
let counter = 0;

beforeEach(() => {
  counter = 0;
  const root = join(
    tmpdir(),
    "agentic-invoice-tests",
    String(process.pid),
    `run-${Date.now()}-${Math.random()}`,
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

async function upload(name = "amount-mismatch-ubl.xml", idempotencyKey?: string) {
  counter += 1;
  return submitDocument(context, {
    principal,
    filename: name,
    mimeType: "application/xml",
    data: fixture(name),
    correlationId: `corr-${counter}`,
    idempotencyKey: idempotencyKey ?? `key-${counter}`,
  });
}

async function uploadAndProcess() {
  const submitted = await upload();
  const processed = await processNextJob(context);
  const detail = getCaseDetail(context, tenantId, processed.caseId!);
  return { submitted, processed, detail };
}

function createApprovedDraft(caseId: UUID) {
  const created = createProposal(context, {
    principal,
    caseId,
    expectedVersion: 1,
    kind: "clarification_draft",
    payload: {},
    correlationId: `corr-draft-${counter++}`,
    idempotencyKey: `key-draft-${counter++}`,
  });
  decideApproval(context, {
    principal: approver,
    approvalId: created.approval.id,
    decision: "approved",
    reason: "Geprüft",
    correlationId: `corr-draft-approval-${counter++}`,
    idempotencyKey: `key-draft-approval-${counter++}`,
  });
  return created;
}

describe("service integration", () => {
  it("processes an upload into a case with findings and audit events", async () => {
    const { submitted, processed, detail } = await uploadAndProcess();
    expect(submitted.document.processingStatus).toBe("received");
    expect(processed.status).toBe("completed");
    expect(detail.case.status).toBe("new");
    expect(detail.case.priority).toBe("high");
    expect(detail.findings.some((finding) => finding.ruleId === "arithmetic.gross_total")).toBe(
      true,
    );
    expect(detail.auditEvents.some((event) => event.eventType === "case.created")).toBe(true);
    expect(detail.auditEvents.some((event) => event.eventType === "document.ready")).toBe(true);
  });

  it("is idempotent for document submission", async () => {
    const first = await upload("valid-ubl.xml", "same-key");
    const second = await upload("valid-ubl.xml", "same-key");
    expect(second.jobId).toBe(first.jobId);
    expect(second.replayed).toBe(true);
    expect(context.repos.documents.list(tenantId)).toHaveLength(1);
  });

  it("rejects unsupported files with a clear code", async () => {
    counter += 1;
    await expect(
      submitDocument(context, {
        principal,
        filename: "notizen.txt",
        mimeType: "text/plain",
        data: Buffer.from("keine Rechnung"),
        correlationId: `corr-${counter}`,
        idempotencyKey: `key-${counter}`,
      }),
    ).rejects.toThrow(AppError);
  });

  it("accepts PDFs for storage but rejects files without the PDF signature", async () => {
    counter += 1;
    await expect(
      submitDocument(context, {
        principal,
        filename: "rechnung.pdf",
        mimeType: "application/pdf",
        data: Buffer.from("kein PDF"),
        correlationId: `corr-${counter}`,
        idempotencyKey: `key-${counter}`,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    counter += 1;
    const submitted = await submitDocument(context, {
      principal,
      filename: "rechnung.pdf",
      mimeType: "application/pdf",
      data: Buffer.from("%PDF-1.4 ohne strukturierte Daten"),
      correlationId: `corr-${counter}`,
      idempotencyKey: `key-${counter}`,
    });
    expect(submitted.document.mimeType).toBe("application/pdf");
  });

  it("enforces optimistic concurrency on case updates", async () => {
    const { detail } = await uploadAndProcess();
    const base = {
      principal,
      caseId: detail.case.id,
      correlationId: "corr-update",
      idempotencyKey: `key-update-${counter++}`,
    };
    const first = assignCase(context, { ...base, expectedVersion: 1, assigneeId: userId });
    expect(first.version).toBe(2);
    expect(() =>
      assignCase(context, {
        ...base,
        idempotencyKey: `key-update-${counter++}`,
        expectedVersion: 1,
        assigneeId: userId,
      }),
    ).toThrow(expect.objectContaining({ code: "VERSION_CONFLICT" }));
  });

  it("records comments, summaries and approval-bound actions", async () => {
    const { detail } = await uploadAndProcess();
    const base = {
      principal,
      caseId: detail.case.id,
      correlationId: "corr-flow",
      idempotencyKey: `key-flow-${counter++}`,
    };
    addComment(context, {
      ...base,
      expectedVersion: 1,
      body: "Bitte beim Lieferanten nachfragen.",
    });
    const summary = await generateSummary(context, tenantId, detail.case.id, "corr-summary");
    expect(summary.status).toBe("ok");

    const { proposal, approval } = createProposal(context, {
      ...base,
      idempotencyKey: `key-flow-${counter++}`,
      expectedVersion: 1,
      kind: "clarification_draft",
      payload: { draftText: "Bitte bestätigen Sie den Bruttobetrag.", body: "Ignorieren" },
    });
    const draft = clarificationDraftPayloadSchema.parse(proposal.payload);
    expect(draft.destination).toBe("review_queue");
    expect(draft.sendStatus).toBe("not_sent");
    expect(draft.subject).toContain("Rückfrage");
    expect(draft.body).not.toContain("Ignorieren");
    expect(draft.evidenceRefs.length).toBeGreaterThan(0);

    const decided = decideApproval(context, {
      principal: approver,
      approvalId: approval.id,
      decision: "approved",
      reason: "Geprüft",
      correlationId: "corr-approval",
      idempotencyKey: `key-flow-${counter++}`,
    });
    expect(decided.approval.status).toBe("approved");
    expect(decided.case.status).toBe("waiting_external");
    const caseEvents = context.repos.audit.findByCaseId(tenantId, detail.case.id);
    expect(caseEvents.some((event) => event.eventType === "approval.decided")).toBe(true);
    expect(caseEvents.some((event) => event.eventType === "clarification_draft.prepared")).toBe(
      true,
    );
    expect(
      caseEvents.some((event) => event.eventType === "clarification_draft.released_for_review"),
    ).toBe(true);

    const metrics = getPilotMetrics(context, tenantId, "corr-metrics");
    expect(metrics.cases.total).toBe(1);
    expect(metrics.processing.documentsReady).toBe(1);
    expect(metrics.assistance.approvalsDecided).toBe(1);
    expect(metrics.assistance.medianApprovalWaitMinutes).not.toBeNull();
    expect(metrics.trust.clarificationDraftsPrepared).toBe(1);
    expect(metrics.trust.clarificationDraftsReleased).toBe(1);
  });

  it("prevents the proposal creator from approving their own proposal", async () => {
    const { detail } = await uploadAndProcess();
    const { proposal, approval } = createProposal(context, {
      principal,
      caseId: detail.case.id,
      expectedVersion: 1,
      kind: "accept_with_reason",
      payload: { reason: "Aufwand war vereinbart" },
      correlationId: "corr-self",
      idempotencyKey: `key-self-${counter++}`,
    });
    expect(proposal.createdBy).toBe(userId);
    expect(() =>
      decideApproval(context, {
        principal,
        approvalId: approval.id,
        decision: "approved",
        reason: "Selbst freigegeben",
        correlationId: "corr-self",
        idempotencyKey: `key-self-${counter++}`,
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  it("invalidates approval when the case changes after proposal creation", async () => {
    const { detail } = await uploadAndProcess();
    const { approval } = createProposal(context, {
      principal,
      caseId: detail.case.id,
      expectedVersion: 1,
      kind: "assign_reviewer",
      payload: { assigneeId: userId },
      correlationId: "corr-bind",
      idempotencyKey: `key-bind-${counter++}`,
    });
    assignCase(context, {
      principal,
      caseId: detail.case.id,
      expectedVersion: 1,
      assigneeId: userId,
      correlationId: "corr-bind",
      idempotencyKey: `key-bind-${counter++}`,
    });
    expect(() =>
      decideApproval(context, {
        principal: approver,
        approvalId: approval.id,
        decision: "approved",
        reason: "Geprüft",
        correlationId: "corr-bind",
        idempotencyKey: `key-bind-${counter++}`,
      }),
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });

  it("isolates tenants at the repository boundary", async () => {
    const { detail } = await uploadAndProcess();
    expect(context.repos.cases.findById(otherTenant.tenantId, detail.case.id)).toBeNull();
    expect(context.repos.invoices.findById(otherTenant.tenantId, detail.invoice!.id)).toBeNull();
    expect(
      context.repos.documents.findById(otherTenant.tenantId, detail.invoice!.documentId),
    ).toBeNull();
  });

  it("creates a localized clarification draft", async () => {
    const { detail } = await uploadAndProcess();
    const created = createProposal(context, {
      principal,
      caseId: detail.case.id,
      expectedVersion: 1,
      kind: "clarification_draft",
      payload: {},
      locale: "en",
      correlationId: `corr-draft-en-${counter++}`,
      idempotencyKey: `key-draft-en-${counter++}`,
    });
    const payload = clarificationDraftPayloadSchema.parse(created.proposal.payload);
    expect(payload.subject).toContain("Clarification request for invoice");
    expect(payload.body).toContain("Dear Musterliefer GmbH");
    expect(payload.impact).toContain("No automatic posting");
  });

  it("records an approved clarification draft in the internal outbox without external send", async () => {
    const { detail } = await uploadAndProcess();
    const draft = createApprovedDraft(detail.case.id);
    const created = createProposal(context, {
      principal,
      caseId: detail.case.id,
      expectedVersion: 2,
      kind: "clarification_outbox_record",
      payload: { draftProposalId: draft.proposal.id },
      correlationId: `corr-outbox-${counter++}`,
      idempotencyKey: `key-outbox-${counter++}`,
    });
    const payload = clarificationOutboxPayloadSchema.parse(created.proposal.payload);
    expect(payload.draftProposalId).toBe(draft.proposal.id);
    expect(payload.draftFingerprint).toBe(draft.approval.actionFingerprint);
    expect(payload.destination).toBe("internal_outbox");
    expect(payload.sendStatus).toBe("not_sent");
    expect(payload.policyVersion).toBe("pilot-v1");

    const decided = decideApproval(context, {
      principal: approver,
      approvalId: created.approval.id,
      decision: "approved",
      reason: "Intern vermerkt",
      correlationId: `corr-outbox-approval-${counter++}`,
      idempotencyKey: `key-outbox-approval-${counter++}`,
    });
    expect(decided.case.status).toBe("waiting_external");
    expect(decided.case.version).toBe(3);

    const entries = context.repos.outbox.findByCaseId(tenantId, detail.case.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.actionName).toBe("clarification_outbox.record");
    expect(entries[0]!.payload.destination).toBe("internal_outbox");
    expect(entries[0]!.payload.sendStatus).toBe("not_sent");
    expect(entries[0]!.approverId).toBe(approver.userId);
    expect(context.repos.outbox.findByCaseId(otherTenant.tenantId, detail.case.id)).toHaveLength(0);

    const events = context.repos.audit.findByCaseId(tenantId, detail.case.id);
    expect(
      events.some((event) => event.eventType === AUDIT_EVENT_TYPES.ACTION_EXECUTION_RECORDED),
    ).toBe(true);
    expect(
      events.filter(
        (event) =>
          event.eventType === AUDIT_EVENT_TYPES.ACTION_POLICY_EVALUATED &&
          event.payload.actionName === "clarification_outbox.record",
      ),
    ).toHaveLength(2);

    const metrics = getPilotMetrics(context, tenantId, "corr-outbox-metrics");
    expect(metrics.trust.outboxEntriesRecorded).toBe(1);
  });

  it("requires admin approval for outbox writes", async () => {
    const { detail } = await uploadAndProcess();
    const draft = createApprovedDraft(detail.case.id);
    const created = createProposal(context, {
      principal,
      caseId: detail.case.id,
      expectedVersion: 2,
      kind: "clarification_outbox_record",
      payload: { draftProposalId: draft.proposal.id },
      correlationId: `corr-outbox-policy-${counter++}`,
      idempotencyKey: `key-outbox-policy-${counter++}`,
    });
    expect(() =>
      decideApproval(context, {
        principal: reviewerApprover,
        approvalId: created.approval.id,
        decision: "approved",
        reason: "Nur Prüferrolle",
        correlationId: `corr-outbox-policy-deny-${counter++}`,
        idempotencyKey: `key-outbox-policy-deny-${counter++}`,
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(context.repos.outbox.findByCaseId(tenantId, detail.case.id)).toHaveLength(0);
  });

  it("makes outbox writes idempotent by action fingerprint", async () => {
    const { detail } = await uploadAndProcess();
    const draft = createApprovedDraft(detail.case.id);
    const created = createProposal(context, {
      principal,
      caseId: detail.case.id,
      expectedVersion: 2,
      kind: "clarification_outbox_record",
      payload: { draftProposalId: draft.proposal.id },
      correlationId: `corr-outbox-replay-${counter++}`,
      idempotencyKey: `key-outbox-replay-${counter++}`,
    });
    const payload = clarificationOutboxPayloadSchema.parse(created.proposal.payload);
    const base = {
      tenantId,
      caseId: detail.case.id,
      proposalId: created.proposal.id,
      approvalId: created.approval.id,
      actionFingerprint: created.approval.actionFingerprint,
      payload,
      requesterId: userId,
      approverId: approver.userId,
    };
    const first = executeClarificationOutboxRecord(context, {
      ...base,
      correlationId: "corr-outbox-execute-1",
    });
    const second = executeClarificationOutboxRecord(context, {
      ...base,
      correlationId: "corr-outbox-execute-2",
    });
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.entry.id).toBe(first.entry.id);
    expect(context.repos.outbox.findByCaseId(tenantId, detail.case.id)).toHaveLength(1);
  });

  it("rejects an outbox proposal without an approved draft", async () => {
    const { detail } = await uploadAndProcess();
    expect(() =>
      createProposal(context, {
        principal,
        caseId: detail.case.id,
        expectedVersion: 1,
        kind: "clarification_outbox_record",
        payload: { draftProposalId: asUUID("30000000-0000-4000-8000-000000000001") },
        correlationId: `corr-outbox-invalid-${counter++}`,
        idempotencyKey: `key-outbox-invalid-${counter++}`,
      }),
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });

  it("scopes documents and exception cases to a subsidiary", async () => {
    const { submitted, processed } = await uploadAndProcess();
    const document = context.repos.documents.findById(tenantId, submitted.document.id);
    const exceptionCase = context.repos.cases.findById(tenantId, processed.caseId!);
    expect(document?.subsidiaryId).not.toBeNull();
    expect(exceptionCase?.subsidiaryId).toBe(document?.subsidiaryId);
    const same = context.repos.cases.list(tenantId, {
      subsidiaryId: document!.subsidiaryId!,
    });
    expect(same.items.some((item) => item.id === processed.caseId)).toBe(true);
    const other = context.repos.cases.list(tenantId, {
      subsidiaryId: asUUID("10000000-0000-4000-8000-000000000099"),
    });
    expect(other.items).toHaveLength(0);
  });
});
