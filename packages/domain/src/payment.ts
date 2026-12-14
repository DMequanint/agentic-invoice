import { z } from "zod";
import type { UUID } from "./ids";

export const PAYMENT_PROPOSAL_STATUSES = [
  "draft",
  "pending_approval",
  "approved",
  "exported",
  "partially_reconciled",
  "reconciled",
  "rejected",
  "cancelled",
] as const;
export type PaymentProposalStatus = (typeof PAYMENT_PROPOSAL_STATUSES)[number];

export const PAYMENT_LINE_STATUSES = ["included", "removed", "reconciled", "unmatched"] as const;
export type PaymentLineStatus = (typeof PAYMENT_LINE_STATUSES)[number];

export const PAYMENT_APPROVAL_DECISIONS = ["approved", "rejected", "needs_change"] as const;
export type PaymentApprovalDecision = (typeof PAYMENT_APPROVAL_DECISIONS)[number];

export const PAYMENT_EXPORT_CHANNELS = ["bank_portal_file", "psp_connector"] as const;
export type PaymentExportChannel = (typeof PAYMENT_EXPORT_CHANNELS)[number];

export const PAYMENT_RECONCILIATION_OUTCOMES = [
  "matched",
  "partially_matched",
  "rejected",
] as const;
export type PaymentReconciliationOutcome = (typeof PAYMENT_RECONCILIATION_OUTCOMES)[number];

export interface PaymentProposal {
  id: UUID;
  tenantId: UUID;
  subsidiaryId: UUID;
  currency: string;
  status: PaymentProposalStatus;
  contentHash: string;
  createdBy: UUID;
  createdAt: string;
  approvedAt: string | null;
}

export interface PaymentLine {
  id: UUID;
  tenantId: UUID;
  proposalId: UUID;
  invoiceId: UUID;
  supplierId: UUID | null;
  beneficiaryRef: string;
  amountMinorUnits: string;
  currency: string;
  remittanceInformation: string;
  dueDate: string | null;
  status: PaymentLineStatus;
}

export interface PaymentApproval {
  id: UUID;
  tenantId: UUID;
  proposalId: UUID;
  approverId: UUID | null;
  contentHash: string;
  decision: PaymentApprovalDecision | null;
  reason: string | null;
  decidedAt: string | null;
}

export interface PaymentExport {
  id: UUID;
  tenantId: UUID;
  proposalId: UUID;
  channel: PaymentExportChannel;
  format: string;
  fileHash: string;
  exportedBy: UUID;
  exportedAt: string;
  externalRef: string;
}

export interface PaymentReconciliation {
  id: UUID;
  tenantId: UUID;
  proposalId: UUID;
  source: "bank_statement" | "psp_report";
  matchedLines: number;
  unmatchedLines: number;
  outcome: PaymentReconciliationOutcome;
  importedAt: string;
}

export function normalizeIban(value: string): string {
  return value.replace(/[\s-]+/g, "").toUpperCase();
}

export function isValidIban(value: string): boolean {
  const iban = normalizeIban(value);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const character of rearranged) {
    const chunk = /\d/.test(character) ? character : String(character.charCodeAt(0) - 55);
    for (const digit of chunk) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

export const paymentProposalInputSchema = z
  .object({
    subsidiaryId: z.string().uuid().optional(),
    invoiceIds: z.array(z.string().uuid()).min(1).max(200),
  })
  .strict();

export type PaymentProposalInput = z.infer<typeof paymentProposalInputSchema>;

export const paymentReconciliationInputSchema = z
  .object({
    source: z.enum(["bank_statement", "psp_report"]),
    lines: z
      .array(
        z
          .object({
            amountMinorUnits: z.string().regex(/^\d+$/),
            currency: z.string().length(3),
            remittanceInformation: z.string().min(1).max(200),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();

export type PaymentReconciliationInput = z.infer<typeof paymentReconciliationInputSchema>;
