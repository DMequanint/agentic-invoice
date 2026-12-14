import { newUUID } from "@invoice/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import { documentUploaded, sendDocumentUploaded } from "./client";

describe("inngest integration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses a versioned upload event", () => {
    expect(documentUploaded.name).toBe("invoice/document.uploaded");
    expect(documentUploaded.version).toBe("v1");
  });

  it("does not send events when cloud processing is disabled", async () => {
    vi.stubEnv("INNGEST_ENABLED", "false");
    await expect(
      sendDocumentUploaded({
        documentId: newUUID(),
        jobId: newUUID(),
        tenantId: newUUID(),
        correlationId: "corr-test",
        locale: "de",
      }),
    ).resolves.toBeUndefined();
  });
});
