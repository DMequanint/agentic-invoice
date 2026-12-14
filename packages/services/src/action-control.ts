import { createHmac, timingSafeEqual } from "node:crypto";
import {
  actionRequestSchema,
  badRequestError,
  forbiddenError,
  getRegisteredAction,
  newUUID,
  type ActionRequest,
  type Principal,
  type UUID,
} from "@invoice/domain";
import { actionFingerprint } from "@invoice/infra";
import type { ServiceContext } from "./context";

export const ACTION_CONTROL_POLICY_VERSION = "action-control-v1";

export interface ActionDecision {
  decision: "allow" | "deny" | "approval_required";
  decisionId: UUID;
  actionName: string;
  policyVersion: string;
  reasonCodes: string[];
  permit: string | null;
  expiresAt: string | null;
}

export interface PermitPayload {
  permitId: UUID;
  tenantId: UUID;
  actionName: string;
  requestFingerprint: string;
  issuedAt: string;
  expiresAt: string;
}

export interface ActionAdapter {
  name: string;
  execute(request: ActionRequest): Promise<Record<string, unknown>>;
}

const usedPermits = new Set<string>();

function secret(): string {
  return process.env.ACTION_CONTROL_SECRET ?? "local-dev-action-control-secret";
}

function sign(body: string): string {
  return createHmac("sha256", secret()).update(body).digest("base64url");
}

function encodePermit(payload: PermitPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

function decodePermit(token: string): PermitPayload {
  const [body, signature] = token.split(".");
  if (!body || !signature) throw badRequestError("error.permit.invalid");
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw badRequestError("error.permit.invalid");
  }
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as PermitPayload;
  } catch {
    throw badRequestError("error.permit.invalid");
  }
}

function parseRequest(value: unknown): ActionRequest {
  const parsed = actionRequestSchema.safeParse(value);
  if (!parsed.success) throw badRequestError("error.supplierChange.invalidInput");
  return parsed.data;
}

function requestFingerprint(request: ActionRequest): string {
  return actionFingerprint({ action: request.action, principal: request.principal });
}

function recordDecision(
  context: ServiceContext,
  principal: Principal,
  request: ActionRequest,
  decision: ActionDecision,
): void {
  context.repos.audit.insert({
    tenantId: principal.tenantId,
    actorType: "service",
    actorId: "action-control",
    eventType: "action.policy_evaluated",
    correlationId: request.context.correlationId,
    payload: {
      decisionId: decision.decisionId,
      requestId: request.requestId,
      agentId: request.principal.agentId,
      actionName: decision.actionName,
      decision: decision.decision,
      policyVersion: decision.policyVersion,
      reasonCodes: decision.reasonCodes,
    },
  });
}

export function evaluateActionRequest(
  context: ServiceContext,
  input: { principal: Principal; request: unknown; expiresAfterMs?: number },
): ActionDecision {
  const request = parseRequest(input.request);
  const definition = getRegisteredAction(request.action.name);
  const base = {
    decisionId: newUUID(),
    actionName: request.action.name,
    policyVersion: ACTION_CONTROL_POLICY_VERSION,
  };
  if (!definition) {
    const decision: ActionDecision = {
      ...base,
      decision: "deny",
      reasonCodes: ["unregistered_action"],
      permit: null,
      expiresAt: null,
    };
    recordDecision(context, input.principal, request, decision);
    return decision;
  }
  if (definition.requiresHumanApproval) {
    const decision: ActionDecision = {
      ...base,
      decision: "approval_required",
      reasonCodes: [definition.riskTier, "human_approval_required"],
      permit: null,
      expiresAt: null,
    };
    recordDecision(context, input.principal, request, decision);
    return decision;
  }
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + (input.expiresAfterMs ?? 5 * 60 * 1000));
  const permit: PermitPayload = {
    permitId: newUUID(),
    tenantId: input.principal.tenantId,
    actionName: request.action.name,
    requestFingerprint: requestFingerprint(request),
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
  const decision: ActionDecision = {
    ...base,
    decision: "allow",
    reasonCodes: [definition.riskTier, "permit_issued"],
    permit: encodePermit(permit),
    expiresAt: permit.expiresAt,
  };
  recordDecision(context, input.principal, request, decision);
  return decision;
}

export function verifyActionPermit(
  token: string,
  input: { principal: Principal; request: unknown },
): PermitPayload {
  const request = parseRequest(input.request);
  const payload = decodePermit(token);
  if (payload.tenantId !== input.principal.tenantId) {
    throw forbiddenError("error.permit.tenantMismatch");
  }
  if (payload.requestFingerprint !== requestFingerprint(request)) {
    throw badRequestError("error.permit.requestMismatch");
  }
  if (Date.parse(payload.expiresAt) < Date.now()) {
    throw badRequestError("error.permit.expired");
  }
  if (usedPermits.has(payload.permitId)) {
    throw badRequestError("error.permit.replayed");
  }
  return payload;
}

export async function executePermittedAction(
  context: ServiceContext,
  input: {
    principal: Principal;
    request: unknown;
    permit: string;
    adapters: Record<string, ActionAdapter>;
  },
): Promise<{ permitId: UUID; adapter: string; result: Record<string, unknown> }> {
  const payload = verifyActionPermit(input.permit, {
    principal: input.principal,
    request: input.request,
  });
  const request = parseRequest(input.request);
  const adapter = input.adapters[request.action.name];
  if (!adapter) throw forbiddenError("error.permit.adapterMissing");
  usedPermits.add(payload.permitId);
  const result = await adapter.execute(request);
  context.repos.audit.insert({
    tenantId: input.principal.tenantId,
    actorType: "service",
    actorId: "action-control",
    eventType: "action.execution_recorded",
    correlationId: request.context.correlationId,
    payload: {
      permitId: payload.permitId,
      requestId: request.requestId,
      actionName: request.action.name,
      adapter: adapter.name,
    },
  });
  return { permitId: payload.permitId, adapter: adapter.name, result };
}
