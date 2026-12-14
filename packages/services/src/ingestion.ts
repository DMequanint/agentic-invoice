import {
  AUDIT_EVENT_TYPES,
  ErrorCode,
  appError,
  badRequestError,
  defaultTenantConfig,
  newUUID,
  type ActorType,
  type InvoiceDocument,
  type Principal,
  type SourceType,
  type UUID,
} from "@invoice/domain";
import type { ServiceContext } from "./context";
import { resolveSubsidiary } from "./subsidiaries";

export interface SubmitDocumentInput {
  principal: Principal;
  filename: string;
  mimeType: string;
  data: Buffer;
  correlationId: string;
  idempotencyKey: string;
  sourceType?: SourceType;
  uploaderId?: UUID;
  actorType?: ActorType;
}

export interface SubmitDocumentResult {
  document: InvoiceDocument;
  jobId: UUID;
  replayed: boolean;
}

function assertSafeInput(data: Buffer, filename: string, mimeType: string, maxBytes: number): void {
  if (data.length === 0) {
    throw badRequestError("error.document.empty");
  }
  if (data.length > maxBytes) {
    throw appError(ErrorCode.FILE_TOO_LARGE, 413, "error.document.tooLarge", {
      maxBytes,
    });
  }
  const name = filename.toLowerCase();
  const isXml = name.endsWith(".xml") || mimeType.includes("xml");
  const isPdf = name.endsWith(".pdf") || mimeType === "application/pdf";
  if (!isXml && !isPdf) {
    throw appError(ErrorCode.UNSUPPORTED_MEDIA_TYPE, 415, "error.document.unsupportedMediaType");
  }
  if (isPdf) {
    if (data.subarray(0, 5).toString("latin1") !== "%PDF-") {
      throw badRequestError("error.document.invalidPdf");
    }
    return;
  }
  const text = data.toString("utf8");
  if (text.includes("\0")) {
    throw badRequestError("error.document.invalidCharacters");
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    throw badRequestError("error.document.dangerousEntities");
  }
}

export async function submitDocument(
  context: ServiceContext,
  input: SubmitDocumentInput,
): Promise<SubmitDocumentResult> {
  const tenantId = input.principal.tenantId;
  const cached = context.repos.idempotency.get(tenantId, "documents", input.idempotencyKey);
  if (cached) {
    return { ...(cached as SubmitDocumentResult), replayed: true };
  }

  assertSafeInput(
    input.data,
    input.filename,
    input.mimeType,
    defaultTenantConfig(tenantId).maxFileBytes,
  );

  const subsidiary = resolveSubsidiary(context, input.principal, null);
  const stored = await context.store.put({
    tenantId,
    data: input.data,
    filename: input.filename,
  });
  const documentId = newUUID();
  const receivedAt = new Date().toISOString();
  const uploaderId = input.uploaderId ?? input.principal.userId;
  const document: InvoiceDocument = {
    id: documentId,
    tenantId,
    subsidiaryId: subsidiary.id,
    originalObjectId: stored.objectId,
    contentHash: stored.sha256,
    sourceType: input.sourceType ?? "upload",
    receivedAt,
    detectedFormat: null,
    parserVersion: null,
    processingStatus: "received",
    originalFilename: input.filename,
    mimeType: input.mimeType,
    sizeBytes: input.data.length,
    uploaderId,
  };
  const jobId = newUUID();

  return context.db.transaction(() => {
    const existing = context.repos.idempotency.get(tenantId, "documents", input.idempotencyKey);
    if (existing) {
      return { ...(existing as SubmitDocumentResult), replayed: true };
    }

    context.repos.documents.insert(document);
    context.repos.jobs.enqueue({
      id: jobId,
      tenantId,
      documentId,
      correlationId: input.correlationId,
      idempotencyKey: input.idempotencyKey,
    });
    context.repos.audit.insert({
      tenantId,
      actorType: input.actorType ?? "user",
      actorId: uploaderId,
      eventType: AUDIT_EVENT_TYPES.DOCUMENT_RECEIVED,
      timestamp: receivedAt,
      correlationId: input.correlationId,
      payload: {
        documentId,
        filename: input.filename,
        sizeBytes: input.data.length,
        contentHash: stored.sha256,
        sourceType: document.sourceType,
      },
    });

    const result: SubmitDocumentResult = { document, jobId, replayed: false };
    context.repos.idempotency.put(tenantId, "documents", input.idempotencyKey, result);
    return result;
  });
}

export function getDocument(context: ServiceContext, tenantId: UUID, documentId: UUID) {
  return context.repos.documents.findById(tenantId, documentId);
}
