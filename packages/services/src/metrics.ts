import { AUDIT_EVENT_TYPES, type AuditEvent, type PilotMetrics, type UUID } from "@invoice/domain";
import { logger } from "@invoice/infra";
import type { ServiceContext } from "./context";

function minutesBetween(start: string, end: string): number | null {
  const duration = (Date.parse(end) - Date.parse(start)) / 60000;
  return Number.isFinite(duration) && duration >= 0 ? duration : null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.round(value * 100) / 100;
}

function countEvents(events: AuditEvent[], eventType: string): number {
  return events.filter((event) => event.eventType === eventType).length;
}

function payloadString(event: AuditEvent, key: string): string | null {
  const value = event.payload[key];
  return typeof value === "string" ? value : null;
}

export function getPilotMetrics(
  context: ServiceContext,
  tenantId: UUID,
  correlationId = "pilot-metrics",
): PilotMetrics {
  const events = context.repos.audit.findByTenant(tenantId, 2000);
  const receivedAtByDocument = new Map<string, string>();
  for (const event of events) {
    if (event.eventType !== AUDIT_EVENT_TYPES.DOCUMENT_RECEIVED) continue;
    const documentId = payloadString(event, "documentId");
    if (documentId) receivedAtByDocument.set(documentId, event.timestamp);
  }

  const processingDurations: number[] = [];
  for (const event of events) {
    if (event.eventType !== AUDIT_EVENT_TYPES.DOCUMENT_READY) continue;
    const documentId = payloadString(event, "documentId");
    const receivedAt = documentId ? receivedAtByDocument.get(documentId) : undefined;
    if (!receivedAt) continue;
    const duration = minutesBetween(receivedAt, event.timestamp);
    if (duration !== null) processingDurations.push(duration);
  }

  const startedAtByApproval = new Map<string, string>();
  for (const event of events) {
    if (event.eventType !== AUDIT_EVENT_TYPES.PROPOSAL_CREATED) continue;
    const approvalId = payloadString(event, "approvalId");
    if (approvalId) startedAtByApproval.set(approvalId, event.timestamp);
  }

  const approvalWaitDurations: number[] = [];
  for (const event of events) {
    if (event.eventType !== AUDIT_EVENT_TYPES.APPROVAL_DECIDED || !event.approvalRef) continue;
    const startedAt = startedAtByApproval.get(event.approvalRef);
    if (!startedAt) continue;
    const duration = minutesBetween(startedAt, event.timestamp);
    if (duration !== null) approvalWaitDurations.push(duration);
  }

  const caseCounts = context.repos.cases.countByStatus(tenantId);
  const jobs = context.repos.jobs.listOpenByTenant(tenantId);
  const resolved = caseCounts.byStatus.resolved ?? 0;
  const reopened = caseCounts.byStatus.reopened ?? 0;
  const reopenBase = resolved + reopened;

  const supplierChangeCounts = context.repos.supplierChangeCases.countByStatus(tenantId);
  const verificationCounts = context.repos.supplierVerifications.countByTenant(tenantId);
  const decidedSupplierApprovals =
    context.repos.supplierChangeApprovals.listDecidedByTenant(tenantId);
  const supplierApprovalDurations = decidedSupplierApprovals
    .filter((approval) => approval.decidedAt !== null)
    .map((approval) => minutesBetween(approval.createdAt, approval.decidedAt as string))
    .filter((value): value is number => value !== null);

  const metrics: PilotMetrics = {
    generatedAt: new Date().toISOString(),
    windowFrom: events.at(-1)?.timestamp ?? null,
    cases: caseCounts,
    processing: {
      documentsReceived: countEvents(events, AUDIT_EVENT_TYPES.DOCUMENT_RECEIVED),
      documentsReady: countEvents(events, AUDIT_EVENT_TYPES.DOCUMENT_READY),
      processingFailures: countEvents(events, AUDIT_EVENT_TYPES.DOCUMENT_PROCESSING_FAILED),
      queueDepth: jobs.filter((job) => job.status === "pending").length,
      deadLetter: jobs.filter((job) => job.status === "dead_letter").length,
      medianProcessingMinutes: median(processingDurations),
    },
    assistance: {
      summariesGenerated: countEvents(events, AUDIT_EVENT_TYPES.SUMMARY_GENERATED),
      summariesUnavailable: countEvents(events, AUDIT_EVENT_TYPES.SUMMARY_UNAVAILABLE),
      proposalsCreated: countEvents(events, AUDIT_EVENT_TYPES.PROPOSAL_CREATED),
      approvalsDecided: countEvents(events, AUDIT_EVENT_TYPES.APPROVAL_DECIDED),
      medianApprovalWaitMinutes: median(approvalWaitDurations),
    },
    trust: {
      clarificationDraftsPrepared: countEvents(
        events,
        AUDIT_EVENT_TYPES.CLARIFICATION_DRAFT_PREPARED,
      ),
      clarificationDraftsReleased: countEvents(
        events,
        AUDIT_EVENT_TYPES.CLARIFICATION_DRAFT_RELEASED,
      ),
      outboxEntriesRecorded: countEvents(events, AUDIT_EVENT_TYPES.ACTION_EXECUTION_RECORDED),
      findingsOverridden: countEvents(events, AUDIT_EVENT_TYPES.FINDING_OVERRIDDEN),
      casesReopened: reopened,
      reopenRatePercent: reopenBase === 0 ? null : Math.round((reopened / reopenBase) * 1000) / 10,
    },
    supplierChanges: {
      total: supplierChangeCounts.total,
      byStatus: supplierChangeCounts.byStatus,
      verificationsRecorded: verificationCounts.total,
      confirmedVerifications: verificationCounts.confirmed,
      approvalsDecided: decidedSupplierApprovals.length,
      applied: supplierChangeCounts.byStatus.applied ?? 0,
      uncertain: supplierChangeCounts.byStatus.uncertain ?? 0,
      rejected: supplierChangeCounts.byStatus.rejected ?? 0,
      medianApprovalMinutes: median(supplierApprovalDurations),
    },
  };

  logger.info("metrics.pilot", {
    correlationId,
    tenantId,
    casesTotal: metrics.cases.total,
    queueDepth: metrics.processing.queueDepth,
    processingFailures: metrics.processing.processingFailures,
    summariesUnavailable: metrics.assistance.summariesUnavailable,
    reopenRatePercent: metrics.trust.reopenRatePercent,
    supplierChangesTotal: metrics.supplierChanges.total,
    supplierChangesUncertain: metrics.supplierChanges.uncertain,
  });
  return metrics;
}
