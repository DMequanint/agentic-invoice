import { afterEach, describe, expect, it, vi } from "vitest";
import { newUUID } from "@invoice/domain";
import { BoundedAssistant } from "./assistant";
import {
  DeterministicStubProvider,
  HttpModelProvider,
  createModelProviderFromEnv,
} from "./provider";
import type { AssistantInput } from "./schemas";

const input: AssistantInput = {
  caseId: newUUID(),
  supplierName: "Muster GmbH",
  invoiceNumber: "INV-1",
  currency: "EUR",
  grossTotal: "119.00",
  issueDate: "2026-01-01",
  locale: "de",
  findings: [],
};

const output = {
  summary: "Zusammenfassung",
  suggestedAction: "manual_review",
  rationaleRefs: [],
  confidence: "low",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function providerWith(fetchMock: ReturnType<typeof vi.fn>) {
  return new HttpModelProvider({
    baseUrl: "https://llm.example.com/v1/",
    model: "test-model",
    apiKey: "key-1",
    fetchImpl: fetchMock as unknown as typeof fetch,
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("HttpModelProvider", () => {
  it("sends a bounded JSON-mode request and parses the content", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ choices: [{ message: { content: JSON.stringify(output) } }] }),
      );
    await expect(providerWith(fetchMock).generate(input)).resolves.toEqual(output);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://llm.example.com/v1/chat/completions");
    const body = JSON.parse(init.body as string) as {
      model: string;
      response_format: unknown;
      messages: Array<{ content: string }>;
    };
    expect(body.model).toBe("test-model");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages[1]!.content).toContain("<case_data>");
    expect(init.headers).toMatchObject({ authorization: "Bearer key-1" });
  });

  it("fails on non-OK responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: "boom" }, 503));
    await expect(providerWith(fetchMock).generate(input)).rejects.toThrow(/503/);
  });

  it("fails when the model returns no content", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ choices: [] }));
    await expect(providerWith(fetchMock).generate(input)).rejects.toThrow(/no content/);
  });

  it("is reported as unavailable by the bounded assistant when the model fails", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("timeout"));
    const assistant = new BoundedAssistant(providerWith(fetchMock));
    const result = await assistant.summarize(input);
    expect(result.status).toBe("unavailable");
    expect(result.reason).toBe("model_unavailable");
  });
});

describe("createModelProviderFromEnv", () => {
  it("uses the deterministic stub without a model endpoint", () => {
    expect(createModelProviderFromEnv({})).toBeInstanceOf(DeterministicStubProvider);
  });

  it("uses the HTTP provider when an endpoint is configured", () => {
    const provider = createModelProviderFromEnv({
      AI_BASE_URL: "https://llm.example.com/v1",
      AI_MODEL: "test-model",
    });
    expect(provider).toBeInstanceOf(HttpModelProvider);
    expect(provider.model).toBe("test-model");
  });
});
