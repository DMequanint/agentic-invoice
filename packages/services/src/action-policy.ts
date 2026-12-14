import {
  getRegisteredAction,
  REGISTERED_ACTION_NAMES,
  type ActionPhase,
  type ActionPolicyDecision,
  type Principal,
  type RegisteredActionName,
  type UUID,
  type Role,
} from "@invoice/domain";

export const POLICY_VERSION = "pilot-v1";

interface PolicyEntry {
  proposeRole: Role;
  approveRole: Role;
  reasonCodes: string[];
  expiresAfterMinutes: number;
}

const POLICY: Record<RegisteredActionName, PolicyEntry> = {
  "clarification_draft.prepare": {
    proposeRole: "reviewer",
    approveRole: "reviewer",
    reasonCodes: ["external_draft", "human_review_required"],
    expiresAfterMinutes: 15,
  },
  "assign_reviewer.apply": {
    proposeRole: "reviewer",
    approveRole: "reviewer",
    reasonCodes: ["case_mutation", "human_confirmation_required"],
    expiresAfterMinutes: 15,
  },
  "accept_with_reason.apply": {
    proposeRole: "reviewer",
    approveRole: "reviewer",
    reasonCodes: ["case_resolution", "human_confirmation_required"],
    expiresAfterMinutes: 15,
  },
  "clarification_outbox.record": {
    proposeRole: "reviewer",
    approveRole: "admin",
    reasonCodes: ["internal_outbox_write", "human_confirmation_required", "no_external_send"],
    expiresAfterMinutes: 15,
  },
};

function isRegisteredAction(value: string): value is RegisteredActionName {
  return (
    (REGISTERED_ACTION_NAMES as readonly string[]).includes(value) &&
    getRegisteredAction(value)?.domain === "invoice"
  );
}

export function evaluateActionPolicy(input: {
  actionName: string;
  phase: ActionPhase;
  principal: Principal;
  tenantId: UUID;
}): ActionPolicyDecision {
  const deny = (reasonCodes: string[]): ActionPolicyDecision => ({
    actionName: input.actionName,
    policyVersion: POLICY_VERSION,
    decision: "deny",
    reasonCodes,
    requiredRole: null,
    expiresAfterMinutes: null,
  });

  if (!isRegisteredAction(input.actionName)) return deny(["unregistered_action"]);
  if (input.tenantId !== input.principal.tenantId) return deny(["tenant_mismatch"]);

  const rule = POLICY[input.actionName];
  const requiredRole = input.phase === "propose" ? rule.proposeRole : rule.approveRole;
  if (!input.principal.roles.includes(requiredRole)) return deny(["insufficient_role"]);

  return {
    actionName: input.actionName,
    policyVersion: POLICY_VERSION,
    decision: "approval_required",
    reasonCodes: [...rule.reasonCodes],
    requiredRole,
    expiresAfterMinutes: rule.expiresAfterMinutes,
  };
}
