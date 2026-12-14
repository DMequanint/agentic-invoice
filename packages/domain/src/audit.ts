import { type UUID } from "./ids";
import { type ActorType } from "./enums";

export interface AuditEvent {
  id: UUID;
  tenantId: UUID;
  actorType: ActorType;
  actorId: string;
  eventType: string;
  caseId: UUID | null;
  timestamp: string;
  correlationId: string;
  beforeRef: string | null;
  afterRef: string | null;
  approvalRef: UUID | null;
  payload: Record<string, unknown>;
}

export interface AuditEventInput {
  tenantId: UUID;
  actorType: ActorType;
  actorId: string;
  eventType: string;
  caseId?: UUID | null;
  timestamp?: string;
  correlationId: string;
  beforeRef?: string | null;
  afterRef?: string | null;
  approvalRef?: UUID | null;
  payload?: Record<string, unknown>;
}

export const AUDIT_EVENT_TYPES = {
  DOCUMENT_RECEIVED: "document.received",
  DOCUMENT_PROCESSING_STARTED: "document.processing_started",
  DOCUMENT_PROCESSING_FAILED: "document.processing_failed",
  DOCUMENT_READY: "document.ready",
  INVOICE_EXTRACTED: "invoice.extracted",
  FINDINGS_RECORDED: "findings.recorded",
  CASE_CREATED: "case.created",
  CASE_ASSIGNED: "case.assigned",
  CASE_COMMENTED: "case.commented",
  CASE_RESOLVED: "case.resolved",
  CASE_REOPENED: "case.reopened",
  CASE_ESCALATED: "case.escalated",
  CASE_STATUS_CHANGED: "case.status_changed",
  FINDING_OVERRIDDEN: "finding.overridden",
  PROPOSAL_CREATED: "proposal.created",
  CLARIFICATION_DRAFT_PREPARED: "clarification_draft.prepared",
  CLARIFICATION_DRAFT_RELEASED: "clarification_draft.released_for_review",
  ACTION_POLICY_EVALUATED: "action.policy_evaluated",
  ACTION_EXECUTION_RECORDED: "action.execution_recorded",
  APPROVAL_DECIDED: "approval.decided",
  APPROVAL_REVOKED: "approval.revoked",
  JOB_RETRIED: "job.retried",
  SUMMARY_GENERATED: "summary.generated",
  SUMMARY_UNAVAILABLE: "summary.unavailable",
  SUPPLIER_REGISTERED: "supplier.registered",
  SUPPLIER_TRUSTED_CONTACT_REGISTERED: "supplier.trusted_contact_registered",
  SUPPLIER_POLICY_UPDATED: "supplier.policy_updated",
  EMAIL_INTAKE_ACCEPTED: "email.intake_accepted",
  EMAIL_INTAKE_REJECTED: "email.intake_rejected",
  EMAIL_INTAKE_TOKEN_ISSUED: "email.intake_token_issued",
  EMAIL_SENDER_REGISTERED: "email.sender_registered",
  SUBSIDIARY_CREATED: "subsidiary.created",
  SUBSIDIARY_MEMBERSHIP_ADDED: "subsidiary.membership_added",
  SUPPLIER_SHARED: "supplier.shared",
  PAYMENT_PROPOSAL_CREATED: "payment.proposal_created",
  PAYMENT_APPROVAL_PROPOSED: "payment.approval_proposed",
  PAYMENT_APPROVAL_DECIDED: "payment.approval_decided",
  PAYMENT_EXPORTED: "payment.exported",
  PAYMENT_RECONCILED: "payment.reconciled",
  RETENTION_SWEPT: "retention.swept",
} as const;

export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[keyof typeof AUDIT_EVENT_TYPES];
