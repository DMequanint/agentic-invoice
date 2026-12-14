import { z } from "zod";
import type { Role } from "./enums";
import type { UUID } from "./ids";

export const REGISTERED_ACTION_NAMES = [
  "clarification_draft.prepare",
  "assign_reviewer.apply",
  "accept_with_reason.apply",
  "clarification_outbox.record",
] as const;
export type RegisteredActionName = (typeof REGISTERED_ACTION_NAMES)[number];

export const PROPOSAL_KIND_ACTIONS = {
  clarification_draft: "clarification_draft.prepare",
  assign_reviewer: "assign_reviewer.apply",
  accept_with_reason: "accept_with_reason.apply",
  clarification_outbox_record: "clarification_outbox.record",
} as const;

export type ActionPhase = "propose" | "approve";
export type ActionDecision = "allow" | "deny" | "approval_required";

export interface ActionPolicyDecision {
  actionName: string;
  policyVersion: string;
  decision: ActionDecision;
  reasonCodes: string[];
  requiredRole: Role | null;
  expiresAfterMinutes: number | null;
}

export const clarificationOutboxPayloadSchema = z
  .object({
    draftProposalId: z.string().uuid(),
    draftFingerprint: z.string().min(16),
    recipientRole: z.literal("supplier"),
    destination: z.literal("internal_outbox"),
    sendStatus: z.literal("not_sent"),
    subject: z.string().min(1).max(200),
    body: z.string().min(1).max(4000),
    evidenceRefs: z.array(z.string().min(1).max(200)).max(50),
    impact: z.string().min(1).max(500),
    policyVersion: z.string().min(1).max(40),
    caseVersion: z.number().int().positive(),
  })
  .strict();

export type ClarificationOutboxPayload = z.infer<typeof clarificationOutboxPayloadSchema>;

export type OutboxEntryStatus = "recorded";

export interface OutboxEntry {
  id: UUID;
  tenantId: UUID;
  caseId: UUID;
  proposalId: UUID;
  approvalId: UUID;
  actionName: RegisteredActionName;
  actionFingerprint: string;
  payload: ClarificationOutboxPayload;
  status: OutboxEntryStatus;
  createdAt: string;
  correlationId: string;
  requesterId: UUID;
  approverId: UUID;
}
