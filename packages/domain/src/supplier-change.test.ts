import { describe, expect, it } from "vitest";
import {
  canonicalChangeSet,
  deriveSupplierChangeRiskFlags,
  maskSupplierFieldValue,
  normalizeSupplierFieldValue,
  redactVerificationNotes,
} from "./supplier-change";

describe("supplier change", () => {
  it("normalizes values per field", () => {
    expect(normalizeSupplierFieldValue("bankAccountIban", " de89 3704 0044 ")).toBe("DE8937040044");
    expect(normalizeSupplierFieldValue("contactEmail", " A@Example.COM ")).toBe("a@example.com");
    expect(normalizeSupplierFieldValue("contactPhone", "+49 (30) 123-45")).toBe("+493012345");
    expect(normalizeSupplierFieldValue("legalName", "  Muster GmbH ")).toBe("Muster GmbH");
    expect(normalizeSupplierFieldValue("legalName", "   ")).toBeNull();
  });

  it("masks bank details by default while keeping a recognizable suffix", () => {
    expect(maskSupplierFieldValue("bankAccountIban", "DE89370400440532013000")).toBe(
      "DE89 •••• •••• 3000",
    );
    expect(maskSupplierFieldValue("bankAccountBic", "COBADEFFXXX")).toBe("COBA•••");
    expect(maskSupplierFieldValue("contactEmail", "einkauf@example.com")).toBe("e•••@example.com");
    expect(maskSupplierFieldValue("legalName", "Muster GmbH")).toBe("Muster GmbH");
  });

  it("produces a stable change-set canonical form", () => {
    const first = canonicalChangeSet({
      supplierId: "10000000-0000-4000-8000-000000000001" as never,
      supplierVersion: 2,
      entries: [
        {
          fieldName: "contactEmail",
          currentValue: "alt@example.com",
          proposedValue: "Neu@Example.com",
        },
        { fieldName: "bankAccountIban", currentValue: "DE11", proposedValue: "de22 3333" },
      ],
    });
    const second = canonicalChangeSet({
      supplierId: "10000000-0000-4000-8000-000000000001" as never,
      supplierVersion: 2,
      entries: [
        { fieldName: "bankAccountIban", currentValue: "DE11", proposedValue: "DE223333" },
        {
          fieldName: "contactEmail",
          currentValue: "alt@example.com",
          proposedValue: "neu@example.com",
        },
      ],
    });
    expect(first).toBe(second);
  });

  it("derives risk flags from the changed fields", () => {
    expect(
      deriveSupplierChangeRiskFlags({
        supplierId: "10000000-0000-4000-8000-000000000001" as never,
        fieldNames: ["bankAccountIban", "contactPhone"],
      }),
    ).toEqual(["payment_destination_change", "contact_change"]);
    expect(deriveSupplierChangeRiskFlags({ supplierId: null, fieldNames: ["legalName"] })).toEqual([
      "new_supplier",
      "legal_identity_change",
    ]);
  });

  it("redacts bank details from free-text verification notes", () => {
    const redacted = redactVerificationNotes(
      "Kontakt bestätigt DE89 3704 0044 0532 0130 00 telefonisch",
    );
    expect(redacted).not.toContain("0532 0130 00");
    expect(redacted).toContain("Kontakt bestätigt");
  });
});
