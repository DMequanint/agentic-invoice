import { z } from "zod";
import { asUUID, badRequestError, type SupplierRecord, type UUID } from "@invoice/domain";
import type { Database, Repositories } from "@invoice/infra";

export type SupplierDirectoryPatch = Partial<
  Pick<
    SupplierRecord,
    "name" | "contactEmail" | "contactPhone" | "addressLine" | "bankAccountIban" | "bankAccountBic"
  >
>;

export interface SupplierDirectoryWriteInput {
  tenantId: UUID;
  supplierId: UUID;
  expectedVersion: number;
  patch: SupplierDirectoryPatch;
  changeSetHash: string;
  correlationId: string;
  idempotencyKey: string;
}

export interface SupplierDirectoryWriteResult {
  supplier: SupplierRecord;
  externalRef: string;
}

export interface SupplierDirectoryAdapter {
  readonly name: string;
  read(tenantId: UUID, supplierId: UUID): Promise<SupplierRecord | null>;
  write(input: SupplierDirectoryWriteInput): Promise<SupplierDirectoryWriteResult>;
}

export class LocalSupplierDirectoryAdapter implements SupplierDirectoryAdapter {
  readonly name = "local-erp";

  constructor(
    private readonly db: Database,
    private readonly repos: Repositories,
  ) {}

  async read(tenantId: UUID, supplierId: UUID): Promise<SupplierRecord | null> {
    return this.repos.suppliers.findById(tenantId, supplierId);
  }

  async write(input: SupplierDirectoryWriteInput): Promise<SupplierDirectoryWriteResult> {
    return this.db.transaction(() => {
      const supplier = this.repos.suppliers.updateWithinTransaction(
        input.tenantId,
        input.supplierId,
        input.patch,
        input.expectedVersion,
      );
      return {
        supplier,
        externalRef: `${this.name}:supplier:${supplier.id}:v${supplier.version}`,
      };
    });
  }
}

const supplierWireSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  subsidiaryId: z.string().uuid().nullable().optional(),
  name: z.string(),
  contactEmail: z.string().nullable(),
  contactPhone: z.string().nullable(),
  addressLine: z.string().nullable(),
  bankAccountIban: z.string().nullable(),
  bankAccountBic: z.string().nullable(),
  version: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const writeResponseSchema = z.object({
  supplier: supplierWireSchema,
  externalRef: z.string().min(1),
});

function toSupplierRecord(
  wire: z.infer<typeof supplierWireSchema>,
  tenantId: UUID,
  supplierId: UUID,
): SupplierRecord {
  if (wire.id !== supplierId || wire.tenantId !== tenantId) {
    throw badRequestError("error.supplierChange.connectorFailed", {
      reason: "identity_mismatch",
    });
  }
  return {
    id: asUUID(wire.id),
    tenantId: asUUID(wire.tenantId),
    subsidiaryId: wire.subsidiaryId ? asUUID(wire.subsidiaryId) : null,
    name: wire.name,
    contactEmail: wire.contactEmail,
    contactPhone: wire.contactPhone,
    addressLine: wire.addressLine,
    bankAccountIban: wire.bankAccountIban,
    bankAccountBic: wire.bankAccountBic,
    version: wire.version,
    createdAt: wire.createdAt,
    updatedAt: wire.updatedAt,
  };
}

export interface HttpSupplierDirectoryConfig {
  baseUrl: string;
  token: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class HttpSupplierDirectoryAdapter implements SupplierDirectoryAdapter {
  readonly name = "erp-http";
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: HttpSupplierDirectoryConfig) {
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  private headers(tenantId: UUID): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.token}`,
      "x-tenant-id": tenantId,
      Accept: "application/json",
    };
  }

  private signal(): AbortSignal {
    return AbortSignal.timeout(this.config.timeoutMs ?? 10_000);
  }

  async read(tenantId: UUID, supplierId: UUID): Promise<SupplierRecord | null> {
    const base = this.config.baseUrl.replace(/\/$/, "");
    const response = await this.fetchImpl(`${base}/suppliers/${supplierId}`, {
      headers: this.headers(tenantId),
      signal: this.signal(),
    });
    if (response.status === 404) return null;
    if (!response.ok) {
      throw badRequestError("error.supplierChange.connectorFailed", {
        status: response.status,
      });
    }
    const parsed = supplierWireSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw badRequestError("error.supplierChange.connectorFailed", {
        reason: "invalid_response",
      });
    }
    return toSupplierRecord(parsed.data, tenantId, supplierId);
  }

  async write(input: SupplierDirectoryWriteInput): Promise<SupplierDirectoryWriteResult> {
    const base = this.config.baseUrl.replace(/\/$/, "");
    const response = await this.fetchImpl(`${base}/suppliers/${input.supplierId}/changes`, {
      method: "POST",
      headers: {
        ...this.headers(input.tenantId),
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify({
        expectedVersion: input.expectedVersion,
        changeSetHash: input.changeSetHash,
        correlationId: input.correlationId,
        patch: input.patch,
      }),
      signal: this.signal(),
    });
    if (!response.ok) {
      throw badRequestError("error.supplierChange.connectorFailed", {
        status: response.status,
      });
    }
    const parsed = writeResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw badRequestError("error.supplierChange.connectorFailed", {
        reason: "invalid_response",
      });
    }
    return {
      supplier: toSupplierRecord(parsed.data.supplier, input.tenantId, input.supplierId),
      externalRef: parsed.data.externalRef,
    };
  }
}

export function createSupplierDirectoryAdapter(
  db: Database,
  repos: Repositories,
): SupplierDirectoryAdapter {
  const baseUrl = process.env.SUPPLIER_DIRECTORY_URL;
  if (baseUrl) {
    return new HttpSupplierDirectoryAdapter({
      baseUrl,
      token: process.env.SUPPLIER_DIRECTORY_TOKEN ?? "",
      timeoutMs: Number(process.env.SUPPLIER_DIRECTORY_TIMEOUT_MS ?? 10_000),
    });
  }
  return new LocalSupplierDirectoryAdapter(db, repos);
}
