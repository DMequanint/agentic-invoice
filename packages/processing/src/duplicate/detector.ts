import type { InvoiceRecord } from "@invoice/domain";
import type { FindingDraft } from "../validation/types";
import { RULES } from "../validation/rules";

function sameSupplier(left: string | null, right: string | null): boolean {
  if (!left || !right) return false;
  return left.trim().toLocaleLowerCase("de-DE") === right.trim().toLocaleLowerCase("de-DE");
}

export function detectDuplicates(record: InvoiceRecord, existing: InvoiceRecord[]): FindingDraft[] {
  if (!record.invoiceNumber) return [];
  const candidates = existing.filter(
    (candidate) =>
      candidate.id !== record.id &&
      candidate.invoiceNumber?.trim() === record.invoiceNumber?.trim() &&
      sameSupplier(candidate.supplier.name, record.supplier.name),
  );
  if (candidates.length === 0) return [];

  return [
    {
      ruleId: RULES.DUPLICATE.ruleId,
      category: "duplicate",
      severity: "warning",
      messageKey: RULES.DUPLICATE.messageKey,
      messageParams: {
        invoiceNumber: record.invoiceNumber,
        count: String(candidates.length),
        priorInvoiceIds: candidates.map((candidate) => candidate.id).join(", "),
      },
      evidenceRefs: record.sourceMap["invoiceNumber"]
        ? [record.sourceMap["invoiceNumber"].documentLocation]
        : [],
    },
  ];
}
