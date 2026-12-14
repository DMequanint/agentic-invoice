import type { TenantConfig, UUID, InvoiceRecord } from "@invoice/domain";

export interface ParseContext {
  tenantId: UUID;
  documentId: UUID;
  filename: string;
  mimeType: string;
  config: TenantConfig;
}

export interface ParseResult {
  format: string;
  parserVersion: string;
  record: InvoiceRecord;
}

export interface InvoiceParser {
  readonly formatId: string;
  readonly version: string;
  canParse(data: Buffer, filename: string, mimeType: string): boolean;
  parse(data: Buffer, context: ParseContext): ParseResult;
}
