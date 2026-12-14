import {
  AUDIT_EVENT_TYPES,
  defaultTenantConfig,
  newUUID,
  translateError,
  type ExceptionCase,
  type UUID,
} from "@invoice/domain";
import { sha256, withSpan, type Job } from "@invoice/infra";
import type { ServiceContext } from "./context";

export interface ProcessResult {
  processed: boolean;
  status: "idle" | "completed" | "failed" | "pending" | "dead_letter";
  jobId: UUID | null;
  documentId: UUID | null;
  caseId: UUID | null;
  error: string | null;
}

const idle = (): ProcessResult => ({
  processed: false,
  status: "idle",
  jobId: null,
  documentId: null,
  caseId: null,
  error: null,
});

export async function processNextJob(
  context: ServiceContext,
  maxAttempts = 3,
): Promise<ProcessResult> {
  const job = context.repos.jobs.claimNext();
  if (!job) return idle();
  return runJob(context, job, maxAttempts);
}

export async function processDocument(
  context: ServiceContext,
  tenantId: UUID,
  documentId: UUID,
  maxAttempts = 3,
): Promise<ProcessResult> {
  const job = context.repos.jobs.findByDocumentId(tenantId, documentId);
  if (!job || job.status !== "pending") return idle();
  const claimed = context.repos.jobs.claimNextById(job.id);
  if (!claimed) return idle();
  return runJob(context, claimed, maxAttempts);
}

export async function processJobById(
  context: ServiceContext,
  tenantId: UUID,
  jobId: UUID,
  maxAttempts = 3,
): Promise<ProcessResult> {
  const job = context.repos.jobs.findById(tenantId, jobId);
  if (!job || job.status !== "pending") return idle();
  const claimed = context.repos.jobs.claimNextById(jobId);
  if (!claimed) return idle();
  return runJob(context, claimed, maxAttempts);
}

async function runJob(
  context: ServiceContext,
  job: Job,
  maxAttempts: number,
): Promise<ProcessResult> {
  return withSpan(
    "invoice.process_job",
    { "job.id": job.id, "tenant.id": job.tenantId, "document.id": job.documentId },
    async (span) => {
      const result = await runJobInner(context, job, maxAttempts);
      span.setAttribute("job.status", result.status);
      span.setAttribute("job.processed", result.processed);
      if (result.error) span.setAttribute("job.error", result.error.slice(0, 200));
      return result;
    },
  );
}

async function runJobInner(
  context: ServiceContext,
  job: Job,
  maxAttempts: number,
): Promise<ProcessResult> {
  const { repos } = context;
  const tenantId = job.tenantId;
  const documentId = job.documentId;

  try {
    const document = repos.documents.findById(tenantId, documentId);
    if (!document) throw new Error(translateError("error.document.notFound"));

    repos.documents.updateStatus(tenantId, documentId, "parsing");
    repos.audit.insert({
      tenantId,
      actorType: "service",
      actorId: "processing-worker",
      eventType: AUDIT_EVENT_TYPES.DOCUMENT_PROCESSING_STARTED,
      caseId: null,
      correlationId: job.correlationId,
      payload: { documentId, jobId: job.id },
    });

    const data = await context.store.get(tenantId, document.originalObjectId);
    if (!data) throw new Error(translateError("error.processing.originalNotFound"));
    if (sha256(data) !== document.contentHash) {
      throw new Error(translateError("error.processing.integrityFailed"));
    }

    const config = defaultTenantConfig(tenantId);
    const result = context.pipeline.run({
      tenantId,
      documentId,
      filename: document.originalFilename,
      mimeType: document.mimeType,
      data,
      config,
      existingInvoices: repos.invoices
        .list(tenantId)
        .filter((item) => item.documentId !== documentId),
      purchaseOrders: repos.purchaseOrders.list(tenantId),
    });

    repos.documents.updateStatus(
      tenantId,
      documentId,
      "validating",
      result.format,
      result.parserVersion,
    );

    const blocking = result.findings.filter((finding) => finding.severity !== "info");
    const hasErrors = result.findings.some((finding) => finding.severity === "error");
    let caseId: UUID | null = null;

    context.db.transaction(() => {
      repos.invoices.insert(tenantId, result.record);
      repos.findings.insertMany(result.findings);

      repos.audit.insert({
        tenantId,
        actorType: "service",
        actorId: "processing-worker",
        eventType: AUDIT_EVENT_TYPES.INVOICE_EXTRACTED,
        correlationId: job.correlationId,
        payload: {
          documentId,
          invoiceId: result.record.id,
          schemaVersion: result.record.schemaVersion,
          parserVersion: result.parserVersion,
        },
      });
      repos.audit.insert({
        tenantId,
        actorType: "service",
        actorId: "processing-worker",
        eventType: AUDIT_EVENT_TYPES.FINDINGS_RECORDED,
        correlationId: job.correlationId,
        payload: {
          invoiceId: result.record.id,
          findingCount: result.findings.length,
          blockingCount: blocking.length,
        },
      });

      if (blocking.length > 0) {
        const timestamp = new Date().toISOString();
        const exceptionCase: ExceptionCase = {
          id: newUUID(),
          tenantId,
          subsidiaryId: document.subsidiaryId,
          invoiceId: result.record.id,
          status: "new",
          assigneeId: null,
          priority: hasErrors ? "high" : "normal",
          createdAt: timestamp,
          updatedAt: timestamp,
          version: 1,
          resolutionCode: null,
          resolutionReason: null,
        };
        repos.cases.insert(exceptionCase);
        caseId = exceptionCase.id;
        repos.audit.insert({
          tenantId,
          actorType: "service",
          actorId: "processing-worker",
          eventType: AUDIT_EVENT_TYPES.CASE_CREATED,
          caseId: exceptionCase.id,
          correlationId: job.correlationId,
          payload: { invoiceId: result.record.id, findingCount: blocking.length },
        });
      }

      repos.audit.insert({
        tenantId,
        actorType: "service",
        actorId: "processing-worker",
        eventType: AUDIT_EVENT_TYPES.DOCUMENT_READY,
        caseId,
        correlationId: job.correlationId,
        payload: {
          documentId,
          invoiceId: result.record.id,
          caseId,
          findingCount: result.findings.length,
          blockingCount: blocking.length,
        },
      });
    });

    repos.documents.updateStatus(
      tenantId,
      documentId,
      "ready",
      result.format,
      result.parserVersion,
    );
    repos.jobs.complete(job.id);

    return {
      processed: true,
      status: "completed",
      jobId: job.id,
      documentId,
      caseId,
      error: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = repos.jobs.fail(job.id, message, maxAttempts);
    repos.documents.updateStatus(tenantId, documentId, "failed");
    repos.audit.insert({
      tenantId,
      actorType: "service",
      actorId: "processing-worker",
      eventType: AUDIT_EVENT_TYPES.DOCUMENT_PROCESSING_FAILED,
      correlationId: job.correlationId,
      payload: { documentId, jobId: job.id, error: message.slice(0, 500) },
    });
    return {
      processed: true,
      status,
      jobId: job.id,
      documentId,
      caseId: null,
      error: message,
    };
  }
}
