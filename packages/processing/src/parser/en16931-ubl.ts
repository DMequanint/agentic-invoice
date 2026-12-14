import { XMLParser } from "fast-xml-parser";
import {
  ErrorCode,
  appError,
  Money,
  newUUID,
  type InvoiceLine,
  type InvoiceRecord,
  type SourceLocation,
  type SupplierParty,
} from "@invoice/domain";
import type { InvoiceParser, ParseContext, ParseResult } from "./types";

type XmlNode = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
});

function asList(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function asNode(value: unknown): XmlNode | null {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as XmlNode;
  return null;
}

function textValue(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    return text === "" ? null : text;
  }
  const node = asNode(value);
  if (node && typeof node["#text"] === "string") {
    const text = node["#text"].trim();
    return text === "" ? null : text;
  }
  return null;
}

function child(node: XmlNode | null, path: string[]): unknown {
  let current: unknown = node;
  for (const key of path) {
    const objectNode = asNode(current);
    if (!objectNode) return null;
    current = objectNode[key];
  }
  return current;
}

function safeMoney(raw: string | null, currency: string | null): Money | null {
  if (!raw || !currency) return null;
  try {
    return Money.fromString(raw, currency);
  } catch {
    return null;
  }
}

export const EN16931_UBL_FORMAT = "en16931-ubl-2.1";
export const EN16931_UBL_PARSER_VERSION = "1.0.0";

export class En16931UblParser implements InvoiceParser {
  readonly formatId = EN16931_UBL_FORMAT;
  readonly version = EN16931_UBL_PARSER_VERSION;

  canParse(data: Buffer, filename: string, mimeType: string): boolean {
    const name = filename.toLowerCase();
    if (!name.endsWith(".xml") && !mimeType.includes("xml")) return false;
    const head = data.toString("utf8", 0, 4096);
    return head.includes("<Invoice") && head.includes("ubl:schema:xsd:Invoice");
  }

  parse(data: Buffer, context: ParseContext): ParseResult {
    const document = parser.parse(data.toString("utf8")) as XmlNode;
    const invoice = asNode(document["Invoice"]);
    if (!invoice) {
      throw appError(ErrorCode.VALIDATION_ERROR, 422, "error.parser.noUblDocument");
    }

    const sourceMap: Record<string, SourceLocation> = {};
    const originalValues: Record<string, string> = {};

    const pick = (value: unknown, field: string, location: string): string | null => {
      const raw = textValue(value);
      if (raw !== null) {
        sourceMap[field] = { documentLocation: location, originalValue: raw };
        originalValues[field] = raw;
      }
      return raw;
    };

    const invoiceNumber = pick(invoice["ID"], "invoiceNumber", "/Invoice/cbc:ID");
    const issueDate = pick(invoice["IssueDate"], "issueDate", "/Invoice/cbc:IssueDate");
    const dueDate = pick(invoice["DueDate"], "dueDate", "/Invoice/cbc:DueDate");
    const currency = pick(
      invoice["DocumentCurrencyCode"],
      "currency",
      "/Invoice/cbc:DocumentCurrencyCode",
    );
    pick(
      invoice["OrderReference"] ? child(asNode(invoice["OrderReference"]), ["ID"]) : null,
      "orderReference",
      "/Invoice/cac:OrderReference/cbc:ID",
    );

    const supplier = this.parseParty(
      invoice["AccountingSupplierParty"],
      "supplier",
      "/Invoice/cac:AccountingSupplierParty/cac:Party",
      pick,
    );
    const customer = this.parseParty(
      invoice["AccountingCustomerParty"],
      "customer",
      "/Invoice/cac:AccountingCustomerParty/cac:Party",
      pick,
    );

    const monetary = asNode(invoice["LegalMonetaryTotal"]);
    const taxTotalNode = asNode(invoice["TaxTotal"]);

    const netTotal = safeMoney(
      pick(
        child(monetary, ["TaxExclusiveAmount"]),
        "netTotal",
        "/Invoice/cac:LegalMonetaryTotal/cbc:TaxExclusiveAmount",
      ),
      currency,
    );
    const taxTotal = safeMoney(
      pick(child(taxTotalNode, ["TaxAmount"]), "taxTotal", "/Invoice/cac:TaxTotal/cbc:TaxAmount"),
      currency,
    );
    const grossTotal = safeMoney(
      pick(
        child(monetary, ["PayableAmount"]),
        "grossTotal",
        "/Invoice/cac:LegalMonetaryTotal/cbc:PayableAmount",
      ),
      currency,
    );
    safeMoney(
      pick(
        child(monetary, ["LineExtensionAmount"]),
        "lineExtensionTotal",
        "/Invoice/cac:LegalMonetaryTotal/cbc:LineExtensionAmount",
      ),
      currency,
    );
    safeMoney(
      pick(
        child(monetary, ["TaxInclusiveAmount"]),
        "taxInclusiveTotal",
        "/Invoice/cac:LegalMonetaryTotal/cbc:TaxInclusiveAmount",
      ),
      currency,
    );

    const lineItems: InvoiceLine[] = asList(invoice["InvoiceLine"]).map((rawLine, index) => {
      const line = asNode(rawLine) ?? {};
      const lineId = textValue(line["ID"]) ?? String(index + 1);
      const item = asNode(line["Item"]);
      const price = asNode(line["Price"]);
      const taxCategory = asNode(child(item, ["ClassifiedTaxCategory"]));
      const prefix = `/Invoice/cac:InvoiceLine[${index + 1}]`;

      return {
        id: lineId,
        description: pick(
          child(item, ["Name"]),
          `lineItems.${lineId}.description`,
          `${prefix}/cac:Item/cbc:Name`,
        ),
        quantity: pick(
          line["InvoicedQuantity"],
          `lineItems.${lineId}.quantity`,
          `${prefix}/cbc:InvoicedQuantity`,
        ),
        unitPrice: safeMoney(
          pick(
            child(price, ["PriceAmount"]),
            `lineItems.${lineId}.unitPrice`,
            `${prefix}/cac:Price/cbc:PriceAmount`,
          ),
          currency,
        ),
        lineExtensionAmount: safeMoney(
          pick(
            line["LineExtensionAmount"],
            `lineItems.${lineId}.lineExtensionAmount`,
            `${prefix}/cbc:LineExtensionAmount`,
          ),
          currency,
        ),
        taxPercent: pick(
          child(taxCategory, ["Percent"]),
          `lineItems.${lineId}.taxPercent`,
          `${prefix}/cac:Item/cac:ClassifiedTaxCategory/cbc:Percent`,
        ),
      };
    });

    const record: InvoiceRecord = {
      id: newUUID(),
      documentId: context.documentId,
      schemaVersion: "internal-invoice-v1",
      supplier,
      customer,
      invoiceNumber,
      issueDate,
      dueDate,
      currency,
      netTotal,
      taxTotal,
      grossTotal,
      lineItems,
      sourceMap,
      originalValues,
    };

    return {
      format: this.formatId,
      parserVersion: this.version,
      record,
    };
  }

  private parseParty(
    value: unknown,
    field: "supplier" | "customer",
    location: string,
    pick: (value: unknown, field: string, path: string) => string | null,
  ): SupplierParty {
    const party = asNode(child(asNode(value), ["Party"])) ?? asNode(value);
    const legalEntity = asNode(child(party, ["PartyLegalEntity"]));
    const partyName = asNode(child(party, ["PartyName"]));
    const name =
      pick(
        child(legalEntity, ["RegistrationName"]),
        `${field}.name`,
        `${location}/cac:PartyLegalEntity/cbc:RegistrationName`,
      ) ??
      pick(child(partyName, ["Name"]), `${field}.nameAlt`, `${location}/cac:PartyName/cbc:Name`);

    const companyIdNode = asNode(child(legalEntity, ["CompanyID"]));
    const companyId = textValue(companyIdNode);
    const scheme = textValue(companyIdNode?.["@schemeID"]) ?? "company-id";
    const identifiers = companyId ? [{ scheme, value: companyId }] : [];

    return { name, identifiers };
  }
}
