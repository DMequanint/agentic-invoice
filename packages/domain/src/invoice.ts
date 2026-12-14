import { z } from "zod";
import { type UUID } from "./ids";
import { type ProcessingStatus, type SourceType } from "./enums";
import { Money } from "./money";

export interface SourceLocation {
  documentLocation: string;
  originalValue: string;
}

export interface SupplierIdentifier {
  scheme: string;
  value: string;
}

export interface SupplierParty {
  name: string | null;
  identifiers: SupplierIdentifier[];
}

export interface InvoiceLine {
  id: string;
  description: string | null;
  quantity: string | null;
  unitPrice: Money | null;
  lineExtensionAmount: Money | null;
  taxPercent: string | null;
}

export interface InvoiceRecord {
  id: UUID;
  documentId: UUID;
  schemaVersion: string;
  supplier: SupplierParty;
  customer: SupplierParty;
  invoiceNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string | null;
  netTotal: Money | null;
  taxTotal: Money | null;
  grossTotal: Money | null;
  lineItems: InvoiceLine[];
  sourceMap: Record<string, SourceLocation>;
  originalValues: Record<string, string>;
}

export interface InvoiceDocument {
  id: UUID;
  tenantId: UUID;
  subsidiaryId: UUID | null;
  originalObjectId: UUID;
  contentHash: string;
  sourceType: SourceType;
  receivedAt: string;
  detectedFormat: string | null;
  parserVersion: string | null;
  processingStatus: ProcessingStatus;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploaderId: UUID;
}

export const moneyJsonSchema = z.object({
  currency: z.string().length(3),
  minorUnits: z.string().regex(/^-?\d+$/),
});

export type MoneyJson = z.infer<typeof moneyJsonSchema>;

export function moneyToJson(value: Money): MoneyJson {
  return { currency: value.currency, minorUnits: value.minorUnits.toString() };
}

export function moneyFromJson(value: MoneyJson): Money {
  return Money.ofMinorUnits(value.minorUnits, value.currency);
}

const nullableMoney = moneyJsonSchema.nullable();
const sourceLocationSchema = z.object({
  documentLocation: z.string(),
  originalValue: z.string(),
});

export const invoiceRecordJsonSchema = z.object({
  id: z.string(),
  documentId: z.string(),
  schemaVersion: z.string(),
  supplier: z.object({
    name: z.string().nullable(),
    identifiers: z.array(z.object({ scheme: z.string(), value: z.string() })).max(10),
  }),
  customer: z.object({
    name: z.string().nullable(),
    identifiers: z.array(z.object({ scheme: z.string(), value: z.string() })).max(10),
  }),
  invoiceNumber: z.string().nullable(),
  issueDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  currency: z.string().nullable(),
  netTotal: nullableMoney,
  taxTotal: nullableMoney,
  grossTotal: nullableMoney,
  lineItems: z
    .array(
      z.object({
        id: z.string(),
        description: z.string().nullable(),
        quantity: z.string().nullable(),
        unitPrice: nullableMoney,
        lineExtensionAmount: nullableMoney,
        taxPercent: z.string().nullable(),
      }),
    )
    .max(1000),
  sourceMap: z.record(z.string(), sourceLocationSchema),
  originalValues: z.record(z.string(), z.string()),
});

export type InvoiceRecordJson = z.infer<typeof invoiceRecordJsonSchema>;

export function invoiceRecordToJson(record: InvoiceRecord): InvoiceRecordJson {
  return {
    id: record.id,
    documentId: record.documentId,
    schemaVersion: record.schemaVersion,
    supplier: record.supplier,
    customer: record.customer,
    invoiceNumber: record.invoiceNumber,
    issueDate: record.issueDate,
    dueDate: record.dueDate,
    currency: record.currency,
    netTotal: record.netTotal ? moneyToJson(record.netTotal) : null,
    taxTotal: record.taxTotal ? moneyToJson(record.taxTotal) : null,
    grossTotal: record.grossTotal ? moneyToJson(record.grossTotal) : null,
    lineItems: record.lineItems.map((line) => ({
      id: line.id,
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unitPrice ? moneyToJson(line.unitPrice) : null,
      lineExtensionAmount: line.lineExtensionAmount ? moneyToJson(line.lineExtensionAmount) : null,
      taxPercent: line.taxPercent,
    })),
    sourceMap: record.sourceMap,
    originalValues: record.originalValues,
  };
}

export function invoiceRecordFromJson(value: unknown): InvoiceRecord {
  const parsed = invoiceRecordJsonSchema.parse(value);
  return {
    id: parsed.id as UUID,
    documentId: parsed.documentId as UUID,
    schemaVersion: parsed.schemaVersion,
    supplier: parsed.supplier,
    customer: parsed.customer,
    invoiceNumber: parsed.invoiceNumber,
    issueDate: parsed.issueDate,
    dueDate: parsed.dueDate,
    currency: parsed.currency,
    netTotal: parsed.netTotal ? moneyFromJson(parsed.netTotal) : null,
    taxTotal: parsed.taxTotal ? moneyFromJson(parsed.taxTotal) : null,
    grossTotal: parsed.grossTotal ? moneyFromJson(parsed.grossTotal) : null,
    lineItems: parsed.lineItems.map((line) => ({
      id: line.id,
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unitPrice ? moneyFromJson(line.unitPrice) : null,
      lineExtensionAmount: line.lineExtensionAmount
        ? moneyFromJson(line.lineExtensionAmount)
        : null,
      taxPercent: line.taxPercent,
    })),
    sourceMap: parsed.sourceMap,
    originalValues: parsed.originalValues,
  };
}
