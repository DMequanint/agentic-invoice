import type { Database } from "./database";
import { encryptField } from "./field-encryption";

const PREFIX = "enc:v1:";

export interface FieldEncryptionBackfillResult {
  dryRun: boolean;
  suppliersUpdated: number;
  trustedContactsUpdated: number;
}

function needsEncryption(value: string | null): value is string {
  return typeof value === "string" && !value.startsWith(PREFIX);
}

export function encryptPlaintextSupplierFields(
  database: Database,
  options: { dryRun?: boolean } = {},
): FieldEncryptionBackfillResult {
  const dryRun = options.dryRun ?? false;
  const suppliers = database
    .prepare("SELECT id, bank_account_iban, bank_account_bic FROM suppliers")
    .all() as Array<{
    id: string;
    bank_account_iban: string | null;
    bank_account_bic: string | null;
  }>;
  const contacts = database
    .prepare("SELECT id, value FROM supplier_trusted_contacts")
    .all() as Array<{ id: string; value: string }>;

  const result: FieldEncryptionBackfillResult = {
    dryRun,
    suppliersUpdated: 0,
    trustedContactsUpdated: 0,
  };

  database.transaction(() => {
    for (const supplier of suppliers) {
      if (
        !needsEncryption(supplier.bank_account_iban) &&
        !needsEncryption(supplier.bank_account_bic)
      ) {
        continue;
      }
      result.suppliersUpdated += 1;
      if (dryRun) continue;
      database
        .prepare("UPDATE suppliers SET bank_account_iban = ?, bank_account_bic = ? WHERE id = ?")
        .run(
          needsEncryption(supplier.bank_account_iban)
            ? encryptField(supplier.bank_account_iban)
            : supplier.bank_account_iban,
          needsEncryption(supplier.bank_account_bic)
            ? encryptField(supplier.bank_account_bic)
            : supplier.bank_account_bic,
          supplier.id,
        );
    }
    for (const contact of contacts) {
      if (!needsEncryption(contact.value)) continue;
      result.trustedContactsUpdated += 1;
      if (dryRun) continue;
      database
        .prepare("UPDATE supplier_trusted_contacts SET value = ? WHERE id = ?")
        .run(encryptField(contact.value), contact.id);
    }
  });

  return result;
}
