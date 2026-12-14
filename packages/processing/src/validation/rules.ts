import { translateError } from "@invoice/domain";
import type { RuleDescriptor } from "./types";

export const RULES = {
  REQUIRED_FIELDS: {
    ruleId: "format.required_fields",
    version: "1.0.0",
    category: "format",
    severity: "error",
    messageKey: "finding.requiredFieldsMissing",
  },
  DATE_FORMAT: {
    ruleId: "format.date_format",
    version: "1.0.0",
    category: "format",
    severity: "error",
    messageKey: "finding.invalidDate",
  },
  DATE_ORDER: {
    ruleId: "format.date_order",
    version: "1.0.0",
    category: "format",
    severity: "warning",
    messageKey: "finding.dueDateBeforeIssueDate",
  },
  CURRENCY_SUPPORTED: {
    ruleId: "policy.supported_currency",
    version: "1.0.0",
    category: "policy",
    severity: "error",
    messageKey: "finding.unsupportedCurrency",
  },
  LINE_EXTENSION: {
    ruleId: "arithmetic.line_extension",
    version: "1.0.0",
    category: "arithmetic",
    severity: "error",
    messageKey: "finding.lineAmountMismatch",
  },
  NET_TOTAL: {
    ruleId: "arithmetic.net_total",
    version: "1.0.0",
    category: "arithmetic",
    severity: "error",
    messageKey: "finding.netTotalMismatch",
  },
  TAX_TOTAL: {
    ruleId: "arithmetic.tax_total",
    version: "1.0.0",
    category: "arithmetic",
    severity: "warning",
    messageKey: "finding.taxTotalMismatch",
  },
  GROSS_TOTAL: {
    ruleId: "arithmetic.gross_total",
    version: "1.0.0",
    category: "arithmetic",
    severity: "error",
    messageKey: "finding.grossTotalMismatch",
  },
  INVOICE_NUMBER_SYNTAX: {
    ruleId: "identity.invoice_number_syntax",
    version: "1.0.0",
    category: "identity",
    severity: "warning",
    messageKey: "finding.invoiceNumberSuspicious",
  },
  DUPLICATE: {
    ruleId: "duplicate.supplier_invoice_number",
    version: "1.0.0",
    category: "duplicate",
    severity: "warning",
    messageKey: "finding.possibleDuplicate",
  },
  PO_MATCH: {
    ruleId: "matching.purchase_order",
    version: "1.0.0",
    category: "matching",
    severity: "warning",
    messageKey: "finding.purchaseOrderMismatch",
  },
  UNMATCHED: {
    ruleId: "matching.unmatched",
    version: "1.0.0",
    category: "matching",
    severity: "info",
    messageKey: "finding.noPurchaseOrder",
  },
} as const satisfies Record<string, RuleDescriptor>;

export type RuleId = (typeof RULES)[keyof typeof RULES]["ruleId"];

export function ruleByRuleId(ruleId: string): RuleDescriptor {
  const match = Object.values(RULES).find((rule) => rule.ruleId === ruleId);
  if (!match) throw new Error(translateError("error.validation.unknownRule", { ruleId }));
  return match;
}
