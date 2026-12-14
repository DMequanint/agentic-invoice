export const ACTION_DOMAINS = ["invoice", "supplier", "payment"] as const;
export type ActionDomain = (typeof ACTION_DOMAINS)[number];

export const ACTION_RISK_TIERS = ["low", "medium", "high", "critical"] as const;
export type ActionRiskTier = (typeof ACTION_RISK_TIERS)[number];

export interface RegisteredActionDefinition {
  name: string;
  domain: ActionDomain;
  riskTier: ActionRiskTier;
  requiresHumanApproval: boolean;
}

const DEFINITIONS: readonly RegisteredActionDefinition[] = Object.freeze([
  {
    name: "clarification_draft.prepare",
    domain: "invoice",
    riskTier: "medium",
    requiresHumanApproval: true,
  },
  {
    name: "assign_reviewer.apply",
    domain: "invoice",
    riskTier: "low",
    requiresHumanApproval: true,
  },
  {
    name: "accept_with_reason.apply",
    domain: "invoice",
    riskTier: "medium",
    requiresHumanApproval: true,
  },
  {
    name: "clarification_outbox.record",
    domain: "invoice",
    riskTier: "high",
    requiresHumanApproval: true,
  },
  {
    name: "supplier_change.verify",
    domain: "supplier",
    riskTier: "medium",
    requiresHumanApproval: false,
  },
  {
    name: "supplier_change.approve",
    domain: "supplier",
    riskTier: "high",
    requiresHumanApproval: true,
  },
  {
    name: "supplier_change.apply",
    domain: "supplier",
    riskTier: "critical",
    requiresHumanApproval: true,
  },
  {
    name: "payment_proposal.prepare",
    domain: "payment",
    riskTier: "high",
    requiresHumanApproval: true,
  },
  {
    name: "payment_batch.approve",
    domain: "payment",
    riskTier: "critical",
    requiresHumanApproval: true,
  },
  {
    name: "payment_batch.export",
    domain: "payment",
    riskTier: "critical",
    requiresHumanApproval: true,
  },
]);

export function listRegisteredActions(domain?: ActionDomain): RegisteredActionDefinition[] {
  return DEFINITIONS.filter((definition) => !domain || definition.domain === domain).map(
    (definition) => ({ ...definition }),
  );
}

export function getRegisteredAction(name: string): RegisteredActionDefinition | null {
  const found = DEFINITIONS.find((definition) => definition.name === name);
  return found ? { ...found } : null;
}
