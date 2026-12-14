import type { TenantConfig } from "@invoice/domain";

export interface FindingDraft {
  ruleId: string;
  category: "format" | "arithmetic" | "identity" | "duplicate" | "matching" | "policy";
  severity: "info" | "warning" | "error";
  messageKey: string;
  messageParams: Record<string, string>;
  evidenceRefs: string[];
}

export interface RuleDescriptor {
  ruleId: string;
  version: string;
  category: FindingDraft["category"];
  severity: FindingDraft["severity"];
  messageKey: string;
}

export interface RuleContext {
  config: TenantConfig;
}
