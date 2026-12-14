import { AUDIT_EVENT_TYPES, type UUID } from "@invoice/domain";
import { logger } from "@invoice/infra";
import type { ServiceContext } from "./context";

export interface RetentionPolicy {
  idempotencyDays: number;
  rejectedEmailIntakeDays: number;
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  idempotencyDays: 30,
  rejectedEmailIntakeDays: 90,
};

function days(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export function retentionPolicyFromEnv(
  env: Record<string, string | undefined> = process.env,
): RetentionPolicy {
  return {
    idempotencyDays: days(env.RETENTION_IDEMPOTENCY_DAYS, DEFAULT_RETENTION_POLICY.idempotencyDays),
    rejectedEmailIntakeDays: days(
      env.RETENTION_REJECTED_EMAIL_DAYS,
      DEFAULT_RETENTION_POLICY.rejectedEmailIntakeDays,
    ),
  };
}

export interface RetentionSweepResult {
  dryRun: boolean;
  generatedAt: string;
  policy: RetentionPolicy;
  cutoffs: { idempotency: string | null; rejectedEmailIntake: string | null };
  idempotency: { candidates: number; deleted: number };
  rejectedEmailIntakes: { candidates: number; deleted: number };
}

function cutoff(daysToKeep: number): string | null {
  if (daysToKeep <= 0) return null;
  return new Date(Date.now() - daysToKeep * 86_400_000).toISOString();
}

export function runRetentionSweep(
  context: ServiceContext,
  policy: RetentionPolicy = DEFAULT_RETENTION_POLICY,
  options: { dryRun?: boolean; correlationId?: string } = {},
): RetentionSweepResult {
  const dryRun = options.dryRun ?? false;
  const idempotencyCutoff = cutoff(policy.idempotencyDays);
  const emailCutoff = cutoff(policy.rejectedEmailIntakeDays);

  const idempotencyCandidates =
    idempotencyCutoff === null ? 0 : context.repos.idempotency.countOlderThan(idempotencyCutoff);
  const emailCandidates =
    emailCutoff === null ? 0 : context.repos.emailIntakes.countRejectedOlderThan(emailCutoff);

  const deletedTenants = new Set<UUID>();
  let idempotencyDeleted = 0;
  let emailDeleted = 0;

  if (!dryRun) {
    context.db.transaction(() => {
      if (idempotencyCutoff !== null) {
        const tenants = context.repos.idempotency.deleteOlderThan(idempotencyCutoff);
        idempotencyDeleted = tenants.length;
        for (const tenant of tenants) deletedTenants.add(tenant);
      }
      if (emailCutoff !== null) {
        const tenants = context.repos.emailIntakes.deleteRejectedOlderThan(emailCutoff);
        emailDeleted = tenants.length;
        for (const tenant of tenants) deletedTenants.add(tenant);
      }
      for (const tenantId of deletedTenants) {
        context.repos.audit.insert({
          tenantId,
          actorType: "service",
          actorId: "retention-sweep",
          eventType: AUDIT_EVENT_TYPES.RETENTION_SWEPT,
          caseId: null,
          correlationId: options.correlationId ?? "retention-sweep",
          payload: {
            idempotencyDeleted,
            rejectedEmailIntakesDeleted: emailDeleted,
            idempotencyDays: policy.idempotencyDays,
            rejectedEmailIntakeDays: policy.rejectedEmailIntakeDays,
          },
        });
      }
    });
  }

  const result: RetentionSweepResult = {
    dryRun,
    generatedAt: new Date().toISOString(),
    policy,
    cutoffs: { idempotency: idempotencyCutoff, rejectedEmailIntake: emailCutoff },
    idempotency: { candidates: idempotencyCandidates, deleted: idempotencyDeleted },
    rejectedEmailIntakes: { candidates: emailCandidates, deleted: emailDeleted },
  };
  logger.info("retention.swept", { ...result, correlationId: options.correlationId });
  return result;
}
