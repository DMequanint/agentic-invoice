import { z } from "zod";
import { type UUID } from "./ids";
import { type FindingCategory, type FindingStatus, type Severity } from "./enums";

export interface ValidationFinding {
  id: UUID;
  invoiceId: UUID;
  tenantId: UUID;
  ruleId: string;
  category: FindingCategory;
  severity: Severity;
  status: FindingStatus;
  messageKey: string;
  messageParams: Record<string, string>;
  evidenceRefs: string[];
  ruleVersion: string;
  createdAt: string;
}

export interface RuleDescriptor {
  ruleId: string;
  version: string;
  category: FindingCategory;
  severity: Severity;
  messageKey: string;
}

export const findingJsonSchema = z.object({
  id: z.string(),
  invoiceId: z.string(),
  tenantId: z.string(),
  ruleId: z.string(),
  category: z.enum(["format", "arithmetic", "identity", "duplicate", "matching", "policy"]),
  severity: z.enum(["info", "warning", "error"]),
  status: z.enum(["open", "overridden", "resolved"]),
  messageKey: z.string(),
  messageParams: z.record(z.string(), z.string()),
  evidenceRefs: z.array(z.string()).max(50),
  ruleVersion: z.string(),
  createdAt: z.string(),
});

export type FindingJson = z.infer<typeof findingJsonSchema>;

export function findingToJson(finding: ValidationFinding): FindingJson {
  return finding;
}

export function findingFromJson(value: unknown): ValidationFinding {
  return findingJsonSchema.parse(value) as ValidationFinding;
}
