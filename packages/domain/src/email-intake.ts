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

const authenticationResults = [
  "pass",
  "fail",
  "softfail",
  "neutral",
  "none",
  "temperror",
  "permerror",
] as const;

export const senderAuthenticationSchema = z
  .object({
    spf: z
      .object({ result: z.enum(authenticationResults), domain: z.string().min(1).max(253) })
      .strict()
      .optional(),
    dkim: z
      .object({ result: z.enum(authenticationResults), domain: z.string().min(1).max(253) })
      .strict()
      .optional(),
    dmarc: z.enum(["pass", "fail", "none"]).optional(),
  })
  .strict();

export type SenderAuthentication = z.infer<typeof senderAuthenticationSchema>;

export type SenderAuthenticationOutcome =
  | { accepted: true; method: "dmarc" | "spf" | "dkim" | "allowlist" }
  | {
      accepted: false;
      reason: "authentication_missing" | "authentication_failed" | "domain_misaligned";
    };

export const emailIntakePayloadSchema = z
  .object({
    messageId: z.string().min(1).max(500),
    sender: z.string().email().max(320),
    subject: z.string().max(500).optional(),
    receivedAt: z.string().datetime().optional(),
    authentication: senderAuthenticationSchema.optional(),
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

function domainAligned(sender: string, authenticatedDomain: string): boolean {
  const domain = senderDomain(sender);
  const candidate = authenticatedDomain.trim().toLowerCase().replace(/\.$/, "");
  if (candidate === domain) return true;
  return candidate.includes(".") && domain.endsWith(`.${candidate}`);
}

export function evaluateSenderAuthentication(
  sender: string,
  authentication: SenderAuthentication | undefined,
  options: { required: boolean },
): SenderAuthenticationOutcome {
  if (!authentication) {
    return options.required
      ? { accepted: false, reason: "authentication_missing" }
      : { accepted: true, method: "allowlist" };
  }
  if (authentication.dmarc === "fail") {
    return { accepted: false, reason: "authentication_failed" };
  }
  if (authentication.dmarc === "pass") {
    return { accepted: true, method: "dmarc" };
  }
  const spfPassed = authentication.spf?.result === "pass";
  const dkimPassed = authentication.dkim?.result === "pass";
  if (!spfPassed && !dkimPassed) {
    return { accepted: false, reason: "authentication_failed" };
  }
  if (dkimPassed && domainAligned(sender, authentication.dkim!.domain)) {
    return { accepted: true, method: "dkim" };
  }
  if (spfPassed && domainAligned(sender, authentication.spf!.domain)) {
    return { accepted: true, method: "spf" };
  }
  return { accepted: false, reason: "domain_misaligned" };
}
