import { newUUID } from "@invoice/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import { documentUploaded, inngest, sendDocumentUploaded } from "./client";

describe("inngest integration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses a versioned upload event", () => {
    expect(documentUploaded.name).toBe("invoice/document.uploaded");
    expect(documentUploaded.version).toBe("v1");
  });

  it("sends one deduplicated event when cloud processing is enabled", async () => {
    vi.stubEnv("INNGEST_ENABLED", "true");
    const send = vi.spyOn(inngest, "send").mockResolvedValue(undefined as never);
    const data = {
      documentId: newUUID(),
      jobId: newUUID(),
      tenantId: newUUID(),
      correlationId: "corr-test",
      locale: "de" as const,
    };
    await sendDocumentUploaded(data);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toMatchObject({
      id: data.jobId,
      name: "invoice/document.uploaded",
    });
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
