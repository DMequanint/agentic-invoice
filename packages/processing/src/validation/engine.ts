import { type InvoiceRecord, type ValidationFinding, newUUID } from "@invoice/domain";
import { Decimal, Money } from "@invoice/domain";
import type { FindingDraft, RuleContext } from "./types";
import { RULES, ruleByRuleId } from "./rules";

function resolvePath(record: InvoiceRecord, path: string): string | null {
  switch (path) {
    case "invoiceNumber":
      return record.invoiceNumber;
    case "issueDate":
      return record.issueDate;
    case "dueDate":
      return record.dueDate;
    case "supplier.name":
      return record.supplier.name;
    case "currency":
      return record.currency;
    case "netTotal":
      return record.netTotal?.toFixed() ?? null;
    case "grossTotal":
      return record.grossTotal?.toFixed() ?? null;
    case "lineItems":
      return record.lineItems.length > 0 ? "present" : null;
    default:
      return null;
  }
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) === false && date.toISOString().slice(0, 10) === value;
}

function evidence(record: InvoiceRecord, field: string): string[] {
  const location = record.sourceMap[field];
  return location ? [location.documentLocation] : [];
}

export function runValidationRules(record: InvoiceRecord, context: RuleContext): FindingDraft[] {
  const findings: FindingDraft[] = [];
  const { config } = context;

  const missing = config.requiredFields.filter((field) => {
    const value = resolvePath(record, field);
    return value === null || value.trim() === "";
  });
  if (missing.length > 0) {
    findings.push({
      ruleId: RULES.REQUIRED_FIELDS.ruleId,
      category: "format",
      severity: "error",
      messageKey: RULES.REQUIRED_FIELDS.messageKey,
      messageParams: { fields: missing.join(", ") },
      evidenceRefs: missing.flatMap((field) => evidence(record, field)),
    });
  }

  for (const field of ["issueDate", "dueDate"] as const) {
    const value = record[field];
    if (value && !isIsoDate(value)) {
      findings.push({
        ruleId: RULES.DATE_FORMAT.ruleId,
        category: "format",
        severity: "error",
        messageKey: RULES.DATE_FORMAT.messageKey,
        messageParams: { field, value },
        evidenceRefs: evidence(record, field),
      });
    }
  }

  if (
    record.issueDate &&
    record.dueDate &&
    isIsoDate(record.issueDate) &&
    isIsoDate(record.dueDate) &&
    record.dueDate < record.issueDate
  ) {
    findings.push({
      ruleId: RULES.DATE_ORDER.ruleId,
      category: "format",
      severity: "warning",
      messageKey: RULES.DATE_ORDER.messageKey,
      messageParams: { issueDate: record.issueDate, dueDate: record.dueDate },
      evidenceRefs: [...evidence(record, "issueDate"), ...evidence(record, "dueDate")],
    });
  }

  if (record.currency && !config.supportedCurrencies.includes(record.currency.toUpperCase())) {
    findings.push({
      ruleId: RULES.CURRENCY_SUPPORTED.ruleId,
      category: "policy",
      severity: "error",
      messageKey: RULES.CURRENCY_SUPPORTED.messageKey,
      messageParams: {
        currency: record.currency,
        supported: config.supportedCurrencies.join(", "),
      },
      evidenceRefs: evidence(record, "currency"),
    });
  }

  if (record.invoiceNumber && !/^[A-Za-z0-9._\-/]{3,64}$/.test(record.invoiceNumber.trim())) {
    findings.push({
      ruleId: RULES.INVOICE_NUMBER_SYNTAX.ruleId,
      category: "identity",
      severity: "warning",
      messageKey: RULES.INVOICE_NUMBER_SYNTAX.messageKey,
      messageParams: { value: record.invoiceNumber },
      evidenceRefs: evidence(record, "invoiceNumber"),
    });
  }

  if (!record.currency) {
    return findings;
  }
  const currency = record.currency;
  const tolerance = config.lineAmountToleranceMinorUnits;

  for (const line of record.lineItems) {
    if (!line.quantity || !line.unitPrice || !line.lineExtensionAmount) continue;
    let expected: Money;
    try {
      expected = line.unitPrice.times(Decimal.fromString(line.quantity));
    } catch {
      continue;
    }
    const difference = expected.minus(line.lineExtensionAmount).abs().minorUnits;
    if (difference > tolerance) {
      findings.push({
        ruleId: RULES.LINE_EXTENSION.ruleId,
        category: "arithmetic",
        severity: "error",
        messageKey: RULES.LINE_EXTENSION.messageKey,
        messageParams: {
          lineId: line.id,
          expected: expected.toFixed(),
          actual: line.lineExtensionAmount.toFixed(),
          currency,
        },
        evidenceRefs: [
          ...evidence(record, `lineItems.${line.id}.quantity`),
          ...evidence(record, `lineItems.${line.id}.unitPrice`),
          ...evidence(record, `lineItems.${line.id}.lineExtensionAmount`),
        ],
      });
    }
  }

  const hasLineAmounts =
    record.lineItems.length > 0 &&
    record.lineItems.every((line) => line.lineExtensionAmount !== null);

  if (hasLineAmounts && record.netTotal) {
    const sum = record.lineItems.reduce(
      (total, line) => total.plus(line.lineExtensionAmount as Money),
      Money.zero(currency),
    );
    const difference = sum.minus(record.netTotal).abs().minorUnits;
    if (difference > config.totalAmountToleranceMinorUnits) {
      findings.push({
        ruleId: RULES.NET_TOTAL.ruleId,
        category: "arithmetic",
        severity: "error",
        messageKey: RULES.NET_TOTAL.messageKey,
        messageParams: {
          expected: sum.toFixed(),
          actual: record.netTotal.toFixed(),
          currency,
        },
        evidenceRefs: [
          ...evidence(record, "netTotal"),
          ...record.lineItems.flatMap((line) =>
            evidence(record, `lineItems.${line.id}.lineExtensionAmount`),
          ),
        ],
      });
    }
  }

  const linesWithTax = record.lineItems.filter(
    (line) => line.lineExtensionAmount !== null && line.taxPercent !== null,
  );
  if (linesWithTax.length > 0 && record.taxTotal) {
    let expectedTax = Money.zero(currency);
    for (const line of linesWithTax) {
      try {
        const rate = Decimal.fromString(line.taxPercent as string).times(
          Decimal.fromString("0.01"),
        );
        expectedTax = expectedTax.plus((line.lineExtensionAmount as Money).times(rate));
      } catch {
        continue;
      }
    }
    const difference = expectedTax.minus(record.taxTotal).abs().minorUnits;
    if (difference > config.totalAmountToleranceMinorUnits) {
      findings.push({
        ruleId: RULES.TAX_TOTAL.ruleId,
        category: "arithmetic",
        severity: "warning",
        messageKey: RULES.TAX_TOTAL.messageKey,
        messageParams: {
          expected: expectedTax.toFixed(),
          actual: record.taxTotal.toFixed(),
          currency,
        },
        evidenceRefs: [...evidence(record, "taxTotal")],
      });
    }
  } else if (!record.taxTotal) {
    findings.push({
      ruleId: RULES.TAX_TOTAL.ruleId,
      category: "arithmetic",
      severity: "warning",
      messageKey: "finding.taxTotalMissing",
      messageParams: {},
      evidenceRefs: [],
    });
  }

  if (record.netTotal && record.taxTotal && record.grossTotal) {
    const expectedGross = record.netTotal.plus(record.taxTotal);
    const difference = expectedGross.minus(record.grossTotal).abs().minorUnits;
    if (difference > config.totalAmountToleranceMinorUnits) {
      findings.push({
        ruleId: RULES.GROSS_TOTAL.ruleId,
        category: "arithmetic",
        severity: "error",
        messageKey: RULES.GROSS_TOTAL.messageKey,
        messageParams: {
          expected: expectedGross.toFixed(),
          actual: record.grossTotal.toFixed(),
          net: record.netTotal.toFixed(),
          tax: record.taxTotal.toFixed(),
          currency,
        },
        evidenceRefs: [
          ...evidence(record, "netTotal"),
          ...evidence(record, "taxTotal"),
          ...evidence(record, "grossTotal"),
        ],
      });
    }
  }

  return findings;
}

export function materializeFindings(
  drafts: FindingDraft[],
  invoiceId: string,
  tenantId: string,
): ValidationFinding[] {
  const timestamp = new Date().toISOString();
  return drafts.map((draft) => ({
    id: newUUID(),
    invoiceId: invoiceId as ValidationFinding["invoiceId"],
    tenantId: tenantId as ValidationFinding["tenantId"],
    ruleId: draft.ruleId,
    category: draft.category,
    severity: draft.severity,
    status: "open",
    messageKey: draft.messageKey,
    messageParams: draft.messageParams,
    evidenceRefs: draft.evidenceRefs,
    ruleVersion: ruleByRuleId(draft.ruleId).version,
    createdAt: timestamp,
  }));
}
