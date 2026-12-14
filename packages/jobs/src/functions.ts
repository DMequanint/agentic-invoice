import { getServiceContext, processDocument } from "@invoice/services";
import { documentUploaded, inngest } from "./client";

export const processUploadedDocument = inngest.createFunction(
  { id: "process-uploaded-document", retries: 3, triggers: [documentUploaded] },
  async ({ event, step }) =>
    step.run("process-document", async () => {
      const result = await processDocument(
        getServiceContext(),
        event.data.tenantId,
        event.data.documentId,
      );
      if (result.error && result.status !== "dead_letter") throw new Error(result.error);
      return result;
    }),
);

export const inngestFunctions = [processUploadedDocument];
