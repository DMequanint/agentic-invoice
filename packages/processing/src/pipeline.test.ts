import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { asUUID, defaultTenantConfig } from "@invoice/domain";
import { defaultProcessingPipeline, type PipelineInput } from "./pipeline";
import type { InvoiceRecord } from "@invoice/domain";

const fixture = (name: string) => readFileSync(join(process.cwd(), "fixtures", "invoices", name));
const tenantId = asUUID("10000000-0000-4000-8000-000000000001");
const pipeline = defaultProcessingPipeline();

function baseInput(name: string): PipelineInput {
  return {
    tenantId,
    documentId: asUUID("30000000-0000-4000-8000-000000000001"),
    filename: name,
    mimeType: "application/xml",
    data: fixture(name),
    config: defaultTenantConfig(tenantId),
    existingInvoices: [],
    purchaseOrders: [],
  };
}

const ruleIds = (findings: { ruleId: string }[]) => findings.map((finding) => finding.ruleId);

describe("ProcessingPipeline", () => {
  it("reports no blocking findings for a valid invoice with a matching purchase order", () => {
    const result = pipeline.run({
      ...baseInput("valid-ubl.xml"),
      purchaseOrders: [
        {
          id: "po-1",
          supplierName: "Musterliefer GmbH",
          poNumber: "PO-1001",
          grossTotal: { currency: "EUR", minorUnits: "11900" },
        },
      ],
    });
    expect(result.findings.filter((finding) => finding.severity !== "info")).toHaveLength(0);
    expect(
      result.findings.some((finding) => finding.messageKey === "finding.purchaseOrderMatched"),
    ).toBe(true);
  });

  it("warns when a referenced purchase order is missing", () => {
    const result = pipeline.run(baseInput("valid-ubl.xml"));
    const finding = result.findings.find((item) => item.ruleId === "matching.purchase_order");
    expect(finding?.severity).toBe("warning");
    expect(finding?.messageKey).toBe("finding.purchaseOrderNotFound");
  });

  it("detects gross total mismatch with exact expected values", () => {
    const result = pipeline.run(baseInput("amount-mismatch-ubl.xml"));
    const finding = result.findings.find((item) => item.ruleId === "arithmetic.gross_total");
    expect(finding).toBeDefined();
    expect(finding?.severity).toBe("error");
    expect(finding?.messageParams).toMatchObject({ expected: "119.00", actual: "129.00" });
  });

  it("detects required fields, invalid dates and unsupported currency", () => {
    const result = pipeline.run(baseInput("invalid-fields-ubl.xml"));
    expect(ruleIds(result.findings)).toEqual(
      expect.arrayContaining([
        "format.required_fields",
        "format.date_format",
        "policy.supported_currency",
      ]),
    );
  });

  it("detects due dates before the invoice date", () => {
    const data = Buffer.from(
      fixture("valid-ubl.xml")
        .toString("utf8")
        .replace("<cbc:DueDate>2026-10-15</cbc:DueDate>", "<cbc:DueDate>2026-09-01</cbc:DueDate>"),
    );
    const result = pipeline.run({ ...baseInput("valid-ubl.xml"), data });
    expect(ruleIds(result.findings)).toContain("format.date_order");
  });

  it("flags a possible duplicate without merging documents", () => {
    const first = pipeline.run(baseInput("valid-ubl.xml")).record;
    const result = pipeline.run({
      ...baseInput("injection-ubl.xml"),
      existingInvoices: [first as InvoiceRecord],
    });
    expect(ruleIds(result.findings)).toContain("duplicate.supplier_invoice_number");
    expect(result.record.id).not.toBe(first.id);
  });

  it("explains purchase-order matches and mismatches", () => {
    const order = {
      id: "po-1",
      supplierName: "Musterliefer GmbH",
      poNumber: "PO-1001",
      grossTotal: { currency: "EUR", minorUnits: "11900" },
    };
    const matched = pipeline.run({ ...baseInput("valid-ubl.xml"), purchaseOrders: [order] });
    expect(
      matched.findings.some((finding) => finding.messageKey === "finding.purchaseOrderMatched"),
    ).toBe(true);

    const mismatched = pipeline.run({
      ...baseInput("valid-ubl.xml"),
      purchaseOrders: [{ ...order, grossTotal: { currency: "EUR", minorUnits: "12900" } }],
    });
    const finding = mismatched.findings.find((item) => item.ruleId === "matching.purchase_order");
    expect(finding?.messageParams.differingFields).toContain("grossTotal");
  });

  it("does not create findings from adversarial note text", () => {
    const result = pipeline.run(baseInput("injection-ubl.xml"));
    expect(JSON.stringify(result.findings)).not.toContain("IBAN");
  });
});
