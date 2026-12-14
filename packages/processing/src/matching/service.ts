import { Money, type InvoiceRecord, type TenantConfig } from "@invoice/domain";
import type { FindingDraft } from "../validation/types";
import { RULES } from "../validation/rules";

export interface PurchaseOrderRecord {
  id: string;
  supplierName: string;
  poNumber: string;
  grossTotal: { currency: string; minorUnits: string };
}

export interface MatchingContext {
  config: TenantConfig;
  orders: PurchaseOrderRecord[];
}

function normalized(value: string | null): string {
  return (value ?? "").trim().toLocaleLowerCase("de-DE");
}

export function matchPurchaseOrder(
  record: InvoiceRecord,
  context: MatchingContext,
): FindingDraft[] {
  const orderReference = record.originalValues["orderReference"] ?? null;
  const supplierName = record.supplier.name ?? null;

  if (!orderReference) {
    return [
      {
        ruleId: RULES.UNMATCHED.ruleId,
        category: "matching",
        severity: "info",
        messageKey: "finding.noPurchaseOrderReference",
        messageParams: {},
        evidenceRefs: [],
      },
    ];
  }

  const order = context.orders.find(
    (candidate) =>
      candidate.poNumber.trim() === orderReference.trim() &&
      normalized(candidate.supplierName) === normalized(supplierName),
  );

  if (!order) {
    return [
      {
        ruleId: RULES.PO_MATCH.ruleId,
        category: "matching",
        severity: "warning",
        messageKey: "finding.purchaseOrderNotFound",
        messageParams: { poNumber: orderReference },
        evidenceRefs: record.sourceMap["orderReference"]
          ? [record.sourceMap["orderReference"].documentLocation]
          : [],
      },
    ];
  }

  const differences: string[] = [];
  const matchedFields: string[] = [];
  const unavailableFields: string[] = [];

  const orderMoney = Money.ofMinorUnits(order.grossTotal.minorUnits, order.grossTotal.currency);
  if (record.grossTotal) {
    if (orderMoney.equals(record.grossTotal)) {
      matchedFields.push("grossTotal");
    } else {
      differences.push("grossTotal");
    }
  } else {
    unavailableFields.push("grossTotal");
  }

  if (record.currency) {
    if (orderMoney.currency === record.currency.toUpperCase()) {
      matchedFields.push("currency");
    } else {
      differences.push("currency");
    }
  } else {
    unavailableFields.push("currency");
  }

  if (normalized(order.supplierName) === normalized(supplierName)) {
    matchedFields.push("supplier.name");
  } else {
    differences.push("supplier.name");
  }

  const compared = matchedFields.length + differences.length;
  const score = compared === 0 ? 0 : matchedFields.length / compared;

  return [
    {
      ruleId: differences.length > 0 ? RULES.PO_MATCH.ruleId : RULES.UNMATCHED.ruleId,
      category: "matching",
      severity: differences.length > 0 ? "warning" : "info",
      messageKey:
        differences.length > 0 ? "finding.purchaseOrderMismatch" : "finding.purchaseOrderMatched",
      messageParams: {
        poNumber: orderReference,
        matchedFields: matchedFields.join(", "),
        differingFields: differences.join(", "),
        unavailableFields: unavailableFields.join(", "),
        score: score.toFixed(2),
      },
      evidenceRefs: record.sourceMap["orderReference"]
        ? [record.sourceMap["orderReference"].documentLocation]
        : [],
    },
  ];
}
