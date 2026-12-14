import { badRequestError } from "@invoice/domain";
import { sendDocumentUploaded } from "@invoice/jobs";
import { idempotencyKey, route } from "@/lib/api";
import { submitDocument } from "@invoice/services";

export const POST = route(async (context, request) => {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    throw badRequestError("error.document.noFile", {}, {}, context.locale);
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const result = submitDocument(context.services, {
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
