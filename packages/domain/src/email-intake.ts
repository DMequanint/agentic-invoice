import { z } from "zod";
import type { UUID } from "./ids";

export const EMAIL_INTAKE_STATUSES = ["accepted", "rejected"] as const;
export type EmailIntakeStatus = (typeof EMAIL_INTAKE_STATUSES)[number];

export interface EmailSenderAllowlistEntry {
  id: UUID;
  tenantId: UUID;
  pattern: string;
  createdAt: string;
  createdBy: UUID;
}

export interface TenantIntakeToken {
  tenantId: UUID;
  tokenHash: string;
  createdAt: string;
  createdBy: UUID;
  rotatedAt: string | null;
}

export interface EmailIntakeRecord {
  id: UUID;
  tenantId: UUID;
  messageId: string;
  sender: string;
  subject: string | null;
  receivedAt: string;
  attachmentFilename: string;
  attachmentHash: string;
  documentId: UUID | null;
  status: EmailIntakeStatus;
  rejectionCode: string | null;
  createdAt: string;
}

export const emailIntakePayloadSchema = z
  .object({
    messageId: z.string().min(1).max(500),
    sender: z.string().email().max(320),
    subject: z.string().max(500).optional(),
    receivedAt: z.string().datetime().optional(),
    attachment: z
      .object({
        filename: z.string().min(1).max(255),
        mimeType: z.string().min(1).max(200),
        contentBase64: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export type EmailIntakePayload = z.infer<typeof emailIntakePayloadSchema>;

export const emailSenderPatternSchema = z.string().min(3).max(320);

export function normalizeEmailSenderPattern(pattern: string): string {
  return pattern.trim().toLowerCase();
}

export function senderMatchesAllowlist(sender: string, pattern: string): boolean {
  const normalizedSender = sender.trim().toLowerCase();
  const normalizedPattern = normalizeEmailSenderPattern(pattern);
  if (!normalizedSender.includes("@") || normalizedPattern.length === 0) return false;
  if (normalizedPattern.startsWith("@")) {
    return normalizedSender.endsWith(normalizedPattern);
  }
  if (normalizedPattern.includes("@")) {
    return normalizedSender === normalizedPattern;
  }
  const domain = normalizedSender.split("@").at(-1);
  return domain === normalizedPattern;
}

export function senderDomain(sender: string): string {
  return sender.trim().toLowerCase().split("@").at(-1) ?? "unknown";
}
