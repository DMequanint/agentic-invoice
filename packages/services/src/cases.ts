import {
  AUDIT_EVENT_TYPES,
  PROPOSAL_KIND_ACTIONS,
  PROPOSAL_KINDS,
  asUUID,
  badRequestError,
  clarificationDraftFromJson,
  DEFAULT_LOCALE,
  clarificationOutboxPayloadSchema,
  forbiddenError,
  formatMessage,
  isUUID,
  newUUID,
  notFoundError,
  type Approval,
  type CaseComment,
  type ClarificationDraftPayload,
  type ClarificationOutboxPayload,
  type ExceptionCase,
  type Locale,
  type Principal,
  type ProposalKind,
  type ResolutionProposal,
  type UUID,
  type ValidationFinding,
} from "@invoice/domain";
import { formatAiMessage } from "@invoice/ai";
import { actionFingerprint as fingerprint, requireRole } from "@invoice/infra";
import type { SummaryRecord } from "@invoice/infra";
import { POLICY_VERSION, evaluateActionPolicy } from "./action-policy";
import { executeClarificationOutboxRecord } from "./action-execution";
import type { ServiceContext } from "./context";

const RESOLUTION_CODES = [
  "corrected",
  "accepted_with_reason",
  "supplier_contacted",
  "duplicate_confirmed",
  "not_an_exception",
] as const;

export interface CaseDetail {
  case: ExceptionCase;
  invoice: ReturnType<ServiceContext["repos"]["invoices"]["findById"]>;
  findings: ValidationFinding[];
  comments: CaseComment[];
  proposals: ResolutionProposal[];
  approvals: Approval[];
  auditEvents: ReturnType<ServiceContext["repos"]["audit"]["findByCaseId"]>;
  summary: SummaryRecord | null;
}

export function getCaseDetail(context: ServiceContext, tenantId: UUID, caseId: UUID): CaseDetail {
  const exceptionCase = context.repos.cases.findById(tenantId, caseId);
  if (!exceptionCase) throw notFoundError("error.case.notFound", {}, { caseId });

  return {
    case: exceptionCase,
    invoice: context.repos.invoices.findById(tenantId, exceptionCase.invoiceId),
    findings: context.repos.findings.findByInvoiceId(tenantId, exceptionCase.invoiceId),
    comments: context.repos.comments.findByCaseId(tenantId, caseId),
    proposals: context.repos.proposals.findByCaseId(tenantId, caseId),
    approvals: context.repos.approvals.findByCaseId(tenantId, caseId),
    auditEvents: context.repos.audit.findByCaseId(tenantId, caseId),
    summary: context.repos.summaries.findLatestByCase(tenantId, caseId),
  };
}

function buildClarificationDraft(detail: CaseDetail, locale: Locale): ClarificationDraftPayload {
  const supplier =
    detail.invoice?.supplier.name?.trim() ||
    formatAiMessage("ai.draft.supplierFallback", {}, locale);
  const invoiceNumber =
    detail.invoice?.invoiceNumber ?? formatAiMessage("ai.draft.invoiceFallback", {}, locale);
  const findings = detail.findings.filter((finding) => finding.severity !== "info").slice(0, 5);
  const questions = findings.length
    ? findings.map(
        (finding) =>
          `- ${formatMessage(finding.messageKey, finding.messageParams, locale)} (${finding.ruleId}, ${finding.severity})`,
      )
    : [`- ${formatAiMessage("ai.draft.defaultQuestion", {}, locale)}`];
  const evidenceRefs = findings.flatMap((finding) => finding.evidenceRefs).slice(0, 50);

  return clarificationDraftFromJson({
    recipient: {
      role: "supplier",
      name: supplier,
      source: "invoice_structured_fields",
    },
    subject: formatAiMessage("ai.draft.subject", { invoiceNumber }, locale),
    body: [
      formatAiMessage("ai.draft.greeting", { supplier }, locale),
      "",
      formatAiMessage("ai.draft.intro", { invoiceNumber }, locale),
      "",
      ...questions,
      "",
      formatAiMessage("ai.draft.closingRequest", {}, locale),
      "",
      formatAiMessage("ai.draft.signOff", {}, locale),
      formatAiMessage("ai.draft.team", {}, locale),
    ].join("\n"),
    evidenceRefs,
    impact: formatAiMessage("ai.draft.impact", {}, locale),
    destination: "review_queue",
    sendStatus: "not_sent",
    caseVersion: detail.case.version,
  });
}

function buildClarificationOutboxPayload(
  detail: CaseDetail,
  supplied: Record<string, unknown>,
): ClarificationOutboxPayload {
  const draftProposalId = supplied["draftProposalId"];
  if (typeof draftProposalId !== "string" || !isUUID(draftProposalId)) {
    throw badRequestError("error.draft.invalidId");
  }
  const draft = detail.proposals.find(
    (item) => item.id === draftProposalId && item.kind === "clarification_draft",
  );
  if (!draft || draft.status !== "approved") {
    throw badRequestError("error.draft.requiresApprovedDraft");
  }
  const draftApproval = detail.approvals.find(
    (item) => item.proposalId === draft.id && item.status === "approved",
  );
  if (!draftApproval) throw badRequestError("error.draft.approvalNotFound");
  const draftPayload = clarificationDraftFromJson(draft.payload);

  return clarificationOutboxPayloadSchema.parse({
    draftProposalId: draft.id,
    draftFingerprint: draftApproval.actionFingerprint,
    recipientRole: draftPayload.recipient.role,
    destination: "internal_outbox",
    sendStatus: "not_sent",
    subject: draftPayload.subject,
    body: draftPayload.body,
    evidenceRefs: draftPayload.evidenceRefs,
    impact: draftPayload.impact,
    policyVersion: POLICY_VERSION,
    caseVersion: detail.case.version,
  });
}

export function listCases(
  context: ServiceContext,
  tenantId: UUID,
  filters: Parameters<ServiceContext["repos"]["cases"]["list"]>[1] = {},
) {
  return context.repos.cases.list(tenantId, filters);
}

function idempotent<T>(
  context: ServiceContext,
  tenantId: UUID,
  scope: string,
  key: string,
  work: () => T,
): T {
  const cached = context.repos.idempotency.get(tenantId, scope, key);
  if (cached !== null) return cached as T;
  const result = work();
  context.repos.idempotency.put(tenantId, scope, key, result);
  return result;
}

export interface MutationInput {
  principal: Principal;
  caseId: UUID;
  expectedVersion: number;
  correlationId: string;
  idempotencyKey: string;
}

function loadCase(context: ServiceContext, tenantId: UUID, caseId: UUID): ExceptionCase {
  const exceptionCase = context.repos.cases.findById(tenantId, caseId);
  if (!exceptionCase) throw notFoundError("error.case.notFound", {}, { caseId });
  return exceptionCase;
}

export function assignCase(
  context: ServiceContext,
  input: MutationInput & { assigneeId: string },
): ExceptionCase {
  requireRole(input.principal, "reviewer");
  if (!isUUID(input.assigneeId)) throw badRequestError("error.assignment.invalidAssignee");
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "case.assign", input.idempotencyKey, () => {
    const updated = context.repos.cases.update(
      tenantId,
      input.caseId,
      { assigneeId: asUUID(input.assigneeId), status: "in_review" },
      input.expectedVersion,
    );
    context.repos.audit.insert({
      tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.CASE_ASSIGNED,
      caseId: input.caseId,
      correlationId: input.correlationId,
      beforeRef: `case:v${input.expectedVersion}`,
      afterRef: `case:v${updated.version}`,
      payload: { assigneeId: input.assigneeId },
    });
    return updated;
  });
}

export function addComment(
  context: ServiceContext,
  input: MutationInput & { body: string },
): CaseComment {
  requireRole(input.principal, "reviewer");
  const body = input.body.trim();
  if (body.length < 1 || body.length > 4000) {
    throw badRequestError("error.comment.invalidLength");
  }
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "case.comment", input.idempotencyKey, () => {
    loadCase(context, tenantId, input.caseId);
    const comment: CaseComment = {
      id: newUUID(),
      caseId: input.caseId,
      tenantId,
      authorId: input.principal.userId,
      body,
      createdAt: new Date().toISOString(),
    };
    context.repos.comments.insert(comment);
    context.repos.audit.insert({
      tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.CASE_COMMENTED,
      caseId: input.caseId,
      correlationId: input.correlationId,
      payload: { commentId: comment.id },
    });
    return comment;
  });
}

export function resolveCase(
  context: ServiceContext,
  input: MutationInput & { resolutionCode: string; reason: string },
): ExceptionCase {
  requireRole(input.principal, "reviewer");
  if (!RESOLUTION_CODES.includes(input.resolutionCode as (typeof RESOLUTION_CODES)[number])) {
    throw badRequestError("error.case.unknownResolutionCode");
  }
  if (input.reason.trim().length < 3) {
    throw badRequestError("error.reason.required");
  }
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "case.resolve", input.idempotencyKey, () => {
    const updated = context.repos.cases.update(
      tenantId,
      input.caseId,
      {
        status: "resolved",
        resolutionCode: input.resolutionCode,
        resolutionReason: input.reason.trim(),
      },
      input.expectedVersion,
    );
    context.repos.audit.insert({
      tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.CASE_RESOLVED,
      caseId: input.caseId,
      correlationId: input.correlationId,
      beforeRef: `case:v${input.expectedVersion}`,
      afterRef: `case:v${updated.version}`,
      payload: { resolutionCode: input.resolutionCode, resolutionReason: input.reason.trim() },
    });
    return updated;
  });
}

export function reopenCase(context: ServiceContext, input: MutationInput): ExceptionCase {
  requireRole(input.principal, "reviewer");
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "case.reopen", input.idempotencyKey, () => {
    const updated = context.repos.cases.update(
      tenantId,
      input.caseId,
      { status: "reopened", resolutionCode: null, resolutionReason: null },
      input.expectedVersion,
    );
    context.repos.audit.insert({
      tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.CASE_REOPENED,
      caseId: input.caseId,
      correlationId: input.correlationId,
      beforeRef: `case:v${input.expectedVersion}`,
      afterRef: `case:v${updated.version}`,
    });
    return updated;
  });
}

export function escalateCase(context: ServiceContext, input: MutationInput): ExceptionCase {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "case.escalate", input.idempotencyKey, () => {
    const updated = context.repos.cases.update(
      tenantId,
      input.caseId,
      { priority: "high", status: "in_review" },
      input.expectedVersion,
    );
    context.repos.audit.insert({
      tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.CASE_ESCALATED,
      caseId: input.caseId,
      correlationId: input.correlationId,
      beforeRef: `case:v${input.expectedVersion}`,
      afterRef: `case:v${updated.version}`,
    });
    return updated;
  });
}

export function overrideFinding(
  context: ServiceContext,
  input: MutationInput & { findingId: UUID; reason: string },
) {
  requireRole(input.principal, "admin");
  if (input.reason.trim().length < 3) throw badRequestError("error.reason.required");
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "finding.override", input.idempotencyKey, () => {
    loadCase(context, tenantId, input.caseId);
    const finding = context.repos.findings.updateStatus(tenantId, input.findingId, "overridden");
    context.repos.audit.insert({
      tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.FINDING_OVERRIDDEN,
      caseId: input.caseId,
      correlationId: input.correlationId,
      payload: { findingId: input.findingId, ruleId: finding.ruleId, reason: input.reason.trim() },
    });
    return finding;
  });
}

export interface CreateProposalInput extends MutationInput {
  kind: string;
  payload: Record<string, unknown>;
  locale?: Locale;
}

function normalizeProposalPayload(
  kind: ProposalKind,
  supplied: Record<string, unknown>,
  detail: CaseDetail,
  locale: Locale,
): Record<string, unknown> {
  if (kind === "clarification_draft") return buildClarificationDraft(detail, locale);
  if (kind === "clarification_outbox_record") {
    return buildClarificationOutboxPayload(detail, supplied);
  }
  if (kind === "assign_reviewer") {
    const assignee = supplied["assigneeId"];
    if (typeof assignee !== "string" || !isUUID(assignee)) {
      throw badRequestError("error.assignment.invalidAssignee");
    }
    return { assigneeId: assignee };
  }
  const reason = String(supplied["reason"] ?? "").trim();
  if (reason.length < 3) throw badRequestError("error.reason.required");
  return { reason };
}

export function createProposal(
  context: ServiceContext,
  input: CreateProposalInput,
): { proposal: ResolutionProposal; approval: Approval } {
  requireRole(input.principal, "reviewer");
  if (!PROPOSAL_KINDS.includes(input.kind as ProposalKind)) {
    throw badRequestError("error.proposal.unknownAction");
  }
  const tenantId = input.principal.tenantId;
  const kind = input.kind as ProposalKind;

  return idempotent(context, tenantId, "proposal.create", input.idempotencyKey, () => {
    const detail = getCaseDetail(context, tenantId, input.caseId);
    const currentCase = detail.case;
    const actionName = PROPOSAL_KIND_ACTIONS[kind];
    const policy = evaluateActionPolicy({
      actionName,
      phase: "propose",
      principal: input.principal,
      tenantId,
    });
    if (policy.decision === "deny") {
      throw forbiddenError(
        "error.action.policyDeniedPropose",
        {},
        { actionName, reasonCodes: policy.reasonCodes },
      );
    }
    context.repos.audit.insert({
      tenantId,
      actorType: "service",
      actorId: "action-policy",
      eventType: AUDIT_EVENT_TYPES.ACTION_POLICY_EVALUATED,
      caseId: input.caseId,
      correlationId: input.correlationId,
      payload: {
        actionName,
        policyVersion: policy.policyVersion,
        decision: policy.decision,
        reasonCodes: policy.reasonCodes,
        phase: "propose",
      },
    });
    const payload = normalizeProposalPayload(
      kind,
      input.payload,
      detail,
      input.locale ?? DEFAULT_LOCALE,
    );
    const proposal: ResolutionProposal = {
      id: newUUID(),
      caseId: input.caseId,
      tenantId,
      kind,
      payload,
      status: "pending",
      createdBy: input.principal.userId,
      createdAt: new Date().toISOString(),
    };
    const createdAt = new Date();
    const actionFingerprint = fingerprint({
      caseId: input.caseId,
      kind: proposal.kind,
      payload: proposal.payload,
      caseVersion: currentCase.version,
    });
    const approval: Approval = {
      id: newUUID(),
      tenantId,
      caseId: input.caseId,
      proposalId: proposal.id,
      actionFingerprint,
      status: "pending",
      decidedBy: null,
      decision: null,
      reason: null,
      createdAt: createdAt.toISOString(),
      expiresAt: new Date(
        createdAt.getTime() + (policy.expiresAfterMinutes ?? 15) * 60 * 1000,
      ).toISOString(),
      decidedAt: null,
    };
    context.repos.proposals.insert(proposal);
    context.repos.approvals.insert(approval);
    context.repos.audit.insert({
      tenantId,
      actorType: "agent",
      actorId: "invoice-assistant",
      eventType: AUDIT_EVENT_TYPES.PROPOSAL_CREATED,
      caseId: input.caseId,
      correlationId: input.correlationId,
      payload: {
        proposalId: proposal.id,
        approvalId: approval.id,
        kind: proposal.kind,
        createdBy: proposal.createdBy,
        contentFingerprint: actionFingerprint,
        actionName,
        policyVersion: policy.policyVersion,
      },
    });
    if (kind === "clarification_draft") {
      context.repos.audit.insert({
        tenantId,
        actorType: "agent",
        actorId: "invoice-assistant",
        eventType: AUDIT_EVENT_TYPES.CLARIFICATION_DRAFT_PREPARED,
        caseId: input.caseId,
        correlationId: input.correlationId,
        approvalRef: approval.id,
        payload: {
          proposalId: proposal.id,
          contentFingerprint: actionFingerprint,
          evidenceRefCount: clarificationDraftFromJson(payload).evidenceRefs.length,
          destination: "review_queue",
          sendStatus: "not_sent",
        },
      });
    }
    return { proposal, approval };
  });
}

export function decideApproval(
  context: ServiceContext,
  input: {
    principal: Principal;
    approvalId: UUID;
    decision: "approved" | "rejected";
    reason: string;
    correlationId: string;
    idempotencyKey: string;
  },
): { approval: Approval; case: ExceptionCase } {
  requireRole(input.principal, "reviewer");
  if (!["approved", "rejected"].includes(input.decision)) {
    throw badRequestError("error.approval.invalidDecision");
  }
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "approval.decision", input.idempotencyKey, () => {
    const approval = context.repos.approvals.findById(tenantId, input.approvalId);
    if (!approval)
      throw notFoundError("error.approval.notFound", {}, { approvalId: input.approvalId });
    const proposal = context.repos.proposals.findById(tenantId, approval.proposalId);
    const currentCase = loadCase(context, tenantId, approval.caseId);
    if (!proposal) throw notFoundError("error.proposal.notFound");

    const boundFingerprint = fingerprint({
      caseId: approval.caseId,
      kind: proposal.kind,
      payload: proposal.payload,
      caseVersion: currentCase.version,
    });
    if (boundFingerprint !== approval.actionFingerprint) {
      throw badRequestError("error.approval.stale");
    }
    if (proposal.createdBy === input.principal.userId) {
      throw forbiddenError("error.approval.selfApproval", {}, { proposalId: proposal.id });
    }
    if (approval.decidedBy !== null) {
      throw badRequestError("error.approval.alreadyDecidedLong");
    }

    const actionName = PROPOSAL_KIND_ACTIONS[proposal.kind];
    const policy = evaluateActionPolicy({
      actionName,
      phase: "approve",
      principal: input.principal,
      tenantId,
    });
    if (policy.decision === "deny") {
      throw forbiddenError(
        "error.action.policyDeniedApprove",
        {},
        { actionName, reasonCodes: policy.reasonCodes },
      );
    }

    const result = context.db.transaction(() => {
      const decided = context.repos.approvals.updateDecisionWithinTransaction(
        tenantId,
        input.approvalId,
        input.decision === "approved" ? "approved" : "rejected",
        input.decision,
        input.principal.userId,
        input.reason.trim() || null,
      );
      context.repos.proposals.updateStatus(
        tenantId,
        proposal.id,
        input.decision === "approved" ? "approved" : "rejected",
      );
      context.repos.audit.insert({
        tenantId,
        actorType: "service",
        actorId: "action-policy",
        eventType: AUDIT_EVENT_TYPES.ACTION_POLICY_EVALUATED,
        caseId: currentCase.id,
        correlationId: input.correlationId,
        approvalRef: approval.id,
        payload: {
          actionName,
          policyVersion: policy.policyVersion,
          decision: policy.decision,
          reasonCodes: policy.reasonCodes,
          phase: "approve",
        },
      });

      let updatedCase = currentCase;
      if (input.decision === "approved") {
        if (proposal.kind === "clarification_draft") {
          updatedCase = context.repos.cases.updateWithinTransaction(
            tenantId,
            currentCase.id,
            { status: "waiting_external" },
            currentCase.version,
          );
        } else if (proposal.kind === "clarification_outbox_record") {
          const outboxPayload = clarificationOutboxPayloadSchema.parse(proposal.payload);
          if (outboxPayload.policyVersion !== policy.policyVersion) {
            throw badRequestError("error.approval.policyVersionMismatch");
          }
          executeClarificationOutboxRecord(context, {
            tenantId,
            caseId: currentCase.id,
            proposalId: proposal.id,
            approvalId: approval.id,
            actionFingerprint: boundFingerprint,
            payload: outboxPayload,
            correlationId: input.correlationId,
            requesterId: proposal.createdBy ?? input.principal.userId,
            approverId: input.principal.userId,
          });
          updatedCase = context.repos.cases.updateWithinTransaction(
            tenantId,
            currentCase.id,
            { status: "waiting_external" },
            currentCase.version,
          );
        } else if (proposal.kind === "assign_reviewer") {
          const assignee = proposal.payload["assigneeId"];
          updatedCase = context.repos.cases.updateWithinTransaction(
            tenantId,
            currentCase.id,
            {
              status: "in_review",
              assigneeId:
                typeof assignee === "string" && isUUID(assignee) ? asUUID(assignee) : null,
            },
            currentCase.version,
          );
        } else if (proposal.kind === "accept_with_reason") {
          const reason = String(proposal.payload["reason"] ?? "Mit Begründung akzeptiert");
          updatedCase = context.repos.cases.updateWithinTransaction(
            tenantId,
            currentCase.id,
            {
              status: "resolved",
              resolutionCode: "accepted_with_reason",
              resolutionReason: reason,
            },
            currentCase.version,
          );
        }
      }

      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.APPROVAL_DECIDED,
        caseId: currentCase.id,
        correlationId: input.correlationId,
        approvalRef: approval.id,
        payload: {
          decision: input.decision,
          proposalId: proposal.id,
          reason: input.reason.trim(),
          fingerprint: boundFingerprint,
          actionName,
          policyVersion: policy.policyVersion,
        },
      });
      if (input.decision === "approved" && proposal.kind === "clarification_draft") {
        context.repos.audit.insert({
          tenantId,
          actorType: "user",
          actorId: input.principal.userId,
          eventType: AUDIT_EVENT_TYPES.CLARIFICATION_DRAFT_RELEASED,
          caseId: currentCase.id,
          correlationId: input.correlationId,
          approvalRef: approval.id,
          payload: {
            proposalId: proposal.id,
            destination: "review_queue",
            sendStatus: "not_sent",
            fingerprint: boundFingerprint,
          },
        });
      }

      return { approval: decided, case: updatedCase };
    });
    return result;
  });
}
