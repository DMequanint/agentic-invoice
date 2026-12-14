import {
  AUDIT_EVENT_TYPES,
  badRequestError,
  notFoundError,
  type Approval,
  type Principal,
  type UUID,
} from "@invoice/domain";
import { requireRole, type Job } from "@invoice/infra";
import { runIdempotent, type ServiceContext } from "./context";

export interface OperationsJobList {
  items: Job[];
  byStatus: Record<string, number>;
}

export function listOperationsJobs(
  context: ServiceContext,
  principal: Principal,
  filters: { status?: Job["status"]; limit?: number } = {},
): OperationsJobList {
  requireRole(principal, "admin");
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const all = context.repos.jobs.listOpenByTenant(principal.tenantId);
  const items = (filters.status ? all.filter((job) => job.status === filters.status) : all).slice(
    0,
    limit,
  );
  return { items, byStatus: context.repos.jobs.countByStatus() };
}

export interface RetryJobResult {
  job: Job;
}

export function retryDeadLetterJob(
  context: ServiceContext,
  input: {
    principal: Principal;
    jobId: UUID;
    correlationId: string;
    idempotencyKey: string;
  },
): RetryJobResult {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;
  return runIdempotent(context, tenantId, "operations.jobs.retry", input.idempotencyKey, () => {
    const job = context.repos.jobs.findById(tenantId, input.jobId);
    if (!job) throw notFoundError("error.job.notFound", {}, { jobId: input.jobId });
    if (job.status !== "dead_letter") {
      throw badRequestError("error.job.notDeadLetter");
    }
    context.db.transaction(() => {
      context.repos.jobs.retryDeadLetter(job.id);
      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.JOB_RETRIED,
        caseId: null,
        correlationId: input.correlationId,
        payload: {
          jobId: job.id,
          documentId: job.documentId,
          previousAttempts: job.attempts,
          lastError: job.lastError?.slice(0, 200) ?? null,
        },
      });
    });
    return { job: { ...job, status: "pending" as const, attempts: 0, lastError: null } };
  });
}

export interface RevokeApprovalResult {
  approval: Approval;
}

export function revokeApproval(
  context: ServiceContext,
  input: {
    principal: Principal;
    approvalId: UUID;
    reason: string;
    correlationId: string;
    idempotencyKey: string;
  },
): RevokeApprovalResult {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;
  const reason = input.reason.trim();
  if (reason.length < 3) throw badRequestError("error.reason.required");
  return runIdempotent(
    context,
    tenantId,
    "operations.approvals.revoke",
    input.idempotencyKey,
    () => {
      const approval = context.repos.approvals.findById(tenantId, input.approvalId);
      if (!approval) {
        throw notFoundError("error.approval.notFound", {}, { approvalId: input.approvalId });
      }
      const revoked = context.db.transaction(() => {
        const result = context.repos.approvals.revokeWithinTransaction(
          tenantId,
          approval.id,
          input.principal.userId,
          reason,
        );
        context.repos.audit.insert({
          tenantId,
          actorType: "user",
          actorId: input.principal.userId,
          eventType: AUDIT_EVENT_TYPES.APPROVAL_REVOKED,
          caseId: approval.caseId,
          correlationId: input.correlationId,
          beforeRef: `approval:${approval.id}:${approval.status}`,
          afterRef: `approval:${approval.id}:revoked`,
          payload: { approvalId: approval.id, caseId: approval.caseId, reason },
        });
        return result;
      });
      return { approval: revoked };
    },
  );
}
