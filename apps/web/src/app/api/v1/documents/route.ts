import { ErrorCode, appError, badRequestError, defaultTenantConfig } from "@invoice/domain";
import { sendDocumentUploaded } from "@invoice/jobs";
import { idempotencyKey, route } from "@/lib/api";
import { submitDocument } from "@invoice/services";

const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export const POST = route(async (context, request) => {
  const maxFileBytes = defaultTenantConfig(context.principal.tenantId).maxFileBytes;
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxFileBytes + MULTIPART_OVERHEAD_BYTES) {
    throw appError(
      ErrorCode.FILE_TOO_LARGE,
      413,
      "error.document.tooLarge",
      { maxBytes: maxFileBytes },
      {},
      context.locale,
    );
  }
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    throw badRequestError("error.document.noFile", {}, {}, context.locale);
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const result = await submitDocument(context.services, {
    principal: context.principal,
    filename: file.name,
    mimeType: file.type || "application/octet-stream",
    data: buffer,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
  await sendDocumentUploaded({
    documentId: result.document.id,
    jobId: result.jobId,
    tenantId: context.principal.tenantId,
    correlationId: context.correlationId,
    locale: context.locale,
  });
  return result;
}, 201);
