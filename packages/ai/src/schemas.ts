import { z } from "zod";
import { DEFAULT_LOCALE } from "@invoice/domain";
import { getSuggestedActionLabels } from "./messages";

export const assistantFindingSchema = z.object({
  ruleId: z.string().max(120),
  category: z.enum(["format", "arithmetic", "identity", "duplicate", "matching", "policy"]),
  severity: z.enum(["info", "warning", "error"]),
  messageKey: z.string().max(120),
  messageParams: z.record(z.string(), z.string().max(200)),
  evidenceRefs: z.array(z.string().max(200)).max(20),
});

export const assistantInputSchema = z
  .object({
    caseId: z.string().uuid(),
    supplierName: z.string().max(200).nullable(),
    invoiceNumber: z.string().max(80).nullable(),
    currency: z.string().length(3).nullable(),
    grossTotal: z.string().max(40).nullable(),
    issueDate: z.string().max(20).nullable(),
    locale: z.string().max(20).optional().default(DEFAULT_LOCALE),
    findings: z.array(assistantFindingSchema).max(50),
  })
  .strict();

export type AssistantInput = z.infer<typeof assistantInputSchema>;

export const assistantOutputSchema = z
  .object({
    summary: z.string().min(1).max(1200),
    suggestedAction: z.enum([
      "request_clarification",
      "assign_reviewer",
      "accept_with_reason",
      "manual_review",
    ]),
    rationaleRefs: z.array(z.string().max(200)).max(20),
    confidence: z.enum(["low", "medium", "high"]),
  })
  .strict();

export type AssistantOutput = z.infer<typeof assistantOutputSchema>;

export const SUGGESTED_ACTION_LABELS: Readonly<Record<string, string>> = Object.freeze(
  getSuggestedActionLabels(DEFAULT_LOCALE) as Readonly<Record<string, string>>,
);
