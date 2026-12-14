import type { Locale, UUID } from "@invoice/domain";
import { eventType, Inngest, staticSchema } from "inngest";

export interface DocumentUploadedData extends Record<string, unknown> {
  documentId: UUID;
  jobId: UUID;
  tenantId: UUID;
  correlationId: string;
  locale: Locale;
}

export const documentUploaded = eventType("invoice/document.uploaded", {
  schema: staticSchema<DocumentUploadedData>(),
  version: "v1",
});

export const inngest = new Inngest({ id: "agentic-invoice" });

export async function sendDocumentUploaded(data: DocumentUploadedData): Promise<void> {
  if (process.env.INNGEST_ENABLED !== "true") return;
  await inngest.send(documentUploaded.create(data, { id: data.jobId }));
}
