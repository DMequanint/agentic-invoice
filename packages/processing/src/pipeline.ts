import type { TenantConfig, UUID, InvoiceRecord, ValidationFinding } from "@invoice/domain";
import { defaultParserRegistry, type ParserRegistry } from "./parser/registry";
import { runValidationRules, materializeFindings } from "./validation/engine";
import { detectDuplicates } from "./duplicate/detector";
import { matchPurchaseOrder, type PurchaseOrderRecord } from "./matching/service";

export interface PipelineInput {
  tenantId: UUID;
  documentId: UUID;
  filename: string;
  mimeType: string;
  data: Buffer;
  config: TenantConfig;
  existingInvoices: InvoiceRecord[];
  purchaseOrders: PurchaseOrderRecord[];
}

export interface PipelineOutput {
  format: string;
  parserVersion: string;
  record: InvoiceRecord;
  findings: ValidationFinding[];
}

export class ProcessingPipeline {
  constructor(private readonly registry: ParserRegistry = defaultParserRegistry()) {}

  run(input: PipelineInput): PipelineOutput {
    const parsed = this.registry.parse(input.data, {
      tenantId: input.tenantId,
      documentId: input.documentId,
      filename: input.filename,
      mimeType: input.mimeType,
      config: input.config,
    });

    const drafts = [
      ...runValidationRules(parsed.record, { config: input.config }),
      ...detectDuplicates(parsed.record, input.existingInvoices),
      ...matchPurchaseOrder(parsed.record, {
        config: input.config,
        orders: input.purchaseOrders,
      }),
    ];

    return {
      format: parsed.format,
      parserVersion: parsed.parserVersion,
      record: parsed.record,
      findings: materializeFindings(drafts, parsed.record.id, input.tenantId),
    };
  }
}

export function defaultProcessingPipeline(): ProcessingPipeline {
  return new ProcessingPipeline();
}
