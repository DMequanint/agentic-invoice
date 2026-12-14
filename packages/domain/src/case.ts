import { z } from "zod";
import { type UUID } from "./ids";
import { type CaseStatus, type Priority } from "./enums";

export interface ExceptionCase {
  id: UUID;
  tenantId: UUID;
  subsidiaryId: UUID | null;
  invoiceId: UUID;
  status: CaseStatus;
  assigneeId: UUID | null;
  priority: Priority;
  createdAt: string;
  updatedAt: string;
  version: number;
  resolutionCode: string | null;
  resolutionReason: string | null;
}

export interface CaseComment {
  id: UUID;
  caseId: UUID;
  tenantId: UUID;
  authorId: UUID;
  body: string;
  createdAt: string;
}

export const PROPOSAL_KINDS = [
  "clarification_draft",
  "assign_reviewer",
  "accept_with_reason",
  "clarification_outbox_record",
] as const;
export type ProposalKind = (typeof PROPOSAL_KINDS)[number];

export const clarificationDraftPayloadSchema = z
  .object({
    recipient: z
      .object({
        role: z.literal("supplier"),
        name: z.string().min(1).max(200),
        source: z.literal("invoice_structured_fields"),
      })
      .strict(),
    subject: z.string().min(1).max(200),
    body: z.string().min(1).max(4000),
    evidenceRefs: z.array(z.string().min(1).max(200)).max(50),
    impact: z.string().min(1).max(500),
    destination: z.literal("review_queue"),
    sendStatus: z.literal("not_sent"),
    caseVersion: z.number().int().positive(),
  })
  .strict();

export type ClarificationDraftPayload = z.infer<typeof clarificationDraftPayloadSchema>;

export function clarificationDraftFromJson(value: unknown): ClarificationDraftPayload {
  return clarificationDraftPayloadSchema.parse(value);
}

export interface ResolutionProposal {
  id: UUID;
  caseId: UUID;
  tenantId: UUID;
  kind: ProposalKind;
  payload: Record<string, unknown>;
  status: "pending" | "approved" | "rejected";
  createdBy: UUID | null;
  createdAt: string;
}

export const APPROVAL_STATUSES = ["pending", "approved", "rejected", "expired", "revoked"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export interface Approval {
  id: UUID;
  tenantId: UUID;
  caseId: UUID;
  proposalId: UUID;
  actionFingerprint: string;
  status: ApprovalStatus;
  decidedBy: UUID | null;
  decision: "approved" | "rejected" | null;
  reason: string | null;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
}

export const caseJsonSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  subsidiaryId: z.string().nullable().optional(),
  invoiceId: z.string(),
  status: z.enum(["new", "in_review", "waiting_external", "resolved", "rejected", "reopened"]),
  assigneeId: z.string().nullable(),
  priority: z.enum(["low", "normal", "high"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  version: z.number().int().positive(),
  resolutionCode: z.string().nullable(),
  resolutionReason: z.string().nullable(),
});

export function caseFromJson(value: unknown): ExceptionCase {
  const parsed = caseJsonSchema.parse(value);
  return { ...parsed, subsidiaryId: parsed.subsidiaryId ?? null } as ExceptionCase;
}
