import { describe, expect, it } from "vitest";
import { asUUID } from "@invoice/domain";
import { HttpSupplierDirectoryAdapter } from "./supplier-directory";

const tenantId = asUUID("10000000-0000-4000-8000-000000000001");
const supplierId = asUUID("40000000-0000-4000-8000-000000000001");

const wireSupplier = {
  id: supplierId,
  tenantId,
  name: "Musterliefer GmbH",
  contactEmail: "einkauf@muster.example",
  contactPhone: null,
  addressLine: null,
  bankAccountIban: "DE89370400440532013000",
  bankAccountBic: "COBADEFFXXX",
  version: 3,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("http supplier directory adapter", () => {
  it("reads and validates a supplier from the remote directory", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const adapter = new HttpSupplierDirectoryAdapter({
      baseUrl: "https://erp.example/api/",
      token: "secret-token",
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), init });
        return jsonResponse(wireSupplier);
      }) as typeof fetch,
    });

    const supplier = await adapter.read(tenantId, supplierId);
    expect(supplier?.version).toBe(3);
    expect(supplier?.bankAccountIban).toBe("DE89370400440532013000");
    expect(calls[0]!.url).toBe(`https://erp.example/api/suppliers/${supplierId}`);
    const headers = calls[0]!.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer secret-token");
    expect(headers["x-tenant-id"]).toBe(tenantId);
  });

  it("returns null when the remote supplier does not exist", async () => {
    const adapter = new HttpSupplierDirectoryAdapter({
      baseUrl: "https://erp.example",
      token: "t",
      fetchImpl: (async () => new Response("not found", { status: 404 })) as typeof fetch,
    });
    expect(await adapter.read(tenantId, supplierId)).toBeNull();
  });

  it("fails closed on an invalid remote response", async () => {
    const adapter = new HttpSupplierDirectoryAdapter({
      baseUrl: "https://erp.example",
      token: "t",
      fetchImpl: (async () => jsonResponse({ id: "not-a-uuid" })) as typeof fetch,
    });
    await expect(adapter.read(tenantId, supplierId)).rejects.toThrow(
      expect.objectContaining({ code: "BAD_REQUEST" }),
    );
  });

  it("writes with an idempotency key and returns the external reference", async () => {
    let captured: { url: string; init?: RequestInit } | null = null;
    const adapter = new HttpSupplierDirectoryAdapter({
      baseUrl: "https://erp.example",
      token: "t",
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        captured = { url: String(url), init };
        return jsonResponse({
          supplier: { ...wireSupplier, version: 4 },
          externalRef: "erp:supplier:42:v4",
        });
      }) as typeof fetch,
    });

    const result = await adapter.write({
      tenantId,
      supplierId,
      expectedVersion: 3,
      patch: { bankAccountIban: "DE12345678901234567890" },
      changeSetHash: "a".repeat(64),
      correlationId: "corr-1",
      idempotencyKey: "apply-key-1",
    });

    expect(result.externalRef).toBe("erp:supplier:42:v4");
    expect(result.supplier.version).toBe(4);
    expect(captured!.url).toBe(`https://erp.example/suppliers/${supplierId}/changes`);
    const headers = captured!.init?.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("apply-key-1");
    const body = JSON.parse(String(captured!.init?.body)) as Record<string, unknown>;
    expect(body.expectedVersion).toBe(3);
    expect(body.changeSetHash).toBe("a".repeat(64));
  });
});
