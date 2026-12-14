import {
  AUDIT_EVENT_TYPES,
  clarificationOutboxPayloadSchema,
  newUUID,
  type ClarificationOutboxPayload,
  type OutboxEntry,
  type UUID,
} from "@invoice/domain";
import type { ServiceContext } from "./context";

export interface ExecuteClarificationOutboxInput {
  tenantId: UUID;
  caseId: UUID;
  proposalId: UUID;
  approvalId: UUID;
  actionFingerprint: string;
  payload: ClarificationOutboxPayload;
  correlationId: string;
  requesterId: UUID;
  approverId: UUID;
}

export function executeClarificationOutboxRecord(
  context: ServiceContext,
  input: ExecuteClarificationOutboxInput,
): { entry: OutboxEntry; replayed: boolean } {
  const payload = clarificationOutboxPayloadSchema.parse(input.payload);
  const entry: OutboxEntry = {
    id: newUUID(),
    tenantId: input.tenantId,
    caseId: input.caseId,
    proposalId: input.proposalId,
    approvalId: input.approvalId,
    actionName: "clarification_outbox.record",
    actionFingerprint: input.actionFingerprint,
    payload,
    status: "recorded",
    createdAt: new Date().toISOString(),
    correlationId: input.correlationId,
    requesterId: input.requesterId,
    approverId: input.approverId,
  };
  const result = context.repos.outbox.insertIfAbsent(entry);
  context.repos.audit.insert({
    tenantId: input.tenantId,
    actorType: "user",
    actorId: input.approverId,
    eventType: AUDIT_EVENT_TYPES.ACTION_EXECUTION_RECORDED,
    caseId: input.caseId,
    correlationId: input.correlationId,
    approvalRef: input.approvalId,
    payload: {
      executionId: result.entry.id,
      actionName: entry.actionName,
      policyVersion: payload.policyVersion,
      replayed: result.replayed,
      destination: payload.destination,
      sendStatus: payload.sendStatus,
      fingerprint: input.actionFingerprint,
    },
  });
  return result;
}
