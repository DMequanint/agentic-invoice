import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newUUID, asUUID } from "@invoice/domain";
import { Database } from "./database";
import {
  currentKeyId,
  decryptField,
  encryptField,
  isEncryptedWithCurrentKey,
  isFieldEncryptionEnabled,
} from "./field-encryption";
import { encryptPlaintextSupplierFields, rotateSupplierFieldKeys } from "./field-migration";
import { SupplierRepository, TrustedContactRepository } from "./repositories";

const key = Buffer.alloc(32, 7).toString("base64");
const otherKey = Buffer.alloc(32, 9).toString("base64");
const tenantId = asUUID("10000000-0000-4000-8000-000000000001");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("field encryption", () => {
  it("is disabled without a key and passes values through", () => {
    expect(isFieldEncryptionEnabled()).toBe(false);
    expect(encryptField("DE89370400440532013000")).toBe("DE89370400440532013000");
    expect(decryptField("plain-legacy-value")).toBe("plain-legacy-value");
    expect(decryptField(null)).toBeNull();
  });

  it("round-trips values with a key", () => {
    vi.stubEnv("FIELD_ENCRYPTION_KEY", key);
    const encrypted = encryptField("DE89370400440532013000");
    expect(encrypted).toMatch(/^enc:v2:/);
    expect(encrypted).not.toContain("DE89370400440532013000");
    expect(decryptField(encrypted)).toBe("DE89370400440532013000");
  });

  it("produces different ciphertexts for the same value", () => {
    vi.stubEnv("FIELD_ENCRYPTION_KEY", key);
    expect(encryptField("value")).not.toBe(encryptField("value"));
  });

  it("rejects a wrong key or tampered ciphertext", () => {
    vi.stubEnv("FIELD_ENCRYPTION_KEY", key);
    const encrypted = encryptField("sensitive") as string;
    vi.stubEnv("FIELD_ENCRYPTION_KEY", otherKey);
    expect(() => decryptField(encrypted)).toThrow();
    vi.stubEnv("FIELD_ENCRYPTION_KEY", key);
    expect(() => decryptField(`${encrypted.slice(0, -4)}AAAA`)).toThrow();
  });

  it("decrypts with a previous key after rotation", () => {
    vi.stubEnv("FIELD_ENCRYPTION_KEY", key);
    const encrypted = encryptField("value") as string;
    vi.stubEnv("FIELD_ENCRYPTION_KEYS", `${otherKey},${key}`);
    expect(decryptField(encrypted)).toBe("value");
    vi.stubEnv("FIELD_ENCRYPTION_KEYS", otherKey);
    expect(() => decryptField(encrypted)).toThrow(/No configured key/);
  });

  it("rejects an invalid key length", () => {
    vi.stubEnv("FIELD_ENCRYPTION_KEY", Buffer.alloc(16, 1).toString("base64"));
    expect(() => encryptField("value")).toThrow(/32/);
  });
});

describe("supplier data at rest", () => {
  let root: string;
  let database: Database;

  beforeEach(() => {
    vi.stubEnv("FIELD_ENCRYPTION_KEY", key);
    root = mkdtempSync(join(tmpdir(), "agentic-invoice-fields-"));
    database = new Database(join(root, "test.db"), { synchronous: "OFF" });
  });

  afterEach(() => {
    database.close();
    rmSync(root, { recursive: true, force: true });
  });

  function insertSupplier(iban: string | null, bic: string | null) {
    const id = newUUID();
    new SupplierRepository(database).insert({
      id,
      tenantId,
      subsidiaryId: null,
      name: "Musterliefer GmbH",
      contactEmail: null,
      contactPhone: null,
      addressLine: null,
      bankAccountIban: iban,
      bankAccountBic: bic,
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return id;
  }

  it("encrypts supplier bank details at rest and decrypts on read", () => {
    const id = insertSupplier("DE89370400440532013000", "COBADEFFXXX");
    const raw = database
      .prepare("SELECT bank_account_iban, bank_account_bic FROM suppliers WHERE id = ?")
      .get(id) as { bank_account_iban: string; bank_account_bic: string };
    expect(raw.bank_account_iban).toMatch(/^enc:v2:/);
    expect(raw.bank_account_iban).not.toContain("DE89370400440532013000");
    const supplier = new SupplierRepository(database).findById(tenantId, id);
    expect(supplier?.bankAccountIban).toBe("DE89370400440532013000");
    expect(supplier?.bankAccountBic).toBe("COBADEFFXXX");
  });

  it("encrypts trusted contact values at rest", () => {
    const contactId = newUUID();
    const supplierId = insertSupplier(null, null);
    new TrustedContactRepository(database).insert({
      id: contactId,
      tenantId,
      supplierId,
      name: "Buchhaltung",
      channel: "phone",
      value: "+49 30 1234567",
      active: true,
      establishedAt: new Date().toISOString(),
      establishedBy: asUUID("20000000-0000-4000-8000-000000000001"),
    });
    const raw = database
      .prepare("SELECT value FROM supplier_trusted_contacts WHERE id = ?")
      .get(contactId) as { value: string };
    expect(raw.value).toMatch(/^enc:v2:/);
    expect(new TrustedContactRepository(database).findById(tenantId, contactId)?.value).toBe(
      "+49 30 1234567",
    );
  });

  it("rotates encrypted values to the current key", () => {
    const id = insertSupplier("DE89370400440532013000", null);
    vi.stubEnv("FIELD_ENCRYPTION_KEYS", `${otherKey},${key}`);

    expect(rotateSupplierFieldKeys(database, { dryRun: true })).toMatchObject({
      dryRun: true,
      suppliersUpdated: 1,
    });
    const untouched = database
      .prepare("SELECT bank_account_iban FROM suppliers WHERE id = ?")
      .get(id) as { bank_account_iban: string };
    expect(isEncryptedWithCurrentKey(untouched.bank_account_iban)).toBe(false);

    const rotated = rotateSupplierFieldKeys(database);
    expect(rotated).toMatchObject({ suppliersUpdated: 1, keyId: currentKeyId() });
    const raw = database
      .prepare("SELECT bank_account_iban FROM suppliers WHERE id = ?")
      .get(id) as { bank_account_iban: string };
    expect(isEncryptedWithCurrentKey(raw.bank_account_iban)).toBe(true);
    expect(new SupplierRepository(database).findById(tenantId, id)?.bankAccountIban).toBe(
      "DE89370400440532013000",
    );
    expect(rotateSupplierFieldKeys(database)).toMatchObject({ suppliersUpdated: 0 });
  });

  it("backfills legacy plaintext values once", () => {
    const id = insertSupplier(null, null);
    database
      .prepare("UPDATE suppliers SET bank_account_iban = ? WHERE id = ?")
      .run("DE89370400440532013000", id);

    expect(encryptPlaintextSupplierFields(database, { dryRun: true })).toMatchObject({
      dryRun: true,
      suppliersUpdated: 1,
    });
    const before = database
      .prepare("SELECT bank_account_iban FROM suppliers WHERE id = ?")
      .get(id) as { bank_account_iban: string };
    expect(before.bank_account_iban).toBe("DE89370400440532013000");

    expect(encryptPlaintextSupplierFields(database)).toMatchObject({
      dryRun: false,
      suppliersUpdated: 1,
    });
    expect(encryptPlaintextSupplierFields(database)).toMatchObject({ suppliersUpdated: 0 });
    expect(new SupplierRepository(database).findById(tenantId, id)?.bankAccountIban).toBe(
      "DE89370400440532013000",
    );
  });
});
