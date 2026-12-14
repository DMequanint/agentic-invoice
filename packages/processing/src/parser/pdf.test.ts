import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { asUUID, defaultTenantConfig } from "@invoice/domain";
import { defaultProcessingPipeline } from "../pipeline";
import { extractEmbeddedXml, PdfEmbeddedXmlParser } from "./pdf";

const fixture = (name: string) => readFileSync(join(process.cwd(), "fixtures", "invoices", name));
const tenantId = asUUID("10000000-0000-4000-8000-000000000001");
const documentId = asUUID("30000000-0000-4000-8000-000000000001");

function pdfWithStream(payload: Buffer): Buffer {
  return Buffer.concat([
    Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Length ${payload.length} >>\nstream\n`),
    payload,
    Buffer.from("\nendstream\nendobj\ntrailer\n<<>>\n%%EOF\n"),
  ]);
}

describe("extractEmbeddedXml", () => {
  it("extracts an uncompressed XML stream", () => {
    const extracted = extractEmbeddedXml(pdfWithStream(fixture("valid-ubl.xml")));
    expect(extracted?.toString("utf8")).toContain("<Invoice");
  });

  it("extracts a deflated XML stream", () => {
    const extracted = extractEmbeddedXml(pdfWithStream(deflateSync(fixture("valid-ubl.xml"))));
    expect(extracted?.toString("utf8")).toContain("<Invoice");
  });

  it("returns null when no structured XML is embedded", () => {
    expect(extractEmbeddedXml(pdfWithStream(Buffer.from("not xml at all")))).toBeNull();
  });

  it("bounds the decompressed size", () => {
    const large = Buffer.from(`<?xml version="1.0"?>${"A".repeat(10_000)}`);
    const pdf = pdfWithStream(deflateSync(large));
    expect(extractEmbeddedXml(pdf, 100)).toBeNull();
    expect(extractEmbeddedXml(pdf)?.length).toBe(large.length);
  });
});

describe("PdfEmbeddedXmlParser", () => {
  const context = {
    tenantId,
    documentId,
    filename: "rechnung.pdf",
    mimeType: "application/pdf",
    config: defaultTenantConfig(tenantId),
  };

  it("rejects PDFs without structured invoice data", () => {
    expect(() =>
      new PdfEmbeddedXmlParser().parse(pdfWithStream(Buffer.from("x")), context),
    ).toThrow(expect.objectContaining({ code: "UNSUPPORTED_MEDIA_TYPE" }));
  });

  it("processes a PDF with embedded EN 16931 XML through the pipeline", () => {
    const result = defaultProcessingPipeline().run({
      tenantId,
      documentId,
      filename: "rechnung.pdf",
      mimeType: "application/pdf",
      data: pdfWithStream(fixture("valid-ubl.xml")),
      config: defaultTenantConfig(tenantId),
      existingInvoices: [],
      purchaseOrders: [],
    });
    expect(result.format).toBe("en16931-ubl-2.1");
    expect(result.record.invoiceNumber).toBe("RE-2026-001");
  });
});
